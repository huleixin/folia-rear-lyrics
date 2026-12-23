package io.github.huleixin.tingyu.stagepro;

import org.junit.Test;
import java.util.LinkedHashSet;
import static org.junit.Assert.*;

public class StageProShowTimelineTest {
    private static final double EPS = .00001;
    private static StageProShowTimeline bound(String version) {
        var t = new StageProShowTimeline();
        t.bind("qq:1", version, 120000);
        return t;
    }

    @Test public void dynamicPassGrowsAndFallsWithoutSwitchingOnIndividualAccents() {
        var t = bound("v1");
        var phases = new LinkedHashSet<String>();
        StageProShowTimeline.Event e = null;
        for (int i = 0; i < 240; i++) {
            double n = i < 55 ? .18 : i < 115 ? .33 + .004 * (i - 55) :
                i < 165 ? .63 : .19;
            e = t.observe(100L*i,n,n,n,i % 5 == 0 ? .82 : 0);
            phases.add(e.phase());
            if (i == 140) assertTrue(e.intensity() > .5);
        }
        assertArrayEquals(new String[]{"calm","build","high","release"}, phases.toArray());
        assertEquals("calm",e.phase());
        assertTrue(e.intensity() < .38);
    }

    @Test public void staticLoudRecordingAndContinuousIdenticalHitsDoNotFakeSections() {
        var t = bound("v1");
        for (int i = 0; i < 300; i++) {
            var e = t.observe(100L*i,.81,.81,.81,i % 4 == 0 ? .80 : 0);
            assertEquals("calm",e.phase());
            assertEquals(0,e.confidence(),EPS);
        }
        assertNull(t.observe(30000,Double.NaN,0,0,0));
    }

    @Test public void introductoryFadeAndLongSustainDoNotReportFalseSectionBoundaries() {
        var t = bound("slow-ramp");
        for (int i = 0; i < 180; i++) {
            double n = .06 + .15 * Math.min(1,i/13.0) + .008 * Math.sin(i/4.0);
            assertEquals("calm",t.observe(100L*i,n,n,n,.35).phase());
        }
        for (int i = 180; i < 720; i++) {
            double n = .20 + .34 * Math.min(1,(i-180)/80.0) + .012 * Math.sin(i/4.0);
            var event = t.observe(100L*i,n,n,n,.35);
            if (i > 300) assertEquals("high",event.phase());
        }
        for (int i = 720; i < 950; i++) {
            double n = .54 - .34 * Math.min(1,(i-720)/100.0);
            t.observe(100L*i,n,n,n,.35);
        }
        assertEquals("calm",t.current().phase());
    }

    @Test public void unversionedLocalPlaybackNeverReplaysMarkersAcrossASeek() {
        var t = bound("");
        for (int i = 0; i < 170; i++) {
            double n=i<60?.18:i<85?.18+.019*(i-60):.65;
            t.observe(100L*i,n,n,n,.82);
        }
        assertEquals("high",t.current().phase());
        t.discontinuity();
        var event=t.observe(14900,.65,.65,.65,1);
        assertFalse(event.replayed());
        assertEquals("calm",event.phase());
        assertEquals(0,event.accent(),EPS);
    }

    @Test public void pauseDoesNotAdvanceAndGapOrSeekDoNotFireMissedHits() {
        var t = bound("v1");
        var first = t.observe(1000,.3,.3,.3,.95);
        assertEquals(0,first.accent(),EPS);
        assertSame(first,t.observe(1000,.9,.9,.9,1));
        var discontinuous = t.observe(9380,.9,.9,.9,1);
        assertEquals(0,discontinuous.accent(),EPS);
        t.discontinuity();
        assertNull(t.current());
        assertEquals(0,t.observe(400,.9,.9,.9,1).accent(),EPS);
    }

    @Test public void trustedMarkersCanRestoreAVisitedSectionButNotAnotherAssetOrMissedAccent() {
        var t = bound("v1");
        for (int i = 0; i < 151; i++) {
            double n = i < 55 ? .18 : i < 115 ? .33 + .004 * (i-55) : .63;
            t.observe(100L*i,n,n,n,.8);
        }
        t.discontinuity();
        var cached = t.observe(14400,.7,.65,.64,1);
        assertEquals("high",cached.phase());
        assertTrue(cached.replayed());
        assertEquals(0,cached.accent(),EPS);

        t.bind("qq:other", "v1", 120000);
        assertFalse(t.observe(14400,.7,.65,.64,1).replayed());
        t.bind("qq:1","v2",120000);
        assertFalse(t.observe(14400,.7,.65,.64,1).replayed());
        t.bind("qq:1","v1",130000);
        assertFalse(t.observe(14400,.7,.65,.64,1).replayed());
        t.bind("qq:1","v1",120000);
        assertFalse(t.observe(51200,.4,.4,.4,1).replayed());
    }
}