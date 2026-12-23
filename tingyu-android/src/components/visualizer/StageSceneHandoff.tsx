import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { VisualizerMode } from '../../types';
import { isBuiltinVisualizerMode } from '../../types/visualizerModes';
import { warmStageSceneModule } from './stageSceneModules';
import VisualizerBackgroundRenderer from './backgrounds/VisualizerBackgroundRenderer';
import type { VisualizerBackgroundRenderProps } from './backgrounds/definition';
import { canShareStageBackdrop, sameStageBackdrop, StageSharedBackdrop } from './StageSharedBackdrop';

export type StageSceneProposal = { id: number; style: VisualizerMode; positionMs: number; params?: Readonly<Record<string, number>> };
export type StageScenePhase = 'code-ready' | 'runtime-start' | 'pixi-module' | 'theme-icons-ready' | 'webgl-context-created' | 'webgl-context'
    | 'runtime-init' | 'layout' | 'shader-link' | 'first-draw' | 'painted' | 'committed';
export type StageSceneTrace = Readonly<Partial<Record<StageScenePhase, number>>>;
export type StageSceneReadiness = { painted: () => void; failed: (reason?: string) => void; mark: (phase: StageScenePhase) => void };
const Readiness = createContext<StageSceneReadiness | null>(null);
export const useStageSceneReadiness = () => useContext(Readiness);

/**
 * Reports the first frame of the normal visible renderer, not an input commit or a
 * hidden prewarm. Replacing the lease invalidates callbacks without resetting the
 * renderer or the native song decision. Imperative stages call painted after drawing;
 * DOM stages use their Suspense-contained two-frame commit sentinel.
 */
export function StageInitialPresentation(props: {
    identity: string;
    mode: VisualizerMode;
    active: boolean;
    sceneId?: number;
    onPresented: (mode: VisualizerMode, sceneId: number, elapsedMs: number) => void;
    onFailure: (mode: VisualizerMode, sceneId: number, reason: string) => void;
    children: ReactNode;
}) {
    const { identity, mode, active, sceneId, children } = props;
    const callbacks = useRef(props);
    useLayoutEffect(() => { callbacks.current = props; }, [props]);
    const clock = useMemo(() => ({ startedAt: performance.now(), done: false }), [identity, mode, sceneId]);
    const readiness = useMemo<StageSceneReadiness | null>(() => {
        if (!active || sceneId === undefined || !Number.isSafeInteger(sceneId) || sceneId <= 0) return null;
        const valid = () => !clock.done && !document.hidden && callbacks.current.active
            && callbacks.current.sceneId === sceneId && callbacks.current.identity === identity && callbacks.current.mode === mode;
        return {
            painted() {
                if (!valid()) return;
                clock.done = true;
                callbacks.current.onPresented(mode, sceneId, Math.round(performance.now() - clock.startedAt));
            },
            failed(reason = 'renderer-error') {
                if (!valid()) return;
                clock.done = true;
                callbacks.current.onFailure(mode, sceneId, reason);
            },
            mark() {},
        };
    }, [active, clock, identity, sceneId, mode]);
    return <Readiness.Provider value={readiness}>{children}</Readiness.Provider>;
}

const IMPERATIVE = new Set<VisualizerMode>([
    'cadenza', 'diorama', 'fume', 'hanabi', 'lumiere', 'machi', 'metaphor', 'nebbia', 'sonnet', 'tempera', 'tune',
]);
export const usesImperativeStagePaint = (mode: VisualizerMode) => IMPERATIVE.has(mode);

type Props = {
    mode: VisualizerMode;
    identity: string;
    enabled: boolean;
    sceneId?: number;
    proposal?: StageSceneProposal;
    visibleReadiness?: StageSceneReadiness | null;
    /** Initial handoff can use a cold budget and never adds the old section-reveal shade. */
    preparationTimeoutMs?: number;
    shade?: boolean;
    onReady: (proposal: StageSceneProposal, trace: StageSceneTrace) => void;
    onFailure: (proposal: StageSceneProposal, reason: string, trace: StageSceneTrace) => void;
    onPresented?: (proposal: StageSceneProposal, elapsedMs: number, trace: StageSceneTrace) => void;
    children: (mode: VisualizerMode, preparing: boolean) => ReactNode;
};

type Ticket = {
    identity: string;
    proposal: StageSceneProposal;
    painted: boolean;
    settled: boolean;
    backdropReused?: boolean;
    failed?: boolean;
    startedAt: number;
    slotKey: string;
    phases: Partial<Record<StageScenePhase, number>>;
};

/**
 * The visible slot continues playing until its replacement draws. The replacement is sized to
 * exactly the same viewport at opacity zero, so it can lay out and submit GPU commands but is never
 * interactive. On acknowledgement only the new slot is visible; the old one is released in the
 * same React commit (no simultaneous visible lyrics, no frozen-frame GPU readback).
 */
export function StageSceneHandoff(props: Props) {
    const { mode, enabled, identity, sceneId, children, shade = true, preparationTimeoutMs = 1100 } = props;
    const [aborted, setAborted] = useState<Ticket>();
    const pending = props.proposal;
    const proposal = enabled && pending && isBuiltinVisualizerMode(pending.style) && pending.style !== mode
        && Number.isSafeInteger(pending.id) && pending.id > 0 && Number.isFinite(pending.positionMs)
        && !(aborted?.identity === identity && aborted?.proposal.id === pending.id) ? pending : undefined;
    const ticketRef = useRef<Ticket | undefined>(undefined);
    const activeSlot = useRef({ mode, key: 'mode:' + mode, shareBackdrop: canShareStageBackdrop(mode) });
    const layerRef = useRef<HTMLDivElement>(null);
    const [backdropRecord, setBackdropRecord] = useState<{ identity: string; style: VisualizerMode; spec: VisualizerBackgroundRenderProps }>();
    const setBackdrop = useCallback((spec: VisualizerBackgroundRenderProps | undefined) => {
        setBackdropRecord(previous => spec
            ? previous?.identity === identity && previous.style === mode && sameStageBackdrop(previous.spec, spec) ? previous : { identity, style: mode, spec }
            : undefined);
    }, [identity, mode]);

    const preparingPanel = useRef<HTMLDivElement>(null);
    const lastReported = useRef<string | undefined>(undefined);
    const current = useRef(props);
    useLayoutEffect(() => { current.current = props; }, [props]);

    if (proposal && (ticketRef.current?.identity !== identity || ticketRef.current?.proposal.id !== proposal.id)) {
        ticketRef.current = { identity, proposal, painted: false, settled: false,
            startedAt: performance.now(), phases: {}, slotKey: 'scene:' + identity + ':' + proposal.id };
    }
    const ticket = ticketRef.current;
    const incoming = !!proposal && ticket?.identity === identity && proposal.id === ticket.proposal.id;
    const accepted = !!ticket && ticket.identity === identity && ticket.painted && !ticket.failed
        && ticket.proposal.id === sceneId && ticket.proposal.style === mode;
    const presenting = enabled && accepted;
    if (accepted && activeSlot.current.key !== ticket.slotKey)
        activeSlot.current = { mode, key: ticket.slotKey, shareBackdrop: ticket.backdropReused === true };
    else if (activeSlot.current.mode !== mode)
        activeSlot.current = { mode, key: 'mode:' + mode, shareBackdrop: canShareStageBackdrop(mode) };
    const backdrop = activeSlot.current.shareBackdrop && backdropRecord
        && (backdropRecord.identity === identity || backdropRecord.style === mode)
        ? backdropRecord.spec : undefined;
    const markBackdropReused = useCallback((reuse: boolean) => {
        if (ticket && ticketRef.current === ticket && !ticket.settled) ticket.backdropReused = reuse;
    }, [ticket]);
    const callbacks = useRef<{ ticket?: Ticket; value: StageSceneReadiness }>({
        value: { painted() {}, failed() {}, mark() {} },
    });
    if (ticket !== callbacks.current.ticket) {
        const live = () => !!ticket && ticket.identity === current.current.identity
            && current.current.enabled && current.current.proposal?.id === ticket.proposal.id
            && current.current.proposal?.style === ticket.proposal.style
            && ticketRef.current === ticket;
        const mark = (phase: StageScenePhase) => {
            if (live() && !ticket!.failed && ticket!.phases[phase] === undefined)
                ticket!.phases[phase] = Math.round(performance.now() - ticket!.startedAt);
        };
        callbacks.current = {
            ticket,
            value: {
                mark,
                painted() {
                    if (!live() || ticket!.settled || document.hidden) return;
                    mark('painted');
                    ticket!.painted = true;
                    ticket!.settled = true;
                    current.current.onReady(ticket!.proposal, { ...ticket!.phases });
                },
                failed(reason = 'renderer-error') {
                    if (!live() || ticket!.failed) return;
                    ticket!.failed = true;
                    ticket!.settled = true;
                    setAborted(ticket);
                    current.current.onFailure(ticket!.proposal, reason, { ...ticket!.phases });
                },
            },
        };
    }

    useLayoutEffect(() => {
        if (!incoming || !ticket) return;
        const panel = preparingPanel.current;
        // Close over this ticket; late callbacks from the old candidate cannot fail the new one.
        const receipt = callbacks.current.value;
        const lost = () => receipt.failed('webgl-context-lost');
        // Bounded to this one incoming proposal. It imports code only, never mounts a second GPU
        // context or sends readiness. Dynamic imports cannot abort, but their result cannot apply
        // to a canceled, hidden or replaced scene.
        void warmStageSceneModule(ticket.proposal.style).then(() => receipt.mark('code-ready'),
            () => receipt.failed('module-load-failed'));
        panel?.addEventListener('webglcontextlost', lost, true);
        // This is a failure watchdog, never a wall-clock transition trigger.
        const stopWatchdog = whenStageVisible(preparationTimeoutMs, () => {
            if (ticketRef.current === ticket && !ticket.settled) receipt.failed('first-frame-timeout');
        });
        return () => {
            stopWatchdog();
            panel?.removeEventListener('webglcontextlost', lost, true);
        };
    }, [incoming, ticket, preparationTimeoutMs]);

    useLayoutEffect(() => {
        if (!presenting || !ticket) return;
        const key = identity + ':' + sceneId;
        if (lastReported.current === key) return;
        // Fade a very light local shade, not the lyrics or microphone/audio layer. Old and new
        // full renderers never overlap visibly and the screen never fades to/from a blank frame.
        const animation = layerRef.current?.animate?.([{ opacity: 0.16 }, { opacity: 0 }], {
            duration: 380, easing: 'cubic-bezier(.2,.65,.25,1)',
        });
        const raf = requestAnimationFrame(() => {
            lastReported.current = key;
            const elapsed = performance.now() - ticket.startedAt;
            current.current.onPresented?.(ticket.proposal, elapsed, { ...ticket.phases, committed: Math.round(elapsed) });
        });
        return () => { animation?.cancel(); cancelAnimationFrame(raf); };
    }, [identity, presenting, sceneId, ticket]);

    const panel = (slotKey: string, style: VisualizerMode, preparing: boolean) => (
        <div key={slotKey} ref={preparing ? preparingPanel : undefined} data-stage-scene={style} data-stage-scene-preparing={preparing || undefined}
            aria-hidden={preparing || undefined} inert={preparing || undefined}
            style={{ position: 'absolute', inset: 0, opacity: preparing ? 0 : undefined,
                visibility: preparing ? 'hidden' : undefined, pointerEvents: preparing ? 'none' : undefined }}>
            <StageSharedBackdrop.Provider value={canShareStageBackdrop(style)
                ? preparing ? { active: backdrop, markReused: markBackdropReused }
                    : activeSlot.current.shareBackdrop ? { setActive: setBackdrop } : null
                : null}>
                <Readiness.Provider value={preparing ? callbacks.current.value : props.visibleReadiness ?? null}>
                    {children(style, preparing)}
                </Readiness.Provider>
            </StageSharedBackdrop.Provider>
        </div>
    );
    return <>
        {backdrop && <div data-stage-background="shared" style={{
            position: 'absolute', inset: 0, pointerEvents: 'none', isolation: 'isolate', overflow: 'hidden',
        }}><VisualizerBackgroundRenderer {...backdrop} /></div>}
        {panel(activeSlot.current.key, mode, false)}
        {incoming && panel(ticket.slotKey, proposal.style, true)}
        {presenting && shade && <div ref={layerRef} aria-hidden="true"
            style={{ position: 'absolute', inset: 0, background: '#000', opacity: 0, pointerEvents: 'none', zIndex: 15 }} />}
    </>;
}

const INITIAL_FRAME_TIMEOUT_MS = 4_200;
function whenStageVisible(durationMs: number, callback: () => void) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
        globalThis.clearTimeout(timer);
        timer = document.hidden ? undefined : globalThis.setTimeout(callback, durationMs);
    };
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
        globalThis.clearTimeout(timer);
        document.removeEventListener('visibilitychange', update);
    };
}

/**
 * Presentation-only initial scene gate. A song's candidate comes from native, not
 * audio or renderer timing. Keep the old style drawing current lyrics underneath
 * one hidden candidate. Native is the only owner of the bounded fallback decision.
 */
export function StageInitialHandoff(props: {
    identity: string;
    mode: VisualizerMode;
    baseMode: VisualizerMode;
    active: boolean;
    /** Caller has a verified automatic boundary and bounds the native decision wait. */
    waitingForDecision?: boolean;
    sceneId?: number;
    onPresented: (mode: VisualizerMode, sceneId: number, elapsedMs: number) => void;
    onFailure: (mode: VisualizerMode, sceneId: number, reason: string, retainedStyle?: VisualizerMode) => void;
    children: (mode: VisualizerMode, preparing: boolean) => ReactNode;
}) {
    const { identity, mode, baseMode, active, sceneId, children } = props;
    const automatic = sceneId !== undefined && Number.isSafeInteger(sceneId) && sceneId > 0;
    const live = useRef(props);
    useLayoutEffect(() => { live.current = props; }, [props]);
    const [accepted, setAccepted] = useState<{ mode: VisualizerMode; id: number; identity: string }>();
    const last = useRef(baseMode);
    const proven = useRef<VisualizerMode | undefined>(undefined);
    const retainedAfterFailure = useRef<{ id: number; style: VisualizerMode; identity: string } | undefined>(undefined);
    const settled = useRef<{ id: number; phase: 'success' | 'failure' } | undefined>(undefined);
    const waiting = !automatic && active && props.waitingForDecision === true;
    const waitingBase = useRef<VisualizerMode | undefined>(undefined);
    const lateRejected = useRef<{ identity: string; id: number } | undefined>(undefined);
    const [waitingExpired, setWaitingExpired] = useState(false);
    useLayoutEffect(() => {
        if (!waiting) {
            if (!automatic) { waitingBase.current = undefined; lateRejected.current = undefined; setWaitingExpired(false); }
            return;
        }
        waitingBase.current = live.current.baseMode;
        lateRejected.current = undefined;
        setWaitingExpired(false);
        const deadline = globalThis.setTimeout(() => setWaitingExpired(true), 950);
        return () => globalThis.clearTimeout(deadline);
    }, [waiting, automatic]);
    // Once the wait expires the already visible style is this song's backup, not a
    // wait indefinitely and not another renderer. Confirm or reject a late decision below.
    const sameBase = waitingBase.current === undefined || waitingBase.current === baseMode;
    const attempted = lateRejected.current;
    // A new ID after rejection is native's single validated fallback. If the prior style
    // no longer belongs to its pool, allow that fallback to draw rather than fake entitlement.
    const retainedByDeadline = automatic && waitingExpired && sameBase && !!proven.current && accepted?.id !== sceneId
        && (attempted?.identity !== identity || attempted.id === sceneId);
    const retain = automatic || (waiting && sameBase && !!proven.current);
    const visible = retain ? accepted?.mode ?? last.current : mode;
    useLayoutEffect(() => {
        if (last.current !== visible) proven.current = undefined;
        last.current = visible;
        // Manual mode/base edits remain immediate; the bounded wait cannot steal a new selection.
        if (!retain && accepted) setAccepted(undefined);
    }, [visible, retain, accepted]);
    const collect = useCallback((style: VisualizerMode, id: number, elapsedMs: number) => {
        const current = live.current;
        if (!current.active || current.sceneId !== id || current.mode !== style || document.hidden || settled.current?.id === id) return;
        settled.current = { id, phase: 'success' };
        proven.current = style;
        current.onPresented(style,id,elapsedMs);
    }, []);
    const fail = useCallback((style: VisualizerMode, id: number, reason: string) => {
        const current = live.current;
        if (!current.active || current.sceneId !== id || current.mode !== style || document.hidden || settled.current?.id === id) return;
        settled.current = { id, phase: 'failure' };
        const retained = proven.current === last.current && proven.current !== style ? proven.current : undefined;
        if (retained) retainedAfterFailure.current = { id, style: retained, identity: current.identity };
        current.onFailure(style,id,reason,retained);
    }, []);
    const ready = useCallback((ticket: StageSceneProposal) => {
        const current = live.current;
        if (current.active && current.sceneId === ticket.id && current.mode === ticket.style
            && settled.current?.id !== ticket.id)
            setAccepted({ mode: ticket.style, id: ticket.id, identity: current.identity });
    }, []);
    const failed = useCallback((ticket: StageSceneProposal, reason: string) => fail(ticket.style,ticket.id,reason), [fail]);
    const presented = useCallback((ticket: StageSceneProposal, elapsedMs: number) => collect(ticket.style,ticket.id,elapsedMs), [collect]);
    const warm = automatic && active && !retainedByDeadline && visible !== mode && settled.current?.id !== sceneId;
    const direct = automatic && active && visible === mode && accepted?.id !== sceneId;
    const proposal = warm ? { id: sceneId!, style: mode, positionMs: 0 } : undefined;
    const visibleReadiness = useMemo<StageSceneReadiness | undefined>(() => {
        // This is one readiness receipt, not extra animation/measurement during normal playback.
        if (!automatic || !active) return undefined;
        const startedAt = performance.now();
        const isLive = () => live.current.active && live.current.identity === identity && last.current === visible && !document.hidden;
        return {
            painted() {
                if (!isLive()) return;
                proven.current = visible;
                if (direct) collect(visible,sceneId!,Math.round(performance.now()-startedAt));
            },
            failed(reason = 'renderer-error') {
                if (isLive() && direct) fail(visible,sceneId!,reason);
            },
            mark() {},
        };
    }, [active, automatic, identity, visible, direct, sceneId, collect, fail]);
    useLayoutEffect(() => {
        if (!retainedByDeadline || !active || visible === mode || lateRejected.current?.identity === identity) return;
        lateRejected.current = { identity, id: sceneId! };
        fail(mode,sceneId!,'decision_delivery_timeout');
    }, [retainedByDeadline, active, identity, visible, mode, sceneId, fail]);
    useLayoutEffect(() => {
        if (!direct || settled.current?.id === sceneId) return;
        const retained = retainedAfterFailure.current;
        if (proven.current === visible) {
            if (!retainedByDeadline && (retained?.identity !== identity || retained.style !== visible || retained.id === sceneId)) return;
            // Native accepted the already-proven still-mounted renderer as this song's
            // final fallback. Confirm its visible commit; do not rebuild it to get a new signal.
            const frame = requestAnimationFrame(() => collect(visible,sceneId!,0));
            return () => cancelAnimationFrame(frame);
        }
        return whenStageVisible(INITIAL_FRAME_TIMEOUT_MS, () => {
            // Do not invent a miss for the already-visible renderer when a lease changed.
            if (proven.current !== visible) fail(visible,sceneId!,'first-frame-timeout');
        });
    }, [direct, fail, sceneId, visible, identity, collect, retainedByDeadline]);
    return <StageSceneHandoff mode={visible} enabled={active} identity={identity}
        sceneId={accepted?.identity === identity ? accepted.id : undefined} proposal={proposal} shade={false}
        visibleReadiness={visibleReadiness} preparationTimeoutMs={INITIAL_FRAME_TIMEOUT_MS}
        onReady={ready} onFailure={failed} onPresented={presented}>{children}</StageSceneHandoff>;
}
