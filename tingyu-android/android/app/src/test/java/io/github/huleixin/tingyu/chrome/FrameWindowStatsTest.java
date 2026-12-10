package io.github.huleixin.tingyu.chrome;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.json.JSONObject;
import static org.junit.Assert.*;

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/FrameWindowStatsTest.java
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class FrameWindowStatsTest {
    @Test public void distributionIncludesFastFramesAndUsesEachFramesBudget() throws Exception {
        FrameWindowStats stats = new FrameWindowStats();
        for (int i=1;i<=100;i++) stats.add(i * 1000000L, 16666667L, 0, 1000000L, 2000000L);
        JSONObject result = stats.snapshot();
        assertEquals(100, result.getInt("retainedFrames"));
        assertEquals(50, result.getDouble("p50Ms"), 0);
        assertEquals(95, result.getDouble("p95Ms"), 0);
        assertEquals(99, result.getDouble("p99Ms"), 0);
        assertEquals(84, result.getInt("budgetOverruns"));
        assertEquals(1, result.getDouble("layoutMeasureMeanMs"), 0);
        assertTrue(result.getBoolean("completeWindow"));
        FrameWindowStats highRefresh = new FrameWindowStats();
        highRefresh.add(10000000, 8333333, 2, 0, 0);
        assertEquals(1, highRefresh.snapshot().getInt("budgetOverruns"));
        assertEquals(2, highRefresh.snapshot().getInt("callbackReportsLost"));
        assertFalse(highRefresh.snapshot().getBoolean("completeWindow"));
    }
    @Test public void recentWindowIsBoundedAndResetIsExplicit() throws Exception {
        FrameWindowStats stats = new FrameWindowStats();
        for (int i=0;i<5000;i++) stats.add(i * 1000000L, 16666667L, 0, 0, 0);
        JSONObject result = stats.snapshot();
        assertEquals(5000, result.getLong("observedFrames"));
        assertEquals(4096, result.getInt("retainedFrames"));
        assertEquals(4999, result.getDouble("maxMs"), 0);
        assertFalse(result.getBoolean("completeWindow"));
        JSONObject empty = new FrameWindowStats().snapshot();
        assertEquals(0, empty.getInt("retainedFrames"));
        assertTrue(empty.isNull("p99Ms"));
        assertTrue(empty.isNull("budgetOverrunRatio"));
        stats.add(-1, 16666667, 3, 0, 0);
        assertEquals(5000, stats.snapshot().getLong("observedFrames"));
        assertEquals(3, stats.snapshot().getLong("callbackReportsLost"));
    }

    @Test public void preservesSlowFrameWhenSystemDeadlineIsImplausible() throws Exception {
        FrameWindowStats s = new FrameWindowStats();
        long hz120 = 8_333_333;
        long hz60 = 16_666_667;
        long abnormal = 7_196_409_293L;
        assertEquals(0, FrameWindowStats.usableDeadline(abnormal, hz120));
        assertEquals(13_666_666, FrameWindowStats.usableDeadline(13_666_666, hz120));
        assertTrue(s.add(265_063_185,0,0,0,0,100,hz120,true));
        assertFalse(s.add(265_063_185,0,0,0,0,100,hz120,true));
        assertTrue(s.add(12_000_000,hz60,0,0,0,200,hz60,false));
        JSONObject data = s.snapshot();
        assertEquals(2,data.getInt("observedFrames"));
        assertEquals(1,data.getInt("recentBudgetFrames"));
        assertEquals(1,data.getInt("recentBeyondDisplayInterval"));
        assertEquals(1,data.getInt("rejectedSystemDeadlines"));
        assertEquals(1,data.getInt("duplicateReports"));
        assertEquals(265.063185,data.getDouble("maxMs"),0.000001);
        assertFalse(data.has("completedFramesPerSecond"));
    }

    @Test public void separatesRawDeadlineCausesAndScopesDuplicatesToOneListener() throws Exception {
        FrameWindowStats stats = new FrameWindowStats();
        long now = 1_000_000_000, hz120 = 8_333_333, vsync = 900_000_000;
        stats.attach();
        assertTrue(stats.add(10_000_000,hz120,0,1,0,vsync,hz120,true,vsync,101,now));
        assertFalse(stats.add(10_000_000,hz120,1,1,0,vsync,hz120,true,vsync,101,now));
        assertTrue(stats.add(10_000_000,hz120,0,1,0,vsync,hz120,true,vsync,102,now));
        stats.attach();
        assertTrue(stats.add(10_000_000,hz120,0,1,0,vsync,hz120,true,vsync,102,now));
        stats.add(105_000_000,100_000_000,0,1,0,vsync,hz120,true,vsync,103,now);
        stats.add(10_000_000,hz120,0,1,0,vsync,hz120,true,0,104,now);
        stats.add(10_000_000,-1,0,1,0,vsync,hz120,true,vsync,105,now);
        stats.add(10_000_000,-1,0,1,0,vsync,hz120,false,vsync,-1,now);
        JSONObject result = stats.snapshot();
        assertEquals(8,result.getLong("callbackReports"));
        assertEquals(2,result.getInt("listenerAttachments"));
        assertEquals(1,result.getLong("duplicateReports"));
        assertEquals(1,result.getLong("callbackReportsLost"));
        assertEquals(3,result.getLong("sessionBudgetFrames"));
        assertEquals(1,result.getLong("extendedSystemDeadlines"));
        assertEquals(1,result.getLong("extendedDeadlineOverruns"));
        assertEquals(1,result.getLong("invalidDeadlineClock"));
        assertEquals(1,result.getLong("missingSystemDeadlines"));
        assertEquals(1,result.getLong("unsupportedSystemDeadlines"));
        assertEquals(105,result.getDouble("maxMs"),0);
        assertEquals(103,result.getLong("rawDeadlineMaxTimelineId"));
    }

    @Test public void exposesCadenceFallbackAndSeparatesSchedulerSlipFromOutOfRangeBudget() throws Exception {
        FrameWindowStats stats = new FrameWindowStats();
        long interval = 8_333_333L;
        long intended = 100_000_000_000L;
        long slip = 483_333_314L;
        stats.add(32_000_000,slip+interval,0,0,0,intended+slip,interval,true,intended,10,intended+slip+40_000_000);
        stats.add(94_000_000,34_586_576_090L,0,0,0,intended,interval,true,intended,11,intended+100_000_000);
        JSONObject result = stats.snapshot();
        assertEquals("unavailable", result.getString("budgetEvidence"));
        assertTrue(result.isNull("budgetOverrunRatio"));
        assertEquals(1,result.getInt("extendedWithinCadenceAfterVsync"));
        assertEquals(1,result.getInt("extendedBeyondCadenceAfterVsync"));
        assertEquals(2,result.getInt("sessionBeyondDisplayInterval"));
        assertEquals(94,result.getDouble("maxMs"),0);
    }
}
