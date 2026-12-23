import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { create } from 'zustand';
import { isAndroidNativeRuntime } from '../utils/platform';
import type { VisualizerMode } from '../types';
import type { OutputIdentity } from './playbackOutputIdentity';
import { publishStageMusic, type StageMusicProof, type StageMusicSample, type StageSpectrumStrength } from '../components/visualizer/stageMusicSignal';
import type { StageSceneProposal } from '../components/visualizer/StageSceneHandoff';
import { STAGE_SCENE_MODULES } from '../components/visualizer/stageSceneModules';
import { isBuiltinVisualizerMode } from '../types/visualizerModes';

export type StageProDisplayOutput = {
    trackId: string;
    stage: VisualizerMode;
    /** Native initial choice for a verified installed workshop stage; stage remains the known builtin fallback. */
    workshopStageId?: string;
    /** Native verified data-only descriptor, paired atomically with the initial song receipt. */
    workshopDescriptor?: unknown;
    mode: 'fixed' | 'random' | 'smart';
    reason: string;
    status?: 'manual' | 'matched' | 'fallback' | 'analyzing' | 'fixed' | 'random';
    rhythmSupported?: boolean;
    musicSupported?: boolean;
    rhythmUnavailable?: string;
    rhythm?: boolean;
    spectrumStrength?: StageSpectrumStrength;
    showSwitch?: boolean;
    showMain?: VisualizerMode;
    showScene?: boolean;
    sceneProposal?: StageSceneProposal;
    sceneId?: number;
    epoch?: string;
    outputSessionId?: string;
    generation?: number;
    params?: Readonly<Record<string, unknown>>;
    music?: StageMusicSample;
};
type StageProRuntimeDocument = {
    revision: number;
    entitled: boolean;
    installed: boolean;
    showSwitchAvailable?: boolean;
    screens?: Partial<Record<'front' | 'rear', { mode?: string; configured?: boolean; showSwitch?: boolean }>>;
    outputs?: Partial<Record<'front' | 'rear', StageProDisplayOutput | null>>;
};
type StageProRuntimePulse = Pick<StageProRuntimeDocument, 'revision' | 'outputs'>;
export type StageProCachedEvidence = { trackId: string; bpm?: number; energy?: number; genre?: string };
export const stageProRuntime = registerPlugin<{
    runtimeState(): Promise<StageProRuntimeDocument>;
    runtimeAction(request: Record<string, unknown>): Promise<StageProRuntimeDocument | { error: string }>;
    features(request: StageProCachedEvidence): Promise<unknown>;
    addListener(name: 'runtimeChanged', callback: (state: StageProRuntimeDocument) => void): Promise<PluginListenerHandle>;
    addListener(name: 'runtimeOutput', callback: (state: StageProRuntimePulse) => void): Promise<PluginListenerHandle>;
}>('TingyuStageProPack');
export const useStageProRuntimeDocument = create<{ document: StageProRuntimeDocument | null; previousFront?: StageProDisplayOutput }>(() => ({ document: null }));
let visible = false;
let visibilityRequest: Promise<unknown> | undefined;
let sentVisibility: boolean | undefined;
let disposed = true;
let applyNativeReply: ((document: StageProRuntimeDocument) => void) | undefined;
/** Apply acknowledged settings before the editor drops its transient display value. */
export async function runStageProEditorAction(request: Record<string,unknown>) {
    const receiver = applyNativeReply;
    const reply = await stageProRuntime.runtimeAction(request);
    if (receiver === applyNativeReply && 'revision' in reply) receiver?.(reply);
    return reply;
}
let sentShowRenderers = '';
let hasSentShowRenderers = false;
const reducedShow = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
const canPrepareFrontScene = (doc: StageProRuntimeDocument | null) => !disposed && visible && !reducedShow()
    && doc?.showSwitchAvailable === true && doc.entitled && doc.installed
    && doc.screens?.front?.mode === 'smart' && doc.screens.front.showSwitch === true;
function syncShowRenderers() {
    if (disposed) return;
    const doc = useStageProRuntimeDocument.getState().document;
    if (doc?.showSwitchAvailable !== true && !hasSentShowRenderers) return;
    const enabled = canPrepareFrontScene(doc);
    // This handshake advertises supported renderer IDs, not loaded canvases. The actual
    // selected target starts lazy imports only after a native proposal reaches the handoff.
    const styles = enabled ? [...STAGE_SCENE_MODULES] : [];
    const signature = styles.join(',');
    if (signature !== sentShowRenderers || !hasSentShowRenderers) {
        sentShowRenderers = signature;
        hasSentShowRenderers = true;
        void stageProRuntime.runtimeAction({ op: 'show-renderers', screen: 'front', styles })
            .catch(() => { hasSentShowRenderers = false; });
    }

}

export function getMatchingStageProOutput(doc: StageProRuntimeDocument | null, trackId: string | null, held?: StageProDisplayOutput, identity?: OutputIdentity) {
    if (!trackId || !doc?.entitled || !doc.installed) return null;
    const matches = (output: StageProDisplayOutput | undefined | null) => output?.trackId === trackId
        && isBuiltinVisualizerMode(output.stage)
        && (!identity?.sessionId || !identity.epoch || (identity.songKey === trackId && output.outputSessionId === identity.sessionId && output.epoch === identity.epoch));
    const front = doc.outputs?.front;
    return matches(front) ? front! : matches(held) ? held! : null;
}

/** Workshop descriptors require a complete committed output identity, unlike legacy builtin fallback. */
export function getMatchingWorkshopStageOutput(doc:StageProRuntimeDocument|null,identity?:OutputIdentity){
    if(!identity?.sessionId||!identity.songKey||!identity.epoch)return null;
    const output=getMatchingStageProOutput(doc,identity.songKey,undefined,identity);
    return output?.workshopStageId?output:null;
}
function flushVisibility() {
    if (visibilityRequest || sentVisibility === visible || !isAndroidNativeRuntime()) return;
    const sent = visible;
    const receiver = applyNativeReply;
    visibilityRequest = stageProRuntime.runtimeAction({ op: 'visibility', screen: 'front', active: sent })
        .then(reply => {
            if (reply && 'error' in reply) return;
            sentVisibility = sent;
            if (reply && 'revision' in reply) receiver?.(reply);
        })
        .catch(() => {})
        .finally(() => {
            visibilityRequest = undefined;
            if (visible !== sent) flushVisibility();
        });
}

export function setFrontStageProVisible(active: boolean) {
    visible = active;
    if (!active) publishStageMusic('front');
    flushVisibility();
    syncShowRenderers();
}

export function startFrontStageProRuntime() {
    if (!isAndroidNativeRuntime()) return () => {};
    disposed = false;
    let cancelled = false;
    const handles: PluginListenerHandle[] = [];
    let fullRevision = -1;
    let latestPulse: StageProRuntimePulse | undefined;
    let musicRevision = -1;
    const motionPreference = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    motionPreference?.addEventListener?.('change', syncShowRenderers);
    const publish = (document: StageProRuntimeDocument, pulseOnly = false) => {
        if (cancelled || !Number.isFinite(document.revision)) return;
        if (!document.entitled || !document.installed) publishStageMusic('front');
        if (document.revision > musicRevision) {
            musicRevision = document.revision;
            publishStageMusic('front', visible && document.entitled && document.installed ? document.outputs?.front : null);
        }
        const { music: _music, ...front } = document.outputs?.front ?? {};
        const incoming = document.outputs?.front ? front as StageProDisplayOutput : document.outputs?.front;
        useStageProRuntimeDocument.setState(state => {
            if (pulseOnly && state.document && document.revision <= state.document.revision) return state;
            const previous = state.document?.outputs?.front;
            const sameFront = previous === incoming || (!!previous && !!incoming && JSON.stringify(previous) === JSON.stringify(incoming));
            // The movie-frame pulse is consumed off the React/store path above; only semantic selection changes notify subscribers.
            if (pulseOnly && sameFront) return state;
            const previousFront = document.entitled && document.installed && incoming
                ? previous && (previous.trackId !== incoming.trackId || previous.epoch !== incoming.epoch) ? previous : state.previousFront
                : undefined;
            // A rear-only change should never allocate a new prop bundle on the front renderer.
            const nextDocument = { ...document, outputs: { ...document.outputs,
                front: sameFront ? previous : incoming } };
            return { document: nextDocument, previousFront };
        });
    };
    const acceptFull = (document: StageProRuntimeDocument) => {
        if (cancelled || !Number.isFinite(document.revision) || document.revision <= fullRevision) return;
        fullRevision = document.revision;
        const current = useStageProRuntimeDocument.getState().document;
        const recoveredEntitlement = document.entitled && !current?.entitled;
        const pulse = latestPulse;
        if (pulse && pulse.revision <= document.revision) latestPulse = undefined;
        publish(pulse && pulse.revision > document.revision ? { ...document, revision: pulse.revision, outputs: pulse.outputs } : document);
        syncShowRenderers();
        if (recoveredEntitlement) {
            if (visibilityRequest) void visibilityRequest.then(flushVisibility);
            else flushVisibility();
        }
    };
    applyNativeReply = acceptFull;
    const acceptPulse = (pulse: StageProRuntimePulse) => {
        if (cancelled || !Number.isFinite(pulse.revision) || pulse.revision <= fullRevision
            || (latestPulse && pulse.revision <= latestPulse.revision)) return;
        latestPulse = pulse;
        const current = useStageProRuntimeDocument.getState().document;
        if (current) publish({ ...current, ...pulse }, true);
    };
    const register = async (registration: Promise<PluginListenerHandle>) => {
        try {
            const handle = await registration;
            if (cancelled) await handle.remove();
            else handles.push(handle);
        } catch { /* Native feature unavailable; keep the original renderer selection. */ }
    };
    void Promise.all([
        register(stageProRuntime.addListener('runtimeChanged', acceptFull)),
        register(stageProRuntime.addListener('runtimeOutput', acceptPulse)),
    ]).then(() => cancelled ? undefined : stageProRuntime.runtimeState().then(acceptFull)).catch(() => {});
    flushVisibility();
    return () => {
        cancelled = true;
        disposed = true;
        motionPreference?.removeEventListener?.('change', syncShowRenderers);
        hasSentShowRenderers = false;
        if (applyNativeReply === acceptFull) applyNativeReply = undefined;
        for (const handle of handles) void handle.remove().catch(() => {});
        setFrontStageProVisible(false);
        publishStageMusic('front');
        useStageProRuntimeDocument.setState({ document: null, previousFront: undefined });
    };
}

/** The already-loaded or speculative next track can contribute an AutoMix profile without starting any analysis. */
export function offerStageProFeatures(evidence: StageProCachedEvidence) {
    if (!disposed) void stageProRuntime.features(evidence).catch(() => {});
}


export function reportFrontStageMusic(proof: StageMusicProof) {
    if (!disposed && visible) void stageProRuntime.runtimeAction({ op: 'renderApplied', ...proof }).catch(() => {});
}

export function reportFrontSceneAction(
    op: 'show-render-ready' | 'show-render-failed' | 'show-render-presented',
    output: StageProDisplayOutput,
    proposal: StageSceneProposal,
    reason?: string,
    elapsedMs?: number,
    retainedStyle?: VisualizerMode,
) {
    if (disposed || !visible || (op === 'show-render-ready' && document.hidden)) return;
    // A React layout may still describe the prior snapshot during a bridge callback. Recheck the
    // latest native revision here; native independently rechecks lease/sequence and media time.
    const current = useStageProRuntimeDocument.getState().document;
    const active = current?.outputs?.front;
    if (!current?.entitled || !current.installed || !active || active.trackId !== output.trackId
        || active.epoch !== output.epoch || active.outputSessionId !== output.outputSessionId
        || active.generation !== output.generation
        || (op === 'show-render-ready' ? active.sceneProposal?.id !== proposal.id
            : active.sceneId !== proposal.id && active.sceneProposal?.id !== proposal.id)) return;
    const receiver = applyNativeReply;
    void stageProRuntime.runtimeAction({ op, screen: 'front', sceneId: proposal.id,
        style: proposal.style, trackId: output.trackId, epoch: output.epoch,
        outputSessionId: output.outputSessionId, generation: output.generation, reason, elapsedMs, retainedStyle,
    }).then(reply => {
        if (receiver === applyNativeReply && reply && 'revision' in reply) receiver?.(reply);
    }).catch(() => { /* The scene watchdog and native expiry preserve the outgoing renderer. */ });
}
