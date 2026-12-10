package io.github.huleixin.tingyu;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.display.DisplayManager;
import android.os.Build;

// android/app/src/main/java/io/github/huleixin/tingyu/SettingsDeviceCapabilities.java
/** Stable hardware evidence only. Authorization, binder, display power and session remain live. */
final class SettingsDeviceCapabilities {
    private static final String RULE = "rear-hardware-v2:" + Build.FINGERPRINT;
    private static volatile Boolean rearSupport;

    private SettingsDeviceCapabilities() {}

    static Boolean rearSupport(Context context) {
        Boolean known = rearSupport;
        return known != null ? known : load(context);
    }

    private static synchronized Boolean load(Context context) {
        if (rearSupport != null) return rearSupport;
        SharedPreferences prefs = context.getSharedPreferences("rear_lyrics", Context.MODE_PRIVATE);
        if (RearLyricsLauncher.rememberedRear(context) > 0) return save(prefs, true);
        if (RULE.equals(prefs.getString("settings_hardware_rule", ""))
                && prefs.contains("settings_rear_supported")) {
            return rearSupport = prefs.getBoolean("settings_rear_supported", false);
        }
        try {
            if (context.getPackageManager().getPackageInfo(RearHostContract.TARGET, 0) != null) {
                return save(prefs, true);
            }
        } catch (PackageManager.NameNotFoundException ignored) {
            // No OEM host; a locally detected rear display can still establish support.
        } catch (RuntimeException unavailable) {
            return null;
        }
        try {
            if (context.getSystemService(DisplayManager.class) == null) return null;
            return save(prefs, RearLyricsCoordinator.findRearDisplayId(context) > 0);
        } catch (RuntimeException unavailable) {
            return null;
        }
    }

    static synchronized void noteRearDisplay(Context context) {
        if (!Boolean.TRUE.equals(rearSupport)) {
            SharedPreferences prefs = context.getSharedPreferences("rear_lyrics", Context.MODE_PRIVATE);
            save(prefs, true);
        }
    }

    static void appendDeviceFacts(Context context, com.getcapacitor.JSObject result) {
        SharedPreferences prefs = context.getSharedPreferences("rear_lyrics", Context.MODE_PRIVATE);
        if (!RULE.equals(prefs.getString("settings_device_facts_rule", ""))) {
            var edit = prefs.edit().putString("settings_device_facts_rule", RULE)
                .putString("settings_device_model", Build.MODEL)
                .putString("settings_device_hardware", Build.HARDWARE);
            int performanceClass = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                ? Build.VERSION.MEDIA_PERFORMANCE_CLASS : 0;
            edit.putInt("settings_device_media_performance_class", performanceClass).apply();
        }
        result.put("model", prefs.getString("settings_device_model", Build.MODEL));
        result.put("hardware", prefs.getString("settings_device_hardware", Build.HARDWARE));
        int performanceClass = prefs.getInt("settings_device_media_performance_class", 0);
        if (performanceClass > 0) result.put("mediaPerformanceClass", performanceClass);
    }

    private static Boolean save(SharedPreferences prefs, boolean supported) {
        rearSupport = supported;
        prefs.edit().putString("settings_hardware_rule", RULE)
            .putBoolean("settings_rear_supported", supported).apply();
        return supported;
    }
}
