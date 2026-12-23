package io.github.huleixin.tingyu;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35)
public class ThemeRearTuneCapabilityTest {
    private static final String BUILD = "tingyu-theme-1.2.26-local-tune-abc-maml";
    private static final String HTML = "tingyu-theme-1.2.26-local-tune-abc-html";
    private static final String RENDERER = "tingyu-theme-1.2.26-local-tune-def-js";

    @Test public void existingStageIdsDoNotMoveWhenTuneIsAppended() {
        assertArrayEquals(new String[] {
            "cadenza","cappella","claddagh","classic","diorama","fume","hanabi","nebbia","machi","metaphor",
            "lumiere","monet","partita","pendolo","sonnet","still","tempera","tilt","tune"
        }, ThemeRearData.MODES);
    }

    @Test public void oldOrDisconnectedHostAndActualWrongRendererCannotClaimTune() {
        assertFalse(ThemeRearRuntime.acceptsTuneReceipt(BUILD, BUILD, HTML, RENDERER, 2, false));
        assertFalse(ThemeRearRuntime.acceptsTuneReceipt("", BUILD, HTML, RENDERER, 2, true));
        assertFalse(ThemeRearRuntime.acceptsTuneReceipt(BUILD, RENDERER, HTML, RENDERER, 2, true));
        assertFalse(ThemeRearRuntime.acceptsTuneReceipt(BUILD, BUILD, "unknown-html", RENDERER, 2, true));
        assertFalse(ThemeRearRuntime.acceptsTuneReceipt(BUILD, BUILD, HTML, "", 2, true));
        assertFalse(ThemeRearRuntime.acceptsTuneReceipt(BUILD, BUILD, HTML, "tingyu-theme-1.2.25-old-js", 2, true));
        assertFalse(ThemeRearRuntime.acceptsTuneReceipt(BUILD, BUILD, HTML, RENDERER, 1, true));
    }

    @Test public void disconnectedExpiredDisabledOrWrongNativeProtocolRevokesCapability() {
        assertTrue(ThemeRearRuntime.currentTuneCapability(true,true,2,1_000L,10_000L));
        assertFalse(ThemeRearRuntime.currentTuneCapability(false,true,2,1_000L,10_000L));
        assertFalse(ThemeRearRuntime.currentTuneCapability(true,false,2,1_000L,10_000L));
        assertFalse(ThemeRearRuntime.currentTuneCapability(true,true,1,1_000L,10_000L));
        assertFalse(ThemeRearRuntime.currentTuneCapability(true,true,2,-1L,10_000L));
        assertFalse(ThemeRearRuntime.currentTuneCapability(true,true,2,1_000L,31_000L));
        assertFalse(ThemeRearRuntime.currentTuneCapability(true,true,2,10_000L,1_000L));
    }

    @Test public void matchingLivePackageAndRendererCanAdvertiseTune() {
        assertTrue(ThemeRearRuntime.acceptsTuneReceipt(BUILD, BUILD, HTML, RENDERER, ThemeRearBuild.PROTOCOL, true));
    }
}
