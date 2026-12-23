import { create } from 'zustand';
import type React from 'react';
import { PlayerState, type ActiveLocalLyricsSource, type LyricData, type PlaybackContext, type ReplayGainInfo, type ReplayGainMode, type SongResult } from '../types';
import type { PlaybackRoute } from '../types/hifi';
import { createCoverUrlResolver } from '../components/app/playback/createCoverUrlResolver';
import { describeLyricsShape, noteLyricsDiagnostic } from '../utils/lyricsDiagnostics';
import { shufflePlayback } from '../services/shufflePlayback';
import { getPlaybackSongKey } from '../utils/appPlaybackGuards';

/** The now-playing picture, frozen for as long as a transition is running. */
export interface TransitionDisplay {
    song: SongResult | null;
    lyrics: LyricData | null;
    /** Held with the song: the cover cache is repointed at the arriving track during the blend. */
    coverUrl: string | null;
    /** Held for the same reason, or the progress bar reads the old position against a new length. */
    duration: number;
}

// src/stores/usePlaybackStore.ts
// What is playing, and what the listener is being shown while it plays.
//
// Two layers, and the distinction is load-bearing:
//
//   raw     — what the machine is doing right now.
//   display — what the listener perceives. During an automix blend the outgoing deck is still
//             audible while the raw state has already moved on to the arriving track.
//
// The display layer is exported as *selectors*, never as stored fields. Keeping a second copy is
// how it drifts, and the drift is not subtle: the command palette once read the raw transport, so
// for the length of every blend its Play command paused and its Pause command did nothing.
//
// Nothing here is a per-frame value. Playback position, the lyric clock and the analyser bands are
// MotionValues in ./motionSignals and must stay there. `currentLineIndex` is the fastest field in
// this store and it only moves when the lyric line changes, guarded by a ref at the call site.

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

type PlaybackStoreState = {
    // ---- raw ----
    currentSong: SongResult | null;
    audioSrc: string | null;
    pendingSongKey: string;
    lyrics: LyricData | null;
    activeLocalLyricsSource: ActiveLocalLyricsSource | null;
    cachedCoverUrl: string | null;
    duration: number;
    playerState: PlayerState;
    isLoadingToPlay: boolean;
    currentLineIndex: number;
    playQueue: SongResult[];
    activePlaybackContext: PlaybackContext;
    isFmMode: boolean;
    playbackRoute: PlaybackRoute;
    replayGainMode: ReplayGainMode;
    resolvedReplayGain: { songKey: string; info?: ReplayGainInfo } | null;
    lyricTimelineOffsetMs: number;
    /**
     * The picture frozen on the outgoing track for the length of a blend.
     *
     * Written synchronously from the session's own block, not from an effect: the session calls
     * `advanceTrack` a few lines later, and an effect-scheduled snapshot would race that advance and
     * capture whichever of the two React had committed. A store write has the ref's timing.
     */
    transitionDisplay: TransitionDisplay | null;

    setCurrentSong: SetState<SongResult | null>;
    setAudioSrc: SetState<string | null>;
    setLyricsState: SetState<LyricData | null>;
    setActiveLocalLyricsSource: SetState<ActiveLocalLyricsSource | null>;
    setCachedCoverUrl: SetState<string | null>;
    setDuration: SetState<number>;
    setPlayerState: SetState<PlayerState>;
    startLoadingToPlay: () => void;
    endLoadingToPlay: () => void;
    setCurrentLineIndex: SetState<number>;
    setPlayQueue: SetState<SongResult[]>;
    setActivePlaybackContext: SetState<PlaybackContext>;
    setIsFmMode: SetState<boolean>;
    setPlaybackRoute: SetState<PlaybackRoute>;
    setReplayGainMode: SetState<ReplayGainMode>;
    setResolvedReplayGain: (resolved: { songKey: string; info?: ReplayGainInfo } | null) => void;
    setLyricTimelineOffsetMs: SetState<number>;
    setTransitionDisplay: SetState<TransitionDisplay | null>;
};

const resolve = <T,>(next: React.SetStateAction<T>, previous: T): T => (
    typeof next === 'function' ? (next as (prev: T) => T)(previous) : next
);

const readStoredReplayGainMode = (): ReplayGainMode => {
    if (typeof window === 'undefined') return 'off';
    const saved = localStorage.getItem('local_replaygain_mode');
    return saved === 'track' || saved === 'album' ? saved : 'off';
};

export const usePlaybackStore = create<PlaybackStoreState>((set, get) => ({
    currentSong: null,
    audioSrc: null,
    pendingSongKey: '',
    lyrics: null,
    activeLocalLyricsSource: null,
    cachedCoverUrl: null,
    duration: 0,
    playerState: PlayerState.IDLE,
    isLoadingToPlay: false,
    currentLineIndex: -1,
    playQueue: [],
    activePlaybackContext: 'main',
    isFmMode: false,
    playbackRoute: 'web',
    replayGainMode: readStoredReplayGainMode(),
    resolvedReplayGain: null,
    lyricTimelineOffsetMs: 0,
    transitionDisplay: null,

    setCurrentSong: (next) => {
        const song = resolve(next, get().currentSong);
        shufflePlayback.observe(get().playQueue, song);
        const previous = get().currentSong;
        const changed = (previous ? getPlaybackSongKey(previous) : '') !== (song ? getPlaybackSongKey(song) : '');
        set({ currentSong: song, ...(changed ? { cachedCoverUrl: null } : {}) });
    },
    setAudioSrc: (next) => {
        const audioSrc = resolve(next, get().audioSrc);
        set({ audioSrc, ...(audioSrc ? { pendingSongKey: '' } : {}) });
    },
    // Plain setter: the extension transform (Folium `lyrics.transform`) runs in the lyrics
    // pipeline (createLyricsSetter), so functional updates here never re-transform.
    setLyricsState: (next) => {
        const lyrics = resolve(next, get().lyrics);
        noteLyricsDiagnostic('store:set', get().currentSong, describeLyricsShape(lyrics));
        set({ lyrics });
    },
    setActiveLocalLyricsSource: (next) => set({ activeLocalLyricsSource: resolve(next, get().activeLocalLyricsSource) }),
    setCachedCoverUrl: (next) => set({ cachedCoverUrl: resolve(next, get().cachedCoverUrl) }),
    setDuration: (next) => set({ duration: resolve(next, get().duration) }),
    setPlayerState: (next) => set({ playerState: resolve(next, get().playerState), isLoadingToPlay: false }),
    startLoadingToPlay: () => set({ playerState: PlayerState.IDLE, isLoadingToPlay: true }),
    endLoadingToPlay: () => set({ isLoadingToPlay: false }),
    setCurrentLineIndex: (next) => set({ currentLineIndex: resolve(next, get().currentLineIndex) }),
    setPlayQueue: (next) => {
        const queue = resolve(next, get().playQueue);
        shufflePlayback.observe(queue, get().currentSong);
        set({ playQueue: queue });
    },
    setActivePlaybackContext: (next) => {
        const context = resolve(next, get().activePlaybackContext);
        shufflePlayback.setSuspended(context === 'stage' || get().isFmMode);
        set({ activePlaybackContext: context });
    },
    setIsFmMode: (next) => {
        const fm = resolve(next, get().isFmMode);
        shufflePlayback.setSuspended(fm || get().activePlaybackContext === 'stage');
        set({ isFmMode: fm });
    },
    setPlaybackRoute: (next) => set({ playbackRoute: resolve(next, get().playbackRoute) }),
    setReplayGainMode: (next) => set({ replayGainMode: resolve(next, get().replayGainMode) }),
    setResolvedReplayGain: (resolved) => set({ resolvedReplayGain: resolved }),
    setLyricTimelineOffsetMs: (next) => set({ lyricTimelineOffsetMs: resolve(next, get().lyricTimelineOffsetMs) }),
    setTransitionDisplay: (next) => set({ transitionDisplay: resolve(next, get().transitionDisplay) }),
}));

// ---- module-level setters ----
//
// The controller hooks used to be handed these as parameters (59 of them across nine hooks). Their
// identity is stable, so importing one costs nothing and it never has to enter a dependency array.
// Writes are synchronous, which the automix freeze depends on.

export const setCurrentSong: SetState<SongResult | null> = (next) => usePlaybackStore.getState().setCurrentSong(next);
export const setAudioSrc: SetState<string | null> = (next) => usePlaybackStore.getState().setAudioSrc(next);
export const setLyricsState: SetState<LyricData | null> = (next) => usePlaybackStore.getState().setLyricsState(next);
export const setActiveLocalLyricsSource: SetState<ActiveLocalLyricsSource | null> = (next) => usePlaybackStore.getState().setActiveLocalLyricsSource(next);
export const setCachedCoverUrl: SetState<string | null> = (next) => usePlaybackStore.getState().setCachedCoverUrl(next);
export const setDuration: SetState<number> = (next) => usePlaybackStore.getState().setDuration(next);
export const setPlayerState: SetState<PlayerState> = (next) => usePlaybackStore.getState().setPlayerState(next);
export const setCurrentLineIndex: SetState<number> = (next) => usePlaybackStore.getState().setCurrentLineIndex(next);
export const setPlayQueue: SetState<SongResult[]> = (next) => usePlaybackStore.getState().setPlayQueue(next);
export const setActivePlaybackContext: SetState<PlaybackContext> = (next) => usePlaybackStore.getState().setActivePlaybackContext(next);
export const setIsFmMode: SetState<boolean> = (next) => usePlaybackStore.getState().setIsFmMode(next);
export const setPlaybackRoute: SetState<PlaybackRoute> = (next) => usePlaybackStore.getState().setPlaybackRoute(next);
export const setReplayGainMode: SetState<ReplayGainMode> = (next) => usePlaybackStore.getState().setReplayGainMode(next);
export const setLyricTimelineOffsetMs: SetState<number> = (next) => usePlaybackStore.getState().setLyricTimelineOffsetMs(next);
export const setTransitionDisplay: SetState<TransitionDisplay | null> = (next) => usePlaybackStore.getState().setTransitionDisplay(next);

// Media3 already crossed the boundary. Publish one coherent picture; an old JS blend/cached
// image must not remain attached to the new native track until a decoder/cache request completes.
export const adoptNativeTrackDisplay = (song: SongResult): void => {
    shufflePlayback.observe(usePlaybackStore.getState().playQueue, song);
    usePlaybackStore.setState({
        currentSong: song,
        cachedCoverUrl: null,
        activeLocalLyricsSource: null,
        currentLineIndex: -1,
        lyrics: null,
        transitionDisplay: null,
    });
};

// ---- derived: the cover, and the display layer ----

export const selectCoverUrl = (state: PlaybackStoreState) => (
    createCoverUrlResolver(state.cachedCoverUrl, state.currentSong)()
);

/** True while the outgoing deck still owns the picture. */
export const selectIsShowingTail = (state: PlaybackStoreState) => state.transitionDisplay !== null;

export const selectDisplaySong = (state: PlaybackStoreState) => (
    state.transitionDisplay?.song ?? state.currentSong
);

export const selectDisplayLyrics = (state: PlaybackStoreState) => (
    state.transitionDisplay ? state.transitionDisplay.lyrics : state.lyrics
);

export const selectDisplayCoverUrl = (state: PlaybackStoreState) => (
    state.transitionDisplay ? state.transitionDisplay.coverUrl : selectCoverUrl(state)
);

export const selectDisplayDuration = (state: PlaybackStoreState) => (
    state.transitionDisplay ? state.transitionDisplay.duration : state.duration
);

/**
 * The transport the picture belongs to, which is not idle just because the next track is.
 *
 * `playSong` resets the raw state to IDLE for the track it is loading. That is correct for the
 * arriving track and wrong for what is still being heard, so anything user-facing — the controls,
 * the remote, the taskbar, the command palette — must read this rather than `playerState`.
 */
export const selectDisplayPlayerState = (state: PlaybackStoreState) => (
    selectIsShowingTail(state) && state.playerState === PlayerState.IDLE
        ? PlayerState.PLAYING
        : state.playerState
);
