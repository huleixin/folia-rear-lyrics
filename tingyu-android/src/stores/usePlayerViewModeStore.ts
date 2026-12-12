import { create } from 'zustand';
import { diagnosticEvent } from '../services/diagnostics/diagnosticLog';

// src/stores/usePlayerViewModeStore.ts
// Which front-stage presentation the listener asked for, and which minimal page they left on.
//
// This is presentation only. Nothing here may reach the playback kernel, the lyric pipeline, the
// rear stage or the LSP bridge: the rear display and the AOD card keep their own settings and must
// look identical whichever front view is selected.

export type PlayerViewMode = 'minimal' | 'stage';
export type MinimalPlayerPage = 'cover' | 'lyrics';

/** Direction of the temporary stage sheet; both surfaces stay mounted until it settles. */
export type StageTransition = 'idle' | 'to-stage' | 'to-minimal';

export const PLAYER_VIEW_MODE_KEY = 'tingyu_player_view_mode';
export const MINIMAL_PLAYER_PAGE_KEY = 'tingyu_minimal_player_page';

/** Retain both surfaces beyond the 360ms sheet motion, including bridge delivery time. */
export const STAGE_TRANSITION_MS = 400;
/** Lost-ack failure deadline, not animation duration. Cold GPU/bridge work may exceed 1.4 s. */
export const NATIVE_STAGE_TRANSITION_TIMEOUT_MS = 4000;
/** Failure deadline only; successful entries are released by the rendered-frame acknowledgement. */
export const STAGE_PREPARATION_TIMEOUT_MS = 8000;

const isPage = (value: unknown): value is MinimalPlayerPage => value === 'cover' || value === 'lyrics';

/** Only an explicit `stage` selects the classic stage; anything unknown keeps the minimal default. */
export const readStoredPlayerViewMode = (): PlayerViewMode => {
    if (typeof window === 'undefined') {
        return 'minimal';
    }
    try {
        return window.localStorage.getItem(PLAYER_VIEW_MODE_KEY) === 'stage' ? 'stage' : 'minimal';
    } catch {
        return 'minimal';
    }
};

export const readStoredMinimalPage = (): MinimalPlayerPage => {
    if (typeof window === 'undefined') {
        return 'cover';
    }
    try {
        const saved = window.localStorage.getItem(MINIMAL_PLAYER_PAGE_KEY);
        return isPage(saved) ? saved : 'cover';
    } catch {
        return 'cover';
    }
};

type PlayerViewModeState = {
    mode: PlayerViewMode;
    modeRevision: number;
    /** The last minimal page the listener was on; restored on the next visit. */
    page: MinimalPlayerPage;
    /**
     * A visit to the classic stage that the listener did not choose as their view.
     *
     * Entering the stage from the minimal lyric page must leave `mode` alone — otherwise opening the
     * stage once would quietly rewrite the preference — and it must be rememberable only for as long
     * as the visit lasts, so back returns to the minimal page instead of leaving the player.
     */
    detour: boolean;
    /** The temporary stage sheet currently moving, if any. */
    stageTransition: StageTransition;
    stageTransitionId: number;
    preparingStage: boolean;
    stageReady: boolean;
    stageSurfaceReady: (request: number) => void;
    stageTransitionPublished: (request: number) => void;
    failStageEntry: (request: number, reason: string) => void;
    setMode: (mode: PlayerViewMode) => void;
    setPage: (page: MinimalPlayerPage) => void;
    openStage: (nativeRequest?: number) => void;
    closeStage: () => void;
    /** Only the layer that owns the hold should end it; exported for that component. */
    endStageTransition: () => void;
    acknowledgeStageTransition: (detour: boolean, token: number) => void;
    restoreSettingsPresentation: (origin: Pick<PlayerViewModeState,'mode'|'modeRevision'|'page'|'detour'>) => void;
};

const write = (key: string, value: string) => {
    try {
        window.localStorage.setItem(key, value);
    } catch {
        // A blocked storage must not stop the listener from changing view for this session.
    }
};

/** One hold at a time, wherever it was started from. */
let holdTimer = 0;
let publishedStageTransition = -1;
const cancelHold = () => {
    if (holdTimer) {
        window.clearTimeout(holdTimer);
        holdTimer = 0;
    }
};
const startHold = (end: () => void, timeout?: number) => {
    cancelHold();
    holdTimer = window.setTimeout(() => {
        holdTimer = 0;
        end();
    }, timeout ?? (typeof document !== 'undefined' && document.documentElement.dataset.nativePlayerMotion === 'true'
        ? NATIVE_STAGE_TRANSITION_TIMEOUT_MS : STAGE_TRANSITION_MS));
};

export const usePlayerViewModeStore = create<PlayerViewModeState>((set, get) => ({
    mode: readStoredPlayerViewMode(),
    modeRevision: 0,
    page: readStoredMinimalPage(),
    detour: false,
    stageTransition: 'idle',
    stageTransitionId: 0,
    preparingStage: false,
    stageReady: false,
    stageSurfaceReady: (request) => {
        const s = get();
        if (!s.detour || !s.preparingStage || s.stageTransitionId !== request) return;
        cancelHold();
        diagnosticEvent('ui', 'info', 'stage-first-frame', { request });
        startHold(() => {
            if (get().stageTransitionId !== request) return;
            if (document.documentElement.dataset.nativePlayerMotion === 'true') get().failStageEntry(request, 'presentation-commit-timeout');
            else get().endStageTransition();
        }, document.documentElement.dataset.nativePlayerMotion === 'true' ? STAGE_PREPARATION_TIMEOUT_MS : undefined);
        set({ preparingStage: false, stageReady: true });
    },
    stageTransitionPublished: (request) => {
        const s = get();
        if (s.stageTransitionId !== request || !s.detour || !s.stageReady || s.stageTransition !== 'to-stage' || publishedStageTransition === request) return;
        publishedStageTransition = request;
        diagnosticEvent('ui', 'info', 'stage-transition-published', { request });
        startHold(() => get().failStageEntry(request, 'transition-ack-timeout'));
    },
    failStageEntry: (request, reason) => {
        const s = get();
        if (!s.detour || s.stageTransitionId !== request) return;
        cancelHold();
        diagnosticEvent('ui', 'warn', 'stage-entry-failed', { request, reason });
        set({ detour: false, preparingStage: false, stageReady: s.stageReady, stageTransition: s.stageReady ? 'to-minimal' : 'idle', stageTransitionId: request + 1 });
        if (s.stageReady) startHold(() => get().endStageTransition());
    },
    setMode: (mode) => {
        write(PLAYER_VIEW_MODE_KEY, mode);
        // A mode change is a decision, not a transition: drop any sheet transition that is still running so a
        // half-finished hold cannot leave a stale surface mounted.
        cancelHold();
        set({ mode, modeRevision:get().modeRevision+1, detour: false, preparingStage: false, stageReady: false, stageTransition: 'idle', stageTransitionId:get().stageTransitionId+1 });
    },
    setPage: (page) => {
        write(MINIMAL_PLAYER_PAGE_KEY, page);
        set({ page });
    },
    openStage: (nativeRequest) => {
        const state = get();
        // A delayed native button event must never reopen a newer visit.
        if (nativeRequest !== undefined && nativeRequest !== state.stageTransitionId + 1) return;
        if (state.detour) {
            return;
        }
        // Re-entering while the return sheet transition is still running is a reversal, not a second
        // navigation: the same pair of surfaces is already mounted, so this only turns the sheet transition
        // around instead of stacking a second one.
        cancelHold();
        const request = state.stageTransitionId + 1;
        publishedStageTransition = -1;
        diagnosticEvent('ui', 'info', 'stage-entry-request', { request, page: state.page });
        if (nativeRequest === undefined && state.stageTransition === 'to-minimal' && state.stageReady) {
            set({ detour: true, stageTransition: 'to-stage', stageTransitionId: request });
            startHold(() => {
                if (document.documentElement.dataset.nativePlayerMotion === 'true') get().failStageEntry(request, 'presentation-commit-timeout');
                else get().endStageTransition();
            }, document.documentElement.dataset.nativePlayerMotion === 'true' ? STAGE_PREPARATION_TIMEOUT_MS : undefined);
        } else {
            holdTimer = window.setTimeout(() => get().failStageEntry(request, 'surface-ready-timeout'), STAGE_PREPARATION_TIMEOUT_MS);
            set({ detour: true, preparingStage: true, stageReady: false, stageTransition: 'to-stage', stageTransitionId: request });
        }
    },
    closeStage: () => {
        const state = get();
        if (!state.detour) {
            return;
        }
        if (state.preparingStage) {
            get().failStageEntry(state.stageTransitionId, 'cancelled-by-back');
            return;
        }
        startHold(() => get().endStageTransition());
        set({ detour: false, stageTransition: 'to-minimal', stageTransitionId: state.stageTransitionId + 1 });
    },
    acknowledgeStageTransition: (detour, token) => {
        const state = get();
        if (!state.preparingStage && state.stageTransitionId === token && state.detour === detour && state.stageTransition === (detour ? 'to-stage' : 'to-minimal')) {
            diagnosticEvent('ui', 'info', 'stage-transition-complete', { request: token, shown: detour });
            get().endStageTransition();
        }
    },
    endStageTransition: () => {
        cancelHold();
        if (get().stageTransition !== 'idle') {
            set({ stageTransition: 'idle', stageReady: get().detour && get().stageReady });
        }
    },
    restoreSettingsPresentation: ({mode,modeRevision,page,detour}) => {
        cancelHold();
        // An explicit display preference edited inside settings wins over the entry snapshot.
        const restoredDetour = detour && get().stageReady;
        set(get().modeRevision===modeRevision?{mode,page,detour:restoredDetour,stageTransition:'idle',preparingStage:false,stageReady:restoredDetour}:{page,stageTransition:'idle',preparingStage:false});
    },
}));

/** Minimal is a front-stage view; the classic stage is a preference or a temporary visit. */
export const isMinimalPlayerView = (mode: PlayerViewMode): boolean => mode === 'minimal';

/** Whether the classic stage is the surface on screen right now. */
export const isStageSurface = (mode: PlayerViewMode, detour: boolean): boolean => mode === 'stage' || detour;
