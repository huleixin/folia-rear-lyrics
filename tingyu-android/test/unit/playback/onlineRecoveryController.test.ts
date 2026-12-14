import { useLxSourceStore } from '@/stores/useLxSourceStore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const probeMock = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/services/probeAudioSource', () => ({ probeAudioSource: probeMock }));
const loadAudioSourceMock = vi.hoisted(() => vi.fn());
const setAudioSrcMock = vi.hoisted(() => vi.fn());
const setPlayQueueMock = vi.hoisted(() => vi.fn());
const playbackState = vi.hoisted(() => ({ playQueue: [] as unknown[] }));

vi.mock('@/services/onlinePlayback', () => ({
    loadOnlineSongAudioSource: loadAudioSourceMock,
    applyOnlineAudioSourceMetadata: (song: unknown, replayGain?: unknown) => (replayGain ? { ...(song as object), replayGain } : song),
}));
vi.mock('@/stores/usePlaybackStore', () => ({
    usePlaybackStore: { getState: () => playbackState, subscribe: vi.fn(() => () => undefined) },
    setAudioSrc: setAudioSrcMock,
    setCurrentSong: vi.fn(),
    setPlayQueue: setPlayQueueMock,
}));

import {
    createOnlineRecoveryController,
    getOnlineRecoveryKey,
} from '@/components/app/playback/createOnlineRecoveryController';
import { getPlaybackSongKey } from '@/utils/appPlaybackGuards';
import type { SongResult } from '@/types';
import type { OnlineRecoveryResult } from '@/types/playbackFailure';

// test/unit/playback/onlineRecoveryController.test.ts

const song: SongResult = {
    id: 'qq-song',
    name: 'Song',
    artists: [],
    album: { id: 'album', name: 'Album' },
    durationMs: 1000,
    qqMid: '004Th6td4LaoZs',
    sourceRef: { kind: 'online', providerId: 'qq', mediaId: '004Th6td4LaoZs' },
};

const otherSong: SongResult = {
    id: 'qq-other',
    name: 'Other',
    artists: [],
    album: { id: 'album', name: 'Album' },
    durationMs: 1000,
    qqMid: '000OtherSongMid',
    sourceRef: { kind: 'online', providerId: 'qq', mediaId: '000OtherSongMid' },
};

const ref = <T,>(value: T) => ({ current: value });

// QQ mints a fresh vkey/guid per request, so consecutive refreshes of one file differ only in query.
const streamUrl = (vkey: string) =>
    `http://isure.stream.qqmusic.qq.com/M800004Th6td4LaoZs004Th6td4LaoZs.mp3?guid=${vkey}&vkey=${vkey}&uin=1&fromtag=8`;

const createController = (audioSrc: string, {
    currentSong = song,
    currentSongRef = ref<string | number | null>(getPlaybackSongKey(currentSong)),
    playbackGenerationRef = ref(0),
    recoveryRef = ref(new Map<string, Promise<OnlineRecoveryResult>>()),
    blobUrlRef = ref<string | null>(null),
}: {
    currentSong?: SongResult;
    currentSongRef?: { current: string | number | null };
    playbackGenerationRef?: { current: number };
    recoveryRef?: { current: Map<string, Promise<OnlineRecoveryResult>> };
    blobUrlRef?: { current: string | null };
} = {}) => {
    const lastAudioRecoverySourceRef = ref<string | null>(null);
    const audioRef = ref<HTMLAudioElement | null>({ currentTime: 0, currentSrc: audioSrc } as HTMLAudioElement);
    const shouldAutoPlayRef = ref(false);
    const pendingResumeTimeRef = ref<number | null>(null);
    const persistLastPlaybackCache = vi.fn(async () => undefined);

    const controller = createOnlineRecoveryController({
        audioQuality: 'high',
        currentSong,
        audioSrc,
        audioRef,
        currentSongRef,
        playbackGenerationRef,
        blobUrlRef,
        shouldAutoPlayRef,
        pendingResumeTimeRef,
        onlinePlaybackRecoveryRef: recoveryRef,
        lastAudioRecoverySourceRef,
        currentOnlineAudioUrlFetchedAtRef: ref<number | null>(null),
        persistLastPlaybackCache,
        playQueue: [currentSong],
        onlineAudioUrlTtlMs: 60_000,
        onlineAudioUrlRefreshBufferMs: 5_000,
    });

    return {
        controller, lastAudioRecoverySourceRef, shouldAutoPlayRef, currentSongRef, playbackGenerationRef, recoveryRef,
        blobUrlRef, pendingResumeTimeRef, persistLastPlaybackCache,
    };
};

type LoaderResult = { kind: 'ok'; audioSrc: string; blobUrl?: string; replayGain?: unknown } | { kind: 'failed'; failure: unknown };
const pendingLoad = () => {
    let finish!: (result: LoaderResult) => void;
    const promise = new Promise<LoaderResult>(resolve => { finish = resolve; });
    return { promise, finish };
};

describe('online playback recovery bounds', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        loadAudioSourceMock.mockReset();
        probeMock.mockReset().mockResolvedValue(undefined);
    });

    it('keeps the running source and position when the exact tier fails', async () => {
        const { controller, pendingResumeTimeRef, shouldAutoPlayRef } = createController(streamUrl('old'));
        loadAudioSourceMock.mockResolvedValue({ kind: 'failed', failure: { reason: 'unknown', qualityFallbackReason: 'different-tier' } });
        await expect(controller.recoverOnlinePlaybackSource({
            autoplay: true, force: true, qualityOverride: 'dolby', sameProvider: true, exactQuality: true, bypassMediaCache: true,
        })).resolves.toMatchObject({ status: 'failed', failure: { qualityFallbackReason: 'different-tier' } });
        expect(loadAudioSourceMock).toHaveBeenCalledWith(song, 'dolby', null, expect.objectContaining({ exactQuality: true, bypassMediaCache: true }));
        expect(setAudioSrcMock).not.toHaveBeenCalled();
        expect(shouldAutoPlayRef.current).toBe(false);
        expect(pendingResumeTimeRef.current).toBeNull();
    });

    it('keys retries on the media path so a re-minted stream token cannot restart the loop', () => {
        expect(getOnlineRecoveryKey(streamUrl('one'))).toBe(getOnlineRecoveryKey(streamUrl('two')));
        expect(getOnlineRecoveryKey(streamUrl('one')))
            .toBe('http://isure.stream.qqmusic.qq.com/M800004Th6td4LaoZs004Th6td4LaoZs.mp3');
        expect(getOnlineRecoveryKey('blob:folia/abc')).toBe('blob:folia/abc');
        expect(getOnlineRecoveryKey(null)).toBeNull();
    });

    it('refuses a second recovery for the same media file after the refreshed URL also fails', async () => {
        const firstUrl = streamUrl('one');
        const { controller } = createController(firstUrl);
        loadAudioSourceMock.mockResolvedValue({ kind: 'ok', audioSrc: streamUrl('two') });

        await expect(controller.recoverOnlinePlaybackSource({ failedSrc: firstUrl, autoplay: true }))
            .resolves.toMatchObject({ status: 'recovered' });
        // The refreshed URL fails too. Before this guard the differing vkey made it look brand new,
        // so the error -> refresh -> error cycle never reached skipAfterPlaybackFailure().
        await expect(controller.recoverOnlinePlaybackSource({ failedSrc: streamUrl('two'), autoplay: true }))
            .resolves.toEqual({ status: 'not-attempted' });
        expect(loadAudioSourceMock).toHaveBeenCalledTimes(1);
    });

    it('lets a forced (manual) retry bypass the per-file guard', async () => {
        const firstUrl = streamUrl('one');
        const { controller } = createController(firstUrl);
        loadAudioSourceMock.mockResolvedValue({ kind: 'ok', audioSrc: streamUrl('two') });

        await controller.recoverOnlinePlaybackSource({ failedSrc: firstUrl, autoplay: true });
        await expect(controller.recoverOnlinePlaybackSource({ failedSrc: streamUrl('two'), autoplay: true, force: true }))
            .resolves.toMatchObject({ status: 'recovered' });
        expect(loadAudioSourceMock).toHaveBeenCalledTimes(2);
    });

    it('allows a refresh again once the source actually played', async () => {
        const firstUrl = streamUrl('one');
        const { controller, lastAudioRecoverySourceRef } = createController(firstUrl);
        loadAudioSourceMock.mockResolvedValue({ kind: 'ok', audioSrc: streamUrl('two') });

        await controller.recoverOnlinePlaybackSource({ failedSrc: firstUrl, autoplay: true });
        // Stands in for the audio element's `playing` event clearing the guard.
        lastAudioRecoverySourceRef.current = null;

        await expect(controller.recoverOnlinePlaybackSource({ failedSrc: streamUrl('two'), autoplay: true }))
            .resolves.toMatchObject({ status: 'recovered' });
        expect(loadAudioSourceMock).toHaveBeenCalledTimes(2);
    });

    it('commits a refreshed source without autoplay after pause during its fetch', async () => {
        const { controller, shouldAutoPlayRef } = createController(streamUrl('one'));
        const load = pendingLoad();
        loadAudioSourceMock.mockImplementation(() => load.promise);
        let wantsPlayback = true;
        const recovery = controller.recoverOnlinePlaybackSource({
            autoplay: true, shouldAutoplay: () => wantsPlayback,
        });
        wantsPlayback = false;
        load.finish({ kind: 'ok', audioSrc: streamUrl('two') });
        await expect(recovery).resolves.toMatchObject({ status: 'recovered' });
        expect(setAudioSrcMock).toHaveBeenCalledWith(streamUrl('two'));
        expect(shouldAutoPlayRef.current).toBe(false);
    });

    it('honors a later resume before the pending refresh commits', async () => {
        const { controller, shouldAutoPlayRef } = createController(streamUrl('one'));
        const load = pendingLoad();
        loadAudioSourceMock.mockImplementation(() => load.promise);
        let wantsPlayback = true;
        const recovery = controller.recoverOnlinePlaybackSource({
            autoplay: true, shouldAutoplay: () => wantsPlayback,
        });
        wantsPlayback = false;
        wantsPlayback = true;
        load.finish({ kind: 'ok', audioSrc: streamUrl('two') });
        await expect(recovery).resolves.toMatchObject({ status: 'recovered' });
        expect(setAudioSrcMock).toHaveBeenCalledWith(streamUrl('two'));
        expect(shouldAutoPlayRef.current).toBe(true);
    });
});

describe('online playback recovery results', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        loadAudioSourceMock.mockReset();
        probeMock.mockReset().mockResolvedValue(undefined);
    });

    it('asks the loader for a refresh and passes bypassMediaCache through', async () => {
        const { controller } = createController('blob:folia/cached');
        loadAudioSourceMock.mockResolvedValue({ kind: 'ok', audioSrc: streamUrl('two') });

        await controller.recoverOnlinePlaybackSource({ failedSrc: 'blob:folia/cached', autoplay: true, bypassMediaCache: true });
        expect(loadAudioSourceMock).toHaveBeenCalledWith(song, 'high', null, {
            stage: 'refresh', bypassMediaCache: true, isCurrent: expect.any(Function), excludedUrls: new Set(['blob:folia/cached']),
        });
    });

    it('reports a loader failure with its reason and the refresh stage, touching neither queue nor cache', async () => {
        const { controller, persistLastPlaybackCache } = createController(streamUrl('one'));
        loadAudioSourceMock.mockResolvedValue({
            kind: 'failed',
            failure: { reason: 'session-expired', stage: 'resolve-url', providerId: 'qq' },
        });

        const result = await controller.recoverOnlinePlaybackSource({ failedSrc: streamUrl('one'), autoplay: true });
        expect(result).toEqual({
            status: 'failed',
            failure: { reason: 'session-expired', stage: 'refresh', providerId: 'qq' },
        });
        expect(setAudioSrcMock).not.toHaveBeenCalled();
        expect(setPlayQueueMock).not.toHaveBeenCalled();
        expect(persistLastPlaybackCache).not.toHaveBeenCalled();
    });

    it('classifies a thrown loader error instead of reporting a bare failure', async () => {
        const { controller } = createController(streamUrl('one'));
        loadAudioSourceMock.mockRejectedValue(new TypeError('Failed to fetch'));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        const result = await controller.recoverOnlinePlaybackSource({ failedSrc: streamUrl('one'), autoplay: true });
        expect(result).toMatchObject({ status: 'failed', failure: { reason: 'network', stage: 'refresh', providerId: 'qq' } });
        expect(setPlayQueueMock).not.toHaveBeenCalled();
    });

    it('reports stale when the song changes while the refresh is in flight', async () => {
        const { controller, currentSongRef } = createController(streamUrl('one'));
        const load = pendingLoad();
        loadAudioSourceMock.mockImplementation(() => load.promise);

        const recovery = controller.recoverOnlinePlaybackSource({ failedSrc: streamUrl('one'), autoplay: true });
        currentSongRef.current = getPlaybackSongKey(otherSong);
        load.finish({ kind: 'ok', audioSrc: streamUrl('two') });

        await expect(recovery).resolves.toEqual({ status: 'stale' });
        expect(setAudioSrcMock).not.toHaveBeenCalled();
    });

    // 同一首歌重新点播落地：key 不变、代次变了。旧刷新的结果不能暂停新播放，也不能把它的音源和进度换回出错时的样子。
    it.each([
        ['fails', { kind: 'failed', failure: { reason: 'network', stage: 'resolve-url', providerId: 'qq' } }],
        ['succeeds', { kind: 'ok', audioSrc: 'blob:folia/old-refresh', blobUrl: 'blob:folia/old-refresh' }],
    ] as const)('reports stale when the same song is played again while its refresh %s', async (_outcome, loaded) => {
        const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        const { controller, playbackGenerationRef, blobUrlRef, pendingResumeTimeRef } = createController(streamUrl('one'), {
            blobUrlRef: ref<string | null>('blob:folia/replay'),
        });
        const load = pendingLoad();
        loadAudioSourceMock.mockImplementation(() => load.promise);

        const recovery = controller.recoverOnlinePlaybackSource({ failedSrc: streamUrl('one'), resumeAt: 95, autoplay: true });
        playbackGenerationRef.current += 1; // playSong landed the same song again
        load.finish(loaded);

        await expect(recovery).resolves.toEqual({ status: 'stale' });
        expect(setAudioSrcMock).not.toHaveBeenCalled();
        expect(pendingResumeTimeRef.current).toBeNull();
        expect(blobUrlRef.current).toBe('blob:folia/replay');
        expect(revoke).not.toHaveBeenCalledWith('blob:folia/replay');
        if (loaded.kind === 'ok') expect(revoke).toHaveBeenCalledWith('blob:folia/old-refresh');
        revoke.mockRestore();
    });

    it('starts a replay its own refresh instead of joining the one left from the earlier playback', async () => {
        const { controller, playbackGenerationRef, recoveryRef } = createController(streamUrl('one'));
        const oldLoad = pendingLoad();
        const newLoad = pendingLoad();
        loadAudioSourceMock.mockImplementationOnce(() => oldLoad.promise).mockImplementationOnce(() => newLoad.promise);

        const oldRecovery = controller.recoverOnlinePlaybackSource({ autoplay: true, force: true });
        playbackGenerationRef.current += 1;
        const newRecovery = controller.recoverOnlinePlaybackSource({ autoplay: true, force: true });
        expect(loadAudioSourceMock).toHaveBeenCalledTimes(2);

        // The old task settles first; its cleanup must leave the replay's in-flight entry alone.
        oldLoad.finish({ kind: 'failed', failure: { reason: 'network', stage: 'resolve-url' } });
        await expect(oldRecovery).resolves.toEqual({ status: 'stale' });
        expect(recoveryRef.current.size).toBe(1);
        const joined = controller.recoverOnlinePlaybackSource({ autoplay: true, force: true });
        expect(loadAudioSourceMock).toHaveBeenCalledTimes(2);

        newLoad.finish({ kind: 'ok', audioSrc: streamUrl('two') });
        await expect(newRecovery).resolves.toMatchObject({ status: 'recovered' });
        await expect(joined).resolves.toMatchObject({ status: 'recovered' });
        expect(setAudioSrcMock).toHaveBeenCalledWith(streamUrl('two'));
        expect(recoveryRef.current.size).toBe(0);
    });

    it('gives a second song its own recovery while the first one is still in flight', async () => {
        const recoveryRef = ref(new Map<string, Promise<OnlineRecoveryResult>>());
        const currentSongRef = ref<string | number | null>(getPlaybackSongKey(song));
        const first = createController(streamUrl('one'), { recoveryRef, currentSongRef });
        const firstLoad = pendingLoad();
        loadAudioSourceMock.mockImplementationOnce(() => firstLoad.promise);
        const firstRecovery = first.controller.recoverOnlinePlaybackSource({ failedSrc: streamUrl('one'), autoplay: true });

        // The listener moves on; App rebuilds the controller for the new song over the same refs.
        currentSongRef.current = getPlaybackSongKey(otherSong);
        const second = createController('https://cdn.example/other.mp3', { currentSong: otherSong, recoveryRef, currentSongRef });
        loadAudioSourceMock.mockResolvedValueOnce({ kind: 'ok', audioSrc: 'https://cdn.example/other-fresh.mp3' });
        const secondRecovery = second.controller.recoverOnlinePlaybackSource({ failedSrc: 'https://cdn.example/other.mp3', autoplay: true });

        await expect(secondRecovery).resolves.toMatchObject({ status: 'recovered' });
        firstLoad.finish({ kind: 'ok', audioSrc: streamUrl('two') });
        await expect(firstRecovery).resolves.toEqual({ status: 'stale' });

        expect(loadAudioSourceMock).toHaveBeenCalledTimes(2);
        expect(setAudioSrcMock).toHaveBeenCalledTimes(1);
        expect(setAudioSrcMock).toHaveBeenCalledWith('https://cdn.example/other-fresh.mp3');
        expect(recoveryRef.current.size).toBe(0);
    });

    it('shares one in-flight recovery between callers for the same song', async () => {
        const { controller } = createController(streamUrl('one'));
        const load = pendingLoad();
        loadAudioSourceMock.mockImplementation(() => load.promise);

        const first = controller.recoverOnlinePlaybackSource({ autoplay: true, force: true });
        const second = controller.recoverOnlinePlaybackSource({ autoplay: true, force: true });
        load.finish({ kind: 'ok', audioSrc: streamUrl('two') });

        await expect(first).resolves.toMatchObject({ status: 'recovered' });
        await expect(second).resolves.toMatchObject({ status: 'recovered' });
        expect(loadAudioSourceMock).toHaveBeenCalledTimes(1);
    });

    it('commits a refreshed ReplayGain into the queue as it is now, not as it was at creation', async () => {
        const { controller, persistLastPlaybackCache } = createController(streamUrl('one'));
        // The queue was edited after the controller was built (it captured [song]).
        const editedQueue = [otherSong, song];
        playbackState.playQueue = editedQueue;
        const replayGain = { trackGain: -6 };
        loadAudioSourceMock.mockResolvedValue({ kind: 'ok', audioSrc: streamUrl('two'), replayGain });

        await expect(controller.recoverOnlinePlaybackSource({ failedSrc: streamUrl('one'), autoplay: true, force: true }))
            .resolves.toMatchObject({ status: 'recovered' });
        const expectedQueue = [otherSong, { ...song, replayGain }];
        expect(setPlayQueueMock).toHaveBeenCalledWith(expectedQueue);
        expect(persistLastPlaybackCache).toHaveBeenCalledWith({ ...song, replayGain }, expectedQueue);
    });

    it('does not attempt a recovery for a non-online song', async () => {
        const localSong = { ...song, id: 'local-1', sourceRef: undefined, isLocal: true, localRef: { songId: 'local-1' } } as unknown as SongResult;
        const { controller } = createController('blob:folia/local', { currentSong: localSong });

        await expect(controller.recoverOnlinePlaybackSource({ autoplay: true })).resolves.toEqual({ status: 'not-attempted' });
        expect(loadAudioSourceMock).not.toHaveBeenCalled();
    });
    it('prepares requested quality and only then preserves live progress in the commit', async () => {
        const { controller, pendingResumeTimeRef } = createController(streamUrl('old'));
        loadAudioSourceMock.mockResolvedValue({ kind:'ok', audioSrc:streamUrl('quality') });
        const result = await controller.recoverOnlinePlaybackSource({ autoplay:false, force:true, bypassMediaCache:true, qualityOverride:'lossless' });
        expect(result.status).toBe('recovered');
        expect(loadAudioSourceMock).toHaveBeenCalledWith(song,'lossless',null,expect.objectContaining({bypassMediaCache:true}));
        expect(probeMock).toHaveBeenCalled();
        expect(pendingResumeTimeRef.current).toBe(0);
        expect(setAudioSrcMock).toHaveBeenCalledWith(streamUrl('quality'));
    });
    it('keeps the old source when requested quality cannot decode', async () => {
        const { controller } = createController(streamUrl('old'));
        loadAudioSourceMock.mockResolvedValue({ kind:'ok', audioSrc:streamUrl('bad') });
        probeMock.mockRejectedValue(new Error('decode failure'));
        const result = await controller.recoverOnlinePlaybackSource({ autoplay:true, force:true, qualityOverride:'hires' });
        expect(result.status).toBe('failed');
        expect(setAudioSrcMock).not.toHaveBeenCalled();
    });
    it('cannot commit a quality request after the song changes during preparation', async () => {
        const { controller, playbackGenerationRef } = createController(streamUrl('old'));
        loadAudioSourceMock.mockResolvedValue({kind:'ok',audioSrc:streamUrl('new')});
        probeMock.mockImplementation(async () => { playbackGenerationRef.current++; });
        expect((await controller.recoverOnlinePlaybackSource({autoplay:true,force:true,qualityOverride:'high'})).status).toBe('stale');
        expect(setAudioSrcMock).not.toHaveBeenCalled();
    });

    it('a late automatic refresh cannot overwrite an explicit quality switch', async () => {
        const { controller } = createController(streamUrl('old'));
        const automatic=pendingLoad(), quality=pendingLoad();
        loadAudioSourceMock.mockReturnValueOnce(automatic.promise).mockReturnValueOnce(quality.promise);
        const a=controller.recoverOnlinePlaybackSource({autoplay:true,force:true});
        const b=controller.recoverOnlinePlaybackSource({autoplay:true,force:true,qualityOverride:'lossless'});
        quality.finish({kind:'ok',audioSrc:streamUrl('lossless')});
        expect((await b).status).toBe('recovered');
        automatic.finish({kind:'ok',audioSrc:streamUrl('automatic')});
        expect((await a).status).toBe('stale');
        expect(setAudioSrcMock).toHaveBeenCalledTimes(1);
        expect(setAudioSrcMock).toHaveBeenCalledWith(streamUrl('lossless'));
    });

});


it('discards an in-flight recovery after source extension state changes',async()=>{
    vi.clearAllMocks();
    const pending=pendingLoad();loadAudioSourceMock.mockReturnValueOnce(pending.promise);
    const {controller}=createController(streamUrl('old'));
    const task=controller.recoverOnlinePlaybackSource({force:true,autoplay:true});
    useLxSourceStore.setState(state=>({revision:state.revision+1,extensionEnabled:false}));
    pending.finish({kind:'ok',audioSrc:streamUrl('disabled')});
    expect(await task).toEqual({status:'stale'});expect(setAudioSrcMock).not.toHaveBeenCalled();
});
