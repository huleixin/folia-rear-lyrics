// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleOnlineMediaFailure } from '@/components/app/playback/handleOnlineMediaFailure';
import { resolveActiveLxQualityContext } from '@/services/lxSource/selection';
import { registerPlaybackResolution, usePlayingAudioFormat } from '@/services/playingAudioFormat';
import { useAudioSettingsStore } from '@/stores/useAudioSettingsStore';
import { useAudioToolsStore } from '@/stores/useAudioToolsStore';
import { DEFAULT_LX_POLICY, useLxSourceStore } from '@/stores/useLxSourceStore';
import type { SongResult } from '@/types';

const lxSaved = useLxSourceStore.getState();
const toolsSaved = useAudioToolsStore.getState();
const audioSaved = useAudioSettingsStore.getState();
const formatSaved = usePlayingAudioFormat.getState();

afterEach(() => {
    useLxSourceStore.setState(lxSaved);
    useAudioToolsStore.setState(toolsSaved);
    useAudioSettingsStore.setState(audioSaved);
    usePlayingAudioFormat.setState(formatSaved);
    vi.restoreAllMocks();
});

const lxSong: SongResult = {
    id: 'lx-tx:mid-1',
    name: 'Atmos Track',
    artists: [{ id: 1, name: 'Singer' }],
    album: { id: 1, name: 'Album' },
    durationMs: 210_000,
    sourceRef: { kind: 'online', providerId: 'lx-tx', mediaId: 'mid-1' },
};

describe('LX spatial decode failure recovery & active UI context', () => {
    it('falls back to lossless when LX atmos_plus fails decode and autoDowngrade is enabled, and refuses silent downgrade when disabled', async () => {
        const failedSrc = 'https://audio.example/atmos-plus.mp4';
        useAudioSettingsStore.setState({ audioQuality: 'atmos_plus' });
        registerPlaybackResolution(lxSong, failedSrc, {
            url: failedSrc,
            fetchedAt: 1,
            quality: 'atmos_plus',
            reportedQuality: 'atmos_plus',
            qualityVerified: false,
            provenance: { scriptId: 'ext-s1', scriptName: '扩展脚本', scriptVersion: '1.0', providerId: 'lx-tx', mediaId: 'mid-1' },
        });
        const audioElement = {
            error: { code: 3, nativeCode: 4001 },
            currentTime: 42,
        } as unknown as HTMLAudioElement;

        // 1) autoDowngrade = true -> triggers lossless fallback cleanly
        useLxSourceStore.setState({ extensionEnabled: true, policy: { ...DEFAULT_LX_POLICY, autoDowngrade: true } });
        const recoverOk = vi.fn().mockResolvedValue({ status: 'recovered' });
        const skipOk = vi.fn();
        await handleOnlineMediaFailure({
            audioElement,
            failedSrc,
            song: lxSong,
            playbackGeneration: 1,
            autoplay: true,
            recoverOnlinePlaybackSource: recoverOk,
            skipAfterPlaybackFailure: skipOk,
        });
        expect(recoverOk).toHaveBeenCalledWith(expect.objectContaining({ qualityOverride: 'lossless', sameProvider: true }));
        expect(useAudioToolsStore.getState().notice).toContain('无损播放');
        expect(skipOk).not.toHaveBeenCalled();

        // 2) autoDowngrade = false -> NEVER forces qualityOverride: 'lossless'
        useLxSourceStore.setState({ extensionEnabled: true, policy: { ...DEFAULT_LX_POLICY, autoDowngrade: false } });
        useAudioToolsStore.setState({ notice: '', error: '' });
        const recoverStrict = vi.fn().mockResolvedValue({ status: 'failed', failure: { reason: 'decode-error', stage: 'refresh' } });
        const skipStrict = vi.fn();
        await handleOnlineMediaFailure({
            audioElement,
            failedSrc,
            song: lxSong,
            playbackGeneration: 2,
            autoplay: true,
            recoverOnlinePlaybackSource: recoverStrict,
            skipAfterPlaybackFailure: skipStrict,
        });
        expect(recoverStrict).not.toHaveBeenCalledWith(expect.objectContaining({ qualityOverride: 'lossless' }));
        expect(useAudioToolsStore.getState().error).toContain('已关闭自动降级');
        expect(skipStrict).toHaveBeenCalledTimes(1);
    });

    it('resolves active LX capability context per routing before playback confirmation without leaking official routes', () => {
        const script = {
            id: 's-ext',
            name: 'Ext',
            version: '1.0',
            description: '',
            author: '',
            homepage: '',
            code: '',
            capabilities: { tx: { name: 'QQ', qualitys: ['128k', '320k', 'flac', 'hires', 'master'] as const } },
        };
        const qqSong: SongResult = {
            ...lxSong,
            id: 'qq-1',
            sourceRef: { kind: 'online', providerId: 'qq', mediaId: 'qq-1' },
        };

        useLxSourceStore.setState({
            extensionEnabled: true,
            activeId: 's-ext',
            scripts: [{ ...script, capabilities: { tx: { name: 'QQ', qualitys: ['128k', '320k', 'flac', 'hires', 'master'] } } }],
            policy: { ...DEFAULT_LX_POLICY, routing: 'original-first' },
        });
        expect(resolveActiveLxQualityContext(qqSong)).toEqual({});
        expect(resolveActiveLxQualityContext(lxSong).lxCapabilities).toBeTruthy();

        useLxSourceStore.setState({ policy: { ...DEFAULT_LX_POLICY, routing: 'lx-first' } });
        expect(resolveActiveLxQualityContext(qqSong).lxCapabilities).toBeTruthy();
    });
});
