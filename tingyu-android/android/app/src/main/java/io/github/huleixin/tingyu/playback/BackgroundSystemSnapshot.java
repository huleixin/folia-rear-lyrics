package io.github.huleixin.tingyu.playback;

import android.app.ActivityManager;
import android.app.KeyguardManager;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.AudioPlaybackConfiguration;
import android.os.Build;
import android.os.PowerManager;

import java.util.List;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/BackgroundSystemSnapshot.java
/**
 * Reads public OS process, power, notification, audio-routing, and AudioPlaybackConfiguration
 * telemetry for background playback forensics without touching hidden/restricted APIs.
 */
public final class BackgroundSystemSnapshot {
    public static final class ServiceStatus {
        public boolean serviceRunning;
        public boolean fgsTypeMedia;
        public String fgStartResult = "absent";
        public boolean wakeHeld;
        public boolean sessionActive;
        public int sessionPlaybackState = -1;
        public float sessionPlaybackSpeed = 0f;
        public boolean sessionHasMediaId;
        public boolean notifEnabled;
        public int channelImportance = -1;
        public boolean notifPosted;
        public boolean notifFgsFlag;
        public boolean notifOngoingFlag;
        public boolean cachePlaying;
        public long cachePositionMs;

        public String toStatusSymbol() {
            String fg = sanitize(fgStartResult);
            if (fg.length() > 24) fg = fg.substring(0, 24);
            String raw = "svc:" + bit(serviceRunning)
                + " fgs:" + bit(fgsTypeMedia)
                + " fg:" + fg
                + " wake:" + bit(wakeHeld)
                + " nf:" + bit(notifEnabled) + "." + channelImportance + "." + bit(notifPosted)
                + "." + bit(notifFgsFlag) + "." + bit(notifOngoingFlag)
                + " ms:" + bit(sessionActive) + "." + sessionPlaybackState
                + " cp:" + bit(cachePlaying) + "." + cachePositionMs;
            return raw.length() > 100 ? raw.substring(0, 100) : raw;
        }
    }

    private BackgroundSystemSnapshot() {}

    static String readProcessDeviceClass(Context context, String activityState, int rendererGoneCount, boolean bridgeAttached) {
        ActivityManager.RunningAppProcessInfo info = new ActivityManager.RunningAppProcessInfo();
        int importance = -1;
        int reasonCode = -1;
        try {
            ActivityManager.getMyMemoryState(info);
            importance = info.importance;
            reasonCode = info.importanceReasonCode;
        } catch (Throwable ignored) {}

        int bgRestricted = -1;
        try {
            ActivityManager am = context.getSystemService(ActivityManager.class);
            if (am != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                bgRestricted = am.isBackgroundRestricted() ? 1 : 0;
            }
        } catch (Throwable ignored) {}

        int batteryExempt = -1;
        int screenInteractive = -1;
        try {
            PowerManager pm = context.getSystemService(PowerManager.class);
            if (pm != null) {
                batteryExempt = pm.isIgnoringBatteryOptimizations(context.getPackageName()) ? 1 : 0;
                screenInteractive = pm.isInteractive() ? 1 : 0;
            }
        } catch (Throwable ignored) {}

        int bucket = -1;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                UsageStatsManager usm = context.getSystemService(UsageStatsManager.class);
                if (usm != null) bucket = usm.getAppStandbyBucket();
            }
        } catch (Throwable ignored) {}

        int locked = -1;
        try {
            KeyguardManager km = context.getSystemService(KeyguardManager.class);
            if (km != null) locked = km.isKeyguardLocked() ? 1 : 0;
        } catch (Throwable ignored) {}

        return "act:" + sanitize(activityState)
            + " imp:" + importance + "." + reasonCode
            + " bgR:" + bgRestricted
            + " batEx:" + batteryExempt
            + " bkt:" + bucket
            + " scr:" + screenInteractive
            + " lck:" + locked
            + " rg:" + rendererGoneCount
            + " br:" + bit(bridgeAttached);
    }

    static final class AudioSnapshot {
        boolean musicActive;
        int audioMode = -1;
        int streamVolume = -1;
        boolean streamMuted;
        int totalConfigs = -1;
        int mediaConfigs = -1;
        String routes = "unavailable";

        String toModeSymbol() {
            return "sysMusic:" + musicActive
                + " mode:" + audioMode
                + " vol:" + streamVolume
                + " mut:" + bit(streamMuted)
                + " cfg:" + totalConfigs + "." + mediaConfigs;
        }
    }

    static AudioSnapshot readAudioSnapshot(Context context) {
        AudioSnapshot snapshot = new AudioSnapshot();
        AudioManager audio = context.getSystemService(AudioManager.class);
        if (audio == null) return snapshot;
        try {
            snapshot.musicActive = audio.isMusicActive();
            snapshot.audioMode = audio.getMode();
            snapshot.streamVolume = audio.getStreamVolume(AudioManager.STREAM_MUSIC);
            snapshot.streamMuted = audio.isStreamMute(AudioManager.STREAM_MUSIC);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                List<AudioPlaybackConfiguration> configs = audio.getActivePlaybackConfigurations();
                snapshot.totalConfigs = configs == null ? 0 : configs.size();
                int mediaCount = 0;
                if (configs != null) {
                    for (AudioPlaybackConfiguration cfg : configs) {
                        AudioAttributes attrs = cfg == null ? null : cfg.getAudioAttributes();
                        if (attrs != null && (attrs.getUsage() == AudioAttributes.USAGE_MEDIA
                                || attrs.getContentType() == AudioAttributes.CONTENT_TYPE_MUSIC)) {
                            mediaCount++;
                        }
                    }
                }
                snapshot.mediaConfigs = mediaCount;
            }

            if (Build.VERSION.SDK_INT >= 33) {
                AudioAttributes musicAttrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
                StringBuilder routes = new StringBuilder("routeTypes:");
                int count = 0;
                for (AudioDeviceInfo device : audio.getAudioDevicesForAttributes(musicAttrs)) {
                    if (count == 8) break;
                    if (count++ > 0) routes.append('.');
                    routes.append(device.getType());
                }
                snapshot.routes = count > 0 ? routes.toString() : "none";
            }
        } catch (RuntimeException ignored) {
            // Some ROMs restrict optional audio queries; keep defaults.
        }
        return snapshot;
    }

    static String bit(boolean value) {
        return value ? "1" : "0";
    }

    /** Strips any char outside schema.mjs SYMBOL pattern [a-zA-Z0-9_.: +()-] and caps at 100 chars. */
    public static String sanitize(String raw) {
        if (raw == null || raw.isEmpty()) return "none";
        StringBuilder out = new StringBuilder(Math.min(100, raw.length()));
        for (int i = 0; i < raw.length() && out.length() < 100; i++) {
            char c = raw.charAt(i);
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')
                || c == '_' || c == '.' || c == ':' || c == ' ' || c == '+' || c == '(' || c == ')' || c == '-';
            out.append(ok ? c : '_');
        }
        return out.toString();
    }
}
