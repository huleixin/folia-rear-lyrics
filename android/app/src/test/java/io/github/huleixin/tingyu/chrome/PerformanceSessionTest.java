package io.github.huleixin.tingyu.chrome;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.json.JSONObject;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class PerformanceSessionTest {
    @Test public void rejectsQueuedFramesFromThePreviousRouteAndCountsDeadlineStreaks() throws Exception {
        PerformanceSession session = new PerformanceSession();
        session.enter("home", "compose-bridge", 100);
        session.frame(10_000_000, 16_666_667, 100, 110);
        session.enter("search", "compose-bridge", 120);
        session.frame(40_000_000, 16_666_667, 101, 141);
        session.frame(20_000_000, 8_333_333, 121, 141);
        session.frame(10_000_000, 8_333_333, 122, 142);
        session.ready(152);
        session.ready(170);
        JSONObject row = session.snapshot().getJSONArray("pages").getJSONObject(1);
        assertEquals(2, row.getInt("frames"));
        assertEquals(2, row.getInt("maxConsecutiveLate"));
        assertEquals(1, row.getInt("severe"));
        assertEquals(21, row.getDouble("firstFrameMeanMs"), 0);
        assertEquals(32, row.getDouble("readyMeanMs"), 0);
        assertEquals(1, row.getInt("readySamples"));
    }

    @Test public void limitsDistinctPagesAndEvents() throws Exception {
        PerformanceSession session = new PerformanceSession();
        for (int i=0; i<500; i++) session.enter("route-"+i, "compose", i);
        assertTrue(session.snapshot().getInt("visited") <= 129);
        assertEquals(96, session.snapshot().getJSONArray("events").length());
    }

    @Test public void aggregatesDuplicateSlowEventsWithoutRemovingFramesFromThePage() throws Exception {
        PerformanceSession session = new PerformanceSession();
        session.enter("web-panel", "webview", 100);
        session.frame(82_080_000,0,120,203,120_000_000,120_000_000,10);
        session.frame(82_080_000,0,120,203,120_000_000,120_000_000,10);
        JSONObject report = session.snapshot();
        assertEquals(2, report.getJSONArray("pages").getJSONObject(0).getInt("frames"));
        assertEquals(1, report.getInt("duplicateSlowEvents"));
        assertEquals(3, report.getJSONArray("events").length());
    }

    @Test public void retainsDifferentSlowFramesThatRoundToTheSameReportValues() throws Exception {
        PerformanceSession session = new PerformanceSession();
        session.enter("appearance", "compose-bridge", 100);
        session.frame(82_080_000,0,120,203,120_000_001,120_000_001,11);
        session.frame(82_081_000,0,120,203,120_000_002,120_000_002,12);
        JSONObject report = session.snapshot();
        assertEquals(0, report.getInt("duplicateSlowEvents"));
        assertEquals(4, report.getJSONArray("events").length());
    }
}
