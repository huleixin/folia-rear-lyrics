package io.github.huleixin.tingyu;

import android.content.SharedPreferences;
import android.os.Handler;
import android.view.Window;
import android.view.WindowManager;
import java.util.function.BooleanSupplier;

/** Main-thread owner of the rear window override and its single inactivity timer. */
final class ShizukuRearWindowBrightness implements SharedPreferences.OnSharedPreferenceChangeListener {
    private final Window window;
    private final Handler ui;
    private final SharedPreferences prefs;
    private final BooleanSupplier eligible;
    private boolean active, dimmed, disposed;
    private final Runnable dim = this::dimIfEligible;
    private final Runnable refresh = this::syncPreferences;

    ShizukuRearWindowBrightness(Window window, Handler ui, SharedPreferences prefs, BooleanSupplier eligible) {
        this.window = window;
        this.ui = ui;
        this.prefs = prefs;
        this.eligible = eligible;
        prefs.registerOnSharedPreferenceChangeListener(this);
    }

    void sync() {
        if (disposed) return;
        if (!eligible.getAsBoolean()) { reset(); return; }
        if (!active) touch();
    }

    void touch() {
        if (disposed || !eligible.getAsBoolean()) return;
        active = true;
        dimmed = false;
        apply(ShizukuRearDisplaySettings.target(true, prefs.getInt(ShizukuRearDisplaySettings.BRIGHTNESS, -1), false));
        ui.removeCallbacks(dim);
        int seconds = prefs.getInt(ShizukuRearDisplaySettings.IDLE, 0);
        if (seconds > 0) ui.postDelayed(dim, seconds * 1000L);
    }

    private void dimIfEligible() {
        if (disposed || !active) return;
        if (!eligible.getAsBoolean()) { reset(); return; }
        if (prefs.getInt(ShizukuRearDisplaySettings.IDLE, 0) == 0) return;
        dimmed = true;
        apply(ShizukuRearDisplaySettings.target(true, -1, true, prefs.getInt(ShizukuRearDisplaySettings.DIM_BRIGHTNESS, 12)));
    }

    void reset() {
        if (!active) return;
        active = false;
        dimmed = false;
        ui.removeCallbacks(dim);
        apply(-1f);
    }

    void dispose() {
        reset();
        disposed = true;
        ui.removeCallbacks(refresh);
        prefs.unregisterOnSharedPreferenceChangeListener(this);
    }

    String detail() {
        if (!active) return "尚未应用";
        if (dimmed) return "闲置降亮中";
        return window.getAttributes().screenBrightness < 0f ? "跟随系统" : "自定义亮度";
    }

    private void syncPreferences() {
        if (disposed) return;
        if (eligible.getAsBoolean()) touch(); else reset();
    }

    @Override public void onSharedPreferenceChanged(SharedPreferences ignored, String key) {
        if (!disposed && (ShizukuRearDisplaySettings.BRIGHTNESS.equals(key) || ShizukuRearDisplaySettings.IDLE.equals(key)
                || ShizukuRearDisplaySettings.DIM_BRIGHTNESS.equals(key))) {
            // A single save can notify multiple keys. Re-arm once with the complete configuration.
            ui.removeCallbacks(dim);
            ui.removeCallbacks(refresh);
            ui.post(refresh);
        }
    }

    private void apply(float value) {
        WindowManager.LayoutParams attributes = window.getAttributes();
        if (attributes.screenBrightness == value) return;
        attributes.screenBrightness = value;
        window.setAttributes(attributes);
    }
}
