import { useDiscoveryRoaming } from '../services/discovery/roaming';
import { useEffect, useRef, type RefObject } from 'react';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import { useAudioSettingsStore,watchQualityNetwork } from '../stores/useAudioSettingsStore';
import { useAutomixSettingsStore } from '../stores/useAutomixSettingsStore';
import { useLxSourceStore } from '../stores/useLxSourceStore';
import { useSourceRelaySettings } from '../stores/useSourceRelaySettings';
import { getPlaybackSongKey } from '../utils/appPlaybackGuards';
import { shufflePlayback } from '../services/shufflePlayback';
import { hasBeforePlayHook } from '../services/hostExtensionHooks';
import { resolveNativeQueueWindow } from '../services/nativeQueueWindow';
import { primeNativeLyricsForSongs } from '../services/nativeLyricPriming';
import { setNativeAudioQueue } from '../services/nativeAudioElement';
import { configureNativeQueueSupervisor, installNativeQueueSupervisor, nextNativeQueueGeneration } from '../services/nativeQueueSupervisor';
import { syncNativePlaylist, syncNativePlaylistMode } from '../services/nativePlaylistSync';
import { syncLxScriptToNative } from '../services/lxNativeScriptSync';
import type { LocalSong, SongResult } from '../types';
import type { PlaybackNavigationOptions } from '../types/appPlayback';
import type { NativeAudioState } from '../types/nativeAudio';
import type { NativeQueueVerdict } from '../services/nativeQueueWindow';

// src/hooks/useNativeQueuedPlayback.ts
// Keeps a bounded window of resolved tracks in front of Media3, and adopts the tracks Media3
// auto-advanced into.
//
// Division of labour (this split is what the background fixes depend on):
// - **native** owns the boundary: it advances, it notices the window running dry, it holds the
//   session open when the window drains, and it re-anchors a late window instead of rejecting it;
// - **this effect** is the foreground reconciler: on a track change it adopts the new item and
//   refills the window;
// - **nativeQueueSupervisor** is the same refill without React, answering Media3 directly when
//   the WebView is throttled. Both use `resolveNativeQueueWindow`, so they cannot disagree.
const REPLENISH_RETRY_MS = 30_000;
const REPLENISH_RETRY_LIMIT = 3;

export function useNativeQueuedPlayback(
    audio: RefObject<HTMLAudioElement | null>,
    enabled: boolean,
    localSongs: LocalSong[],
    play: (song: SongResult, queue: SongResult[], fm: boolean, options: PlaybackNavigationOptions) => Promise<void>,
) {
    const song = usePlaybackStore(s => s.currentSong);
    const queue = usePlaybackStore(s => s.playQueue);
    const source = usePlaybackStore(s => s.audioSrc);
    const lyrics = usePlaybackStore(s => s.lyrics);
    const duration = usePlaybackStore(s => s.duration);
    const gainMode = usePlaybackStore(s => s.replayGainMode);
    const mixing = useAutomixSettingsStore(s => s.automixEnabled);
    const transitionMode = useAutomixSettingsStore(s => s.transitionMode);
    const crossfadeMaxSec = useAutomixSettingsStore(s => s.crossfadeMaxSec);
    const context = usePlaybackStore(s => s.activePlaybackContext);
    const fm = usePlaybackStore(s => s.isFmMode);
    const quality = useAudioSettingsStore(s => s.audioQuality);
    const qualityProfiles=useAudioSettingsStore(s=>s.qualityProfiles);
    const qualityNetwork=useAudioSettingsStore(s=>s.qualityNetwork);
    useEffect(()=>watchQualityNetwork(),[]);
    const roaming = useDiscoveryRoaming(s => s.active);
    const persistedLoop = useAudioSettingsStore(s => s.loopMode);
    const persistedShuffle = useAudioSettingsStore(s => s.shuffleEnabled);
    const loop = roaming || (fm && persistedLoop === 'all') ? 'off' : persistedLoop;
    const shuffle = !roaming && !fm && persistedShuffle;
    const lx = useLxSourceStore(s => s.revision);
    const relayEnabled = useSourceRelaySettings(s=>s.enabled);
    const officialRelay = useSourceRelaySettings(s=>s.official);
    const queueSourceSignature = `${lx}:${relayEnabled}:${officialRelay}`;
    const queueSourceRevision = useRef(queueSourceSignature);
    const latest = useRef(play);
    latest.current = play;

    // The supervisor must outlive every render: install once, then keep its inputs fresh.
    useEffect(() => { installNativeQueueSupervisor(); }, []);
    useEffect(() => {
        configureNativeQueueSupervisor({ getElement: () => audio.current, localSongs });
    }, [audio, localSongs, enabled]);

    // 阶段 A：把逻辑歌单交给原生。这是"后台 JS 不跑时下一首是谁"的唯一来源，
    // 所以必须在前台每次渲染都保持最新；同步签名未变时不会重复下发。
    useEffect(() => {
        const live=usePlaybackStore.getState();
        if (!enabled || context !== 'main' || live.activePlaybackContext!=='main'
            || live.currentSong!==song || live.playQueue!==queue) return;
        void syncNativePlaylist({ song, queue, loop, shuffle, quality, localSongs });
        // 阶段 B（洛雪）：脚本本身也要交给原生，否则后台没人能跑它。
        void syncLxScriptToNative();
    }, [enabled, context, song, queue, loop, shuffle, quality, lx, localSongs, gainMode, relayEnabled, officialRelay]);

    // 只改模式也要单独同步：换代次会作废在飞的原生解析，避免"已切单曲循环还去取下一首"。
    useEffect(() => {
        if (!enabled || context !== 'main') return;
        void syncNativePlaylistMode(loop, shuffle);
    }, [enabled, context, loop, shuffle]);

    useEffect(() => {
        if (!enabled) return;
        const transition = (event: Event) => {
            const state = (event as CustomEvent<NativeAudioState>).detail;
            const {playQueue:liveQueue,isFmMode:liveFm,activePlaybackContext:liveContext}=usePlaybackStore.getState();
            if(liveContext!=='main')return;
            const track = liveQueue.find(candidate => getPlaybackSongKey(candidate) === state.songKey);
            if (!track || !state.uri) return;
            if (state.shuffleOrder?.length && shufflePlayback.active())
                shufflePlayback.adoptNativePlan(liveQueue, track, state.shuffleOrder, state);
            void latest.current(track, liveQueue, liveFm, {
                shouldNavigateToPlayer: false,
                nativeHandoff: { uri: state.uri, position: state.position, playing: state.playing, playbackSource:state.playbackSource },
            });
        };
        const refreshHistory = (event:Event) => {
            const state=(event as CustomEvent<NativeAudioState>).detail;
            const live=usePlaybackStore.getState();
            if(live.activePlaybackContext==='main'&&live.currentSong&&getPlaybackSongKey(live.currentSong)===state.songKey
                &&state.shuffleOrder?.length&&shufflePlayback.active())
                shufflePlayback.adoptNativePlan(live.playQueue,live.currentSong,state.shuffleOrder,state);
        };
        window.addEventListener('tingyu-native-queue-track', transition);
        window.addEventListener('tingyu-native-queue-history', refreshHistory);
        return () => {
            window.removeEventListener('tingyu-native-queue-track', transition);
            window.removeEventListener('tingyu-native-queue-history', refreshHistory);
        };
    }, [enabled]);

    useEffect(() => {
        const element = audio.current;
        if (!enabled || !element || !song || !source || context !== 'main') return;
        const abort = new AbortController();
        const key = getPlaybackSongKey(song);
        const sourceRevision = useLxSourceStore.getState().revision;
        const valid = () => !abort.signal.aborted
            && useLxSourceStore.getState().revision === sourceRevision
            && usePlaybackStore.getState().currentSong != null
            && getPlaybackSongKey(usePlaybackStore.getState().currentSong!) === key;
        const send = async (
            tracks: Parameters<typeof setNativeAudioQueue>[1],
            verdict: NativeQueueVerdict,
            invalidateResolved = false,
        ) => {
            if (valid()) {
                await setNativeAudioQueue(element, tracks.slice(), {
                    anchor: key,
                    invalidateResolved,
                    continues: verdict !== 'finished',
                    verdict,
                    generation: nextNativeQueueGeneration(),
                });
            }
        };
        // Remove already resolved successors before replacing a source route.
        if(queueSourceRevision.current!==queueSourceSignature){queueSourceRevision.current=queueSourceSignature;void send([], 'unknown', true);}
        // Browser pre-resolution is only an optional Automix enhancement. Native owns normal refill.
        if (!mixing) return () => abort.abort();
        let retryTimer: ReturnType<typeof setTimeout> | null = null;
        let retries = 0;
        // Reads live store state so a retry heals against the queue as it is now, not as it was
        // when the effect ran. The window resolver is shared with the native supervisor.
        const resolve = async () => {
            const live = usePlaybackStore.getState();
            const liveSong = live.currentSong;
            // Nothing established: the native player must keep waiting, not end the playlist.
            if (!liveSong) return { tracks: [], continues: true, verdict: 'unknown' as const, songs: [] };
            return resolveNativeQueueWindow({
                songKey: key,
                queue: live.playQueue,
                localSongs,
                quality,
                loop,
                shuffleActive: shuffle,
                signal: abort.signal,
                isCurrent: valid,
                // First usable URI goes over immediately; the rest follow in one final window.
                onProgress: tracks => send(tracks, 'continues'),
            });
        };
        void (async () => {
            // Extension hooks must retain their ability to cancel a track before it sounds, and
            // repeat-one is owned by Media3 itself.
            if (loop === 'one' || hasBeforePlayHook()) {
                // Native repeat-one owns the boundary: an explicit "nothing follows this window".
                await send([], 'finished');
                return;
            }
            const window = await resolve();
            await send(window.tracks, window.verdict);
            void primeNativeLyricsForSongs(window.songs, quality);
            let sent = window.tracks;
            // A transient failure that leaves the window empty heals here instead of waiting for
            // a track change that may never come; the native supervisor asks again as well.
            while (sent.length === 0 && !abort.signal.aborted && valid() && retries < REPLENISH_RETRY_LIMIT) {
                await new Promise<void>(resolve => { retryTimer = setTimeout(resolve, REPLENISH_RETRY_MS); });
                if (!valid()) return;
                retries++;
                const retried = await resolve();
                await send(retried.tracks, retried.verdict);
                sent = retried.tracks;
            }
        })().catch(error => {
            if (valid()) console.warn('[NativeQueue] Preload failed; native supervisor will retry', error);
        });
        return () => { abort.abort(); if (retryTimer !== null) clearTimeout(retryTimer); };
    }, [enabled, audio, song, queue, source, context, quality, qualityProfiles, qualityNetwork, loop, shuffle, lx, localSongs, gainMode, mixing, transitionMode, crossfadeMaxSec, lyrics, duration, queueSourceSignature]);
}
