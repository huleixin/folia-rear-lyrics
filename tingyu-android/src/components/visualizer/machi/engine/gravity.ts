/** Machi-only optional, local orientation input. No motion data is saved or transmitted.
 * Screen position is never inferred from acceleration; offsets are relative angles only. */
export interface MachiGravityOffset {
    azimuth: number;
    elevation: number;
}

interface OrientationSample {
    beta: number;
    gamma: number;
    angle: number;
    time: number;
}
type Tuple3 = readonly [number, number, number];
const DEG = Math.PI / 180;
const ZERO: MachiGravityOffset = { azimuth: 0, elevation: 0 };
const STALE_MS = 5000; // Some WebViews suppress unchanged orientation samples.
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const dot = (a: Tuple3, b: Tuple3) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a: Tuple3, b: Tuple3): Tuple3 => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const normalize = (v: Tuple3): Tuple3 => {
    const n = Math.hypot(...v);
    return n < 1e-6 ? [0, 0, 0] : [v[0]/n, v[1]/n, v[2]/n];
};

/** Gravity direction in the current screen's coordinates, independent of compass heading. */
function screenGravity(sample: OrientationSample): Tuple3 {
    const b = sample.beta * DEG, g = sample.gamma * DEG, a = sample.angle * DEG;
    const x = -Math.sin(g) * Math.cos(b), y = Math.sin(b);
    return [x*Math.cos(a)+y*Math.sin(a), -x*Math.sin(a)+y*Math.cos(a), Math.cos(g)*Math.cos(b)];
}
const deadzone = (n: number) => Math.abs(n) <= 1.5 ? 0 : Math.sign(n) * (Math.abs(n) - 1.5);

/** One independent calibration per viewport. The rear uses a mirrored horizontal axis.
 * First valid sample is neutral. Rotation, stale data and flips recalibrate without a large camera jump. */
export class MachiGravityFilter {
    private neutral: Tuple3 | null = null;
    private right: Tuple3 = [1, 0, 0];
    private up: Tuple3 = [0, 1, 0];
    private angle = 0;
    private time = -Infinity;
    private value: MachiGravityOffset = ZERO;
    private strength: number;

    constructor(private readonly rear = false, strength = 1) {
        this.strength = this.safeStrength(strength);
    }
    /** Strength scales the filtered relative movement, not just its maximum.
     * Keep the unscaled filter state so a slider change works even with unchanged sensor samples. */
    setStrength(value: number): MachiGravityOffset {
        this.strength = this.safeStrength(value);
        return this.scaled();
    }
    private scaled(): MachiGravityOffset {
        if (this.strength === 1) return this.value;
        if (!this.strength) return ZERO;
        return { azimuth: this.value.azimuth * this.strength || 0, elevation: this.value.elevation * this.strength || 0 };
    }
    private safeStrength(n: number) { return Number.isFinite(n) ? clamp(n, 0, 1) : 1; }
    reset(): MachiGravityOffset {
        this.neutral = null;
        this.time = -Infinity;
        this.value = ZERO;
        return ZERO;
    }
    update(sample: OrientationSample): MachiGravityOffset {
        if (![sample.beta, sample.gamma, sample.angle, sample.time].every(Number.isFinite)) return this.scaled();
        if (sample.time < this.time) return this.scaled();
        const v = screenGravity(sample);
        if (!this.neutral || sample.angle !== this.angle || sample.time - this.time > STALE_MS || dot(v, this.neutral) < 0.5) {
            this.neutral = v;
            this.angle = sample.angle;
            this.time = sample.time;
            // Project screen-right onto the tangent plane. When held edge-on, use screen normal
            // as a fallback rather than dividing through a nearly singular direction.
            const axis: Tuple3 = Math.abs(v[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0];
            const k = dot(axis, v);
            this.right = normalize([axis[0]-k*v[0], axis[1]-k*v[1], axis[2]-k*v[2]]);
            this.up = normalize(cross(v, this.right));
            // Keep visual screen-up consistent if the device lies face down.
            if (this.up[1] < -0.1) this.up = [-this.up[0], -this.up[1], -this.up[2]];
            this.value = ZERO;
            return this.value;
        }
        // A bounded 30 Hz stream is sufficient; use time-based smoothing across refresh rates.
        const elapsed = sample.time - this.time;
        if (elapsed < 1000/30) return this.scaled();
        this.time = sample.time;
        const frontAzimuth = 7, frontElevation = 4;
        const rearScale = this.rear ? 0.5 : 1;
        const limitX = frontAzimuth * rearScale;
        const limitY = frontElevation * rearScale;
        const x = Math.asin(clamp(dot(v, this.right), -1, 1)) / DEG;
        const y = Math.asin(clamp(dot(v, this.up), -1, 1)) / DEG;
        const targetX = clamp(deadzone(x) * 0.55 * (this.rear ? -1 : 1), -limitX, limitX);
        const targetY = clamp(deadzone(y) * 0.45, -limitY, limitY);
        const alpha = 1 - Math.exp(-Math.min(elapsed, 150) / 150);
        const smooth = (old: number, target: number) => {
            const next = old + (target-old)*alpha;
            return Math.abs(next-target) < 0.03 ? target : next;
        };
        this.value = {
            azimuth: clamp(smooth(this.value.azimuth, targetX), -limitX, limitX) || 0,
            elevation: clamp(smooth(this.value.elevation, targetY), -limitY, limitY) || 0,
        };
        return this.scaled();
    }
}

export interface MachiGravityOptions {
    rear?: boolean;
    strength?: number;
    onOffset: (offset: MachiGravityOffset) => void;
    /** No callback means capability unknown; only a valid sample reports true. */
    onAvailable?: (available: boolean) => void;
}

export interface MachiGravitySubscription {
    setStrength(strength: number): void;
    recalibrate(): void;
    dispose(): void;
}

type Subscriber = { filter: MachiGravityFilter; onOffset: MachiGravityOptions['onOffset']; onAvailable?: MachiGravityOptions['onAvailable']; available: boolean | null; last: MachiGravityOffset };
const subscribers = new Set<Subscriber>();
let staleTimer: number | undefined;
let lastSample = -Infinity;
const currentAngle = () => window.screen?.orientation?.angle ?? Number((window as Window & { orientation?: number }).orientation ?? 0);

function emit(sub: Subscriber, next: MachiGravityOffset) {
    if (sub.last.azimuth === next.azimuth && sub.last.elevation === next.elevation) return;
    sub.last = next;
    sub.onOffset(next);
}
function emitAvailability(sub: Subscriber, next: boolean) {
    if (sub.available === next) return;
    sub.available = next;
    sub.onAvailable?.(next);
}
function startStaleWait() {
    if (!subscribers.size || document.visibilityState !== 'visible' || staleTimer !== undefined) return;
    if (!Number.isFinite(lastSample)) lastSample = performance.now();
    staleTimer = window.setTimeout(checkStale, STALE_MS);
}
function resetAll() {
    lastSample = -Infinity;
    if (staleTimer !== undefined) window.clearTimeout(staleTimer);
    staleTimer = undefined;
    for (const sub of subscribers) emit(sub, sub.filter.reset());
}
function checkStale() {
    staleTimer = undefined;
    if (!subscribers.size) return;
    const remaining = STALE_MS - (performance.now()-lastSample);
    if (remaining > 0) staleTimer = window.setTimeout(checkStale, remaining);
    else {
        for (const sub of subscribers) emitAvailability(sub, false);
        resetAll();
    }
}
function onOrientation(event: DeviceOrientationEvent) {
    const beta = event.beta, gamma = event.gamma;
    if (document.visibilityState !== 'visible') return;
    if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) {
        for (const sub of subscribers) emit(sub, sub.filter.reset());
        startStaleWait();
        return;
    }
    const time = performance.now();
    const sample = { beta, gamma, angle: currentAngle(), time };
    lastSample = time;
    for (const sub of subscribers) {
        emitAvailability(sub, true);
        emit(sub, sub.filter.update(sample));
    }
    // Hardware may stop delivering events. Don't leave a stale tilt after screen off/suspend.
    startStaleWait();
}
function onReset() { resetAll(); startStaleWait(); }
function onVisibility() { resetAll(); startStaleWait(); }

/** Attach one event stream per document, shared by concurrently active Machi viewports.
 * Caller owns visibility/lifecycle and must dispose on hide. Devices without orientation
 * samples leave the camera at neutral. No permission prompts or wake locks. */
export function subscribeMachiGravity(options: MachiGravityOptions): MachiGravitySubscription {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return { setStrength() {}, recalibrate() {}, dispose() {} };
    }
    const sub: Subscriber = { filter: new MachiGravityFilter(options.rear, options.strength), onOffset: options.onOffset, onAvailable: options.onAvailable, available: null, last: ZERO };
    if (!subscribers.size) {
        window.addEventListener('deviceorientation', onOrientation, { passive: true });
        window.screen?.orientation?.addEventListener('change', onReset);
        window.addEventListener('orientationchange', onReset);
        window.addEventListener('pagehide', resetAll);
        document.addEventListener('visibilitychange', onVisibility);
    }
    subscribers.add(sub);
    startStaleWait();
    return {
        setStrength(strength) { if (subscribers.has(sub)) emit(sub, sub.filter.setStrength(strength)); },
        recalibrate() { if (subscribers.has(sub)) emit(sub, sub.filter.reset()); },
        dispose() {
            if (!subscribers.has(sub)) return;
            subscribers.delete(sub);
            if (subscribers.size) return;
            window.removeEventListener('deviceorientation', onOrientation);
            window.screen?.orientation?.removeEventListener('change', onReset);
            window.removeEventListener('orientationchange', onReset);
            window.removeEventListener('pagehide', resetAll);
            document.removeEventListener('visibilitychange', onVisibility);
            resetAll();
        },
    };
}
