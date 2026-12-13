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
    @Test public void timelineSharingDoesNotEraseDistinctSubmissions() throws Exception {
        FrameWindowStats stats = new FrameWindowStats();
        for (long id : new long[]{91,92,92,92,-1}) {
            long duration = id == 92 && stats.snapshot().optInt("observedFrames") >= 2 ? 201L : 200L;
            stats.add(duration,8000000L,0,10,20,2000L,8333333L,true,1000L,id,3000L);
        }
        JSONObject result = stats.snapshot();
        assertEquals(4, result.getInt("observedFrames"));
        assertEquals(1, result.getInt("duplicateReports"));
        assertEquals(3, result.getInt("sharedVsyncSubmissions"));
        assertEquals(1, result.getInt("sharedTimelineSubmissions"));
        assertEquals(.75, result.getDouble("timelineIdCoverage"), 0);
    }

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
    @Test public void api37HighRefreshReportKeepsEverySlowFrameWhenAllSystemDeadlinesAreInvalid() throws Exception {
        FrameWindowStats stats=new FrameWindowStats();long period=8_333_333L;
        stats.attach();
        for(int i=0;i<9954;i++){
            long intended=1_000_000_000L+i*period;
            boolean over=i<5858?i<3900:i-5858<2100;
            long duration=over?16_000_000L:6_000_000L;
            if(i==0)duration=151_857_060L;
            assertTrue(stats.add(duration,25_541_094_681L,0,0,0,intended,period,true,intended,i+1,intended+duration));
        }
        JSONObject r=stats.snapshot();
        assertEquals(9954,r.getLong("observedFrames"));assertEquals(4096,r.getInt("retainedFrames"));
        assertEquals(0,r.getInt("sessionBudgetFrames"));assertTrue(r.isNull("sessionDeadlineOverruns"));
        assertTrue(r.isNull("budgetOverruns"));assertTrue(r.isNull("sessionDeadlineOverrunRatio"));
        assertEquals(0,r.getDouble("sessionBudgetCoverage"),0);
        assertEquals(6000,r.getLong("sessionBeyondDisplayInterval"));assertEquals(2100,r.getLong("recentBeyondDisplayInterval"));
        assertEquals(6000.0/9954,r.getDouble("sessionBeyondDisplayIntervalRatio"),1e-9);
        assertEquals(2100.0/4096,r.getDouble("recentBeyondDisplayIntervalRatio"),1e-9);
        assertEquals(151.85706,r.getDouble("sessionMaxMs"),1e-6);assertEquals(16,r.getDouble("maxMs"),0);
        assertEquals(16,r.getInt("sessionP95MsUpperBound"));assertEquals(9954,r.getLong("extendedSystemDeadlines"));
        assertFalse(r.has("physicalDroppedFrames"));assertFalse(r.has("completedFramesPerSecond"));
    }
    @Test public void refreshModesAndIdentityAreIndependentAndOverflowSlowFramesRemainInFullSession() throws Exception {
        FrameRefreshHistory refresh=new FrameRefreshHistory();refresh.record(100,16_666_667);
        refresh.record(200,8_333_333);
        assertEquals(16_666_667,refresh.intervalFor(199));assertEquals(8_333_333,refresh.intervalFor(200));
        assertEquals(0,refresh.intervalFor(99));assertEquals(0,refresh.intervalFor(0));
        FrameWindowStats s=new FrameWindowStats();s.attach();
        assertTrue(s.add(3_000_000_000L,8_333_333,0,0,0,500,8_333_333,true,500,1,3_100_000_000L));
        assertTrue(s.add(10_000_000,8_333_333,0,0,0,500,8_333_333,true,500,2,20_000_000L));
        assertFalse(s.add(3_000_000_000L,8_333_333,0,0,0,500,8_333_333,true,500,1,3_100_000_000L));
        JSONObject r=s.snapshot();assertEquals(2,r.getInt("observedFrames"));assertEquals(1,r.getInt("duplicateReports"));
        assertEquals(1,r.getInt("sharedVsyncSubmissions"));assertEquals(3000,r.getDouble("sessionMaxMs"),0);
        assertEquals(1505,r.getDouble("sessionMeanMs"),0);assertEquals(1,r.getInt("sessionDurationOver2000MsCount"));
        assertTrue(r.isNull("sessionP95MsUpperBound"));assertEquals(2,r.getInt("sessionBeyondDisplayInterval"));
        assertEquals(0,FrameWindowStats.validatedDeadline(8_333_333,8_333_333,false,500,500,600));
    }

}
