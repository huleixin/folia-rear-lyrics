package io.github.huleixin.tingyu;

import org.junit.Test;
import static org.junit.Assert.*;

public class ShizukuRearDisplaySettingsTest {
    @Test public void validatesIndependentWindowPreferences() {
        assertTrue(ShizukuRearDisplaySettings.accepts("brightness", -1));
        assertTrue(ShizukuRearDisplaySettings.accepts("brightness", 90));
        assertTrue(ShizukuRearDisplaySettings.accepts("brightness", 1));
        assertFalse(ShizukuRearDisplaySettings.accepts("brightness", 0));
        assertFalse(ShizukuRearDisplaySettings.accepts("brightness", 120));
        assertTrue(ShizukuRearDisplaySettings.accepts("idleSeconds", 0));
        assertTrue(ShizukuRearDisplaySettings.accepts("idleSeconds", 60));
        assertFalse(ShizukuRearDisplaySettings.accepts("idleSeconds", 15));
        assertTrue(ShizukuRearDisplaySettings.accepts("dimBrightness", 12));
        assertTrue(ShizukuRearDisplaySettings.accepts("dimBrightness", 3));
        assertEquals(.03f, ShizukuRearDisplaySettings.target(true, 60, true, 3), .001f);
        assertFalse(ShizukuRearDisplaySettings.accepts("dimBrightness", 70));
        assertFalse(ShizukuRearDisplaySettings.accepts("wakeLock", 1));
    }

    @Test public void windowBrightnessIsScopedAndRestoresSystemDefault() {
        assertEquals(-1f, ShizukuRearDisplaySettings.target(false, 90, false), 0f);
        assertEquals(-1f, ShizukuRearDisplaySettings.target(true, -1, false), 0f);
        assertEquals(.6f, ShizukuRearDisplaySettings.target(true, 60, false), .001f);
        assertEquals(.12f, ShizukuRearDisplaySettings.target(true, 90, true), .001f);
        assertEquals(.2f, ShizukuRearDisplaySettings.target(true, 90, true, 20), .001f);
    }
}
