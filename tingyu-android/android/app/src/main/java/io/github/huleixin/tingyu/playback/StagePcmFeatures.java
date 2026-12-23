package io.github.huleixin.tingyu.playback;

import java.nio.ByteBuffer;
import java.util.Arrays;

/** Read-only, sample-clock analysis of already-decoded PCM. No audio is retained or transmitted. */
final class StagePcmFeatures {
    private static final int HOP_MS = 20, WINDOWS = 500, PULSE_WINDOWS = 5;
    private static final double SILENCE = .003;
    private final float[] envelope = new float[WINDOWS], bassOnset = new float[WINDOWS];
    private final int stride, windowFrames;
    private final double bassAlpha, bodyAlpha;
    // Independent low-pass states preserve energy when stereo channels have opposing phases.
    private double[] bassState, bodyState;
    private int skipFrames, phase, inWindow, windows, sampled;
    private double square, bassSquare, bodySquare, airSquare;
    private double totalBass, totalBody, totalAir, totalOnset, lastRms = -1, lastBass;
    private double pulsePower, pulseBass, pulseBody, pulseAir, pulseOnset, shortEnergy, longEnergy;
    private int pulseWindows;
    private Pulse pulse;

    StagePcmFeatures(int sampleRate) {
        stride = Math.max(1, sampleRate / 8000);
        windowFrames = Math.max(1, sampleRate * HOP_MS / 1000);
        double samplingHz = sampleRate / (double) stride;
        bassAlpha = 1 - Math.exp(-2 * Math.PI * 180 / samplingHz);
        bodyAlpha = 1 - Math.exp(-2 * Math.PI * Math.min(1750, samplingHz * .25) / samplingHz);
        skipFrames = sampleRate / 4; // Allow buffered audio around an owner change to clear.
    }

    boolean read(ByteBuffer pcm, int channels, int encoding) {
        return read(pcm, channels, encoding, true, false);
    }

    boolean read(ByteBuffer pcm, int channels, int encoding, boolean profile, boolean live) {
        if (!profile && !live) return false;
        int sampleBytes = PcmEqualizerProcessor.bytesPerSample(encoding);
        int frameBytes = channels * sampleBytes;
        if (frameBytes <= 0) return false;
        if (bassState == null) { bassState = new double[channels]; bodyState = new double[channels]; }
        int frames = pcm.remaining() / frameBytes;
        int start = pcm.position();
        int consumed = 0;
        if (skipFrames > 0) {
            consumed = Math.min(frames, skipFrames);
            skipFrames -= consumed;
        }
        boolean completed = false;
        while (consumed < frames && (live || (profile && windows < WINDOWS))) {
            int step = Math.min(frames - consumed, Math.min(windowFrames - inWindow, phase + 1));
            consumed += step;
            inWindow += step;
            phase -= step;
            if (phase < 0) {
                pcm.position(start + (consumed - 1) * frameBytes);
                for (int c = 0; c < channels; c++) {
                    double value = PcmEqualizerProcessor.readNormalizedSample(pcm, encoding);
                    if (!Double.isFinite(value)) value = 0;
                    double bass = bassState[c] += bassAlpha * (value - bassState[c]);
                    double body = bodyState[c] += bodyAlpha * (value - bodyState[c]);
                    square += value * value;
                    bassSquare += bass * bass;
                    bodySquare += (body - bass) * (body - bass);
                    airSquare += (value - body) * (value - body);
                }
                sampled++;
                phase = stride - 1;
            }
            if (inWindow == windowFrames) {
                double n = Math.max(1, (double) sampled * channels);
                double power = square / n, low = bassSquare / n, mid = bodySquare / n, high = airSquare / n;
                double rms = Math.sqrt(power), bass = Math.sqrt(low);
                double onset = Math.max(0, .54 * (bass - lastBass) + .46 * (rms - lastRms));
                // The first window has no reference; do not turn its start into a synthetic hit.
                if (lastRms < 0 || !Double.isFinite(onset)) onset = 0;
                lastRms = rms;
                lastBass = bass;
                if (profile && windows < WINDOWS) {
                    envelope[windows] = (float)rms;
                    bassOnset[windows] = windows == 0 ? 0 : (float) onset;
                    totalBass += low; totalBody += mid; totalAir += high;
                    totalOnset += bassOnset[windows];
                    if (++windows == WINDOWS) completed = true;
                }
                if (live) {
                    pulsePower += power; pulseBass += low; pulseBody += mid; pulseAir += high;
                    pulseOnset = Math.max(pulseOnset, onset);
                    // Fast and slow tracks operate on sample time, not callback cadence.
                    shortEnergy += .13 * (power - shortEnergy);
                    longEnergy += .008 * (power - longEnergy);
                    if (++pulseWindows == PULSE_WINDOWS) {
                        double absolute = Math.sqrt(pulsePower / PULSE_WINDOWS);
                        // Modest track-relative gain. Never normalize a quiet/noisy floor to full scale.
                        double gain = Math.max(.8, Math.min(2.2, .18 / Math.max(.08, Math.sqrt(longEnergy))));
                        double signal = Math.max(0, absolute - SILENCE);
                        pulse = new Pulse(liveEnergy(signal), visibleBand(pulseBass, gain),
                            // The two first-order filters overlap. Remove measured upper-band
                            // leakage from the mid envelope and compensate the upper band's rolloff.
                            visibleBand(Math.max(0, pulseBody - pulseAir * .70), gain),
                            visibleBand(pulseAir, gain * 1.45),
                            signal == 0 ? 0 : pulseOnset / (pulseOnset + Math.max(.010, Math.sqrt(longEnergy) * .27)),
                            liveEnergy(Math.sqrt(shortEnergy)), liveEnergy(Math.sqrt(longEnergy)));
                        pulseWindows = 0;
                        pulsePower = pulseBass = pulseBody = pulseAir = pulseOnset = 0;
                    }
                }
                inWindow = 0;
                square = bassSquare = bodySquare = airSquare = 0;
                sampled = 0;
            }
        }
        return completed;
    }

    Pulse takePulse() { Pulse value = pulse; pulse = null; return value; }

    // Approximate low/mid/upper-band shares from ~8 kHz PCM sampling, not calibrated FFT bins.
    record Result(Double bpm, Double energy, Double bpmConfidence, Double low, Double mid, Double high,
                  Double transientEnergy, Double dynamicRange, Double rhythmStability, long analysisMs) {}
    record Pulse(double rms, double low, double mid, double high, double transientEnergy,
                 double shortEnergy, double longEnergy) {}
    private static double visibleBand(double power, double gain) {
        return liveEnergy(Math.max(0, Math.sqrt(power / PULSE_WINDOWS) - SILENCE) * gain);
    }
    private static double clamp(double value) { return Math.max(0, Math.min(1, value)); }
    // Headroom at typical mastered RMS levels; silence stays 0, louder parts do not immediately clip.
    private static double liveEnergy(double rms) { return clamp(Math.log1p(11 * rms) / Math.log1p(6.6)); }

    /** Worker-only: fixed-size correlation and percentile work. */
    Result finish() {
        long started = System.nanoTime();
        if (windows < WINDOWS) return new Result(null,null,null,null,null,null,null,null,null,0);
        double total = 0;
        for (float value : envelope) total += value * value;
        double rms = Math.sqrt(total / WINDOWS);
        if (rms < SILENCE) return new Result(null,null,null,null,null,null,null,null,null,0);
        double energy = clamp((20 * Math.log10(rms) + 48) / 44);
        float[] sorted = envelope.clone();
        Arrays.sort(sorted);
        double spread = 20 * Math.log10(Math.max(SILENCE, sorted[450]) / Math.max(SILENCE, sorted[50]));
        double dynamicRange = clamp(spread / 40);
        double transientEnergy = clamp(totalOnset / Math.max(.01, WINDOWS * rms * .23));
        double summedBands = Math.max(1e-9, totalBass + totalBody + totalAir);
        int bestLag = 0;
        double best = .50, confidence = 0;
        double[] autocorrelation = new double[68];
        // Smooth adjacent onset windows before comparing periods. When a beat lands
        // between 20ms hops, its double must not win merely by being an integer hop.
        double onsetContrast = 20 * Math.log10(Math.max(SILENCE, sorted[490]) / Math.max(SILENCE, sorted[50]));
        if (onsetContrast >= 1.7 && totalOnset >= Math.max(.12, rms * 3.0)) {
            float[] smoothed = new float[WINDOWS];
            for (int i = 1; i < WINDOWS - 1; i++)
                smoothed[i] = .25f * bassOnset[i-1] + .5f * bassOnset[i] + .25f * bassOnset[i+1];
            for (int lag = 13; lag <= 67; lag++) {
                double xy = 0, xx = 0, yy = 0;
                for (int i = lag; i < WINDOWS; i++) {
                    double x = smoothed[i], y = smoothed[i - lag];
                    xy += x * y; xx += x * x; yy += y * y;
                }
                autocorrelation[lag] = xy / Math.sqrt(Math.max(1e-12, xx * yy));
                if (lag < 14 || lag > 66) continue;
                double score = autocorrelation[lag] - .0015 * lag;
                if (score > best) { best = score; bestLag = lag; confidence = autocorrelation[lag]; }
            }
            // Choose a faster fundamental only when the shorter period has both a
            // similarly strong peak and real, regularly spaced onsets at that lag.
            if (bestLag >= 28) {
                int half = (int)Math.round(bestLag / 2.0), candidate = half;
                for (int i = Math.max(14, half-1); i <= half+1; i++)
                    if (autocorrelation[i] > autocorrelation[candidate]) candidate = i;
                double support = autocorrelation[candidate];
                if (support >= .70 && support >= confidence - .12 && periodicSupport(candidate) >= .65) {
                    bestLag = candidate;
                    confidence = support;
                }
            }
        }
        double inferredLag = bestLag;
        if (bestLag > 0) {
            double a = autocorrelation[bestLag-1], b = autocorrelation[bestLag], c = autocorrelation[bestLag+1];
            double curvature = a - 2*b + c;
            if (curvature < -1e-5) inferredLag += Math.max(-.5, Math.min(.5, .5 * (a-c) / curvature));
        }
        return new Result(bestLag == 0 ? null : 3000.0 / inferredLag, energy,
            bestLag == 0 ? null : clamp(confidence),
            totalBass / summedBands, totalBody / summedBands, totalAir / summedBands,
            transientEnergy, dynamicRange, bestLag == 0 ? null : clamp(confidence * .7 + periodicSupport(bestLag) * .3),
            (System.nanoTime() - started + 999_999L) / 1_000_000L);
    }

    /** Count isolated, sufficiently strong onset peaks landing one period apart. */
    private double periodicSupport(int lag) {
        int supported = 0, peaks = 0;
        double threshold = totalOnset * 2.8 / WINDOWS;
        for (int i = 2; i < WINDOWS - lag - 2; i++) {
            float onset = bassOnset[i];
            if (onset < threshold || onset < bassOnset[i-1] || onset <= bassOnset[i+1]) continue;
            peaks++;
            for (int j = i + lag - 2; j <= i + lag + 2; j++) {
                if (bassOnset[j] >= threshold && bassOnset[j] >= onset * .38) { supported++; break; }
            }
        }
        return peaks == 0 ? 0 : (double)supported / peaks;
    }
}
