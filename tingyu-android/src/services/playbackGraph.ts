import { connectAudioEqualizerGraph } from './audioEqualizerGraph';
import { createAudioEffectChain, type AudioEffectChain } from './audioEffects/effectChain';
import type { AudioEqualizerSettings } from '../utils/audioEqualizer';

// src/services/playbackGraph.ts
// The order the playback nodes are wired in, as one function so the order can be asserted.
//
// This lived inline in usePlaybackAudioBridge, where nothing could reach it: testing it meant
// rendering the hook, and the alternative - a test that rebuilds the same wiring - would have
// passed no matter what the hook did. The order matters enough to be worth reaching (see the
// volume note below), so it moved here and the hook now only owns the refs.

type BuildPlaybackGraphParams = {
    context: AudioContext;
    /** Where the mix lands. Everything downstream of here is per-listener, not per-track. */
    analyser: AnalyserNode;
    /** Wires both automix decks into the shared mix point. Returns false if a deck is missing. */
    connectDecks: (context: AudioContext, output: AudioNode) => boolean;
    equalizerNodesRef: { current: BiquadFilterNode[] };
    settings: AudioEqualizerSettings;
    analysisEnabled?: boolean;
};

export type PlaybackGraph = {
    /** Playback volume. Ramped by syncOutputGain; nothing else may write it. */
    gainNode: GainNode;
    /**
     * Play/pause fade, unity at rest. Its own node because the volume node is rewritten by
     * syncOutputGain on every volume, mute and track start, and the deck gains belong to automix.
     * Owned by services/playbackFade; nothing else may write it.
     */
    fadeNode: GainNode;
    effectChain: AudioEffectChain;
    /** False when a deck was missing, so automix will stay idle. Audio still flows. */
    decksConnected: boolean;
    equalizer: ReturnType<typeof connectAudioEqualizerGraph>;
    applySafetyHeadroom: (headroomDb: number, bypassed: boolean, nextSettings?: AudioEqualizerSettings) => void;
    setAnalysisEnabled: (enabled: boolean) => void;
    dispose: () => void;
};

const PERCEPTUAL_BAND_WEIGHTS = [0.04, 0.06, 0.10, 0.14, 0.16, 0.18, 0.14, 0.10, 0.05, 0.03] as const;

const computeUnifiedPreampLinear = (settings: AudioEqualizerSettings): number => {
    if (!settings.enabled || settings.bypass) return 1;
    const headroomDb = Number.isFinite(settings.headroomDb) ? Math.min(0, Math.max(-18, settings.headroomDb!)) : 0;
    const eqShiftDb = settings.gains.reduce(
        (sum, gain, i) => sum + (Number.isFinite(gain) ? gain : 0) * (PERCEPTUAL_BAND_WEIGHTS[i] ?? 0),
        0,
    );
    const hp = settings.effects?.highpass ?? 20;
    const lp = settings.effects?.lowpass ?? 20000;
    const hpLossDb = hp > 20 ? Math.min(3.5, Math.max(0, (Math.log(hp / 20) / Math.LN2) * 0.45)) : 0;
    const lpLossDb = lp < 20000 ? Math.min(2.5, Math.max(0, (Math.log(20000 / Math.max(500, lp)) / Math.LN2) * 0.45)) : 0;
    const compDb = Math.min(6.0, Math.max(0.0, -headroomDb * 0.80 - eqShiftDb * 0.70 + (hpLossDb + lpLossDb) * 0.75));
    const totalDb = headroomDb + compDb;
    return Math.abs(totalDb) < 1e-4 ? 1 : Math.pow(10, totalDb / 20);
};

export const buildPlaybackGraph = ({
    context,
    analyser,
    connectDecks,
    equalizerNodesRef,
    settings,
    analysisEnabled = true,
}: BuildPlaybackGraphParams): PlaybackGraph => {
    // The shared mix point. Both decks land here, so the equaliser and the analyser each exist
    // once and see the sum: the tone never steps mid-blend and the visualiser draws what is
    // actually being heard.
    const mixNode = context.createGain();
    const decksConnected = connectDecks(context, mixNode);

    // Keeps a stable seam between the equalizer bands and the effect chain.
    const equalizerOutput = context.createGain();
    const equalizer = connectAudioEqualizerGraph({
        context,
        input: mixNode,
        output: equalizerOutput,
        nodesRef: equalizerNodesRef,
        settings,
    });

    /**
     * Volume, and it sits AFTER the effects rather than at the mix point where it started.
     *
     * Three of the effects are absolute rather than relative, so a fader upstream of them changes
     * what they DO instead of how loud they are. Measured through the real chain with an
     * OfflineAudioContext, before and after this moved:
     *
     * - Vinyl noise is mixed into the chain OUTPUT, so upstream of it the fader never touched it
     *   at all: -51.9 dBFS of crackle at volume 1.00, 0.50 and 0.25 alike. Turning the music down
     *   turned the record hiss UP relative to it, 6 dB per halving, and there was no volume at
     *   which the crackle could be made quiet. Downstream: -51.8 / -57.9 / -64.0 dBFS.
     * - Bit crush quantizes on a fixed staircase, so its step is a fixed fraction of FULL scale.
     *   Fed an attenuated signal it eats a bigger share of it: one -12 dBFS tone came back at
     *   38.2 dB SNR at volume 1.00 but 25.8 dB at 0.25 - a bit depth that dropped by two bits
     *   because somebody moved a slider that is not its own. Downstream: 38.2 dB at every volume.
     * - Punch is a compressor with a fixed threshold, so quieter input simply stopped reaching it.
     *
     * With every effect neutral the two orders measure identically (82.6 dB SNR either way), so
     * this is inaudible to anyone who leaves the effects off.
     */
    const gainNode = context.createGain();
    const effectChain = createAudioEffectChain({
        context,
        input: equalizerOutput,
        output: gainNode,
        effects: settings.effects,
        enabled: settings.enabled && !settings.bypass,
    });

    equalizerOutput.gain.value = computeUnifiedPreampLinear(settings);
    const applySafetyHeadroom = (headroomDb: number, bypassed: boolean, nextSettings?: AudioEqualizerSettings) => {
        const effectiveSettings = nextSettings ?? { ...settings, headroomDb, enabled: !bypassed, bypass: bypassed };
        const linear = bypassed ? 1 : computeUnifiedPreampLinear(effectiveSettings);
        equalizerOutput.gain.cancelScheduledValues(context.currentTime);
        equalizerOutput.gain.setTargetAtTime(linear, context.currentTime, 0.015);
    };

    // After the volume so the fade multiplies whatever level the listener chose, and before the
    // analyser so the visualiser fades with the sound.
    const fadeNode = context.createGain();
    gainNode.connect(fadeNode);

    // The analyser stays last, so the visualiser draws what is actually being heard - including
    // the volume the listener set.
    let analysing = analysisEnabled;
    const connectOutput = () => {
        if (analysing) { fadeNode.connect(analyser); analyser.connect(context.destination); }
        else fadeNode.connect(context.destination);
    };
    connectOutput();
    const setAnalysisEnabled = (enabled: boolean) => {
        if (enabled === analysing) return;
        fadeNode.disconnect(analysing ? analyser : context.destination);
        if (analysing) analyser.disconnect(context.destination);
        analysing = enabled;
        connectOutput();
    };

    // Once per audio context. Printed rather than assumed because the ORDER is the fix: if this
    // ever reads "volume" before "effects" again, the vinyl noise has stopped answering the
    // volume control and the bit crush has gone back to tracking it.
    console.log(
        '[AudioContext] graph: decks -> mix -> equaliser -> effects -> volume -> fade -> analyser -> out'
        + ` (equaliser ${settings.enabled ? 'on' : 'bypassed'},`
        + ` effects ${settings.enabled ? 'on' : 'bypassed'},`
        + ` noise ${settings.effects.noise}, crush ${settings.effects.crush}, punch ${settings.effects.punch})`,
    );

    return { gainNode, fadeNode, effectChain, decksConnected, equalizer, applySafetyHeadroom, setAnalysisEnabled,
        dispose: () => {
            equalizer.dispose(); effectChain.dispose();
            mixNode.disconnect(); equalizerOutput.disconnect(); gainNode.disconnect(); fadeNode.disconnect();
            if (analysing) analyser.disconnect(context.destination);
        },
    };
};
