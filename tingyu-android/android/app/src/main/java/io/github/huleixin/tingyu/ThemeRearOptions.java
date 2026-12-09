package io.github.huleixin.tingyu;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import org.json.JSONObject;

/** Stored user preference is independent of the renderer's temporary compatibility fallback. */
final class ThemeRearOptions {
    static String displayMode(Context context) {
        return "stage".equals(context.getSharedPreferences("rear_theme",0).getString("aod_display_mode","simple")) ? "stage" : "simple";
    }
    static JSObject update(Context context, JSONObject options) throws Exception {
        String mode=options.optString("aodDisplayMode","simple");
        if(options.has("aodDisplayMode")&&!mode.equals("simple")&&!mode.equals("stage"))throw new IllegalArgumentException("Unsupported AOD display mode");
        SharedPreferences.Editor edit=context.getSharedPreferences("rear_theme",0).edit();
        if(options.has("aod"))edit.putBoolean("aod",options.getBoolean("aod"));
        if(options.has("aodDisplayMode"))edit.putString("aod_display_mode",mode);
        if(options.has("diagnostics"))edit.putBoolean("diagnostics",options.getBoolean("diagnostics"));
        if(!edit.commit())throw new IllegalStateException("息屏歌词设置保存失败，请重试");
        ThemeRearRuntime.init(context);
        ThemeRearRuntime.changed();
        ThemeRearRuntime.signal();
        return ThemeRearRuntime.status(context);
    }
}
