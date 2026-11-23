package io.github.huleixin.tingyu.playback;

import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.WebView;

import com.getcapacitor.JSObject;

import org.json.JSONObject;

import java.util.function.Consumer;

/** Measures the owning renderer on request, without waking it via a JS-side periodic timer. */
final class CompatiblePlaybackProbe {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private CompatiblePlaybackProbe() {}

    static void request(WebView web, String lease, Consumer<JSONObject> result) {
        if (web == null) { result.accept(null); return; }
        long deadline = SystemClock.elapsedRealtime() + 750;
        boolean[] finished = {false};
        Runnable timeout = () -> {
            finished[0] = true;
            result.accept(null);
        };
        MAIN.postDelayed(timeout, 750);
        try {
            web.evaluateJavascript("window.__tingyuCompatiblePlaybackProbe?.(" + JSONObject.quote(lease) + ")", value -> {
                if (finished[0]) return;
                finished[0] = true;
                MAIN.removeCallbacks(timeout);
                JSONObject snapshot = null;
                if (SystemClock.elapsedRealtime() <= deadline) {
                    try { snapshot = new JSONObject(value); } catch (Exception ignored) { }
                }
                result.accept(snapshot);
            });
        } catch (RuntimeException error) {
            if (finished[0]) return;
            MAIN.removeCallbacks(timeout);
            timeout.run();
        }
    }

    static void describe(JSObject fields, JSONObject snapshot) {
        if (snapshot == null) { fields.put("state", "unavailable renderer-no-valid-response"); return; }
        String visibility = "visible".equals(snapshot.optString("visibility")) ? "visible" : "hidden";
        int candidates = snapshot.optInt("candidates", -1);
        fields.put("type", "renderer-response visibility:" + visibility + " candidates:" + candidates);
        if (candidates != 1) { fields.put("state", "unavailable no-unique-audio-element"); return; }
        boolean paused = snapshot.optBoolean("paused");
        boolean ended = snapshot.optBoolean("ended");
        long position = snapshot.optLong("positionMs", -1);
        if (position >= 0) fields.put("positionMs", position);
        int ready = snapshot.optInt("readyState", -1);
        fields.put("playing", !paused && !ended).put("ready", ready >= 3).put("code", snapshot.optInt("errorCode", -1));
        fields.put("state", "live paused:" + paused + " ended:" + ended + " readyState:" + ready
            + " networkState:" + snapshot.optInt("networkState", -1) + " muted:" + snapshot.optBoolean("muted"));
        String sourceKind = snapshot.optString("sourceKind");
        fields.put("provider", "local".equals(sourceKind) || "online".equals(sourceKind) ? sourceKind : "unknown");
        fields.put("engine", "htmlaudio volume:" + snapshot.optDouble("volume", -1)
            + " rate:" + snapshot.optDouble("rate", -1));
    }
}
