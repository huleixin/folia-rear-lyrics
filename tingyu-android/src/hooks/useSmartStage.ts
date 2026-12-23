import { useEffect } from 'react';
import type { SongResult, VisualizerMode } from '../types';
import { isBuiltinVisualizerMode } from '../types/visualizerModes';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import { getTrackProfile } from '../services/automix/profileService';
import { registerSmartStageManualOverride, smartSongKey } from '../services/smartStageRuntime';
import {
    getMatchingStageProOutput, offerStageProFeatures, setFrontStageProVisible, stageProRuntime,
    startFrontStageProRuntime, useStageProRuntimeDocument, type StageProCachedEvidence,
} from '../services/stageProRuntimeBridge';
import { isAndroidNativeRuntime } from '../utils/platform';
import type { OutputIdentity } from '../services/playbackOutputIdentity';
import { useVisualizerSettingsStore } from '../stores/useVisualizerSettingsStore';

function cachedEvidence(song: SongResult): StageProCachedEvidence | null {
    const trackId = smartSongKey(song);
    if (!trackId) return null;
    const cached = getTrackProfile(song);
    const bpm = cached?.bpm;
    const db = cached?.loudness ?? cached?.headDb;
    const descriptor = (song.name + ' ' + (song.album?.name ?? '')).slice(0, 256).toLowerCase();
    const genre = /\\b(?:acoustic|ballad|lullaby|piano ver(?:sion)?|lo[ -]?fi|ambient)\\b|纯音乐|轻音乐|摇篮曲|钢琴版/.test(descriptor) ? 'acoustic'
        : /\\b(?:dance mix|club mix|hardstyle|drum and bass|dnb|techno)\\b|舞曲版|电音版/.test(descriptor) ? 'dance'
        : /\\b(?:wedding ver(?:sion)?|wedding mix)\\b|婚礼版/.test(descriptor) ? 'romantic' : undefined;
    const evidence: StageProCachedEvidence = { trackId };
    if (typeof bpm === 'number' && Number.isFinite(bpm) && bpm >= 45 && bpm <= 230) evidence.bpm = bpm;
    if (typeof db === 'number' && Number.isFinite(db) && db > -80 && db < 0) evidence.energy = Math.max(0, Math.min(1, (db + 30) / 24));
    if (genre) evidence.genre = genre;
    return Object.keys(evidence).length > 1 ? evidence : null;
}

/** The WebView is only a front presentation subscriber and an optional producer of existing evidence. */
export function useSmartStage(): void {
    useEffect(() => {
        if (!isAndroidNativeRuntime()) return;
        const stop = startFrontStageProRuntime();
        let stopPlayback: (() => void) | undefined;
        let providedFallback = false;
        const offered = new Map<string, string>();
        const offerAtBoundary = (state: ReturnType<typeof usePlaybackStore.getState>) => {
            const song = state.currentSong;
            if (!song) return;
            const trackId = smartSongKey(song);
            const index = state.playQueue.slice(0, 512).findIndex(row => smartSongKey(row) === trackId);
            const next = index >= 0 ? state.playQueue[index + 1] : undefined;
            for (const item of [song, next]) {
                const evidence = item ? cachedEvidence(item) : null;
                if (!evidence) continue;
                const fingerprint = JSON.stringify(evidence);
                if (offered.get(evidence.trackId) === fingerprint) continue;
                offered.set(evidence.trackId, fingerprint);
                if (offered.size > 64) offered.delete(offered.keys().next().value!);
                offerStageProFeatures(evidence);
            }
        };
        const refreshActivity = () => {
            const doc = useStageProRuntimeDocument.getState().document;
            if (!providedFallback && doc?.entitled && doc.installed) {
                providedFallback = true;
                const fallbackStyle = useVisualizerSettingsStore.getState().visualizerMode;
                if (isBuiltinVisualizerMode(fallbackStyle)) void stageProRuntime.runtimeAction({
                    op: 'configure', screen: 'front', fallbackStyle,
                }).catch(() => {});
            }
            const needsEvidence = !document.hidden && doc?.entitled === true && doc.installed === true
                && [doc.outputs?.front, doc.outputs?.rear].some(out => out?.mode === 'smart');
            if (needsEvidence && !stopPlayback) {
                offerAtBoundary(usePlaybackStore.getState());
                stopPlayback = usePlaybackStore.subscribe((state, previous) => {
                    if (state.currentSong !== previous.currentSong || state.playQueue !== previous.playQueue) offerAtBoundary(state);
                });
            } else if (!needsEvidence && stopPlayback) {
                stopPlayback();
                stopPlayback = undefined;
                offered.clear();
            }
        };
        const stopRuntime = useStageProRuntimeDocument.subscribe(refreshActivity);
        document.addEventListener('visibilitychange', refreshActivity);
        const stopManual = registerSmartStageManualOverride(style => {
            const doc = useStageProRuntimeDocument.getState().document;
            if (!doc?.entitled || !doc.installed || !doc.screens?.front?.configured) return;
            const committed = doc.outputs?.front;
            const trackId = smartSongKey(usePlaybackStore.getState().currentSong);
            const op = isBuiltinVisualizerMode(style) ? {
                op: 'select-style', screen: 'front', style,
                ...(committed && trackId === committed.trackId ? { trackId, epoch: committed.epoch,
                    outputSessionId: committed.outputSessionId, generation: committed.generation } : trackId ? { trackId } : {}),
            } : { op: 'clear', screen: 'front' };
            void stageProRuntime.runtimeAction(op).catch(() => {});
        });
        return () => {
            document.removeEventListener('visibilitychange', refreshActivity);
            stopManual();
            stopRuntime();
            stopPlayback?.();
            stop();
        };
    }, []);
}

export function useStageProFrontVisible(sceneActive: boolean): void {
    useEffect(() => {
        if (!isAndroidNativeRuntime()) return;
        const update = () => setFrontStageProVisible(sceneActive && !document.hidden);
        update();
        document.addEventListener('visibilitychange', update);
        return () => {
            document.removeEventListener('visibilitychange', update);
            setFrontStageProVisible(false);
        };
    }, [sceneActive]);
}

export function useFrontStageMode(song: SongResult | null, fallback: VisualizerMode, identity?: OutputIdentity): VisualizerMode {
    const trackId = smartSongKey(song);
    const held = usePlaybackStore(state => state.transitionDisplay !== null);
    return useStageProRuntimeDocument(state => getMatchingStageProOutput(state.document, trackId, held ? state.previousFront : undefined, identity)?.stage ?? fallback);
}

