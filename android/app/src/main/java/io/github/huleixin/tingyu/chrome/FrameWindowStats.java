package io.github.huleixin.tingyu.chrome;

import java.util.Arrays;
import org.json.JSONObject;

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/FrameWindowStats.java
/** Bounded opt-in app-frame evidence; budget overruns are not physical display jank. */
final class FrameWindowStats {
    private static final int CAPACITY = 4096;
    private final long[] total = new long[CAPACITY], budget = new long[CAPACITY],
        layout = new long[CAPACITY], draw = new long[CAPACITY], cadence = new long[CAPACITY];
    private int cursor, size;
    private long observed, lost, invalidDuration, duplicateReports, rejectedDeadline, sessionBudgetFrames, sessionLate, sessionSevere;
    private long callbacks, attachments, unsupportedDeadlines, missingDeadlines, missingCadence,
        invalidClockDeadlines, extendedDeadlines, extendedLate, uncorrelatedFrames;
    private long extendedWithinCadenceAfterVsync, extendedBeyondCadenceAfterVsync, sessionCadenceFrames, sessionBeyondCadence;
    private long largestRawDeadline, largestRawDeadlineVsyncId, largestRawDeadlineRefresh, largestRawDeadlineVsyncDelay;
    private long lastVsync, lastDuration, lastIntended, lastTimeline, lastLayout, lastDraw, lastDeadline;

    static long usableDeadline(long systemDeadline, long interval) {
        // A deadline several display cycles away is not comparable to ordinary
        // per-window scheduling. Preserve the frame, but keep it out of that denominator.
        return systemDeadline > 0 && interval > 0 && systemDeadline <= 4 * interval ? systemDeadline : 0;
    }

    synchronized void add(long duration, long deadline, int dropped, long layoutNs, long drawNs) {
        add(duration, deadline, dropped, layoutNs, drawNs, 0);
    }

    synchronized boolean add(long duration, long deadline, int dropped, long layoutNs, long drawNs, long vsyncNs) {
        return add(duration,deadline,dropped,layoutNs,drawNs,vsyncNs,0,false);
    }

    synchronized boolean add(long duration, long deadline, int dropped, long layoutNs, long drawNs,
                             long vsyncNs, long interval, boolean rejected) {
        return add(duration, deadline, dropped, layoutNs, drawNs, vsyncNs, interval, rejected,
            vsyncNs, -1, true, true);
    }

    synchronized void attach() {
        attachments++;
        lastVsync = 0;
    }

    synchronized boolean add(long duration, long rawDeadline, int dropped, long layoutNs, long drawNs,
                             long vsyncNs, long interval, boolean deadlineSupported,
                             long intendedNs, long timelineId, long callbackNs) {
        final boolean clockValid = intendedNs > 0 && vsyncNs >= intendedNs && vsyncNs <= callbackNs;
        final long budget = clockValid ? usableDeadline(rawDeadline, interval) : 0;
        return add(duration, rawDeadline, dropped, layoutNs, drawNs, vsyncNs, interval, rawDeadline > 0 && budget == 0,
            intendedNs, timelineId, deadlineSupported, clockValid);
    }

    private boolean add(long duration, long rawDeadline, int dropped, long layoutNs, long drawNs,
                        long vsyncNs, long interval, boolean rejected, long intendedNs, long timelineId,
                        boolean deadlineSupported, boolean clockValid) {
        callbacks++;
        lost += Math.max(0, dropped);
        if (duration < 0) { invalidDuration++; return false; }
        // A VSync timestamp alone can be shared by multiple rendering submissions.
        if (vsyncNs > 0 && vsyncNs == lastVsync && intendedNs == lastIntended && timelineId == lastTimeline
            && duration == lastDuration && layoutNs == lastLayout && drawNs == lastDraw && rawDeadline == lastDeadline) {
            duplicateReports++; return false;
        }
        lastVsync = vsyncNs; lastDuration = duration; lastIntended = intendedNs; lastTimeline = timelineId;
        lastLayout = layoutNs; lastDraw = drawNs; lastDeadline = rawDeadline;
        if (rejected) rejectedDeadline++;
        if (!clockValid) uncorrelatedFrames++;
        if (!deadlineSupported) unsupportedDeadlines++;
        else if (rawDeadline <= 0) missingDeadlines++;
        else if (!clockValid || rawDeadline > Long.MAX_VALUE - intendedNs) invalidClockDeadlines++;
        else if (interval <= 0) missingCadence++;
        else if (rejected) {
            extendedDeadlines++;
            if (duration > rawDeadline) extendedLate++;
            final long timeLeftAtVsync = rawDeadline - (vsyncNs - intendedNs);
            if (usableDeadline(timeLeftAtVsync, interval) > 0) extendedWithinCadenceAfterVsync++;
            else extendedBeyondCadenceAfterVsync++;
        }
        if (rawDeadline > largestRawDeadline) {
            largestRawDeadline = rawDeadline;
            largestRawDeadlineVsyncId = timelineId;
            largestRawDeadlineRefresh = interval;
            largestRawDeadlineVsyncDelay = clockValid ? vsyncNs - intendedNs : -1;
        }
        final long deadline = rejected ? 0 : Math.max(0, rawDeadline);
        if (deadline > 0) {
            sessionBudgetFrames++;
            if (duration > deadline) sessionLate++;
            if (duration > deadline * 2) sessionSevere++;
        }
        if (interval > 0) {
            sessionCadenceFrames++;
            if (duration > interval) sessionBeyondCadence++;
        }
        total[cursor] = duration; budget[cursor] = deadline;
        layout[cursor] = Math.max(0, layoutNs); draw[cursor] = Math.max(0, drawNs);
        cadence[cursor] = interval;
        cursor = (cursor + 1) % CAPACITY; size = Math.min(CAPACITY, size + 1); observed++;
        return true;
    }

    synchronized JSONObject snapshot() {
        JSONObject result = new JSONObject();
        try {
            long[] sorted = Arrays.copyOf(total, size); Arrays.sort(sorted);
            double sum = 0, layoutSum = 0, drawSum = 0;
            int over = 0, severe = 0;
            long minBudget = Long.MAX_VALUE, maxBudget = 0;
            int budgetFrames = 0, cadenceFrames = 0, cadenceOver = 0;
            for (int i = 0; i < size; i++) {
                sum += total[i]; layoutSum += layout[i]; drawSum += draw[i];
                if (budget[i] > 0) {
                    budgetFrames++;
                    if (total[i] > budget[i]) over++;
                    if (total[i] > budget[i] * 2) severe++;
                    minBudget = Math.min(minBudget, budget[i]); maxBudget = Math.max(maxBudget, budget[i]);
                }
                if (cadence[i] > 0) {
                    cadenceFrames++;
                    if (total[i] > cadence[i]) cadenceOver++;
                }
            }
            result.put("observedFrames", observed).put("retainedFrames", size).put("capacity", CAPACITY)
                .put("callbackReportsLost", lost).put("completeWindow", observed <= CAPACITY && lost == 0)
                .put("invalidDurationReports", invalidDuration).put("duplicateReports", duplicateReports)
                .put("callbackReports", callbacks).put("listenerAttachments", attachments)
                .put("uncorrelatedFrames", uncorrelatedFrames)
                .put("rejectedSystemDeadlines", rejectedDeadline)
                .put("unsupportedSystemDeadlines", unsupportedDeadlines).put("missingSystemDeadlines", missingDeadlines)
                .put("deadlinesWithoutCadence", missingCadence).put("invalidDeadlineClock", invalidClockDeadlines)
                .put("extendedSystemDeadlines", extendedDeadlines).put("extendedDeadlineOverruns", extendedLate)
                .put("extendedWithinCadenceAfterVsync", extendedWithinCadenceAfterVsync)
                .put("extendedBeyondCadenceAfterVsync", extendedBeyondCadenceAfterVsync)
                .put("rawDeadlineMaxMs", largestRawDeadline == 0 ? JSONObject.NULL : largestRawDeadline / 1e6)
                .put("rawDeadlineMaxTimelineId", largestRawDeadlineVsyncId <= 0 ? JSONObject.NULL : largestRawDeadlineVsyncId)
                .put("rawDeadlineMaxDisplayIntervalMs", largestRawDeadlineRefresh <= 0 ? JSONObject.NULL : largestRawDeadlineRefresh / 1e6)
                .put("rawDeadlineMaxVsyncDelayMs", largestRawDeadlineVsyncDelay < 0 || largestRawDeadline == 0 ? JSONObject.NULL : largestRawDeadlineVsyncDelay / 1e6)
                .put("sessionBudgetFrames", sessionBudgetFrames).put("sessionDeadlineOverruns", sessionLate)
                .put("sessionBudgetCoverage", observed == 0 ? JSONObject.NULL : (double) sessionBudgetFrames / observed)
                .put("recentBudgetCoverage", size == 0 ? JSONObject.NULL : (double) budgetFrames / size)
                .put("sessionOverTwoDeadlines", sessionSevere)
                .put("recentBudgetFrames", budgetFrames).put("recentCadenceFrames", cadenceFrames)
                .put("recentBeyondDisplayInterval", cadenceOver)
                .put("sessionCadenceFrames", sessionCadenceFrames).put("sessionBeyondDisplayInterval", sessionBeyondCadence)
                .put("recentBeyondDisplayIntervalRatio", cadenceFrames == 0 ? JSONObject.NULL : (double) cadenceOver / cadenceFrames)
                .put("budgetEvidence", observed == 0 ? "unsampled"
                    : sessionBudgetFrames == 0 ? "unavailable" : sessionBudgetFrames < observed ? "partial" : "complete")
                .put("budgetOverruns", over).put("overTwoBudgets", severe)
                .put("budgetOverrunRatio", budgetFrames == 0 ? JSONObject.NULL : (double) over / budgetFrames)
                .put("meanMs", size == 0 ? JSONObject.NULL : sum / size / 1e6)
                .put("layoutMeasureMeanMs", size == 0 ? JSONObject.NULL : layoutSum / size / 1e6)
                .put("drawMeanMs", size == 0 ? JSONObject.NULL : drawSum / size / 1e6)
                .put("p50Ms", percentile(sorted, .50)).put("p90Ms", percentile(sorted, .90))
                .put("p95Ms", percentile(sorted, .95)).put("p99Ms", percentile(sorted, .99))
                .put("maxMs", size == 0 ? JSONObject.NULL : sorted[size - 1] / 1e6)
                .put("budgetMinMs", budgetFrames == 0 ? JSONObject.NULL : minBudget / 1e6)
                .put("budgetMaxMs", budgetFrames == 0 ? JSONObject.NULL : maxBudget / 1e6)
                .put("scope", "recent completed app frames; nearest-rank percentiles; not display presentation");
        } catch (Exception ignored) { }
        return result;
    }

    private static Object percentile(long[] sorted, double fraction) {
        return sorted.length == 0 ? JSONObject.NULL : sorted[(int) Math.ceil(sorted.length * fraction) - 1] / 1e6;
    }
}
