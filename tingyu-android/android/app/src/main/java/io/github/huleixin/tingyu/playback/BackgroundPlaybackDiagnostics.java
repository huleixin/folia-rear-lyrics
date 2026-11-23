package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.Process;
import android.os.SystemClock;

import com.getcapacitor.JSObject;

import java.util.concurrent.atomic.AtomicBoolean;

import io.github.huleixin.tingyu.FoliaPlaybackService;

/**
 * One bounded, read-only forensic timeline per Activity background transition during playback.
 * Schedules checkpoints on BOTH Main Looper and an independent HandlerThread watchdog, and
 * reads live OS process/FGS/notification/battery/AudioPlaybackConfiguration state.
 */
public final class BackgroundPlaybackDiagnostics {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final int[] CHECKPOINTS_MS = {2000, 5000, 10000, 20000, 30000};
    private static final int[] WATCHDOG_CHECKPOINTS_MS = {5000, 10000, 20000, 30000};
    static final String EVENT = "background-playback-summary";

    private static volatile Handler watchdogHandler;
    private static Episode current;
    private static int sequence;
    private static String lastCommand = "none";
    private static long lastCommandAt;

    private static volatile String selectedEngine = "unknown";
    private static volatile String actualEngine = "unknown";
    private static volatile String engineReason = "unknown";
    private static volatile boolean strictMedia3 = false;
    private static String lastReportedEngineTuple = "";

    private static final class Episode {
        final long startElapsed = SystemClock.elapsedRealtime();
        final long startUptime = SystemClock.uptimeMillis();
        final int id = ++sequence;
        final String initialChannel;
        volatile boolean background = true;
        volatile long lastMainElapsed = startElapsed;
        volatile long maxMainLagMs = 0L;
        volatile long maxWatchdogLagMs = 0L;
        final AtomicBoolean watchdogAnomalyLogged = new AtomicBoolean(false);

        Episode(String initialChannel) {
            this.initialChannel = initialChannel;
        }
    }

    private BackgroundPlaybackDiagnostics() {}

    private static synchronized Handler watchdog() {
        if (watchdogHandler == null) {
            HandlerThread thread = new HandlerThread("tingyu-bg-watchdog", Process.THREAD_PRIORITY_DEFAULT);
            thread.start();
            watchdogHandler = new Handler(thread.getLooper());
        }
        return watchdogHandler;
    }

    public static void noteEngineSelection(String selected, String actual, String reason, boolean strict) {
        String normSelected = BackgroundSystemSnapshot.sanitize(selected);
        String normActual = BackgroundSystemSnapshot.sanitize(actual);
        String normReason = BackgroundSystemSnapshot.sanitize(reason);
        selectedEngine = normSelected;
        actualEngine = normActual;
        engineReason = normReason;
        strictMedia3 = strict;
        String tuple = normSelected + "|" + normActual + "|" + normReason + "|" + strict;
        if (!tuple.equals(lastReportedEngineTuple)) {
            lastReportedEngineTuple = tuple;
            PlaybackDiagnostics.note("engine-selection", new JSObject()
                .put("selectedEngine", normSelected)
                .put("actualEngine", normActual)
                .put("reason", normReason)
                .put("strictMedia3", strict)
                .put("engineExists", NativeAudioEngine.hasInstance()));
        }
    }

    public static JSObject engineStateSnapshot() {
        return new JSObject()
            .put("selectedEngine", selectedEngine)
            .put("actualEngine", actualEngine)
            .put("reason", engineReason)
            .put("strictMedia3", strictMedia3)
            .put("engineExists", NativeAudioEngine.hasInstance());
    }

    public static void onBackground(Context context) {
        if (current != null) return;
        CompatibleSleepOutput compatible = SleepTimerController.compatibleForDiagnostics();
        if (!NativeAudioEngine.isPlaybackActive() && (compatible == null || !compatible.playing)
                && !FoliaPlaybackService.playingCacheForDiagnostics()) return;
        String channel = NativeAudioEngine.isActive() ? "native"
            : compatible != null ? "compatible" : "unknown";
        Context app = context.getApplicationContext();
        Episode episode = new Episode(channel);
        current = episode;
        long startUptime = episode.startUptime;
        captureMain(app, episode, "background-0", 0);
        for (int delay : CHECKPOINTS_MS) {
            MAIN.postAtTime(() -> captureMain(app, episode, "background-" + delay, delay), episode, startUptime + delay);
        }
        Handler wd = watchdog();
        for (int delay : WATCHDOG_CHECKPOINTS_MS) {
            wd.postAtTime(() -> onWatchdogTick(app, episode, delay), episode, startUptime + delay);
        }
    }

    public static void onForeground(Context context) {
        Episode episode = current;
        if (episode == null) return;
        current = null;
        episode.background = false;
        MAIN.removeCallbacksAndMessages(episode);
        watchdog().removeCallbacksAndMessages(episode);
        captureMain(context.getApplicationContext(), episode, "foreground", -1);
    }

    /** Only call with a hardcoded origin and a known action. */
    public static void noteTransport(String origin, String action) {
        if (!"pause".equals(action) && !"stop".equals(action) && !"play".equals(action)
                && !"detach".equals(action) && !"release".equals(action)) return;
        lastCommand = origin + "-" + action;
        lastCommandAt = SystemClock.elapsedRealtime();
    }

    private static void onWatchdogTick(Context context, Episode episode, int expectedDelayMs) {
        if (current != episode && expectedDelayMs > 0) return;
        long nowElapsed = SystemClock.elapsedRealtime();
        long nowUptime = SystemClock.uptimeMillis();
        long bgElapsed = nowElapsed - episode.startElapsed;
        long bgUptime = nowUptime - episode.startUptime;
        long wdLagMs = Math.max(0L, bgElapsed - expectedDelayMs);
        long mainSilenceMs = nowElapsed - episode.lastMainElapsed;
        if (wdLagMs > episode.maxWatchdogLagMs) episode.maxWatchdogLagMs = wdLagMs;

        // Fire one bounded watchdog anomaly entry if either:
        // (1) the whole process thawed after a >=1500ms OS freeze, OR
        // (2) watchdog ran near schedule while Main Looper fell >2500ms behind the previous checkpoint.
        boolean wholeProcessStalled = wdLagMs >= 1500L;
        boolean mainOnlyBlocked = expectedDelayMs >= 5000 && wdLagMs < 1500L && mainSilenceMs > expectedDelayMs - 500L;
        if ((wholeProcessStalled || mainOnlyBlocked) && episode.watchdogAnomalyLogged.compareAndSet(false, true)) {
            JSObject fields = buildBaseFields(context, episode, "watchdog-stall", expectedDelayMs, nowElapsed, nowUptime);
            fields.put("type", "th:watchdog wdLag:" + wdLagMs + " mainSil:" + mainSilenceMs
                + " sleep:" + Math.max(0L, bgElapsed - bgUptime));
            fields.put("channel", NativeAudioEngine.isActive() ? "native"
                : SleepTimerController.compatibleForDiagnostics() != null ? "compatible" : episode.initialChannel);
            CompatibleAudioFocus focus = CompatibleAudioFocus.getIfPresent();
            fields.put("quality", "focus:" + (focus == null ? "none" : focus.stateForDiagnostics())
                + " mainMaxLag:" + episode.maxMainLagMs + " wdMaxLag:" + episode.maxWatchdogLagMs);
            PlaybackDiagnostics.note(EVENT, fields);
        }
    }

    private static void captureMain(Context context, Episode episode, String phase, int expectedDelayMs) {
        long nowElapsed = SystemClock.elapsedRealtime();
        long nowUptime = SystemClock.uptimeMillis();
        episode.lastMainElapsed = nowElapsed;
        long mainLagMs = expectedDelayMs >= 0 ? Math.max(0L, (nowElapsed - episode.startElapsed) - expectedDelayMs) : 0L;
        if (mainLagMs > episode.maxMainLagMs) episode.maxMainLagMs = mainLagMs;

        JSObject fields = buildBaseFields(context, episode, phase, expectedDelayMs, nowElapsed, nowUptime);
        CompatibleSleepOutput compatible = SleepTimerController.compatibleForDiagnostics();
        boolean nativeActive = NativeAudioEngine.isActive();

        if (!nativeActive && compatible != null) {
            fields.put("channel", "compatible");
            CompatibleAudioFocus focus = CompatibleAudioFocus.getIfPresent();
            String focusState = focus == null ? "none" : focus.stateForDiagnostics();
            fields.put("quality", "focus:" + focusState
                + " sim:" + BackgroundSystemSnapshot.bit(focus != null && focus.isSimultaneousAllowed())
                + " brAge:" + age(nowElapsed, compatible.lastBridgeUpdateAt)
                + " wdLag:" + episode.maxWatchdogLagMs);
            boolean expectedBg = episode.background;
            compatible.probe(result -> {
                boolean leaseValid = compatible == SleepTimerController.compatibleForDiagnostics();
                boolean lifecycleFlipped = episode.background != expectedBg;
                if (!leaseValid) {
                    fields.put("state", "unavailable lease-changed");
                } else {
                    CompatiblePlaybackProbe.describe(fields, result, lifecycleFlipped, mainLagMs, episode.maxWatchdogLagMs);
                }
                PlaybackDiagnostics.note(EVENT, fields);
            });
            return;
        }

        fields.put("channel", nativeActive ? "native" : episode.initialChannel);
        if (!NativeAudioEngine.readBackgroundDiagnostics(fields, nowElapsed)) {
            fields.put("state", "unavailable no-output-owner");
            fields.put("type", "th:main lag:" + mainLagMs + " wdMax:" + episode.maxWatchdogLagMs);
        } else {
            String prevType = fields.optString("type", "");
            fields.put("type", BackgroundSystemSnapshot.sanitize(
                "th:main lag:" + mainLagMs + " wdMax:" + episode.maxWatchdogLagMs + " " + prevType));
        }
        PlaybackDiagnostics.note(EVENT, fields);
    }

    private static JSObject buildBaseFields(
        Context context, Episode episode, String phase, int expectedDelayMs, long nowElapsed, long nowUptime
    ) {
        long bgElapsed = Math.max(0L, nowElapsed - episode.startElapsed);
        long bgUptime = Math.max(0L, nowUptime - episode.startUptime);
        long deepSleepMs = Math.max(0L, bgElapsed - bgUptime);
        long lagMs = expectedDelayMs >= 0 ? Math.max(0L, bgElapsed - expectedDelayMs) : 0L;

        BackgroundSystemSnapshot.ServiceStatus svc = FoliaPlaybackService.inspectServiceForDiagnostics(context);
        BackgroundSystemSnapshot.AudioSnapshot aud = BackgroundSystemSnapshot.readAudioSnapshot(context);
        JSObject lifecycle = PlaybackLifecycle.snapshot();

        return new JSObject()
            .put("phase", phase)
            .put("attempt", episode.id)
            .put("epoch", PlaybackDiagnostics.epoch())
            .put("elapsedMs", nowElapsed)
            .put("durationMs", bgElapsed)
            .put("latencyMs", lagMs)
            .put("ms", deepSleepMs)
            .put("count", aud.mediaConfigs)
            .put("stage", "wall:" + System.currentTimeMillis() + " up:" + bgUptime)
            .put("engine", BackgroundSystemSnapshot.sanitize(
                "sel:" + selectedEngine + " act:" + actualEngine
                    + " st:" + BackgroundSystemSnapshot.bit(strictMedia3)
                    + " ex:" + BackgroundSystemSnapshot.bit(NativeAudioEngine.hasInstance())))
            .put("reason", BackgroundSystemSnapshot.sanitize(
                "eng:" + engineReason + " cmd:" + lastCommand + " age:" + age(nowElapsed, lastCommandAt)))
            .put("status", BackgroundSystemSnapshot.sanitize(svc.toStatusSymbol()))
            .put("deviceClass", BackgroundSystemSnapshot.readProcessDeviceClass(
                context,
                lifecycle.optString("activityState"),
                lifecycle.optInt("rendererGoneCount"),
                lifecycle.optBoolean("bridgeAttached")))
            .put("mode", aud.toModeSymbol())
            .put("route", aud.routes);
    }

    static long age(long now, long observedAt) {
        return observedAt == 0 ? -1 : Math.max(0, now - observedAt);
    }
}
