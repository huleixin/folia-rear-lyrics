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
        long visits, frames, budgetFrames, late, severe, run, maxRun, firstCount, readyCount, drawnCount;
        long cadenceFrames, cadenceOver, cadenceSevere, cadenceRun, maxCadenceRun, maxDurationNs;
        double firstMs, readyMs, drawnMs, durationNs;
        Surface(String renderer) { this.renderer = renderer; }
    }
    private final Map<String, Surface> surfaces = new LinkedHashMap<>();
    private final ArrayDeque<JSONObject> events = new ArrayDeque<>();
    // Retain the existing event objects by reference so noisy input cannot erase
    // every visit and handoff. Neither deque grows with the session length.
    private final ArrayDeque<JSONObject> routeEvents = new ArrayDeque<>();
    private long routeEventsSeen;
    private String current = "launch";
    private String previous = "launch";
    private Surface active;
    private long enteredAt,enteredAtNs;
    private final long sessionStart = android.os.SystemClock.uptimeMillis();
    private boolean awaitFrame, awaitReady, awaitDraw;
    private long duplicateSlowEvents, unattributed;

    synchronized void enter(String id,String renderer,long now){enter(id,renderer,now,now*1_000_000L);}
    synchronized void enter(String id, String renderer, long now,long nowNs) {
        if (id.equals(current) && active != null) return;
        if (!surfaces.containsKey(id) && surfaces.size() >= MAX_SURFACES) id = "other";
        if (id.equals(current) && active != null) return;
        if (active != null) { event("exit", now, now - enteredAt); active.run = 0; active.cadenceRun = 0; }
        previous = current;
        current = id;
        enteredAt = now;enteredAtNs=nowNs;
        active = surfaces.computeIfAbsent(id, ignored -> new Surface(renderer));
        active.visits++;
        awaitFrame = awaitReady = awaitDraw = true;
        event("enter", now, -1);
    }

    synchronized void contentDrawn(long now) {
        if (active == null || !awaitDraw) return;
        awaitDraw = false;
        if(now<enteredAt)return;active.drawnCount++;active.drawnMs+=now-enteredAt;
        event("compose-content-drawn",now,now-enteredAt);
    }

    synchronized void ready(long now) {
        if (active == null || !awaitReady) return;
        if (now < enteredAt) return;
        awaitReady = false;
        active.readyCount++;
        active.readyMs += now - enteredAt;
        event("model-handoff", now, now - enteredAt);
    }

    synchronized void frame(long duration, long budget, long vsyncAt, long finishedAt) {
        frame(duration, budget, vsyncAt, finishedAt, 0, 0, -1);
    }

    synchronized void frame(long duration, long budget, long vsyncAt, long finishedAt,
                            long intendedNs, long vsyncNs, long timelineId) {
        frame(duration,budget,0,vsyncAt,finishedAt,intendedNs,vsyncNs,timelineId);
    }

    synchronized void frame(long duration,long budget,long cadence,long vsyncAt,long finishedAt,
                            long intendedNs,long vsyncNs,long timelineId) {
        if (active == null || duration < 0 || vsyncAt < enteredAt || (intendedNs>0&&intendedNs<enteredAtNs)) { if(duration>=0)unattributed++; return; }
        active.frames++;
        active.durationNs+=duration;active.maxDurationNs=Math.max(active.maxDurationNs,duration);
        if(cadence>0){
            active.cadenceFrames++;
            if(duration>cadence){active.cadenceOver++;active.maxCadenceRun=Math.max(active.maxCadenceRun,++active.cadenceRun);}
            else active.cadenceRun=0;
            if(duration>2*cadence)active.cadenceSevere++;
        } else active.cadenceRun=0;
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
    synchronized void unattributedFrame(){unattributed++;}
    private long lastSlowFrameAt;
    private long lastSlowIntendedNs, lastSlowVsyncNs, lastSlowTimelineId, lastSlowDurationNs;
    private Surface lastSlowFrameSurface;

    synchronized void event(String kind, long at, double duration) {
        event(kind, at, duration, null);
    }

    synchronized void event(String kind, long at, double duration, String correlationId) {
        try {
            if (events.size() == MAX_EVENTS) events.removeFirst();
            JSONObject event = new JSONObject().put("kind", kind).put("at", at)
                .put("sinceSessionMs", Math.max(0, at-sessionStart))
                .put("surface", current).put("from", previous).put("durationMs", duration)
                .put("correlationId", correlationId);
            events.addLast(event);
            if ("enter".equals(kind) || "exit".equals(kind) || "model-handoff".equals(kind)
                || "compose-content-drawn".equals(kind) || "first-completed-window-frame".equals(kind)
                || kind.startsWith("motion-")) {
                if (routeEvents.size() >= 384) routeEvents.removeFirst();
                routeEvents.addLast(event);
                routeEventsSeen++;
            }
        } catch (Exception ignored) { }
    }

    synchronized JSONObject snapshot() {
        final JSONObject out = new JSONObject();
        final JSONArray rows = new JSONArray();
        int measured = 0;
        long attributed = 0;
        try {
            for (Map.Entry<String, Surface> entry : surfaces.entrySet()) {
                Surface r = entry.getValue();
                if (r.frames > 0) measured++;
                attributed+=r.frames;
                rows.put(new JSONObject().put("id", entry.getKey()).put("renderer", r.renderer)
                    .put("visits", r.visits).put("frames", r.frames).put("budgetFrames",r.budgetFrames)
                    .put("late",r.budgetFrames==0?JSONObject.NULL:r.late)
                    .put("severe",r.budgetFrames==0?JSONObject.NULL:r.severe)
                    .put("maxConsecutiveLate",r.budgetFrames==0?JSONObject.NULL:r.maxRun)
                    .put("deadlineCoverage",r.frames==0?JSONObject.NULL:(double)r.budgetFrames/r.frames)
                    .put("deadlineOverrunRatio",r.budgetFrames==0?JSONObject.NULL:(double)r.late/r.budgetFrames)
                    .put("cadenceFrames",r.cadenceFrames).put("cadenceOver",r.cadenceFrames==0?JSONObject.NULL:r.cadenceOver)
                    .put("cadenceSevere",r.cadenceFrames==0?JSONObject.NULL:r.cadenceSevere)
                    .put("maxConsecutiveBeyondCadence",r.cadenceFrames==0?JSONObject.NULL:r.maxCadenceRun)
                    .put("cadenceCoverage",r.frames==0?JSONObject.NULL:(double)r.cadenceFrames/r.frames)
                    .put("cadenceOverrunRatio",r.cadenceFrames==0?JSONObject.NULL:(double)r.cadenceOver/r.cadenceFrames)
                    .put("meanMs",r.frames==0?JSONObject.NULL:r.durationNs/r.frames/1e6)
                    .put("maxMs",r.frames==0?JSONObject.NULL:r.maxDurationNs/1e6)
                    .put("firstFrameSamples", r.firstCount).put("readySamples", r.readyCount)
                    .put("firstFrameMeanMs", r.firstCount == 0 ? JSONObject.NULL : r.firstMs / r.firstCount)
                    .put("readyMeanMs", r.readyCount == 0 ? JSONObject.NULL : r.readyMs / r.readyCount)
                    .put("contentDrawnSamples",r.drawnCount).put("contentDrawnMeanMs",r.drawnCount==0?JSONObject.NULL:r.drawnMs/r.drawnCount));
            }
            out.put("current", current).put("visited", surfaces.size()).put("measured", measured)
                .put("routeEvents", new JSONArray(routeEvents)).put("routeEventsSeen", routeEventsSeen)
                .put("pages", rows).put("events", new JSONArray(events)).put("duplicateSlowEvents", duplicateSlowEvents)
                .put("attributedFrames",attributed).put("unattributedFrames",unattributed)
                .put("readyEvidence","Model handoff, first completed window frame and content drawn are distinct. None alone establishes interactive readiness or physical presentation.");
        } catch (Exception ignored) { }
        return out;
    }
}
