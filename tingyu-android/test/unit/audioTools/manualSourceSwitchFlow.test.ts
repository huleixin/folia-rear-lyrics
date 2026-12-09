// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';
import { PlayerState } from '@/types';
import type { OnlineRecoveryOptions, OnlineRecoveryResult } from '@/types/playbackFailure';

const probeMock = vi.hoisted(() => vi.fn(async (_url?: string) => ({ duration: 240 as number | null })));
const loadAudioSourceMock = vi.hoisted(() => vi.fn());

vi.mock('@/services/probeAudioSource', () => ({ probeAudioSource: probeMock }));
vi.mock('@/services/onlinePlayback', async importOriginal => {
    const actual = await importOriginal<typeof import('@/services/onlinePlayback')>();
    return {
        ...actual,
        loadOnlineSongAudioSource: loadAudioSourceMock,
    };
});

import { useAudioSettingsStore } from '@/stores/useAudioSettingsStore';
import { useAudioToolsStore } from '@/stores/useAudioToolsStore';
import { useLxSourceStore } from '@/stores/useLxSourceStore';
import { useOnlineProviderAccountStore } from '@/stores/useOnlineProviderAccountStore';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import { useSourceRelaySettings } from '@/stores/useSourceRelaySettings';
import { createOnlineRecoveryController } from '@/components/app/playback/createOnlineRecoveryController';
import { handleOnlineMediaFailure } from '@/components/app/playback/handleOnlineMediaFailure';
import { useAudioQualitySwitch } from '@/hooks/useAudioQualitySwitch';
import { buildSourceSwitchInventory } from '@/services/audioTools/sourceSwitchInventory';
import { omni } from '@/services/onlineMusic/omni';
import { resolveManualSwitchResumeTime } from '@/services/manualSourceOverride';
import { registerPlaybackResolution } from '@/services/playingAudioFormat';
import { getPlaybackSongKey } from '@/utils/appPlaybackGuards';

// test/unit/audioTools/manualSourceSwitchFlow.test.ts

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const songA: SongResult = {
    id: 'wy-1001',
    name: '断点',
    artists: [{ id: 'a1', name: '张敬轩' }],
    album: { id: 'al1', name: 'My Way', coverUrl: 'https://img.example.com/a.jpg' },
    durationMs: 240_000,
    sourceRef: { kind: 'online', providerId: 'netease', mediaId: '1001' },
};

const songB: SongResult = {
    id: 'wy-2002',
    name: '樱花树下',
    artists: [{ id: 'a1', name: '张敬轩' }],
    album: { id: 'al2', name: 'Urban Emotions' },
    durationMs: 250_000,
    sourceRef: { kind: 'online', providerId: 'netease', mediaId: '2002' },
};

const sampleScript = {
    id: 'script-lx-1',
    name: '星海解析源',
    version: '1.2.0',
    description: '测试脚本',
    author: 'tester',
    homepage: '',
    code: '/* test */',
    capabilities: {
        wy: { name: '网易云', qualitys: ['128k', '320k', 'flac', 'hires'] as any },
        tx: { name: 'QQ音乐', qualitys: ['128k', '320k', 'flac'] as any },
    },
};

const ref = <T,>(value: T) => ({ current: value });

describe('manual source switching flow', () => {
    const initialLx = useLxSourceStore.getState();
    const initialTools = useAudioToolsStore.getState();
    const initialPlayback = usePlaybackStore.getState();
    const initialAccounts = useOnlineProviderAccountStore.getState().accounts;
    const initialRelay = useSourceRelaySettings.getState();
    const initialQuality = useAudioSettingsStore.getState().audioQuality;
    let root: Root | null = null;

    beforeEach(() => {
        probeMock.mockReset().mockResolvedValue({ duration: 240 });
        loadAudioSourceMock.mockReset();
        useAudioSettingsStore.setState({ audioQuality: 'lossless' });
        useSourceRelaySettings.setState({
            providerOrder: ['netease', 'qq', 'kugou'],
        });
        useOnlineProviderAccountStore.setState({
            accounts: {
                qq: {
                    status: 'authenticated',
                    user: { id: 'u-qq', nickname: '测试QQ用户' },
                    collections: [],
                    likedSongIds: [],
                    likedSongFileIds: {},
                    hydration: 'ready',
                    freshness: 'fresh',
                },
            },
        });
        useLxSourceStore.setState({
            extensionEnabled: true,
            scripts: [sampleScript as any],
            activeId: sampleScript.id,
            scriptStatus: { [sampleScript.id]: { state: 'ready' } } as any,
        });
        usePlaybackStore.setState({
            currentSong: songA,
            audioSrc: 'https://netease.example.com/1001.flac',
            playQueue: [songA, songB],
            playerState: PlayerState.PLAYING,
        });
        useAudioToolsStore.setState({
            open: false,
            activeTab: 'quality',
            switching: false,
            error: '',
            notice: '',
            request: null,
            manualSource: null,
        });
    });

    afterEach(async () => {
        if (root) {
            await act(async () => root?.unmount());
            root = null;
        }
        useLxSourceStore.setState(initialLx);
        useAudioToolsStore.setState(initialTools);
        usePlaybackStore.setState(initialPlayback);
        useOnlineProviderAccountStore.setState({ accounts: initialAccounts });
        useSourceRelaySettings.setState(initialRelay);
        useAudioSettingsStore.setState({ audioQuality: initialQuality });
    });

    it('separates music platforms from parser channels synchronously without resolving playback URLs upfront', () => {
        const summariesSpy = vi.spyOn(omni, 'getProviderSummaries').mockReturnValue([
            { providerId: 'netease', displayName: '网易云音乐', shortName: '网易云', availability: { configured: true }, requiresAccount: true, status: 'anonymous', user: null, collections: [], hydration: 'ready', freshness: 'fresh' },
            { providerId: 'qq', displayName: 'QQ音乐', shortName: 'QQ', availability: { configured: true }, requiresAccount: true, status: 'authenticated', user: { id: 'u-qq', nickname: '测试QQ用户' }, collections: [], hydration: 'ready', freshness: 'fresh' },
            { providerId: 'kugou', displayName: '酷狗音乐', shortName: '酷狗', availability: { configured: true }, requiresAccount: true, status: 'anonymous', user: null, collections: [], hydration: 'ready', freshness: 'fresh' },
            { providerId: 'bodian', displayName: '波点音乐', shortName: '波点', availability: { configured: true }, requiresAccount: false, status: 'anonymous', user: null, collections: [], hydration: 'ready', freshness: 'fresh' },
            { providerId: 'qishui', displayName: '汽水音乐', shortName: '汽水', availability: { configured: true }, requiresAccount: true, status: 'anonymous', user: null, collections: [], hydration: 'ready', freshness: 'fresh' },
            { providerId: 'fnmusic', displayName: '飞牛音乐', shortName: '飞牛', availability: { configured: true }, requiresAccount: true, status: 'anonymous', user: null, collections: [], hydration: 'ready', freshness: 'fresh' },
            { providerId: 'appleMusic', displayName: 'Apple Music', shortName: 'Apple', availability: { configured: true }, requiresAccount: true, status: 'anonymous', user: null, collections: [], hydration: 'ready', freshness: 'fresh' },
        ] as any);
        registerPlaybackResolution(songA, 'https://netease.example.com/1001.flac', {
            url: 'https://netease.example.com/1001.flac',
            fetchedAt: Date.now(),
            quality: 'lossless',
            reportedQuality: 'lossless',
        });

        const inventory = buildSourceSwitchInventory({
            song: songA,
            audioSrc: 'https://netease.example.com/1001.flac',
        });

        expect(loadAudioSourceMock).not.toHaveBeenCalled();
        expect(probeMock).not.toHaveBeenCalled();
        expect(inventory.canSwitchSources).toBe(true);
        expect(inventory.actualSourceKindLabel).toBe('音乐平台');
        expect(inventory.mode).toBe('auto');
        expect(inventory.activeChoiceKey).toBe('auto');

        const platformIds = inventory.platforms.map(item => item.id);
        expect(platformIds).toEqual(['netease', 'qq', 'kugou', 'bodian', 'qishui']);
        expect(platformIds).not.toContain('appleMusic');
        expect(platformIds).not.toContain('fnmusic');
        expect(inventory.platforms.find(item => item.id === 'qq')?.subtitle).toContain('已登录 · 测试QQ用户');
        expect(inventory.platforms.find(item => item.id === 'netease')?.active).toBe(true);

        expect(inventory.channels).toHaveLength(1);
        expect(inventory.channels[0]).toMatchObject({
            key: `script:${sampleScript.id}`,
            label: sampleScript.name,
        });
        expect(inventory.channels[0].subtitle).toContain('网易云 / QQ');

        useLxSourceStore.setState({ extensionEnabled: false });
        const disabledInventory = buildSourceSwitchInventory({
            song: songA,
            audioSrc: 'https://netease.example.com/1001.flac',
        });
        expect(disabledInventory.channels).toEqual([]);
        expect(disabledInventory.channelsHint).toContain('未开启');
        summariesSpy.mockRestore();
    });

    it('detects version and duration mismatches cleanly before seeking', () => {
        const matchSame = resolveManualSwitchResumeTime({
            requestedResumeSec: 112,
            originalSong: songA,
            playbackCandidate: { ...songA, name: '断点', durationMs: 242_000 },
            decodedDurationSec: 241,
        });
        expect(matchSame).toEqual({ resumeSec: 112, resetReason: null });

        const mismatchDuration = resolveManualSwitchResumeTime({
            requestedResumeSec: 112,
            originalSong: songA,
            decodedDurationSec: 165,
        });
        expect(mismatchDuration).toEqual({ resumeSec: 0, resetReason: 'duration-mismatch' });

        const mismatchVersion = resolveManualSwitchResumeTime({
            requestedResumeSec: 95,
            originalSong: songA,
            playbackCandidate: { ...songA, name: '断点 (Live)', durationMs: 240_000 },
            decodedDurationSec: 240,
        });
        expect(mismatchVersion).toEqual({ resumeSec: 0, resetReason: 'version-mismatch' });
    });

    it('switches to chosen platform cleanly, pins only current song, surfaces downgrade, and restores auto on next song or auto choice', async () => {
        const audioRef = ref<HTMLAudioElement | null>({ currentTime: 96, currentSrc: 'https://netease.example.com/1001.flac' } as HTMLAudioElement);
        const currentSongRef = ref<string | number | null>(getPlaybackSongKey(songA));
        const playbackGenerationRef = ref(1);
        const pendingResumeTimeRef = ref<number | null>(null);
        const shouldAutoPlayRef = ref(false);
        const onPositionApplied = vi.fn();

        loadAudioSourceMock.mockImplementation(async (song: SongResult, quality: string, _p: unknown, opts: any) => {
            if (opts?.sourceChoice?.kind === 'official' && opts.sourceChoice.id === 'qq') {
                const targetUrl = 'https://qq.example.com/1001-high.mp3';
                registerPlaybackResolution(song, targetUrl, {
                    url: targetUrl,
                    fetchedAt: Date.now(),
                    quality: 'high',
                    reportedQuality: 'high',
                    qualityFallbackReason: 'entitlement',
                    backupSource: { providerId: 'qq', mediaId: 'qq-mid-1001' },
                });
                return {
                    kind: 'ok',
                    audioSrc: targetUrl,
                    reportedQuality: 'high',
                    returnedQualityLabel: '320kbps MP3',
                    qualityFallbackReason: 'entitlement',
                    backupSource: { providerId: 'qq', mediaId: 'qq-mid-1001' },
                    playbackCandidate: { ...songA, id: 'qq-1', sourceRef: { kind: 'online', providerId: 'qq', mediaId: 'qq-mid-1001' }, durationMs: 242_000 },
                };
            }
            const autoUrl = 'https://netease.example.com/auto-lossless.flac';
            registerPlaybackResolution(song, autoUrl, {
                url: autoUrl,
                fetchedAt: Date.now(),
                quality: quality as any,
                reportedQuality: 'lossless',
            });
            return {
                kind: 'ok',
                audioSrc: autoUrl,
                reportedQuality: 'lossless',
            };
        });

        function Harness() {
            const state = usePlaybackStore();
            const controller = createOnlineRecoveryController({
                audioQuality: 'lossless',
                currentSong: state.currentSong,
                audioSrc: state.audioSrc,
                audioRef,
                currentSongRef,
                playbackGenerationRef,
                blobUrlRef: ref<string | null>(null),
                shouldAutoPlayRef,
                pendingResumeTimeRef,
                onlinePlaybackRecoveryRef: ref(new Map()),
                lastAudioRecoverySourceRef: ref<string | null>(null),
                currentOnlineAudioUrlFetchedAtRef: ref<number | null>(Date.now()),
                persistLastPlaybackCache: async () => undefined,
                playQueue: state.playQueue,
                onlineAudioUrlTtlMs: 60_000,
                onlineAudioUrlRefreshBufferMs: 5_000,
                onPositionApplied,
            });
            useAudioQualitySwitch(controller.recoverOnlinePlaybackSource);
            return null;
        }

        root = createRoot(document.createElement('div'));
        await act(async () => root!.render(h(Harness)));

        await act(async () => {
            useAudioToolsStore.getState().switchSource({ kind: 'official', id: 'qq' }, 'QQ音乐');
        });

        expect(usePlaybackStore.getState().audioSrc).toBe('https://qq.example.com/1001-high.mp3');
        expect(pendingResumeTimeRef.current).toBe(96);
        expect(shouldAutoPlayRef.current).toBe(true);
        // Song catalog identity & queue identity stay untouched.
        expect(usePlaybackStore.getState().currentSong?.sourceRef).toEqual(songA.sourceRef);
        expect(usePlaybackStore.getState().playQueue[0].sourceRef).toEqual(songA.sourceRef);
        // Global relay priority stays untouched.
        expect(useSourceRelaySettings.getState().providerOrder).toEqual(['netease', 'qq', 'kugou']);
        // Manual pin active for songA and notice surfaces quality downgrade truthfully.
        expect(useAudioToolsStore.getState().manualSource?.choice).toEqual({ kind: 'official', id: 'qq' });
        expect(useAudioToolsStore.getState().notice).toContain('QQ音乐');
        expect(useAudioToolsStore.getState().notice).toContain('未达到首选');
        expect(useAudioToolsStore.getState().notice).not.toContain('320kbps MP3');

        // Switching quality while manual pin is active preserves manual QQ source.
        await act(async () => {
            useAudioToolsStore.getState().switchQuality('standard');
        });
        expect(loadAudioSourceMock).toHaveBeenLastCalledWith(
            expect.anything(),
            'standard',
            null,
            expect.objectContaining({ sourceChoice: { kind: 'official', id: 'qq' } }),
        );

        // Selecting 自动选择 clears the pin and restores auto routing.
        await act(async () => {
            useAudioToolsStore.getState().switchSource({ kind: 'auto' }, '自动选择');
        });
        expect(useAudioToolsStore.getState().manualSource).toBeNull();
        expect(usePlaybackStore.getState().audioSrc).toBe('https://netease.example.com/auto-lossless.flac');
        expect(useAudioToolsStore.getState().notice).toContain('自动选源');

        // Re-pin then switch to next track: pin is cleared automatically for next track.
        await act(async () => {
            useAudioToolsStore.getState().switchSource({ kind: 'official', id: 'qq' }, 'QQ音乐');
        });
        expect(useAudioToolsStore.getState().manualSource?.songKey).toBe(getPlaybackSongKey(songA));
        await act(async () => {
            usePlaybackStore.getState().setCurrentSong(songB);
        });
        expect(useAudioToolsStore.getState().manualSource).toBeNull();
    });

    it('keeps original playback & queue intact on failure, resets progress on duration mismatch, and supersedes stale rapid requests', async () => {
        const audioRef = ref<HTMLAudioElement | null>({ currentTime: 88, currentSrc: 'https://netease.example.com/1001.flac' } as HTMLAudioElement);
        const currentSongRef = ref<string | number | null>(getPlaybackSongKey(songA));
        const playbackGenerationRef = ref(1);
        const pendingResumeTimeRef = ref<number | null>(null);
        const onPositionApplied = vi.fn();

        let rejectFirst!: (err: unknown) => void;
        let resolveFirst!: (val: any) => void;
        let callIdx = 0;
        loadAudioSourceMock.mockImplementation(async () => {
            callIdx += 1;
            if (callIdx === 1) {
                return { kind: 'failed', failure: { reason: 'taken-down', stage: 'refresh' } };
            }
            if (callIdx === 2) {
                return new Promise((res, rej) => {
                    resolveFirst = res;
                    rejectFirst = rej;
                });
            }
            return {
                kind: 'ok',
                audioSrc: 'https://kugou.example.com/live-cut.flac',
                playbackCandidate: { ...songA, id: 'kg-1', name: '断点 (Live)', durationMs: 300_000 },
            };
        });
        probeMock.mockImplementation(async (url?: string) => ({ duration: String(url ?? '').includes('live-cut') ? 300 : 240 }));

        function Harness() {
            const state = usePlaybackStore();
            const controller = createOnlineRecoveryController({
                audioQuality: 'lossless',
                currentSong: state.currentSong,
                audioSrc: state.audioSrc,
                audioRef,
                currentSongRef,
                playbackGenerationRef,
                blobUrlRef: ref<string | null>(null),
                shouldAutoPlayRef: ref(false),
                pendingResumeTimeRef,
                onlinePlaybackRecoveryRef: ref(new Map()),
                lastAudioRecoverySourceRef: ref<string | null>(null),
                currentOnlineAudioUrlFetchedAtRef: ref<number | null>(Date.now()),
                persistLastPlaybackCache: async () => undefined,
                playQueue: state.playQueue,
                onlineAudioUrlTtlMs: 60_000,
                onlineAudioUrlRefreshBufferMs: 5_000,
                onPositionApplied,
            });
            useAudioQualitySwitch(controller.recoverOnlinePlaybackSource);
            return null;
        }

        root = createRoot(document.createElement('div'));
        await act(async () => root!.render(h(Harness)));

        // 1. Failure preserves live audioSrc, queue, and playing state cleanly.
        await act(async () => {
            useAudioToolsStore.getState().switchSource({ kind: 'official', id: 'bodian' }, '波点音乐');
        });
        expect(usePlaybackStore.getState().audioSrc).toBe('https://netease.example.com/1001.flac');
        expect(usePlaybackStore.getState().playQueue).toHaveLength(2);
        expect(useAudioToolsStore.getState().manualSource).toBeNull();
        expect(useAudioToolsStore.getState().error).toContain('波点音乐');
        expect(useAudioToolsStore.getState().error).toContain('继续播放当前音源');

        // 2. Rapid consecutive switch: call 2 stays pending while call 3 runs and wins cleanly.
        await act(async () => {
            useAudioToolsStore.getState().switchSource({ kind: 'official', id: 'qq' }, 'QQ音乐');
        });
        await act(async () => {
            useAudioToolsStore.getState().switchSource({ kind: 'official', id: 'kugou' }, '酷狗音乐');
        });
        // Settle stale call 2 afterwards — must be ignored cleanly.
        await act(async () => {
            resolveFirst({ kind: 'ok', audioSrc: 'https://stale.example.com/old.flac' });
        });
        expect(rejectFirst).toBeDefined();
        expect(usePlaybackStore.getState().audioSrc).toBe('https://kugou.example.com/live-cut.flac');
        // Version/duration diverged -> reset position to 0 instead of seeking blindly to 88s.
        expect(pendingResumeTimeRef.current).toBe(0);
        expect(onPositionApplied).toHaveBeenCalledWith(0);
        expect(useAudioToolsStore.getState().notice).toContain('从头开始播放');
        expect(useAudioToolsStore.getState().switching).toBe(false);
    });

    it('falls back to auto routing with an honest notification if a pinned source fails mid-playback', async () => {
        useAudioToolsStore.getState().setManualSource(songA, { kind: 'official', id: 'qq' }, 'QQ音乐');
        const setStatusMsg = vi.fn();
        const recover = vi.fn<(_: OnlineRecoveryOptions) => Promise<OnlineRecoveryResult>>()
            .mockResolvedValueOnce({ status: 'failed', failure: { reason: 'network', stage: 'refresh', providerId: 'qq' } })
            .mockResolvedValueOnce({
                status: 'recovered',
                backupSource: { providerId: 'kugou', mediaId: 'kg-99' },
            });

        await handleOnlineMediaFailure({
            audioElement: { error: { code: 2 }, currentTime: 42 } as unknown as HTMLAudioElement,
            failedSrc: 'https://qq.example.com/broken.flac',
            song: songA,
            playbackGeneration: 1,
            autoplay: true,
            recoverOnlinePlaybackSource: recover,
            skipAfterPlaybackFailure: vi.fn(),
            setStatusMsg,
        });

        expect(recover).toHaveBeenCalledTimes(2);
        expect(recover.mock.calls[1][0]).toMatchObject({ bypassManualOverride: true, force: true });
        expect(useAudioToolsStore.getState().manualSource).toBeNull();
        expect(setStatusMsg).toHaveBeenCalledWith(expect.objectContaining({
            type: 'info',
            text: expect.stringContaining('已自动回退'),
        }));
        expect(useAudioToolsStore.getState().notice).toContain('QQ音乐');
    });
});
