package io.github.huleixin.tingyu.stagepro;

import java.util.LinkedHashMap;

/**
 * Local show controller, fed only by accepted native PCM observations on the player looper.
 * Media time is the Media3 playhead sampled on receipt: decoded blocks are not output timestamps.
 * Cache is process-local, sparse, bounded, and never stores audio, accents, or a chosen stage.
 */
public final class StageProShowTimeline {
    private static final int ALGORITHM = 1, MAX_TRACKS = 8, BUCKET_MS = 500, MAX_BUCKETS = 480;
    private static final long GAP_MS = 1300;
    private static final String CALM = "calm", BUILD = "build", HIGH = "high", RELEASE = "release";

    public record Event(long positionMs, String phase, double intensity, double confidence,
                        double accent, boolean replayed) {}
    private record AudioVersion(String key, String sourceVersion, long durationMs, int algorithm) {}
    private record Marker(Event event, int count, long firstMs) {}
    private static final class Observed extends LinkedHashMap<Long,Marker> {
        @Override protected boolean removeEldestEntry(java.util.Map.Entry<Long,Marker> oldest) {
            return size() > MAX_BUCKETS;
        }
    }
    private final LinkedHashMap<AudioVersion,Observed> cache = new LinkedHashMap<>(8, .75f, true) {
        @Override protected boolean removeEldestEntry(java.util.Map.Entry<AudioVersion,Observed> oldest) {
            return size() > MAX_TRACKS;
        }
    };
    private AudioVersion version;
    private Observed values;
    private long last = -1, started, candidateAt, phaseAt;
    private double fast, slow, floor, ceiling, intensity;
    private String phase = CALM, candidate = CALM;
    private boolean discontinuity = true;
    private Event current;

    /** Seek, repeat, deck/route change, mix-overlap, or observation ownership changed. */
    public void discontinuity() { discontinuity = true; current = null; }

    /** For the same loaded asset, pause freezes the last state; media-time progression is not wall time. */
    public Event current() { return current; }

    /**
     * Only compare an exact source/version/duration, not name/artist or a stripped/signed URL.
     * Blank/unknown version never reuses cached sections; runtime classification still works.
     */
    public void bind(String key, String sourceVersion, long durationMs) {
        var next = new AudioVersion(key,sourceVersion,durationMs,ALGORITHM);
        if (next.equals(version)) return;
        version = next;
        values = null;
        discontinuity();
    }

    public Event observe(long at, double rms, double shortEnergy, double longEnergy, double transientEnergy) {
        if (at < 0 || !valid(rms) || !valid(shortEnergy) || !valid(longEnergy) || !valid(transientEnergy))
            return null;
        if (!discontinuity && last == at) return current;
        double energy = .62 * shortEnergy + .25 * rms + .13 * longEnergy;
        long bucket = at / BUCKET_MS;
        if (discontinuity || at < last || at - last > GAP_MS) {
            discontinuity = false; started = last = candidateAt = phaseAt = at;
            fast = slow = floor = ceiling = energy;
            Marker known = values == null && reusable() ? loadCached(bucket) : values == null ? null : values.get(bucket);
            Event saved = trusted(known, at);
            phase = candidate = saved == null ? CALM : saved.phase;
            intensity = saved == null ? .12 : saved.intensity;
            // Do not emit accents missed before seeking, resuming or mounting.
            current = new Event(at, phase, intensity, saved == null ? 0 : saved.confidence, 0, saved != null);
            return current;
        }
        long dt = Math.max(1L, at - last);
        last = at;
        fast += (energy - fast) * follow(dt, 560);
        slow += (energy - slow) * follow(dt, 3900);
        // The initial decoder/PCM fade-in is not a musical build. Establish the
        // baseline over the first few audible seconds; no seek/lookahead assumed.
        if (at - started < 3000) {
            floor = ceiling = slow = fast;
            Event cached = trusted(values == null ? null : values.get(bucket), at);
            if (cached != null) {
                // A verified nearby marker can initialize the media section, but not re-fire hits.
                phase = candidate = cached.phase; candidateAt = at; intensity = cached.intensity;
                return current = new Event(at, phase, intensity, cached.confidence, 0, true);
            }
            phase = candidate = CALM; candidateAt = at;
            intensity += (.14 + .05 * fast - intensity) * follow(dt, 650);
            return current = new Event(at, CALM, intensity, 0, 0, false);
        }
        floor = Math.min(fast, floor + dt * .0000008);
        ceiling = Math.max(fast, ceiling - dt * .0000008);
        double range = ceiling - floor;
        double relative = clamp((fast - floor) / Math.max(.075, range));
        double slope = fast - slow;
        double confidence = clamp((at - started - 3000) / 2500.0) * clamp((range - .025) / .085);

        String requested = switch (phase) {
            case BUILD -> slope < -.037 ? RELEASE
                : confidence > .5 && relative > .71 && slope > -.014 ? HIGH : relative < .31 ? CALM : BUILD;
            case HIGH -> (slope < -.030 && relative < .76) || relative < .41 ? RELEASE : HIGH;
            case RELEASE -> slope > .040 && relative > .58 ? BUILD
                : at - phaseAt > 2700 && (relative < .28 || (at - phaseAt > 7800 && Math.abs(slope) < .020)) ? CALM : RELEASE;
            default -> confidence > .30 && slope > .032 && relative > .49 ? BUILD : CALM;
        };
        if (!requested.equals(candidate)) { candidate = requested; candidateAt = at; }
        long hold = switch (requested) { case HIGH -> 3200; case BUILD -> 480; case RELEASE -> 540; default -> 1050; };
        if (!phase.equals(candidate) && at - candidateAt >= hold) {
            phase = candidate;
            phaseAt = at;
        }
        double target = .14 + .67 * relative * confidence + .14 * clamp(slope / .17) + .05 * fast;
        if (HIGH.equals(phase)) target = Math.max(target, .54);
        intensity += (clamp(target) - intensity) * follow(dt, target > intensity ? 650 : 1000);
        double accent = clamp((transientEnergy - .10) / .90) * (.40 + .60 * relative);
        current = new Event(at,phase,clamp(intensity),confidence,accent,false);
        if (reusable() && confidence >= .62) {
            if (values == null) values = cache.computeIfAbsent(version, ignored -> new Observed());
            Marker first = values.get(bucket);
            Event marker = new Event(at, phase, current.intensity, confidence, 0, false);
            if (first == null) values.put(bucket,new Marker(marker,1,at));
            else if (at > first.event.positionMs && at - first.event.positionMs <= 350
                    && phase.equals(first.event.phase))
                values.put(bucket,new Marker(marker,Math.min(8,first.count + 1),first.firstMs));
            else if (!phase.equals(first.event.phase)) values.put(bucket,new Marker(marker,1,at));
        }
        return current;
    }

    private Marker loadCached(long bucket) {
        values = cache.get(version);
        return values == null ? null : values.get(bucket);
    }
    private boolean reusable() {
        return version != null && !version.key.isEmpty() && !version.sourceVersion.isEmpty() && version.durationMs > 0;
    }
    private static Event trusted(Marker marker, long at) {
        if (marker == null || marker.count < 2 || at < marker.firstMs || at > marker.event.positionMs + 130)
            return null;
        return marker.event;
    }
    private static double follow(long dt, int constant) { return (double) dt / (dt + constant); }
    private static boolean valid(double input) { return Double.isFinite(input) && input >= 0 && input <= 1; }
    private static double clamp(double input) { return Math.max(0,Math.min(1,input)); }
}