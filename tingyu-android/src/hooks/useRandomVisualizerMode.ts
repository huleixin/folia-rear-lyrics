import { useEffect, useLayoutEffect, useRef } from 'react';
import { isAndroidNativeRuntime } from '../utils/platform';
import { getFoliaNative } from '../platform/foliaNative';
import type { SongResult, VisualizerMode } from '../types';
import { VISUALIZER_REGISTRY } from '../components/visualizer/registry';
import { useVisualizerSettingsStore } from '../stores/useVisualizerSettingsStore';
import { pickRandomVisualizerMode, RANDOM_VISUALIZER_SESSION_SEED } from '../utils/randomVisualizerModes';
import { getPlaybackSongKey } from '../utils/appPlaybackGuards';
import { useWorkshopSnapshot, selectWorkshopStageForSong } from '../services/stageWorkshopBridge';
import type { OutputIdentity } from '../services/playbackOutputIdentity';
import { useStageProRuntimeDocument } from '../services/stageProRuntimeBridge';
import { RANDOM_VISUALIZER_POOL_STORAGE_KEY } from '../utils/randomVisualizerModes';
import { eligibleFrontWorkshopIds,readFrontWorkshopPool } from '../utils/workshopRandomPool';

// Selects a registered lyric animation mode when the active track changes.
export function useRandomVisualizerMode({
    currentSong,
    enabled,
    visualizerMode,
    setVisualizerMode,
    outputIdentity,
}: {
    currentSong: SongResult | null;
    enabled: boolean;
    visualizerMode: VisualizerMode;
    setVisualizerMode: (mode: VisualizerMode, options?: { notify?: boolean }) => void;
    outputIdentity?: () => OutputIdentity | undefined;
}) {
    const pool = useVisualizerSettingsStore(state => state.randomVisualizerModes);
    const directorOwnsFront=useStageProRuntimeDocument(({document})=>{const front=document?.screens?.front;return document?.entitled===true&&document.installed&&front?.configured===true&&(front.mode==='smart'||front.mode==='random');});
    const workshop = useWorkshopSnapshot(enabled && isAndroidNativeRuntime() && !directorOwnsFront);
    const observedSongIdRef = useRef<string | null>(null);
    const wasEnabledRef = useRef(enabled);
    // Metadata hydration replaces the object while native selection is pending.
    // Depend on identity so that the same song still receives its choice.
    const songId = currentSong ? getPlaybackSongKey(currentSong) : null;
    const styleRevision = useRef(0);
    const latest = useRef({ songId, enabled, visualizerMode, pool, setVisualizerMode, workshop, outputIdentity });
    // Pool edits and referentially fresh callbacks do not cancel the one pending
    // draw for this song. A real explicit style change still wins.
    useLayoutEffect(() => {
        if (latest.current.visualizerMode !== visualizerMode) styleRevision.current++;
        latest.current = { songId, enabled, visualizerMode, pool, setVisualizerMode, workshop, outputIdentity };
    }, [songId, enabled, visualizerMode, pool, setVisualizerMode, workshop, outputIdentity]);

    useEffect(() => {
        const wasEnabled = wasEnabledRef.current;
        wasEnabledRef.current = enabled;

        if (!enabled) {
            observedSongIdRef.current = songId;
            return;
        }

        if (!wasEnabled) {
            observedSongIdRef.current = songId;
            return;
        }

        if (songId === null) {
            return;
        }

        if (observedSongIdRef.current === null) {
            observedSongIdRef.current = songId;
            return;
        }

        if (observedSongIdRef.current === songId) {
            return;
        }

        observedSongIdRef.current = songId;
        const modeAtSelection = latest.current.visualizerMode;
        const selectionStyleRevision = styleRevision.current;
        const modes = new Set(VISUALIZER_REGISTRY.map(entry => entry.mode));
        const candidates = latest.current.pool.filter(mode => modes.has(mode));
        const apply = (mode: VisualizerMode) => latest.current.setVisualizerMode(mode, { notify: false });
        if (!isAndroidNativeRuntime()) {
            apply(pickRandomVisualizerMode(candidates, modeAtSelection));
            return;
        }
        let cancelled = false;
        const mayApply = () => !cancelled && latest.current.enabled && latest.current.songId === songId
            && styleRevision.current === selectionStyleRevision;
        const plugin = getFoliaNative<{ selectSongVisualizerMode: (value: object) => Promise<{ mode: string }> }>();
        const originalChoice = () => plugin.selectSongVisualizerMode({songKey:songId,current:modeAtSelection,
            policy:{enabled:true,modes:candidates,seed:RANDOM_VISUALIZER_SESSION_SEED}})
            .then(result => {if(mayApply() && candidates.includes(result.mode as VisualizerMode)) apply(result.mode as VisualizerMode);})
            .catch(() => {if(mayApply()) apply(pickRandomVisualizerMode(candidates,modeAtSelection));});
        // Default-all stays all. A previously custom pool remains unchanged unless explicitly
        // opting in to extensions against its exact builtin configuration.
        const snapshot=latest.current.workshop;
        const identity=latest.current.outputIdentity?.();
        const eligible=eligibleFrontWorkshopIds(snapshot.installed,64-candidates.length);
        const extensions=identity?.songKey===songId && identity.sessionId && identity.epoch
            ? readFrontWorkshopPool(localStorage,RANDOM_VISUALIZER_POOL_STORAGE_KEY,latest.current.pool,eligible) : [];
        if(!extensions.length||!identity){void originalChoice();return()=>{cancelled=true;};}
        const allowed=[...candidates,...extensions];
        const generation=snapshot.generation;
        void plugin.selectSongVisualizerMode({songKey:songId,current:modeAtSelection,
            policy:{enabled:true,modes:allowed,seed:RANDOM_VISUALIZER_SESSION_SEED+':workshop-front'}})
            .then(async ({mode})=>{
                if(!mayApply())return;
                if(candidates.includes(mode as VisualizerMode)){apply(mode as VisualizerMode);return;}
                if(!extensions.includes(mode)||latest.current.workshop.generation!==generation){await originalChoice();return;}
                // Native rejects a stale generation, invalid entitlement or output lease.
                const ok=await selectWorkshopStageForSong(mode,identity,generation);
                if(!ok && mayApply())await originalChoice();
            }).catch(()=>{if(mayApply())void originalChoice();});
        return () => { cancelled = true; };
    }, [songId, enabled]);
}
