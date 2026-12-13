package io.github.huleixin.tingyu.chrome;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayDeque;
import java.util.LinkedHashMap;
import java.util.Map;

/** A bounded session stores surface types and numeric measurements only. */
final class PerformanceSession {
    private static final int MAX_SURFACES = 128;
    private static final int MAX_EVENTS = 96;
    private static final class Surface {
        final String renderer;
        long visits, frames, budgetFrames, late, severe, run, maxRun, firstCount, readyCount;
        double firstMs, readyMs;
        Surface(String renderer) { this.renderer = renderer; }
    }
    private final Map<String, Surface> surfaces = new LinkedHashMap<>();
    private final ArrayDeque<JSONObject> events = new ArrayDeque<>();
    private String current = "launch";
    private String previous = "launch";
    private Surface active;
    private long enteredAt;
    private final long sessionStart = android.os.SystemClock.uptimeMillis();
    private boolean awaitFrame, awaitReady, awaitDraw;
    private long duplicateSlowEvents;

    synchronized void enter(String id, String renderer, long now) {
        if (id.equals(current) && active != null) return;
        if (!surfaces.containsKey(id) && surfaces.size() >= MAX_SURFACES) id = "other";
        if (id.equals(current) && active != null) return;
        if (active != null) { event("exit", now, now - enteredAt); active.run = 0; }
        previous = current;
        current = id;
        enteredAt = now;
        active = surfaces.computeIfAbsent(id, ignored -> new Surface(renderer));
        active.visits++;
        awaitFrame = awaitReady = awaitDraw = true;
        event("enter", now, -1);
    }

    synchronized void contentDrawn(long now) {
        if (active == null || !awaitDraw) return;
        awaitDraw = false;
        event("compose-content-drawn",now,now-enteredAt);
    }

    synchronized void ready(long now) {
        if (active == null || !awaitReady) return;
        awaitReady = false;
        if (now <= enteredAt) return;
        active.readyCount++;
        active.readyMs += now - enteredAt;
        event("model-handoff", now, now - enteredAt);
    }

    synchronized void frame(long duration, long budget, long vsyncAt, long finishedAt) {
        frame(duration, budget, vsyncAt, finishedAt, 0, 0, -1);
    }

    synchronized void frame(long duration, long budget, long vsyncAt, long finishedAt,
                            long intendedNs, long vsyncNs, long timelineId) {
        if (active == null || duration < 0 || vsyncAt < enteredAt) return;
        active.frames++;
        if (budget > 0) active.budgetFrames++;
        if (budget > 0 && duration > budget) {
            active.late++;
            active.maxRun = Math.max(active.maxRun, ++active.run);
        } else active.run = 0;
        if (awaitFrame) {
            awaitFrame = false;
            active.firstCount++;
            active.firstMs += Math.max(0, finishedAt - enteredAt);
            event("first-completed-window-frame", finishedAt, finishedAt - enteredAt);
        }
        if (budget > 0 && duration > budget * 2) active.severe++;
        // Millisecond timestamps are for report presentation. Different frames can
        // finish within one millisecond and have nearly identical durations.
        if (duration >= 50_000_000L && intendedNs > 0 && vsyncNs > 0 && lastSlowFrameSurface == active
            && intendedNs == lastSlowIntendedNs && vsyncNs == lastSlowVsyncNs
            && timelineId == lastSlowTimelineId && duration == lastSlowDurationNs) {
            duplicateSlowEvents++;
            return;
        }
        if (duration >= 50_000_000L && (active.frames <= 4 || lastSlowFrameAt + 250 < finishedAt)) {
            lastSlowFrameAt = finishedAt;
            lastSlowFrameSurface = active;
            lastSlowIntendedNs = intendedNs;
            lastSlowVsyncNs = vsyncNs;
            lastSlowTimelineId = timelineId;
            lastSlowDurationNs = duration;
            event("slow-window-frame", finishedAt, duration / 1e6);
        }
    }
    private long lastSlowFrameAt;
    private long lastSlowIntendedNs, lastSlowVsyncNs, lastSlowTimelineId, lastSlowDurationNs;
    private Surface lastSlowFrameSurface;

    synchronized void event(String kind, long at, double duration) {
        event(kind, at, duration, null);
    }

    synchronized void event(String kind, long at, double duration, String correlationId) {
        try {
            if (events.size() == MAX_EVENTS) events.removeFirst();
            events.addLast(new JSONObject().put("kind", kind).put("at", at)
                .put("sinceSessionMs", Math.max(0, at-sessionStart))
                .put("surface", current).put("from", previous).put("durationMs", duration)
                .put("correlationId", correlationId));
        } catch (Exception ignored) { }
    }

    synchronized JSONObject snapshot() {
        final JSONObject out = new JSONObject();
        final JSONArray rows = new JSONArray();
        int measured = 0;
        try {
            for (Map.Entry<String, Surface> entry : surfaces.entrySet()) {
                Surface r = entry.getValue();
                if (r.frames > 0) measured++;
                rows.put(new JSONObject().put("id", entry.getKey()).put("renderer", r.renderer)
                    .put("visits", r.visits).put("frames", r.frames).put("budgetFrames",r.budgetFrames).put("late", r.late)
                    .put("severe", r.severe).put("maxConsecutiveLate", r.maxRun)
                    .put("firstFrameSamples", r.firstCount).put("readySamples", r.readyCount)
                    .put("firstFrameMeanMs", r.firstCount == 0 ? JSONObject.NULL : r.firstMs / r.firstCount)
                    .put("readyMeanMs", r.readyCount == 0 ? JSONObject.NULL : r.readyMs / r.readyCount));
            }
            out.put("current", current).put("visited", surfaces.size()).put("measured", measured)
                .put("pages", rows).put("events", new JSONArray(events)).put("duplicateSlowEvents", duplicateSlowEvents);
        } catch (Exception ignored) { }
        return out;
    }
}
