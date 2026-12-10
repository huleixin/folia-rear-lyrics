import { useEffect, useRef } from 'react';
import { useAudioToolsStore } from '../stores/useAudioToolsStore';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import type { OnlineRecoveryOptions, OnlineRecoveryResult } from '../types/playbackFailure';
import { useLxSourceStore } from '../stores/useLxSourceStore';
import { PlayerState } from '../types';
import { getPlaybackSongKey, getOnlineProviderIdForSong } from '../utils/appPlaybackGuards';
import { diagnosticEvent } from '../services/diagnostics/diagnosticLog';
import { confirmedPlaybackSource, playbackSourceLabel, qualityFailureText, selectPlaybackResolution } from '../services/playingAudioFormat';
import { qualityAccountStamp, qualityRecording, recordQualityOutcome } from '../services/audioTools/qualityAvailability';
import { useOnlineProviderAccountStore } from '../stores/useOnlineProviderAccountStore';
import {
    doesManualPinMatchSong,
    formatManualSourceError,
    formatManualSwitchNotice,
} from '../services/manualSourceOverride';
import {
    getProviderDisplayLabel,
    getQualityLabelForProvider,
    isQualityDowngraded,
    resolvePlatformTargetQuality,
} from '../services/onlineMusic/qualityCapabilities';

// src/hooks/useAudioQualitySwitch.ts
export function useAudioQualitySwitch(recover: (options: OnlineRecoveryOptions) => Promise<OnlineRecoveryResult>) {
    const activeAbortRef = useRef<AbortController | null>(null);
    const activeSongKey = usePlaybackStore(state => state.currentSong ? getPlaybackSongKey(state.currentSong) : '');
    const previousSongKeyRef = useRef(activeSongKey);

    useEffect(() => {
        if (previousSongKeyRef.current === activeSongKey) return;
        previousSongKeyRef.current = activeSongKey;
        const tools = useAudioToolsStore.getState();
        activeAbortRef.current?.abort();
        useAudioToolsStore.setState({ songQuality: null, request: null, switching: false, error: '', notice: '' });
        if (tools.manualSource && tools.manualSource.songKey !== activeSongKey) {
            useAudioToolsStore.setState({ manualSource: null, error: '', notice: '' });
        }
    }, [activeSongKey]);

    useEffect(() => useLxSourceStore.subscribe((next, previous) => {
        const signature = (state: typeof next) => {
            const script = state.extensionEnabled
                ? state.scripts.find(item => item.id === state.activeId && !item.disabled)
                : undefined;
            return [script?.id, script?.codeRef ?? script?.code, state.policy.routing] as const;
        };
        const before = signature(previous);
        const after = signature(next);
        if (before[0] === after[0] && before[1] === after[1] && before[2] === after[2]) return;
        const song = usePlaybackStore.getState().currentSong;
        if (song?.sourceRef?.kind !== 'online') return;
        const tools = useAudioToolsStore.getState();
        const pinned = doesManualPinMatchSong(tools.manualSource, song) ? tools.manualSource : null;
        if (previous.extensionEnabled && !next.extensionEnabled) {
            if (!pinned || pinned.choice.kind === 'script') {
                document.querySelectorAll('audio').forEach(audio => audio.pause());
                usePlaybackStore.getState().setPlayerState(PlayerState.PAUSED);
                usePlaybackStore.getState().setAudioSrc(null);
                useAudioToolsStore.setState({
                    request: null,
                    switching: false,
                    error: '',
                    ...(pinned?.choice.kind === 'script' ? { manualSource: null } : {}),
                });
            }
            return;
        }
        if (pinned?.choice.kind === 'official') return;
        if (pinned?.choice.kind === 'script') {
            const stillAvailable = next.extensionEnabled
                && next.scripts.some(item => item.id === pinned.choice.id && !item.disabled);
            if (!stillAvailable) {
                tools.clearManualSource();
                tools.switchSource({ kind: 'auto' }, '自动选择');
            }
            return;
        }
        useAudioToolsStore.getState().switchSource({ kind: 'auto' }, '自动选择');
    }), []);

    const request = useAudioToolsStore(state => state.request);
    useEffect(() => {
        if (!request) return;
        let alive = true;
        activeAbortRef.current?.abort();
        const abortController = new AbortController();
        activeAbortRef.current = abortController;

        const isAutoSource = request.reason === 'auto-source';
        const isSourceSwitch = request.reason === 'source' || isAutoSource;
        const errorText = isSourceSwitch
            ? '音源切换失败，继续播放当前音源'
            : '音质切换失败，继续播放原音质';
        const song = usePlaybackStore.getState().currentSong;
        const songKey = song ? getPlaybackSongKey(song) : null;
        const sourceUrl = usePlaybackStore.getState().audioSrc;
        const resolved = selectPlaybackResolution(song, sourceUrl);
        const pinned = doesManualPinMatchSong(useAudioToolsStore.getState().manualSource, song)
            ? useAudioToolsStore.getState().manualSource
            : null;
        const scope = !isSourceSwitch ? qualityRecording(song, resolved, pinned) : null;
        const sourceChoice = isAutoSource
            ? undefined
            : request.sourceChoice ?? (request.reason === 'source'
                ? undefined
                : scope?.scriptId
                    ? { kind: 'script' as const, id: scope.scriptId }
                    : resolved?.providerId
                        ? { kind: 'official' as const, id: resolved.providerId }
                        : pinned?.choice);

        const targetLabel = request.targetLabel
            || (sourceChoice?.kind === 'official'
                ? getProviderDisplayLabel(sourceChoice.id)
                : sourceChoice?.kind === 'script'
                    ? (useLxSourceStore.getState?.()?.scripts?.find(item => item.id === sourceChoice.id)?.name || '解析渠道')
                    : isAutoSource ? '自动选择' : '');
        const evidenceProvider = scope?.providerId;
        const unwatchAccount = scope && !scope.scriptId ? useOnlineProviderAccountStore.subscribe(() => {
            if (qualityAccountStamp(scope.providerId) === scope.account || abortController.signal.aborted
                || useAudioToolsStore.getState().request?.id !== request.id) return;
            abortController.abort();
            useAudioToolsStore.setState({ request: null, switching: false, error: '平台账号状态已更新，请重新选择音质' });
        }) : undefined;

        const isCurrentSong = () => {
            const current = usePlaybackStore.getState().currentSong;
            return (current ? getPlaybackSongKey(current) : null) === songKey;
        };

        useAudioToolsStore.setState({ switching: true });
        diagnosticEvent('audio', 'info', 'quality-switch-start', {
            quality: request.quality,
            reason: request.reason ?? 'quality',
            target: sourceChoice ? `${sourceChoice.kind}:${sourceChoice.id}` : (isAutoSource ? 'auto' : 'same'),
            requestId: request.id,
            providerId: resolved?.providerId ?? (song?.sourceRef?.kind === 'online' ? song.sourceRef.providerId : undefined),
            mediaId: resolved?.actualMediaId,
        });

        void recover({
            autoplay: usePlaybackStore.getState().playerState === PlayerState.PLAYING,
            shouldAutoplay: () => usePlaybackStore.getState().playerState === PlayerState.PLAYING,
            force: true,
            bypassMediaCache: true,
            qualityOverride: request.quality,
            ...(!isSourceSwitch ? { exactQuality: true } : {}),
            requestId: request.id,
            signal: abortController.signal,
            ...(isAutoSource ? { bypassManualOverride: true } : {}),
            ...(request.reason !== 'source' && !isAutoSource ? { sameProvider: true } : {}),
            ...(sourceChoice ? { sourceChoice } : {}),
        }).then(result => {
            diagnosticEvent('audio', result.status === 'failed' ? 'warn' : 'info', 'quality-switch-result', {
                quality: request.quality,
                status: result.status,
                reason: request.reason ?? 'quality',
                requestId: request.id,
            });
            if (!alive || abortController.signal.aborted || useAudioToolsStore.getState().request?.id !== request.id || !isCurrentSong()) return;

            if (result.status === 'recovered') {
                if (!isSourceSwitch && songKey) {
                    if (scope?.mediaId) recordQualityOutcome(scope, request.quality, 'ready');
                    useAudioToolsStore.setState({ songQuality: { songKey, quality: request.quality } });
                } else if (isSourceSwitch) {
                    useAudioToolsStore.setState({ songQuality: null });
                    if (isAutoSource) useAudioToolsStore.getState().clearManualSource();
                    else if (sourceChoice && song) {
                        useAudioToolsStore.getState().setManualSource(song, sourceChoice, targetLabel || '手动音源');
                    }
                }

                const nextState = usePlaybackStore.getState();
                const updatedConfirmed = confirmedPlaybackSource(nextState.currentSong ?? song, nextState.audioSrc);
                const actualSourceName = (updatedConfirmed ? playbackSourceLabel(updatedConfirmed, getProviderDisplayLabel) : '')
                    || result.provenance?.scriptName
                    || (result.backupSource?.providerId ? getProviderDisplayLabel(result.backupSource.providerId) : '')
                    || targetLabel;

                const catalogProviderId = song?.sourceRef?.kind === 'online'
                    ? song.sourceRef.providerId
                    : (typeof getOnlineProviderIdForSong === 'function' ? getOnlineProviderIdForSong(song) ?? undefined : undefined);
                const effectiveProviderId = sourceChoice?.kind === 'script'
                    ? `lx-${sourceChoice.id}`
                    : sourceChoice?.kind === 'official'
                        ? sourceChoice.id
                        : updatedConfirmed?.providerId ?? catalogProviderId;

                const effectiveTarget = isSourceSwitch
                    ? resolvePlatformTargetQuality(effectiveProviderId, request.quality)
                    : request.quality;
                const actualTier = result.reportedQuality;
                let downgradedText = '';
                if (actualTier && isQualityDowngraded(effectiveTarget, actualTier)) {
                    const preferredLabel = getQualityLabelForProvider(request.quality, effectiveProviderId);
                    const reasonDesc = qualityFailureText[result.qualityFallbackReason ?? 'different-tier'];
                    downgradedText = isSourceSwitch && actualSourceName
                        ? `已切换至「${actualSourceName}」，未达到首选「${preferredLabel}」（${reasonDesc}）`
                        : `未达到首选「${preferredLabel}」（${reasonDesc}）`;
                }

                const notice = isSourceSwitch
                    ? formatManualSwitchNotice({
                        isAuto: isAutoSource,
                        actualSourceLabel: actualSourceName,
                        downgradedText,
                        resetReason: result.resetReason,
                    })
                    : downgradedText;

                useAudioToolsStore.setState({ notice, error: '' });
            } else if (result.status === 'failed') {
                if (isSourceSwitch) {
                    useAudioToolsStore.setState({
                        error: formatManualSourceError(targetLabel || '目标音源', result.failure),
                        notice: '',
                    });
                } else {
                    const failureReason = result.failure.qualityFallbackReason;
                    if (scope?.mediaId && !scope.scriptId && (failureReason === 'unsupported' || failureReason === 'entitlement')) {
                        recordQualityOutcome(scope, request.quality, failureReason);
                    }
                    const returned = result.failure.reportedQuality;
                    const detail = result.failure.qualityFallbackReason
                        ? `：${qualityFailureText[result.failure.qualityFallbackReason]}${returned && returned !== request.quality ? `（返回${getQualityLabelForProvider(returned, evidenceProvider)}）` : ''}`
                        : result.failure.reason === 'session-expired'
                        ? '：平台会话已过期，请重新登录'
                        : result.failure.reason === 'not-signed-in'
                        ? '：请先登录对应平台账号'
                        : result.failure.reason === 'preview-only'
                        ? '：平台只返回试听片段'
                        : result.failure.reason === 'network' || result.failure.reason === 'timeout'
                            ? '：网络请求超时或失败'
                            : '：平台未返回可确认的目标音轨';
                    const picked = getQualityLabelForProvider(request.quality, resolved?.providerId);
                    useAudioToolsStore.setState({ error: `「${picked}」${errorText}${detail}`, notice: '' });
                }
            } else if (result.status === 'not-attempted') {
                useAudioToolsStore.setState({
                    error: isSourceSwitch
                        ? '当前歌曲暂不支持手动切换音源'
                        : '当前播放暂时无法切换音质，请重新播放歌曲后重试',
                });
            }
        }).catch(() => {
            diagnosticEvent('audio', 'warn', 'quality-switch-error', { quality: request.quality, requestId: request.id });
            if (alive && !abortController.signal.aborted && useAudioToolsStore.getState().request?.id === request.id && isCurrentSong()) {
                useAudioToolsStore.setState({ error: errorText });
            }
        }).finally(() => {
            if (alive && useAudioToolsStore.getState().request?.id === request.id) {
                useAudioToolsStore.setState({ switching: false, request: null });
            }
        });

        return () => {
            alive = false;
            abortController.abort();
            unwatchAccount?.();
        };
    // recover contains current transport refs; restarting on its identity change would repeat a switch.
    }, [request]);
}
