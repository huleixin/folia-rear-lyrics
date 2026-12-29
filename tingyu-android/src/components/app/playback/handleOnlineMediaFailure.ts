import { isPersistentAudioUrl, invalidatePersistentAudio } from '../../../services/persistentAudioCache';
import type { SongResult } from '../../../types';
import type {
    OnlineRecoveryOptions,
    OnlineRecoveryResult,
    PlaybackFailure,
    PlaybackFailureSkipOptions,
} from '../../../types/playbackFailure';
import { distrustCachedSongAudio } from '../../../services/playbackRecovery/mediaCacheGuard';
import { classifyMediaPlaybackFailure } from '../../../services/playbackRecovery/onlinePlaybackFailure';
import { getOnlineProviderIdForSong, getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import { noteOnlinePlaybackOutcome } from '../../../utils/onlinePlaybackDiagnostics';
import { confirmedPlaybackSource, playbackSourceLabel, selectPlaybackResolution } from '../../../services/playingAudioFormat';
import { doesManualPinMatchSong } from '../../../services/manualSourceOverride';
import { preferredQualityForSong } from '../../../stores/useAudioSettingsStore';
import { useAudioToolsStore } from '../../../stores/useAudioToolsStore';
import { useLxSourceStore } from '../../../stores/useLxSourceStore';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { omni } from '../../../services/onlineMusic/omni';

// src/components/app/playback/handleOnlineMediaFailure.ts
// <audio> 播放在线源出错时的处理：刷新一次音源，拿不到时把结构化原因交给统一的失败策略。

export interface OnlineMediaFailureInput {
    audioElement: HTMLAudioElement;
    failedSrc: string;
    song: SongResult;                 // 在线歌曲（不是本地、Navidrome 或 stage）
    playbackGeneration: number;       // 出错时的播放代次（playbackGenerationRef.current），由调用方在 onError 里同步读取
    autoplay: boolean;
    recoverOnlinePlaybackSource: (options: OnlineRecoveryOptions) => Promise<OnlineRecoveryResult>;
    skipAfterPlaybackFailure: (failure?: PlaybackFailure, options?: PlaybackFailureSkipOptions) => void;
    setStatusMsg?: (msg: { type: 'info' | 'error'; text: string } | null) => void;
}

/** 在线源的媒体元素错误：先刷新一次 URL；拿到结构化原因后交给统一策略，陈旧结果直接丢弃。 */
export const handleOnlineMediaFailure = async ({
    audioElement,
    failedSrc,
    song,
    playbackGeneration,
    autoplay,
    recoverOnlinePlaybackSource,
    skipAfterPlaybackFailure,
    setStatusMsg,
}: OnlineMediaFailureInput): Promise<void> => {
    // 第一次 await 之前取齐现场：之后元素可能已换源，歌曲也可能已切换。
    const mediaCode = audioElement.error?.code ?? null;
    const resumeAt = audioElement.currentTime;
    const failedSongKey = getPlaybackSongKey(song);
    // 同一首歌重新点播落地后 key 不变、代次变：旧失败据此不再算当前，不会暂停或打扰新的那次播放。
    const failedGeneration = playbackGeneration;
    const providerId = getOnlineProviderIdForSong(song) ?? undefined;

    // MEDIA_ERR_ABORTED：加载被主动中止（通常是换源），不是失败。
    const mediaFailure = classifyMediaPlaybackFailure(mediaCode, { providerId });
    if (!mediaFailure) return;

    // 缓存 blob 解码失败时，本会话内不再信任这份缓存，刷新也绕过它直接问 provider。
    const isBlob = failedSrc.startsWith('blob:') || isPersistentAudioUrl(failedSrc);
    if (isBlob) {
        distrustCachedSongAudio(song);
        if(isPersistentAudioUrl(failedSrc))await invalidatePersistentAudio(song);
    }

    // 手动重试：跳过按媒体文件的去重再刷新一次，并回到出错时的位置。
    // 仍失败就再次展示原因，并再给这同一个重试：不落回队列控制器默认的重试（那会经 playSong 从头播放）。
    const retry = (): void => {
        void recoverOnlinePlaybackSource({ force: true, autoplay: true, resumeAt, bypassMediaCache: isBlob })
            .then(retried => {
                if (retried.status === 'failed') {
                    skipAfterPlaybackFailure(retried.failure, { failedSongKey, failedGeneration, retry });
                }
            });
    };

    const resolution = selectPlaybackResolution(song, failedSrc);
    const preferredQuality = resolution?.requestedQuality??preferredQualityForSong(song);
    const isSpatialFailure = (
        mediaCode === 3 // MediaError.MEDIA_ERR_DECODE
        || (audioElement.error as { nativeCode?: number } | null)?.nativeCode === 4001
        || (audioElement.error as { nativeCode?: number } | null)?.nativeCode === 4003
        || (audioElement.error as { nativeCode?: number } | null)?.nativeCode === 4004
    ) && (
        ['dolby', 'atmos_master', 'atmos', 'atmos_plus', 'sky', 'vivid'].includes(preferredQuality)
        || ['dolby', 'atmos_master', 'atmos', 'atmos_plus', 'sky', 'vivid'].includes(resolution?.reportedQuality ?? '')
    );

    if (isSpatialFailure) {
        const isLxPlayback = !!resolution?.provenance?.scriptId || (providerId?.startsWith('lx-') ?? false);
        const lxAutoDowngrade = useLxSourceStore.getState().policy.autoDowngrade;
        if (isLxPlayback && !lxAutoDowngrade) {
            useAudioToolsStore.setState({
                notice: '',
                error: '当前设备或输出路径无法解码所选空间音频，且已关闭自动降级',
            });
        } else {
            const fallbackResult = await recoverOnlinePlaybackSource({
                failedSrc,
                resumeAt,
                autoplay,
                bypassMediaCache: true,
                force: true,
                sameProvider: true,
                qualityOverride: 'lossless',
            });
            if (fallbackResult.status === 'recovered') {
                useAudioToolsStore.setState({
                    notice: '当前设备或输出路径无法解码杜比/空间音轨，已自动回退为无损播放',
                    error: '',
                });
                return;
            }
            if (fallbackResult.status === 'stale') return;
        }
    }

    const activePin = useAudioToolsStore.getState?.()?.manualSource;
    const pinnedForSong = doesManualPinMatchSong(activePin, song) ? activePin : null;

    const result = await recoverOnlinePlaybackSource({ failedSrc, resumeAt, autoplay, bypassMediaCache: isBlob });
    if (result.status === 'recovered' || result.status === 'stale') return;

    // If a manually pinned source failed mid-playback, fall back automatically per policy and notify honestly.
    if (pinnedForSong) {
        useAudioToolsStore.getState().clearManualSource();
        const autoFallback = await recoverOnlinePlaybackSource({
            failedSrc,
            resumeAt,
            autoplay,
            bypassMediaCache: true,
            bypassManualOverride: true,
            force: true,
        });
        if (autoFallback.status === 'stale') return;
        if (autoFallback.status === 'recovered') {
            const playbackState = usePlaybackStore.getState();
            const fallbackConfirmed = confirmedPlaybackSource(playbackState.currentSong ?? song, playbackState.audioSrc);
            const fallbackLabel = (fallbackConfirmed ? playbackSourceLabel(fallbackConfirmed, id => omni.getProviderLabel(id)) : '')
                || autoFallback.provenance?.scriptName
                || (autoFallback.backupSource?.providerId ? omni.getProviderLabel(autoFallback.backupSource.providerId) : '')
                || '自动音源';
            const fallbackNotice = `指定音源「${pinnedForSong.label}」播放异常，已自动回退至「${fallbackLabel}」`;
            useAudioToolsStore.setState({ notice: fallbackNotice, error: '' });
            setStatusMsg?.({ type: 'info', text: fallbackNotice });
            return;
        }
    }

    // not-attempted：同一个媒体文件刷新过仍然出错，或不适用刷新，只能按媒体错误码给出原因。
    const failure = result.status === 'failed' ? result.failure : mediaFailure;
    // 现场：用户只看到「暂时无法播放这首歌」，报告里却没有任何播放记录。这里把媒体阶段的
    // 媒体错误码 + 分类 kind 记下来（取流阶段已在 omni.getAudioSource 记过）。
    noteOnlinePlaybackOutcome({
        stage: 'media',
        outcome: 'error',
        providerId: providerId ?? 'unknown',
        mediaId: failedSongKey,
        quality: '-',
        kind: failure?.reason,
        code: failure?.upstreamCode ?? mediaCode ?? undefined,
        detail: failure?.message
            ? String(failure.message).slice(0, 120)
            : (failedSrc ? 'src=' + failedSrc.slice(0, 60) : ''),
    });
    skipAfterPlaybackFailure(failure, { failedSongKey, failedGeneration, retry });
};
