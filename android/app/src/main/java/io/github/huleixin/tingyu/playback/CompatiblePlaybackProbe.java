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

    static void describe(JSObject fields, JSONObject snapshot, boolean lifecycleFlipped, long mainLagMs, long wdMaxLagMs) {
        if (snapshot == null) {
            fields.put("state", "unavailable renderer-no-valid-response");
            fields.put("type", "th:main lag:" + mainLagMs + " wdMax:" + wdMaxLagMs + " lc:" + (lifecycleFlipped ? 1 : 0));
            return;
        }
        String visibility = "visible".equals(snapshot.optString("visibility")) ? "visible" : "hidden";
        int candidates = snapshot.optInt("candidates", -1);
        fields.put("type", BackgroundSystemSnapshot.sanitize(
            "th:main lag:" + mainLagMs + " wdMax:" + wdMaxLagMs + " vis:" + visibility
                + " cand:" + candidates + " lc:" + (lifecycleFlipped ? 1 : 0)));
        if (candidates != 1) {
            fields.put("state", "unavailable no-unique-audio-element");
            return;
        }
        boolean paused = snapshot.optBoolean("paused");
        boolean ended = snapshot.optBoolean("ended");
        long position = snapshot.optLong("positionMs", -1);
        if (position >= 0) fields.put("positionMs", position);
        int ready = snapshot.optInt("readyState", -1);
        String ctxState = BackgroundSystemSnapshot.sanitize(snapshot.optString("ctxState", "none"));
        fields.put("playing", !paused && !ended).put("ready", ready >= 3).put("code", snapshot.optInt("errorCode", -1));
        fields.put("state", BackgroundSystemSnapshot.sanitize(
            "live paused:" + paused + " ended:" + ended + " rs:" + ready
                + " ns:" + snapshot.optInt("networkState", -1)
                + " mut:" + snapshot.optBoolean("muted")
                + " ctx:" + ctxState
                + " vol:" + snapshot.optDouble("volume", -1)
                + " rt:" + snapshot.optDouble("rate", -1)));
        String sourceKind = snapshot.optString("sourceKind");
        fields.put("provider", "local".equals(sourceKind) || "online".equals(sourceKind) ? sourceKind : "unknown");
    }
}
