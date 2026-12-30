package io.github.huleixin.tingyu;

import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

/** Reproduces the JSON bridge's number boxing on Android, which differs from Java long literals. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class LocalAudioDeletionBridgeTest {
    @Test public void ordinaryAudioSizeIsAnIntegerNotAPluginCallLong() throws Exception {
        // Actual freshly scanned QA fixture: 1,984,548 bytes, MediaStore seconds * 1000.
        JSObject data = new JSObject("{\"size\":1984548,\"modifiedMs\":1798592644000}");
        PluginCall call = new PluginCall(null, "FoliaNative", "-1", "deleteDeviceAudio", data);
        assertTrue(data.opt("size") instanceof Integer);
        assertTrue(data.opt("modifiedMs") instanceof Long);
        assertEquals("old deletion bridge loses the size before MediaStore is queried", 0L,
            call.getLong("size", 0L).longValue());
        assertEquals(1984548L, LocalAudioAccess.deletionRequestInteger(call.getData().opt("size")));
        assertEquals(1798592644000L, LocalAudioAccess.deletionRequestInteger(call.getData().opt("modifiedMs")));
    }

    @Test public void supportsLargeIntegralFileSizesWithoutOverflow() throws Exception {
        JSObject data = new JSObject("{\"size\":4294967296}");
        assertTrue(data.opt("size") instanceof Long);
        assertEquals(4294967296L, LocalAudioAccess.deletionRequestInteger(data.opt("size")));
    }

    @Test public void deletionIdentityRejectsNonpositiveOrUntrustedNumericValues() throws Exception {
        for (String invalid : new String[]{"0", "-1", "3.5", "\"1984548\"", "null", "true", "1e3"}) {
            JSObject data = new JSObject("{\"size\":" + invalid + "}");
            assertEquals(invalid, 0L, LocalAudioAccess.deletionRequestInteger(data.opt("size")));
        }
        assertEquals(0L, LocalAudioAccess.deletionRequestInteger(new JSObject().opt("size")));
    }
}
