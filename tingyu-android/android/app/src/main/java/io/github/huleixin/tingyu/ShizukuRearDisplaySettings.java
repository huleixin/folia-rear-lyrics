package io.github.huleixin.tingyu;

import android.content.Context;
import android.content.SharedPreferences;

/** Local to the independent Shizuku window; never read by the native card. */
public final class ShizukuRearDisplaySettings {
    static final String BRIGHTNESS = "brightness", IDLE = "idleSeconds", DIM_BRIGHTNESS = "dimBrightness";
    private static final String IDLE_DELAY = "idleDelaySeconds";
    public static final int MIN_PERCENT = 1, MAX_BRIGHTNESS = 100, MAX_DIM_BRIGHTNESS = 50;
    private ShizukuRearDisplaySettings() { }

    public record Config(int brightness, boolean idleEnabled, int idleDelaySeconds, int dimBrightness) { }

    public static Config read(Context context) {
        // Read a single snapshot so the delay and target always describe the same save.
        var values = prefs(context).getAll();
        int idle = value(values.get(IDLE), 0);
        int delay = idle != 0 ? idle : value(values.get(IDLE_DELAY), 30);
        int brightness = value(values.get(BRIGHTNESS), -1);
        int dim = value(values.get(DIM_BRIGHTNESS), 12);
        return new Config(accepts(BRIGHTNESS, brightness) ? brightness : -1,
                idle != 0 && accepts(IDLE, idle),
                delay != 0 && accepts(IDLE, delay) ? delay : 30,
                accepts(DIM_BRIGHTNESS, dim) ? dim : 12);
    }

    private static int value(Object raw, int fallback) { return raw instanceof Integer ? (int) raw : fallback; }

    // Called off the main thread. A successful return confirms the existing preference file was written.
    public static String saveBrightness(Context context, int brightness) {
        if (!accepts(BRIGHTNESS, brightness)) return "自定义亮度须为 1% 到 100%。";
        return save(context, java.util.Map.of(BRIGHTNESS, brightness));
    }

    public static String saveIdle(Context context, boolean enabled, int delay, int dimBrightness) {
        if (delay == 0 || !accepts(IDLE, delay)) return "请选择 10 秒、30 秒或 60 秒。";
        if (!accepts(DIM_BRIGHTNESS, dimBrightness)) return "降亮目标须为 1% 到 50%。";
        return save(context, java.util.Map.of(IDLE, enabled ? delay : 0, IDLE_DELAY, delay, DIM_BRIGHTNESS, dimBrightness));
    }

    private static synchronized String save(Context context, java.util.Map<String, Integer> changes) {
        if (LspRearBridge.selected(context)) return "当前未使用 Shizuku 模式，亮度设置未保存。";
        var prefs = prefs(context);
        var before = prefs.getAll();
        var edit = prefs.edit();
        changes.forEach(edit::putInt);
        if (edit.commit()) return null;
        // SharedPreferences can update memory even if its disk commit fails. Restore the last values.
        var restore = prefs.edit();
        changes.keySet().forEach(key -> {
            if (before.get(key) instanceof Integer old) restore.putInt(key, old);
            else restore.remove(key);
        });
        restore.apply();
        return "无法写入亮度设置，请检查设备存储空间后重试。";
    }

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("rear_shizuku_display", Context.MODE_PRIVATE);
    }

    static boolean accepts(String key, int value) {
        if (BRIGHTNESS.equals(key)) return value == -1 || value >= MIN_PERCENT && value <= MAX_BRIGHTNESS;
        if (IDLE.equals(key)) return value == 0 || value == 10 || value == 30 || value == 60;
        if (DIM_BRIGHTNESS.equals(key)) return value >= MIN_PERCENT && value <= MAX_DIM_BRIGHTNESS;
        return false;
    }

    static float target(boolean eligible, int brightness, boolean dimmed, int dimBrightness) {
        if (!eligible) return -1f;
        if (dimmed) return Math.max(MIN_PERCENT, Math.min(MAX_DIM_BRIGHTNESS, dimBrightness)) / 100f;
        return brightness == -1 ? -1f : brightness / 100f;
    }
    static float target(boolean eligible, int brightness, boolean dimmed) { return target(eligible, brightness, dimmed, 12); }
}
