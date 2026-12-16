package io.github.huleixin.tingyu;

import android.view.WindowManager;
import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class DisplayFrameRateBridgePolicyTest {
    private static final class BoundsLayoutParams extends WindowManager.LayoutParams {
        float preferredMinDisplayRefreshRate;
        float preferredMaxDisplayRefreshRate;
    }

    @Test
    public void effectiveWindowRefreshRateAlwaysClearsLegacyRequests() {
        assertEquals(0f, DisplayFrameRateBridgePolicy.effectiveWindowRefreshRate(null), 0f);
        assertEquals(0f, DisplayFrameRateBridgePolicy.effectiveWindowRefreshRate(0), 0f);
        assertEquals(0f, DisplayFrameRateBridgePolicy.effectiveWindowRefreshRate(30), 0f);
        assertEquals(0f, DisplayFrameRateBridgePolicy.effectiveWindowRefreshRate(60), 0f);
        assertEquals(0f, DisplayFrameRateBridgePolicy.effectiveWindowRefreshRate(90), 0f);
        assertEquals(0f, DisplayFrameRateBridgePolicy.effectiveWindowRefreshRate(120), 0f);
    }

    @Test
    public void clearsOnlyLegacyFrameRateFieldsWithoutTouchingOtherWindowPolicies() {
        BoundsLayoutParams params = new BoundsLayoutParams();
        params.preferredRefreshRate = 30f;
        params.preferredMinDisplayRefreshRate = 30f;
        params.preferredMaxDisplayRefreshRate = 30f;
        params.preferredDisplayModeId = 3;
        params.layoutInDisplayCutoutMode =
            WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        params.flags = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
        params.screenBrightness = 0.75f;

        DisplayFrameRateBridgePolicy.ClearOutcome first =
            DisplayFrameRateBridgePolicy.clearLegacyWindowRefreshRate(params);

        assertTrue(first.windowChanged);
        assertEquals(0f, params.preferredRefreshRate, 0f);
        assertEquals(0f, params.preferredMinDisplayRefreshRate, 0f);
        assertEquals(0f, params.preferredMaxDisplayRefreshRate, 0f);
        assertEquals(0, params.preferredDisplayModeId);
        assertEquals(0f, first.windowPreferred, 0f);
        assertEquals(0f, first.windowMin, 0f);
        assertEquals(0f, first.windowMax, 0f);
        assertEquals(0, first.windowModeId);

        // Other valid display policies remain untouched.
        assertEquals(
            WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES,
            params.layoutInDisplayCutoutMode
        );
        assertEquals(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON, params.flags);
        assertEquals(0.75f, params.screenBrightness, 0f);

        // Clearing an already-clean window is a no-op so setAttributes is not spammed.
        DisplayFrameRateBridgePolicy.ClearOutcome second =
            DisplayFrameRateBridgePolicy.clearLegacyWindowRefreshRate(params);
        assertFalse(second.windowChanged);
    }

    @Test
    public void viewRequestedFrameRateOnlyClearsWhenNonZero() {
        assertFalse(DisplayFrameRateBridgePolicy.shouldClearViewRequestedFrameRate(0f));
        assertTrue(DisplayFrameRateBridgePolicy.shouldClearViewRequestedFrameRate(30f));
        assertTrue(DisplayFrameRateBridgePolicy.shouldClearViewRequestedFrameRate(60f));
        assertTrue(DisplayFrameRateBridgePolicy.shouldClearViewRequestedFrameRate(-1f));
    }
}
