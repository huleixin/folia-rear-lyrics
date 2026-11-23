package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import com.getcapacitor.JSObject;

import io.github.huleixin.tingyu.FoliaPlaybackService;

/** One bounded, read-only timeline per Activity background transition during playback. */
public final class BackgroundPlaybackDiagnostics {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final int[] CHECKPOINTS_MS = {2000, 5000, 10000, 20000};
    static final String EVENT = "background-playback-summary";
    private static final AudioAttributes MUSIC = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
    private static Episode current;
    private static int sequence;
    private static String lastCommand = "none";
    private static long lastCommandAt;

    private static final class Episode {
        final long start = SystemClock.elapsedRealtime();
        final int id = ++sequence;
        final String initialChannel;
        boolean background = true;

        Episode(String initialChannel) { this.initialChannel = initialChannel; }
    }

    private BackgroundPlaybackDiagnostics() {}

    public static void onBackground(Context context) {
        if (current != null) return;
        CompatibleSleepOutput compatible = SleepTimerController.compatibleForDiagnostics();
        if (!NativeAudioEngine.isPlaybackActive() && (compatible == null || !compatible.playing)
                && !FoliaPlaybackService.playingCacheForDiagnostics()) return;
        String channel = compatible != null ? "compatible"
            : NativeAudioEngine.isActive() ? "native" : "unknown";
        Context app = context.getApplicationContext();
        Episode episode = new Episode(channel);
        current = episode;
        long startUptime = SystemClock.uptimeMillis();
        capture(app, episode, "background-0");
        for (int delay : CHECKPOINTS_MS) {
            MAIN.postAtTime(() -> capture(app, episode, "background-" + delay), episode, startUptime + delay);
        }
    }

    public static void onForeground(Context context) {
        Episode episode = current;
        if (episode == null) return;
        current = null;
        episode.background = false;
        MAIN.removeCallbacksAndMessages(episode);
        capture(context.getApplicationContext(), episode, "foreground");
    }

    /** Only call with a hardcoded origin and a known action. */
    public static void noteTransport(String origin, String action) {
        if (!"pause".equals(action) && !"stop".equals(action) && !"play".equals(action)
                && !"detach".equals(action) && !"release".equals(action)) return;
        lastCommand = origin + "-" + action;
        lastCommandAt = SystemClock.elapsedRealtime();
    }

    private static void capture(Context context, Episode episode, String phase) {
        long now = SystemClock.elapsedRealtime();
        JSObject fields = new JSObject().put("phase", phase).put("attempt", episode.id)
            .put("epoch", PlaybackDiagnostics.epoch()).put("elapsedMs", now)
            .put("durationMs", now - episode.start)
            .put("stage", "sampleWallMs:" + System.currentTimeMillis())
            .put("reason", "lastTransport:" + lastCommand + " ageMs:" + age(now, lastCommandAt))
            .put("status", FoliaPlaybackService.backgroundDiagnosticState());
        JSObject lifecycle = PlaybackLifecycle.snapshot();
        fields.put("deviceClass", "activity:" + lifecycle.optString("activityState")
            + " rendererGoneCount:" + lifecycle.optInt("rendererGoneCount")
            + " nativeBridge:" + lifecycle.optBoolean("bridgeAttached")
            + " jsSilentMs:" + lifecycle.optLong("jsSilentMs"));
        readSystemAudio(context, fields);
        CompatibleSleepOutput compatible = SleepTimerController.compatibleForDiagnostics();
        if (compatible != null) {
            fields.put("channel", "compatible").put("engine", "htmlaudio");
            fields.put("quality", "focus:unavailable compatibleBridgeAgeMs:" + age(now, compatible.lastBridgeUpdateAt));
            boolean background = episode.background;
            compatible.probe(result -> {
                if (episode.background != background || (!background && current != null)
                        || compatible != SleepTimerController.compatibleForDiagnostics()) {
                    fields.put("state", "unavailable lifecycle-changed");
                } else {
                    CompatiblePlaybackProbe.describe(fields, result);
                }
                PlaybackDiagnostics.note(EVENT, fields);
            });
        } else {
            fields.put("channel", NativeAudioEngine.isActive() ? "native" : episode.initialChannel);
            if (!NativeAudioEngine.readBackgroundDiagnostics(fields, now)) {
                fields.put("state", "unavailable no-output-owner");
            }
            PlaybackDiagnostics.note(EVENT, fields);
        }
    }

    static long age(long now, long observedAt) { return observedAt == 0 ? -1 : Math.max(0, now - observedAt); }

    private static void readSystemAudio(Context context, JSObject fields) {
        AudioManager audio = context.getSystemService(AudioManager.class);
        if (audio == null) return;
        try {
            fields.put("mode", "systemMusicActive:" + audio.isMusicActive()
                + " audioMode:" + audio.getMode() + " streamVol:" + audio.getStreamVolume(AudioManager.STREAM_MUSIC)
                + " streamMuted:" + audio.isStreamMute(AudioManager.STREAM_MUSIC));
            if (Build.VERSION.SDK_INT >= 33) {
                StringBuilder routes = new StringBuilder("systemMediaRouteTypes:");
                int count = 0;
                for (AudioDeviceInfo device : audio.getAudioDevicesForAttributes(MUSIC)) {
                    if (count == 8) break;
                    if (count++ > 0) routes.append('.');
                    routes.append(device.getType());
                }
                fields.put("route", count > 0 ? routes.toString() : "unavailable");
            }
        } catch (RuntimeException ignored) {
            // Some OEMs decline public route inspection. The player sample still stands.
        }
    }
}
