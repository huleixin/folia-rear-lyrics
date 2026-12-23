import type { VisualizerMode } from '../../types';

export type StageMusicPhase = 'calm' | 'build' | 'high' | 'release';
const PHASES = new Set<StageMusicPhase>(['calm', 'build', 'high', 'release']);

export type StageMusicSample = Readonly<{
    sequence?: number;
    positionMs?: number;
    ageMs?: number;
    phase?: StageMusicPhase;
    intensity?: number;
    rms: number;
    low: number;
    mid: number;
    high: number;
    transient: number;
    shortEnergy: number;
    longEnergy: number;
}>;
export type StageMusicScreen = 'front' | 'rear';
export type StageSpectrumStrength = 'soft' | 'balanced' | 'strong';
const STRENGTH = { soft: .60, balanced: 1, strong: 1.4 } as const;
export type StageMusicReceipt = {
    trackId: string;
    epoch?: string;
    outputSessionId?: string;
    generation?: number;
    stage: VisualizerMode;
    rhythm?: boolean;
    spectrumStrength?: StageSpectrumStrength;
    music?: StageMusicSample;
};
type FullReceipt = StageMusicReceipt & { epoch: string; outputSessionId: string; generation: number };
export type StageMusicChannels = Readonly<Record<string, number>>;
export type StageMusicProof = {
    screen: StageMusicScreen;
    trackId: string;
    epoch: string;
    outputSessionId: string;
    generation: number;
    style: VisualizerMode;
    channels: StageMusicChannels;
};
type Input = { receipt: FullReceipt; sample: StageMusicSample; expires: number };
const INPUT: Partial<Record<StageMusicScreen, Input>> = {};
const KEYS = ['rms', 'low', 'mid', 'high', 'transient', 'shortEnergy', 'longEnergy'] as const;
export type StageMusicFrame = Record<typeof KEYS[number], number> & { mix: number; impulse: number; phase?: StageMusicPhase; intensity: number; budget: number };
const ZERO: StageMusicFrame = { rms: 0, low: 0, mid: 0, high: 0, transient: 0, shortEnergy: 0, longEnergy: 0, mix: 0, impulse: 0, intensity: 0, budget: 1 };
const bounded = (n: number) => Math.min(1, Math.max(0, n));
const sameReceipt = (a: StageMusicReceipt, b: StageMusicReceipt) =>
    a.trackId === b.trackId && a.epoch === b.epoch && a.outputSessionId === b.outputSessionId
    && a.generation === b.generation && a.stage === b.stage;
const isFull = (receipt: StageMusicReceipt): receipt is FullReceipt =>
    !!receipt.trackId && !!receipt.epoch && !!receipt.outputSessionId && Number.isSafeInteger(receipt.generation);

/** Ingest outside React. Clock-only snapshots carrying the same PCM sample must not keep it alive. */
export function publishStageMusic(screen: StageMusicScreen, receipt?: StageMusicReceipt | null, now = performance.now()) {
    if (!receipt?.rhythm || !receipt.music || !isFull(receipt)) {
        delete INPUT[screen];
        return;
    }
    const sample = receipt.music;
    if (!KEYS.every(key => typeof sample[key] === 'number' && Number.isFinite(sample[key]))) {
        delete INPUT[screen];
        return;
    }
    const old = INPUT[screen];
    if (old && sameReceipt(old.receipt, receipt)) {
        if (sample.sequence !== undefined && old.sample.sequence !== undefined && sample.sequence <= old.sample.sequence) {
            // A successful UI setting can accompany the same PCM packet; update only the envelope gain.
            if (sample.sequence === old.sample.sequence && receipt.spectrumStrength !== old.receipt.spectrumStrength) {
                old.receipt = receipt;
            }
            return;
        }
        if (sample.sequence === undefined && sample.phase === old.sample.phase && sample.intensity === old.sample.intensity
            && KEYS.every(key => sample[key] === old.sample[key])) return;
    }
    const age = typeof sample.ageMs === 'number' && Number.isFinite(sample.ageMs) ? Math.max(0, sample.ageMs) : 0;
    const maxAge = screen === 'rear' ? 670 : 415;
    if (age >= maxAge) { delete INPUT[screen]; return; }
    INPUT[screen] = { receipt, sample, expires: now + maxAge - age };
}

export type StageMusicBinding = {
    screen: StageMusicScreen;
    receipt: StageMusicReceipt;
    limited?: boolean;
    /** Use the unshifted playback clock; lyric calibration must not shift the spectrum. */
    mediaPositionMs?: () => number;
    report: (proof: StageMusicProof) => void;
};

/** One filter per existing drawing loop. Lyric time is not input and is never changed here. */
export class StageMusicDrawing {
    private binding?: StageMusicBinding;
    private bands: StageMusicFrame = { ...ZERO };
    private drawnAt = -Infinity;
    private reportAt = -Infinity;
    private isActive = false;
    private frozenInput?: Input;

    bind(binding?: StageMusicBinding) {
        if (!binding && !this.binding) return;
        if (!binding || !this.binding || !sameReceipt(this.binding.receipt, binding.receipt)
            || this.binding.screen !== binding.screen) {
            this.bands = { ...ZERO };
            this.frozenInput = undefined;
            this.drawnAt = this.reportAt = -Infinity;
            this.isActive = false;
        }
        this.binding = binding;
    }

    read(frozen: boolean, now = performance.now()): Readonly<StageMusicFrame> | undefined {
        const binding = this.binding;
        if (!binding) return undefined;
        const input = INPUT[binding.screen];
        const mediaMs = binding.mediaPositionMs?.();
        const observedMs = input?.sample.positionMs;
        // This is an observed player clock (not exact buffer PTS). Allow bridge/render
        // delay, but never reuse a pulse from the other side of a seek.
        const inPlaybackWindow = !Number.isFinite(mediaMs) || !Number.isFinite(observedMs)
            || (mediaMs! >= observedMs! - 300 && mediaMs! <= observedMs! + (binding.screen === 'rear' ? 700 : 520));
        const matchesOutput = input && sameReceipt(input.receipt, binding.receipt);
        if (frozen || !matchesOutput || !inPlaybackWindow) {
            // A media boundary (pause, hide, switched output, or seek) is not a
            // musical fade. Drop the old envelope before painting the new scene.
            if (frozen || !inPlaybackWindow) this.frozenInput = input;
            if (this.isActive) this.bands = { ...ZERO };
            this.isActive = false;
            this.drawnAt = -Infinity;
            return undefined;
        }
        const fresh = input !== this.frozenInput && now <= input.expires;
        if (!fresh && !this.isActive) return undefined;
        const dt = Math.max(0, Math.min(90, now - this.drawnAt));
        this.drawnAt = now;
        // A rear pulse has already been shaped by the service's own quality policy.
        const intensity = STRENGTH[(fresh ? input.receipt.spectrumStrength : binding.receipt.spectrumStrength) ?? 'balanced'] ?? 1;
        this.bands.impulse = fresh ? bounded(input.sample.transient) : 0;
        this.bands.mix += ((fresh ? 1 : 0) - this.bands.mix) * (1 - Math.exp(-dt / (fresh ? 180 : 330)));
        this.bands.phase = fresh && PHASES.has(input.sample.phase!) ? input.sample.phase : undefined;
        this.bands.budget = binding.limited ? .63 : binding.screen === 'rear' ? .84 : 1;
        const score = fresh
            ? (typeof input.sample.intensity === 'number' && Number.isFinite(input.sample.intensity)
                ? bounded(input.sample.intensity)
                : bounded(input.sample.shortEnergy * .78 + input.sample.longEnergy * .22))
            : 0;
        this.bands.intensity += (score * this.bands.budget - this.bands.intensity) *
            (1 - Math.exp(-dt / (score * this.bands.budget > this.bands.intensity ? 420 : 720)));
        let magnitude = Math.max(this.bands.mix, this.bands.intensity);
        for (const key of KEYS) {
            const next = fresh ? bounded(input.sample[key]) * intensity : 0;
            const current = this.bands[key];
            const tc = next > current ? (key === 'transient' ? 28 : 67) : (key === 'transient' ? 215 : 245);
            const value = current + (Math.min(1, next) - current) * (1 - Math.exp(-dt / tc));
            this.bands[key] = value;
            magnitude = Math.max(magnitude, value);
        }
        this.isActive = !!fresh || magnitude > .008;
        return this.isActive ? this.bands : undefined;
    }

    /** Call only after the style used the channels, not at the bridge/payload arrival. */
    applied(style: VisualizerMode, channels: StageMusicChannels, now = performance.now()) {
        const binding = this.binding;
        if (!binding || !this.isActive || now - this.reportAt < 1000) return;
        const input = INPUT[binding.screen];
        if (!input || !sameReceipt(input.receipt, binding.receipt) || input.expires < now || style !== input.receipt.stage) return;
        this.reportAt = now;
        const { trackId, outputSessionId, epoch, generation } = input.receipt;
        try { binding.report({ screen: binding.screen, trackId, outputSessionId, epoch, generation, style, channels }); }
        catch { /* Optional diagnostics never interrupt an actual frame. */ }
    }
}

/** Trigger one decoration for each verified impulse edge. A visual tail is not an audio event. */
export class StageMusicOnset {
    private armed = true;
    private at = -Infinity;
    constructor(private readonly cooldown: number) {}

    reset(waitForQuiet = false) { this.armed = !waitForQuiet; this.at = -Infinity; }

    step(time: number, impulse: number) {
        if (impulse < .12) this.armed = true;
        if (!this.armed || impulse <= .22) return false;
        this.armed = false;
        if (time - this.at < this.cooldown) return false;
        this.at = time;
        return true;
    }
}
