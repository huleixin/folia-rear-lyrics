package io.github.huleixin.tingyu.playback;

import android.content.Context;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import java.util.regex.Pattern;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class BackgroundPlaybackDiagnosticsContractTest {
    private static final Pattern SYMBOL_PATTERN = Pattern.compile("^[a-zA-Z0-9_.: +()-]*$");

    @Test
    public void symbolsFitClosedFeedbackSchemaAndLengthLimits() {
        String dirty = "reason=ok,foo/bar[1];\n\"quoted\"";
        String clean = BackgroundSystemSnapshot.sanitize(dirty);
        assertTrue(clean.length() <= 100);
        assertTrue(SYMBOL_PATTERN.matcher(clean).matches());

        BackgroundSystemSnapshot.ServiceStatus svc = new BackgroundSystemSnapshot.ServiceStatus();
        svc.serviceRunning = true;
        svc.fgsTypeMedia = true;
        svc.fgStartResult = "ForegroundServiceStartNotAllowedException";
        svc.wakeHeld = true;
        svc.notifEnabled = true;
        svc.channelImportance = 2;
        svc.notifPosted = true;
        svc.notifFgsFlag = true;
        svc.notifOngoingFlag = true;
        svc.sessionActive = true;
        svc.sessionPlaybackState = 3;
        svc.cachePlaying = true;
        svc.cachePositionMs = 17923L;

        String statusSymbol = svc.toStatusSymbol();
        assertTrue("status length <= 100: " + statusSymbol.length(), statusSymbol.length() <= 100);
        assertTrue(SYMBOL_PATTERN.matcher(statusSymbol).matches());

        Context context = RuntimeEnvironment.getApplication();
        String proc = BackgroundSystemSnapshot.readProcessDeviceClass(context, "stop", 0, true);
        assertTrue("deviceClass length <= 100: " + proc.length(), proc.length() <= 100);
        assertTrue(SYMBOL_PATTERN.matcher(proc).matches());

        String mode = BackgroundSystemSnapshot.readAudioSnapshot(context).toModeSymbol();
        assertTrue(mode.length() <= 100);
        assertTrue(SYMBOL_PATTERN.matcher(mode).matches());
    }

    @Test
    public void audioFocusPolicyDoesNotConstructUnusedNativeAudioEngine() {
        NativeAudioEngine.releaseIfPresent();
        assertFalse(NativeAudioEngine.hasInstance());
        NativeAudioEngine.setAllowSimultaneousDefault(true);
        assertFalse("Setting policy in compatible mode must not allocate ExoPlayer", NativeAudioEngine.hasInstance());
        NativeAudioEngine.setAllowSimultaneousDefault(false);
        assertFalse(NativeAudioEngine.hasInstance());
    }

    @Test
    public void engineSelectionRecordsExplicitSelectedActualReasonAndStrictFlag() {
        Context context = RuntimeEnvironment.getApplication();
        PlaybackDiagnostics.initialize(context);
        PlaybackDiagnostics.clear();
        BackgroundPlaybackDiagnostics.noteEngineSelection("media3", "compatible", "track-decoder-fallback", false);
        BackgroundPlaybackDiagnostics.noteEngineSelection("media3", "compatible", "track-decoder-fallback", false);
        BackgroundPlaybackDiagnostics.noteEngineSelection("media3", "blocked", "strict-media3-track-decoder-fallback", true);

        org.json.JSONObject snap = BackgroundPlaybackDiagnostics.engineStateSnapshot();
        assertEquals("media3", snap.optString("selectedEngine"));
        assertEquals("blocked", snap.optString("actualEngine"));
        assertEquals("strict-media3-track-decoder-fallback", snap.optString("reason"));
        assertTrue(snap.optBoolean("strictMedia3"));
        assertFalse(snap.optBoolean("engineExists"));

        org.json.JSONArray critical = PlaybackDiagnostics.snapshotCritical();
        int engineSelectionCount = 0;
        for (int i = 0; i < critical.length(); i++) {
            if ("engine-selection".equals(critical.optJSONObject(i).optString("type"))) {
                engineSelectionCount++;
            }
        }
        assertEquals("Duplicate engine selection state must dedupe cleanly", 2, engineSelectionCount);
    }
}
