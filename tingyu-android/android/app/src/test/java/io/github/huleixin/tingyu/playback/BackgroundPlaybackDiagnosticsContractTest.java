package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.content.SharedPreferences;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowSystemClock;
import org.robolectric.util.ReflectionHelpers;

import java.lang.reflect.Proxy;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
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

    @Test
    public void diagnosticCommitOomDoesNotEscapeOrImmediatelyRetryAndLaterEventsPersist() throws Exception {
        Context context = RuntimeEnvironment.getApplication();
        synchronized (PlaybackDiagnostics.class) {
            PlaybackDiagnostics.initialize(context);
            PlaybackDiagnostics.clear();
            SharedPreferences original = ReflectionHelpers.getStaticField(PlaybackDiagnostics.class, "prefs");
            long originalResumeLoggingAt = ReflectionHelpers.getStaticField(PlaybackDiagnostics.class, "resumeLoggingAt");
            AtomicInteger commits = new AtomicInteger();
            SharedPreferences.Editor exhausted = (SharedPreferences.Editor) Proxy.newProxyInstance(
                SharedPreferences.Editor.class.getClassLoader(), new Class<?>[]{SharedPreferences.Editor.class},
                (proxy, method, args) -> {
                    if ("putString".equals(method.getName())) return proxy;
                    if ("commit".equals(method.getName())) {
                        commits.incrementAndGet();
                        throw new OutOfMemoryError("simulated diagnostic XML allocation failure");
                    }
                    throw new AssertionError(method.getName());
                });
            SharedPreferences failing = (SharedPreferences) Proxy.newProxyInstance(
                SharedPreferences.class.getClassLoader(), new Class<?>[]{SharedPreferences.class},
                (proxy, method, args) -> {
                    if ("edit".equals(method.getName())) return exhausted;
                    throw new AssertionError(method.getName());
                });

            try {
                ReflectionHelpers.setStaticField(PlaybackDiagnostics.class, "prefs", failing);
                PlaybackDiagnostics.note("lyrics-failure", null);
                PlaybackDiagnostics.note("player-error", null);
                assertEquals(1, commits.get());
                ReflectionHelpers.setStaticField(PlaybackDiagnostics.class, "prefs", original);
                ShadowSystemClock.advanceBy(Duration.ofSeconds(31));
                PlaybackDiagnostics.note("queue-exhausted", null);
                org.json.JSONArray saved = new org.json.JSONArray(original.getString("critical", "[]"));
                assertEquals("lyrics-failure", saved.getJSONObject(0).getString("type"));
                assertEquals("queue-exhausted", saved.getJSONObject(1).getString("type"));
                assertEquals(2, saved.length());
            } finally {
                ReflectionHelpers.setStaticField(PlaybackDiagnostics.class, "prefs", original);
                ReflectionHelpers.setStaticField(PlaybackDiagnostics.class, "resumeLoggingAt", originalResumeLoggingAt);
            }
        }
    }
}
