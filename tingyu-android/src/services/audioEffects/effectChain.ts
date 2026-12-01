import {
    DEFAULT_AUDIO_EFFECT_SETTINGS,
    isNeutralAudioEffects,
    normalizeAudioEffects,
    type AudioEffectSettings,
} from '../../utils/audioEffects';
import { createBitCrushCurve, createSaturationCurve } from './effectSources';
import { createNoiseBranch } from './noiseBranch';
import { createReverbBranch } from './reverbBranch';
import { createWowBranch } from './wowBranch';
import { dbToLinear, rampParam } from './effectParams';
import { connectAudioEffectNodes, createAudioEffectNodes, disconnectAudioEffectNodes } from './effectNodes';

// src/services/audioEffects/effectChain.ts
// Owns the post-EQ effect chain: cutoff filters, saturation, bit crush, wow/flutter,
// vinyl noise, stereo width, dynamics and reverb, without routing audio through React.

type CreateAudioEffectChainParams = {
    context: AudioContext;
    input: AudioNode;
    output: AudioNode;
    effects: AudioEffectSettings;
    enabled: boolean;
};

export type AudioEffectChain = {
    apply: (effects: AudioEffectSettings, enabled: boolean) => void;
    dispose: () => void;
};

// Creates the effect chain between two existing nodes and returns a handle for later updates.
const createActiveAudioEffectChain = ({
    context,
    input,
    output,
    effects,
    enabled,
}: CreateAudioEffectChainParams): AudioEffectChain => {
    const nodes = createAudioEffectNodes(context);
    connectAudioEffectNodes(nodes, input, output);

    const reverb = createReverbBranch(context, nodes);
    const noise = createNoiseBranch(context, nodes);
    const wow = createWowBranch(context, nodes);
    let lastDrive = -1;
    let lastCrush = -1;
    let bypassed = false;

    const safeDisconnect = (from: AudioNode, to: AudioNode) => {
        try {
            from.disconnect(to);
        } catch {
            // The edge may already be gone after a previous bypass or branch teardown.
        }
    };

    const setBypassed = (nextBypassed: boolean) => {
        if (nextBypassed === bypassed) return;
        if (nextBypassed) {
            safeDisconnect(input, nodes.highpass);
            safeDisconnect(nodes.dry, output);
            safeDisconnect(nodes.wet, output);
            safeDisconnect(nodes.noiseGain, output);
            input.connect(output);
        } else {
            safeDisconnect(input, output);
            input.connect(nodes.highpass);
            nodes.dry.connect(output);
            nodes.wet.connect(output);
            nodes.noiseGain.connect(output);
        }
        bypassed = nextBypassed;
    };

    // Maps normalized settings onto every stage; a disabled chain falls back to the neutral set.
    const apply = (nextEffects: AudioEffectSettings, nextEnabled: boolean) => {
        const active = nextEnabled ? normalizeAudioEffects(nextEffects) : DEFAULT_AUDIO_EFFECT_SETTINGS;
        setBypassed(!nextEnabled || isNeutralAudioEffects(active));

        rampParam(context, nodes.highpass.frequency, active.highpass);
        rampParam(context, nodes.lowpass.frequency, Math.min(active.lowpass, context.sampleRate * 0.475));

        if (active.drive !== lastDrive) {
            lastDrive = active.drive;
            nodes.drive.curve = createSaturationCurve(active.drive);
        }
        if (active.crush !== lastCrush) {
            lastCrush = active.crush;
            nodes.crush.curve = createBitCrushCurve(active.crush);
        }

        wow.set(active.wow);
        noise.set(active.noise);
        reverb.set(active.space);

        const direct = (1 + active.width) / 2;
        const cross = (1 - active.width) / 2;
        rampParam(context, nodes.leftDirect.gain, direct);
        rampParam(context, nodes.rightDirect.gain, direct);
        rampParam(context, nodes.leftCross.gain, cross);
        rampParam(context, nodes.rightCross.gain, cross);

        const punchThreshold = -14 - active.punch * 10;
        const punchRatio = 1 + active.punch * 2.5;
        rampParam(context, nodes.compressor.threshold, punchThreshold);
        rampParam(context, nodes.compressor.ratio, punchRatio);
        rampParam(context, nodes.compressor.knee, 30 - active.punch * 18);
        // Match loudness around a -14 dBFS body level so enabling punch does not drop overall volume.
        const refDb = -14;
        const refAttn = refDb > punchThreshold ? punchThreshold + (refDb - punchThreshold) / punchRatio - refDb : 0;
        rampParam(context, nodes.makeup.gain, dbToLinear(-refAttn + active.punch * 1.2));
    };

    apply(effects, enabled);

    return {
        apply,
        dispose: () => {
            if (bypassed) safeDisconnect(input, output);
            wow.dispose();
            noise.dispose();
            reverb.dispose();
            disconnectAudioEffectNodes(nodes, input);
        },
    };
};


/** Disabled/neutral effects allocate no DSP nodes, curves, delay buffers or generators. */
export const createAudioEffectChain = (options: CreateAudioEffectChainParams): AudioEffectChain => {
    let active: AudioEffectChain | null = null;
    let direct = true;
    options.input.connect(options.output);
    const apply = (effects: AudioEffectSettings, enabled: boolean) => {
        const needed = enabled && !isNeutralAudioEffects(normalizeAudioEffects(effects));
        if (!needed) {
            if (active) { active.dispose(); active = null; }
            if (!direct) { options.input.connect(options.output); direct = true; }
        } else {
            if (direct) { options.input.disconnect(options.output); direct = false; }
            if (!active) active = createActiveAudioEffectChain({ ...options, effects, enabled: true });
            else active.apply(effects, true);
        }
    };
    apply(options.effects, options.enabled);
    return { apply, dispose: () => {
        active?.dispose(); active = null;
        if (direct) { options.input.disconnect(options.output); direct = false; }
    } };
};
