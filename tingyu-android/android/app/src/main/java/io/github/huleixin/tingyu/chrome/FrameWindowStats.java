package io.github.huleixin.tingyu.chrome;

import java.util.Arrays;
import org.json.JSONObject;

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/FrameWindowStats.java
/** Bounded opt-in app-frame evidence; budget overruns are not physical display jank. */
final class FrameWindowStats {
    private static final int CAPACITY = 4096;
    // Full-session duration distribution uses fixed-width 1 ms bins (plus overflow),
    // never a growing per-frame list. Recent-window percentiles remain exact.
    private static final int SESSION_HIST_MAX_MS = 2000;
    private final long[] sessionHistogram = new long[SESSION_HIST_MAX_MS + 2];
    private double sessionDurationNs;
    private long sessionMaxNs, sessionCadenceSevere;
    private final long[] total = new long[CAPACITY], budget = new long[CAPACITY],
        layout = new long[CAPACITY], draw = new long[CAPACITY], cadence = new long[CAPACITY];
    private int cursor, size;
    private long observed, lost, invalidDuration, duplicateReports, rejectedDeadline, sessionBudgetFrames, sessionLate, sessionSevere;
    private long callbacks, attachments, unsupportedDeadlines, missingDeadlines, missingCadence,
        invalidClockDeadlines, extendedDeadlines, extendedLate, uncorrelatedFrames;
    private long extendedWithinCadenceAfterVsync, extendedBeyondCadenceAfterVsync, sessionCadenceFrames, sessionBeyondCadence;
    private long largestRawDeadline, largestRawDeadlineVsyncId, largestRawDeadlineRefresh, largestRawDeadlineVsyncDelay;
    private static final int IDENTITY_CAPACITY=32;
    private final long[][] identities = new long[IDENTITY_CAPACITY][7];
    private int identityCursor, identityCount;
    private long firstIntendedNs=Long.MAX_VALUE, lastIntendedNs;
    private long sharedVsyncSubmissions, timelineFrames, sharedTimelineSubmissions;
    private boolean duplicate(long vsync,long intended,long timeline,long duration,long layout,long draw,long deadline) {
        if(vsync<=0)return false;
        boolean shared=false, sharedTimeline=false;
        for(int i=0;i<identityCount;i++){
            long[] r=identities[i];
            if(timeline>0 && r[2]==timeline) sharedTimeline=true;
            if(r[0]!=vsync)continue;
            shared=true;
            if(r[1]==intended&&r[2]==timeline&&r[3]==duration&&r[4]==layout&&r[5]==draw&&r[6]==deadline)return true;
        }
        if(shared)sharedVsyncSubmissions++;
        if(sharedTimeline)sharedTimelineSubmissions++;
        long[] r=identities[identityCursor];r[0]=vsync;r[1]=intended;r[2]=timeline;r[3]=duration;r[4]=layout;r[5]=draw;r[6]=deadline;
        identityCursor=(identityCursor+1)%IDENTITY_CAPACITY;identityCount=Math.min(IDENTITY_CAPACITY,identityCount+1);
        return false;
    }

    static long usableDeadline(long systemDeadline, long interval) {
        // A deadline several display cycles away is not comparable to ordinary
        // per-window scheduling. Preserve the frame, but keep it out of that denominator.
        return systemDeadline > 0 && interval > 0 && systemDeadline <= 4 * interval ? systemDeadline : 0;
    }

    static boolean clockValid(long intended,long vsync,long callback) {
        return intended > 0 && vsync >= intended && vsync <= callback;
    }

    static long validatedDeadline(long raw,long interval,boolean supported,long intended,long vsync,long callback) {
        return supported && clockValid(intended,vsync,callback) && raw <= Long.MAX_VALUE-intended
            ? usableDeadline(raw, interval) : 0;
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
        identityCursor=identityCount=0;
    }

    synchronized boolean add(long duration, long rawDeadline, int dropped, long layoutNs, long drawNs,
                             long vsyncNs, long interval, boolean deadlineSupported,
                             long intendedNs, long timelineId, long callbackNs) {
        final boolean clockValid = clockValid(intendedNs, vsyncNs, callbackNs);
        final long budget = validatedDeadline(rawDeadline, interval, deadlineSupported, intendedNs, vsyncNs, callbackNs);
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
        if (duplicate(vsyncNs,intendedNs,timelineId,duration,layoutNs,drawNs,rawDeadline)) {
            duplicateReports++; return false;
        }
        if(timelineId>0)timelineFrames++;
        if(clockValid&&intendedNs>0){
            firstIntendedNs=Math.min(firstIntendedNs,intendedNs);lastIntendedNs=Math.max(lastIntendedNs,intendedNs);
        }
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
        final long deadline = rejected || !deadlineSupported || !clockValid ? 0 : Math.max(0, rawDeadline);
        if (deadline > 0) {
            sessionBudgetFrames++;
            if (duration > deadline) sessionLate++;
            if (duration > deadline * 2) sessionSevere++;
        }
        if (interval > 0) {
            sessionCadenceFrames++;
            if (duration > interval) sessionBeyondCadence++;
            if (duration > interval * 2) sessionCadenceSevere++;
        }
        sessionDurationNs += duration;
        sessionMaxNs = Math.max(sessionMaxNs, duration);
        final long ceilMs = duration / 1_000_000L + (duration % 1_000_000L == 0 ? 0 : 1);
        sessionHistogram[(int)Math.min(SESSION_HIST_MAX_MS + 1L, ceilMs)]++;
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
            int budgetFrames = 0, cadenceFrames = 0, cadenceOver = 0, cadenceSevere = 0;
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
                    if (total[i] > cadence[i] * 2) cadenceSevere++;
                }
            }
            result.put("observedFrames", observed).put("retainedFrames", size).put("capacity", CAPACITY)
                .put("callbackReportsLost", lost).put("completeWindow", observed > 0 && observed <= CAPACITY && lost == 0 && invalidDuration == 0)
                .put("invalidDurationReports", invalidDuration).put("duplicateReports", duplicateReports)
                .put("callbackReports", callbacks).put("listenerAttachments", attachments)
                .put("sharedVsyncSubmissions",sharedVsyncSubmissions)
                .put("timelineIdFrames",timelineFrames).put("sharedTimelineSubmissions",sharedTimelineSubmissions)
                .put("submissionIdentityWindow",IDENTITY_CAPACITY)
                .put("timelineIdCoverage",observed==0?JSONObject.NULL:(double)timelineFrames/observed)
                .put("observedIntendedVsyncSpanMs",firstIntendedNs==Long.MAX_VALUE?JSONObject.NULL:(lastIntendedNs-firstIntendedNs)/1e6)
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
                .put("sessionBudgetFrames", sessionBudgetFrames).put("sessionDeadlineOverruns", sessionBudgetFrames==0?JSONObject.NULL:sessionLate)
                .put("sessionDeadlineOverrunRatio",sessionBudgetFrames==0?JSONObject.NULL:(double)sessionLate/sessionBudgetFrames)
                .put("sessionBudgetCoverage", observed == 0 ? JSONObject.NULL : (double) sessionBudgetFrames / observed)
                .put("recentBudgetCoverage", size == 0 ? JSONObject.NULL : (double) budgetFrames / size)
                .put("sessionOverTwoDeadlines", sessionBudgetFrames==0?JSONObject.NULL:sessionSevere)
                .put("recentBudgetFrames", budgetFrames).put("recentCadenceFrames", cadenceFrames)
                .put("recentBeyondDisplayInterval", cadenceFrames==0?JSONObject.NULL:cadenceOver)
                .put("recentBeyondTwoDisplayIntervals",cadenceFrames==0?JSONObject.NULL:cadenceSevere)
                .put("sessionCadenceFrames", sessionCadenceFrames).put("sessionBeyondDisplayInterval", sessionCadenceFrames==0?JSONObject.NULL:sessionBeyondCadence)
                .put("sessionBeyondTwoDisplayIntervals",sessionCadenceFrames==0?JSONObject.NULL:sessionCadenceSevere)
                .put("sessionCadenceCoverage", observed==0?JSONObject.NULL:(double)sessionCadenceFrames/observed)
                .put("recentCadenceCoverage", size==0?JSONObject.NULL:(double)cadenceFrames/size)
                .put("sessionBeyondDisplayIntervalRatio",sessionCadenceFrames==0?JSONObject.NULL:(double)sessionBeyondCadence/sessionCadenceFrames)
                .put("recentBudgetEvidence",size==0?"unsampled":budgetFrames==0?"unavailable":budgetFrames<size?"partial":"complete")
                .put("recentBeyondDisplayIntervalRatio", cadenceFrames == 0 ? JSONObject.NULL : (double) cadenceOver / cadenceFrames)
                .put("budgetEvidence", observed == 0 ? "unsampled"
                    : sessionBudgetFrames == 0 ? "unavailable" : sessionBudgetFrames < observed ? "partial" : "complete")
                .put("budgetOverruns", budgetFrames==0?JSONObject.NULL:over).put("overTwoBudgets", budgetFrames==0?JSONObject.NULL:severe)
                .put("budgetOverrunRatio", budgetFrames == 0 ? JSONObject.NULL : (double) over / budgetFrames)
                .put("sessionMeanMs", observed==0?JSONObject.NULL:sessionDurationNs/observed/1e6)
                .put("sessionMaxMs", observed==0?JSONObject.NULL:sessionMaxNs/1e6)
                .put("sessionP50MsUpperBound",sessionPercentile(.50)).put("sessionP90MsUpperBound",sessionPercentile(.90))
                .put("sessionP95MsUpperBound",sessionPercentile(.95)).put("sessionP99MsUpperBound",sessionPercentile(.99))
                .put("sessionDurationOver2000MsCount",sessionHistogram[SESSION_HIST_MAX_MS+1])
                .put("sessionPercentileScope","Full recording observed app frames, upper bound of 1ms buckets; null if no data or quantile exceeds 2000ms. Overflow remains included in count, mean and max.")
                .put("meanMs", size == 0 ? JSONObject.NULL : sum / size / 1e6)
                .put("layoutMeasureMeanMs", size == 0 ? JSONObject.NULL : layoutSum / size / 1e6)
                .put("drawMeanMs", size == 0 ? JSONObject.NULL : drawSum / size / 1e6)
                .put("p50Ms", percentile(sorted, .50)).put("p90Ms", percentile(sorted, .90))
                .put("p95Ms", percentile(sorted, .95)).put("p99Ms", percentile(sorted, .99))
                .put("maxMs", size == 0 ? JSONObject.NULL : sorted[size - 1] / 1e6)
                .put("budgetMinMs", budgetFrames == 0 ? JSONObject.NULL : minBudget / 1e6)
                .put("budgetMaxMs", budgetFrames == 0 ? JSONObject.NULL : maxBudget / 1e6)
                .put("scope", "Recent completed app-frame duration percentiles; multiple submissions can share VSync. No physical FPS or screen presentation inferred.")
                .put("deadlineScope","System DEADLINE duration valid only for comparable cadence and valid clocks; rejected extended values retained separately. Has no fallback disguised as system deadline.")
                .put("cadenceScope","Completed app-frame TOTAL_DURATION > display period at sample; not missed vsync or physical jank.");
        } catch (Exception ignored) { }
        return result;
    }

    private Object sessionPercentile(double fraction) {
        if(observed==0)return JSONObject.NULL;
        long rank=(long)Math.ceil(observed*fraction), seen=0;
        for(int ms=0;ms<=SESSION_HIST_MAX_MS;ms++)if((seen+=sessionHistogram[ms])>=rank)return ms;
        return JSONObject.NULL;
    }

    private static Object percentile(long[] sorted, double fraction) {
        return sorted.length == 0 ? JSONObject.NULL : sorted[(int) Math.ceil(sorted.length * fraction) - 1] / 1e6;
    }
}
