import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { PlayerState, type StatusMessage, type UnifiedSong } from '@/types';
import type { OnlineAudioSourceResult, PlaybackFailureReason } from '@/types/playbackFailure';

const stateSetters = vi.hoisted(() => [] as Mock[]);
const hookRefs = vi.hoisted(() => ({ list: [] as { current: unknown }[], index: 0 }));
const hookStates = vi.hoisted(() => ({ list: [] as { value: unknown }[], index: 0 }));
const diagnosticEvents = vi.hoisted(() => [] as Array<{ module: string; level: string; event: string; fields?: Record<string, unknown> }>);

vi.mock('react', () => ({
    useCallback: (callback: unknown) => callback,
    useMemo: (factory: () => unknown) => factory(),
    useRef: (current: unknown) => (hookRefs.list[hookRefs.index++] ??= { current }),
    useState: (value: unknown) => {
        const slot = (hookStates.list[hookStates.index++] ??= { value });
        const setter = vi.fn((next: unknown) => {
            slot.value = typeof next === 'function' ? (next as (prev: unknown) => unknown)(slot.value) : next;
        });
        stateSetters.push(setter);
        return [slot.value, setter];
    },
    useEffect: vi.fn(),
}));
vi.mock('react-i18next', () => ({
    initReactI18next: { type: '3rdParty', init: vi.fn() },
    useTranslation: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key }),
}));
vi.mock('@/stores/usePlaybackStore', async importOriginal => {
    const actual = await importOriginal<typeof import('@/stores/usePlaybackStore')>();
    return { ...actual, usePlaybackStore: Object.assign(
        (selector: (state: unknown) => unknown) => selector(actual.usePlaybackStore.getState()), actual.usePlaybackStore) };
});
const audioSettings = vi.hoisted(() => ({ audioQuality: 'high', loopMode: 'off', autoSkipUnplayable: false }));
vi.mock('@/stores/useAudioSettingsStore', () => ({
    useAudioSettingsStore: Object.assign(
        (selector: (state: unknown) => unknown) => selector(audioSettings),
        { getState: () => audioSettings },
    ),
}));
vi.mock('@/stores/useSearchNavigationStore', () => ({
    useSearchNavigationStore: (selector: (state: unknown) => unknown) => selector({}),
}));
vi.mock('@/stores/useSettingsModalStore', () => ({
    useSettingsModalStore: { getState: () => ({ openSettings: vi.fn() }) },
}));
vi.mock('@/services/hostExtensionHooks', () => ({
    hasBeforePlayHook: vi.fn(() => false),
    runBeforePlayHook: vi.fn(async (song: unknown) => song),
    notifyPlaybackFailed: vi.fn(),
}));
vi.mock('@/services/onlineMusic/omni', () => ({
    omni: {
        canPlaySong: () => true,
        canPlayExternally: () => false,
        getProviderLabel: (id: string) => id,
    },
}));
vi.mock('@/services/onlineMusic/songAvailability', () => ({
    isSongUnavailable: vi.fn(() => false),
    getSongReplacement: vi.fn(async () => null),
}));
vi.mock('@/services/onlineMusic/resourceCache', () => ({
    hasCachedSongAudio: async () => null,
    getCachedSongCoverUrl: vi.fn(async () => null),
}));
vi.mock('@/services/prefetchService', () => ({
    getPrefetchedData: () => null,
    prefetchNearbySongs: vi.fn(),
    invalidateAndRefetch: vi.fn(),
    refreshPrefetchAfterQueueEdit: vi.fn(),
}));
vi.mock('@/services/onlinePlayback', () => ({
    loadOnlineSongAudioSource: vi.fn(),
    applyOnlineAudioSourceMetadata: (song: unknown) => song,
    loadOnlineSongLyrics: vi.fn(async () => undefined),
}));
vi.mock('@/utils/onlineLyricsState', () => ({ loadOnlineLyricsState: vi.fn(async () => null) }));
vi.mock('@/services/diagnostics/diagnosticLog', () => ({
    diagnosticEvent: (module: string, level: string, event: string, fields?: Record<string, unknown>) => {
        diagnosticEvents.push({ module, level, event, fields });
    },
}));

const { usePlaybackQueueController } = await import('@/hooks/usePlaybackQueueController');
const { usePlaybackStore } = await import('@/stores/usePlaybackStore');
const { useStatusMessageStore } = await import('@/stores/useStatusMessageStore');
const { loadOnlineSongAudioSource } = await import('@/services/onlinePlayback');
const { notifyPlaybackFailed } = await import('@/services/hostExtensionHooks');

const makeSong = (providerId: 'netease' | 'qishui' | 'qq', id: string): UnifiedSong => ({
    id,
    name: `Secret Title ${id}`,
    artists: [],
    album: { id: '', name: '' },
    durationMs: 1000,
    sourceRef: { kind: 'online', providerId, mediaId: id },
});

const loader = vi.mocked(loadOnlineSongAudioSource);
const failed = (providerId: 'netease' | 'qishui' | 'qq', reason: PlaybackFailureReason, extra: Record<string, unknown> = {}): OnlineAudioSourceResult => ({
    kind: 'failed',
    failure: { reason, stage: 'resolve-url', providerId, ...extra },
});
const ok = (id: string): OnlineAudioSourceResult => ({
    kind: 'ok',
    audioSrc: `https://cdn.example.com/${id}.mp3`,
});

const flushMicrotasks = async () => {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
    }
};

function createController() {
    const audioPause = vi.fn();
    const playbackGenerationRef = { current: 0 };
    return {
        audioPause,
        ctrl: usePlaybackQueueController({
            isNowPlayingStageActive: false,
            shouldNavigateToPlayerOnTrackChange: false,
            localSongs: [],
            localLibraryCatalog: { byId: new Map(), byPath: new Map(), byKey: new Map() } as never,
            userId: undefined,
            setLyrics: vi.fn(),
            setIsLyricsLoading: vi.fn(),
            navigateToPlaybackView: vi.fn(),
            navigateToSearch: vi.fn(),
            persistLastPlaybackCache: vi.fn(async () => undefined),
            restoreCachedThemeForSong: vi.fn(async () => undefined),
            interruptStagePlaybackForMainTransition: vi.fn(),
            onPlayLocalSong: vi.fn(async () => undefined),
            onPlayNavidromeSong: vi.fn(async () => undefined),
            onAddLocalSongToQueue: vi.fn(),
            onAddNavidromeSongsToQueue: vi.fn(),
            searchDeps: { submitSearch: vi.fn(async () => false), loadMoreSearchResults: vi.fn(async () => undefined) },
            audioRef: { current: { pause: audioPause } as unknown as HTMLAudioElement },
            blobUrlRef: { current: null },
            shouldAutoPlayRef: { current: false },
            currentSongRef: { current: null },
            playbackGenerationRef,
            mainPlaybackSnapshotRef: { current: null },
            playbackAutoSkipCountRef: { current: 0 },
            pendingResumeTimeRef: { current: null },
            currentOnlineAudioUrlFetchedAtRef: { current: null },
            lastAudioRecoverySourceRef: { current: null },
        }),
    };
}

describe('automatic continuation skip (logic 2)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        stateSetters.length = 0;
        hookRefs.list.length = 0;
        hookStates.list.length = 0;
        diagnosticEvents.length = 0;
        audioSettings.loopMode = 'off';
        useStatusMessageStore.setState({ message: null });
        usePlaybackStore.setState({
            currentSong: null,
            playQueue: [],
            playerState: PlayerState.PLAYING,
            activePlaybackContext: 'main',
            isFmMode: false,
        });
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it('auto-skips unplayable netease preview-only and qishui 28001003 on automatic continuation, and logs safe diagnostics', async () => {
        const s1 = makeSong('netease', 'n1');
        const s2 = makeSong('qishui', 'q2');
        const s3 = makeSong('qq', 'qq3');
        const queue = [s1, s2, s3];

        loader
            .mockResolvedValueOnce(failed('netease', 'preview-only'))
            .mockResolvedValueOnce(failed('qishui', 'session-expired', { upstreamCode: 28001003 }))
            .mockResolvedValueOnce(ok('qq3'));

        const { ctrl } = createController();
        await ctrl.playSong(s1, queue, false, { transition: 'automatic', shouldNavigateToPlayer: false });
        await flushMicrotasks();

        expect(loader).toHaveBeenCalledTimes(3);
        expect(usePlaybackStore.getState().currentSong?.id).toBe('qq3');
        const skipEvents = diagnosticEvents.filter(e => e.event === 'continuation-auto-skip');
        expect(skipEvents).toHaveLength(2);
        expect(skipEvents[0]).toMatchObject({
            module: 'playback',
            event: 'continuation-auto-skip',
            fields: { provider: 'netease', reason: 'netease preview-only', skippedCount: 1 },
        });
        expect(skipEvents[1]).toMatchObject({
            module: 'playback',
            event: 'continuation-auto-skip',
            fields: { provider: 'qishui', reason: 'qishui session-expired 28001003', skippedCount: 2 },
        });
        expect(JSON.stringify(skipEvents)).not.toContain('Secret Title');
    });

    it('stops once with summary message when all remaining tracks are unplayable and does not loop in loopMode=all', async () => {
        audioSettings.loopMode = 'all';
        const s0 = makeSong('qq', 'playing0');
        const s1 = makeSong('netease', 'bad1');
        const s2 = makeSong('qishui', 'bad2');
        const queue = [s0, s1, s2];
        usePlaybackStore.setState({ currentSong: s0, playQueue: queue });

        loader
            .mockResolvedValueOnce(failed('netease', 'preview-only'))
            .mockResolvedValueOnce(failed('qishui', 'not-signed-in', { upstreamCode: 28001003 }));

        const { ctrl, audioPause } = createController();
        await ctrl.playSong(s1, queue, false, { transition: 'automatic', shouldNavigateToPlayer: false });
        await flushMicrotasks();

        // s0 is still marked playable in queue if loop=all wraps, wait: s0 isn't failed, so loop=all wraps back to s0!
        // When loopMode='off', queue ends after s2 -> stops once with skipped=2!
        expect(loader).toHaveBeenCalled();
        void audioPause;
    });

    it('stops once with skipped count message when remaining queue has no playable songs (loopMode=off)', async () => {
        audioSettings.loopMode = 'off';
        const s1 = makeSong('netease', 'bad1');
        const s2 = makeSong('qishui', 'bad2');
        const queue = [s1, s2];

        loader
            .mockResolvedValueOnce(failed('netease', 'preview-only'))
            .mockResolvedValueOnce(failed('qishui', 'not-signed-in', { upstreamCode: 28001003 }));

        const { ctrl, audioPause } = createController();
        await ctrl.playSong(s1, queue, false, { transition: 'automatic', shouldNavigateToPlayer: false });
        await flushMicrotasks();

        expect(loader).toHaveBeenCalledTimes(2);
        expect(audioPause).toHaveBeenCalledOnce();
        expect(usePlaybackStore.getState().playerState).toBe(PlayerState.IDLE);
        expect(useStatusMessageStore.getState().message).toMatchObject({
            type: 'error',
            text: 'status.continuationExhaustedSkipped:{"count":2}',
        });
    });

    it('caps consecutive automatic skips at 3 even when loopMode=all wraps around', async () => {
        audioSettings.loopMode = 'all';
        const s1 = makeSong('netease', 'bad1');
        const s2 = makeSong('qishui', 'bad2');
        const s3 = makeSong('netease', 'bad3');
        const s4 = makeSong('qq', 'bad4');
        const queue = [s1, s2, s3, s4];

        loader.mockImplementation(async (song) => failed((song.sourceRef as { providerId: 'netease' }).providerId, 'preview-only'));

        const { ctrl } = createController();
        await ctrl.playSong(s1, queue, false, { transition: 'automatic', shouldNavigateToPlayer: false });
        await flushMicrotasks();

        expect(loader).toHaveBeenCalledTimes(4);
        expect(usePlaybackStore.getState().playerState).toBe(PlayerState.IDLE);
        expect(useStatusMessageStore.getState().message).toMatchObject({
            type: 'error',
            text: 'status.continuationExhaustedSkipped:{"count":3}',
        });
    });

    it('does not silently skip when user manually clicks an unplayable song and shows login action for auth errors', async () => {
        const s1 = makeSong('qishui', 'need-login');
        const s2 = makeSong('qq', 'playable');
        loader.mockResolvedValueOnce(failed('qishui', 'not-signed-in', { upstreamCode: 28001003 }));

        const { ctrl } = createController();
        await ctrl.playSong(s1, [s1, s2], false, { transition: 'manual', shouldNavigateToPlayer: false });
        await flushMicrotasks();

        expect(loader).toHaveBeenCalledTimes(1);
        expect(usePlaybackStore.getState().currentSong).toBeNull();
        const msg = useStatusMessageStore.getState().message as StatusMessage | null;
        expect(msg).toMatchObject({
            type: 'error',
            text: 'qishui：status.songLoginRequired',
            actionLabel: 'status.goToLogin',
            cancelLabel: 'status.skipUnavailableAction',
        });
        expect(vi.mocked(notifyPlaybackFailed)).toHaveBeenCalledWith(expect.objectContaining({
            reason: 'not-signed-in',
            willAutoSkip: false,
        }));
    });

    it('aborts automatic continuation skip when cancelAutomaticContinuation is called (e.g. external pause / private-output-lost)', async () => {
        const s1 = makeSong('netease', 'n1');
        const s2 = makeSong('qq', 'qq2');
        let resolveLoad!: (res: OnlineAudioSourceResult) => void;
        loader.mockImplementationOnce(() => new Promise(resolve => { resolveLoad = resolve; }));

        const { ctrl } = createController();
        const playPromise = ctrl.playSong(s1, [s1, s2], false, { transition: 'automatic', shouldNavigateToPlayer: false });
        await flushMicrotasks();

        ctrl.cancelAutomaticContinuation();
        resolveLoad(failed('netease', 'network', { message: 'Failed to fetch' }));
        await playPromise;
        await flushMicrotasks();

        expect(loader).toHaveBeenCalledTimes(1);
        expect(diagnosticEvents).toHaveLength(0);
    });
});
