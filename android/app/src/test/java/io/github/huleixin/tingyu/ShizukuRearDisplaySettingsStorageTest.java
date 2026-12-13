package io.github.huleixin.tingyu;

import static org.junit.Assert.*;
import android.content.Context;
import androidx.test.core.app.ApplicationProvider;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class ShizukuRearDisplaySettingsStorageTest {
    private Context context;
    @Before public void setUp() {
        context = ApplicationProvider.getApplicationContext();
        ShizukuRearDisplaySettings.prefs(context).edit().clear().commit();
        context.getSharedPreferences("rear_lyrics", Context.MODE_PRIVATE).edit().remove("backend").commit();
    }
    @Test public void idleSettingsCommitTogetherAndRemainReadableWhenDisabled() {
        assertNull(ShizukuRearDisplaySettings.saveIdle(context, true, 10, 3));
        var enabled = ShizukuRearDisplaySettings.read(context);
        assertTrue(enabled.idleEnabled()); assertEquals(10, enabled.idleDelaySeconds()); assertEquals(3, enabled.dimBrightness());
        assertEquals(.03f, ShizukuRearDisplaySettings.target(true, -1, true, enabled.dimBrightness()), .001f);
        assertNull(ShizukuRearDisplaySettings.saveIdle(context, false, 10, 3));
        var disabled = ShizukuRearDisplaySettings.read(context);
        assertFalse(disabled.idleEnabled()); assertEquals(10, disabled.idleDelaySeconds()); assertEquals(3, disabled.dimBrightness());
        var reloaded = ShizukuRearDisplaySettings.read(context);
        assertEquals(10, reloaded.idleDelaySeconds()); assertEquals(3, reloaded.dimBrightness());
    }
    @Test public void brightnessCommitAndShizukuOnlyBoundary() {
        assertNull(ShizukuRearDisplaySettings.saveBrightness(context, 64));
        assertEquals(64, ShizukuRearDisplaySettings.read(context).brightness());
        context.getSharedPreferences("rear_lyrics", Context.MODE_PRIVATE).edit().putString("backend", "lsp").commit();
        assertNotNull(ShizukuRearDisplaySettings.saveBrightness(context, 70));
        assertEquals(64, ShizukuRearDisplaySettings.read(context).brightness());
        assertNotNull(ShizukuRearDisplaySettings.saveIdle(context, true, 10, 0));
    }
}
