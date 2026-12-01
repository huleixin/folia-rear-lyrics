import { useEffect } from 'react';
import { useAudioToolsStore } from '../stores/useAudioToolsStore';
import { useAudioSettingsStore } from '../stores/useAudioSettingsStore';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import type { OnlineRecoveryOptions, OnlineRecoveryResult } from '../types/playbackFailure';
import { useLxSourceStore } from '../stores/useLxSourceStore';
import { PlayerState } from '../types';
import { getPlaybackSongKey, getOnlineProviderIdForSong } from '../utils/appPlaybackGuards';
import { diagnosticEvent } from '../services/diagnostics/diagnosticLog';
import { confirmedPlaybackSource } from '../services/playingAudioFormat';
import {
    getQualityLabelForProvider,
    isQualityDowngraded,
    resolvePlatformTargetQuality,
} from '../services/onlineMusic/qualityCapabilities';

// src/hooks/useAudioQualitySwitch.ts
export function useAudioQualitySwitch(recover: (options: OnlineRecoveryOptions) => Promise<OnlineRecoveryResult>) {
    useEffect(()=>useLxSourceStore.subscribe((next,previous)=>{
        const signature=(state:typeof next)=>{const script=state.extensionEnabled?state.scripts.find(item=>item.id===state.activeId&&!item.disabled):undefined;return [script?.id,script?.codeRef??script?.code,state.policy.routing] as const};
        const before=signature(previous),after=signature(next);
        if(before[0]===after[0]&&before[1]===after[1]&&before[2]===after[2])return;
        if(usePlaybackStore.getState().currentSong?.sourceRef?.kind!=='online')return;
        if(previous.extensionEnabled&&!next.extensionEnabled){
            // Revoke resolved URLs too, so Play cannot resume a disabled source.
            document.querySelectorAll('audio').forEach(audio=>audio.pause());
            usePlaybackStore.getState().setPlayerState(PlayerState.PAUSED);
            usePlaybackStore.getState().setAudioSrc(null);
            useAudioToolsStore.setState({request:null,switching:false,error:''});
            return;
        }
        useAudioToolsStore.setState({request:{quality:useAudioSettingsStore.getState().audioQuality,id:Date.now(),reason:'source'},error:''});
    }),[]);
    const request = useAudioToolsStore(state => state.request);
    useEffect(() => {
        if (!request) return;
        let alive = true;
        const errorText=request.reason==='source'?'音源切换失败，请检查自定义源或更换歌曲':'音质切换失败，继续播放原音质';
        const song = usePlaybackStore.getState().currentSong;
        const actual=confirmedPlaybackSource(song,usePlaybackStore.getState().audioSrc);
        const sourceChoice=request.sourceChoice ?? (request.reason==='source' ? undefined
            : actual?.scriptId ? {kind:'script' as const,id:actual.scriptId}
            : actual?.providerId && actual.providerId!==actual.originalProviderId ? {kind:'official' as const,id:actual.providerId} : undefined);
        const songKey = song ? getPlaybackSongKey(song) : null;
        const isCurrentSong = () => {
            const current = usePlaybackStore.getState().currentSong;
            return (current ? getPlaybackSongKey(current) : null) === songKey;
        };
        useAudioToolsStore.setState({ switching: true });
        diagnosticEvent('audio', 'info', 'quality-switch-start', { quality: request.quality, reason: request.reason ?? 'quality', requestId: request.id });
        void recover({ autoplay: usePlaybackStore.getState().playerState === PlayerState.PLAYING,
            shouldAutoplay: () => usePlaybackStore.getState().playerState === PlayerState.PLAYING,
            force: true, bypassMediaCache: true, qualityOverride: request.quality,
            ...(request.reason !== 'source' ? {sameProvider:true} : {}),
            ...(sourceChoice ? {sourceChoice} : {}),
        }).then(result => {
            diagnosticEvent('audio', result.status === 'failed' ? 'warn' : 'info', 'quality-switch-result', { quality: request.quality, status: result.status, requestId: request.id });
            if (!alive || useAudioToolsStore.getState().request !== request || !isCurrentSong()) return;
            if (result.status === 'recovered') {
                if(!request.sourceChoice)useAudioSettingsStore.getState().setAudioQuality(request.quality);
                const providerId = song ? getOnlineProviderIdForSong(song) ?? undefined : undefined;
                const effectiveTarget = resolvePlatformTargetQuality(providerId, request.quality);
                const actualTier = result.reportedQuality;
                if (actualTier && isQualityDowngraded(effectiveTarget, actualTier)) {
                    const actualLabel = result.returnedQualityLabel
                        || getQualityLabelForProvider(actualTier, providerId);
                    const targetLabel = getQualityLabelForProvider(request.quality, providerId);
                    const reasonDesc = result.qualityFallbackReason === 'entitlement'
                        ? '当前账号无该音质权限'
                        : result.qualityFallbackReason === 'device-unsupported'
                            ? '当前设备不支持该音质解码'
                            : result.qualityFallbackReason === 'request-failed'
                                ? '高音质请求失败'
                                : '当前歌曲未提供该音质';
                    useAudioToolsStore.setState({
                        notice: `未达到首选「${targetLabel}」（${reasonDesc}），当前播放「${actualLabel}」`,
                    });
                } else {
                    useAudioToolsStore.setState({ notice: '' });
                }
            } else if (result.status === 'not-attempted' && !song) {
                useAudioSettingsStore.getState().setAudioQuality(request.quality);
            } else if (result.status === 'failed') {
                const detail = result.failure?.reason === 'not-signed-in' || result.failure?.reason === 'session-expired'
                    ? '：请先登录对应平台账号'
                    : result.failure?.reason === 'membership-required' || result.failure?.reason === 'entitlement-required'
                        ? '：当前账号无该音质权限'
                        : result.failure?.reason === 'network' || result.failure?.reason === 'timeout'
                            ? '：网络请求超时或失败'
                            : '';
                useAudioToolsStore.setState({ error: `${errorText}${detail}` });
            } else if (result.status === 'not-attempted') {
                useAudioToolsStore.setState({ error: '当前播放暂时无法切换音质，请重新播放歌曲后重试' });
            }
        }).catch(() => {
            diagnosticEvent('audio', 'warn', 'quality-switch-error', { quality: request.quality, requestId: request.id });
            if (alive && useAudioToolsStore.getState().request === request && isCurrentSong()) useAudioToolsStore.setState({ error: errorText });
        })
            .finally(() => { if (alive && useAudioToolsStore.getState().request === request) useAudioToolsStore.setState({ switching: false, request: null }); });
        return () => { alive = false; };
    // recover contains current transport refs; restarting on its identity change would repeat a switch.
    }, [request]);
}
