package io.github.huleixin.tingyu;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONObject;
import java.util.Set;
import io.github.huleixin.tingyu.stagepro.StageProRuntime;

/** Stage Pro consumes the existing rear renderer demand, never controls the rear host or display. */
final class RearStageProProjection {
    static final Set<String> APP_STYLES = styles("cadenza","cappella","claddagh","classic","diorama",
        "fume","hanabi","nebbia","machi","metaphor","lumiere","monet","partita","pendolo","sonnet","still","tempera","tilt","tune","miro");
    static final Set<String> THEME_STYLES = styles("cadenza","cappella","claddagh","classic","diorama",
        "fume","hanabi","nebbia","machi","metaphor","lumiere","monet","partita","pendolo","sonnet","still","tempera","tilt");
    /** Tune capability is independent of native music modulation in theme mode. */
    static Set<String> allowedStyles(boolean theme, boolean tuneCapable) {
        return allowedStyles(theme,tuneCapable,false);
    }
    static Set<String> allowedStyles(boolean theme,boolean tuneCapable,boolean miroCapable){
        if(!theme)return APP_STYLES;
        java.util.HashSet<String> supported=new java.util.HashSet<>(THEME_STYLES);
        if(tuneCapable)supported.add("tune");
        if(miroCapable)supported.add("miro");
        return java.util.Collections.unmodifiableSet(supported);
    }
    static boolean supportsNativeModulation(boolean theme) { return !theme; }
    static void modeCapabilitiesChanged(Context context) {
        boolean theme = ThemeRearRuntime.selected(context);
        StageProRuntime.setRearAllowedStyles(allowedStyles(theme, ThemeRearRuntime.tuneSupported(), ThemeRearRuntime.miroSupported()), supportsNativeModulation(theme));
    }
    private static Set<String> styles(String... ids) {
        return java.util.Collections.unmodifiableSet(new java.util.HashSet<>(java.util.Arrays.asList(ids)));
    }
    private static final long APP_LEASE_MS = 3200L;
    private static final long THEME_LEASE_MS = 6500L;
    private static volatile long demandUntil;
    private static volatile boolean demandEco, themeDemand;
    private static Context app;
    private static Handler main;
    private static String lastObservedProjection = "";
    private static AutoCloseable updates;
    private static final Runnable expire = RearStageProProjection::expireOnMain;
    private static final Runnable notifyProjection = RearHostUpdates::changed;

    private RearStageProProjection() {}

    static boolean available() {
        return BuildConfig.APPLICATION_ID.equals("io.github.huleixin.tingyu")
            && io.github.huleixin.tingyu.pro.ProAuthManager.stageProEntitled();
    }

    /** A read from a currently authorized renderer renews its lease; no polling or wake lock. */
    static void onRendererRead(Context context, boolean theme, boolean eco) {
        if (context == null) return;
        // Offline Pro and the signed local registry are hydrated independently of the foreground UI.
        io.github.huleixin.tingyu.workshop.WorkshopStore.prepareRear(context);
        if (!available()) return;
        final long now = SystemClock.elapsedRealtime();
        // Fast path for an existing renderer at 100 ms / 1 s. Only extend the deadline.
        if (demandUntil > now && demandEco == eco && themeDemand == theme) {
            demandUntil = now + (theme ? THEME_LEASE_MS : APP_LEASE_MS);
            return;
        }
        synchronized (RearStageProProjection.class) {
            if (app == null) {
                app = context.getApplicationContext();
                main = new Handler(Looper.getMainLooper());
            }
            demandUntil = now + (theme ? THEME_LEASE_MS : APP_LEASE_MS);
            demandEco = eco; themeDemand = theme;
            if (updates == null) {
                updates = StageProRuntime.listen(RearStageProProjection::onStateChanged);
            }
            main.removeCallbacks(expire);
            main.post(RearStageProProjection::syncDemandOnMain);
        }
    }

    private static synchronized void onStateChanged(JSONObject snapshot) {
        JSONObject outputs = snapshot.optJSONObject("outputs");
        JSONObject rear = outputs == null ? null : outputs.optJSONObject("rear");
        final String next = themeDemand ? stamp(rear) : sceneStamp(rear);
        if (next.equals(lastObservedProjection)) return;
        lastObservedProjection = next;
        Handler target = main;
        if (target == null) return;
        target.removeCallbacks(notifyProjection);
        target.post(notifyProjection);
    }

    // Legacy theme packages consume the existing typed tuning bundle. Use the same reviewed
    // Stage Pro bounds as the in-app renderer and never add fields absent from the legacy bundle.
    private static volatile JSONObject themeTuningSchema;
    static void applyThemeTuning(Context context, JSONObject config, JSONObject selection, boolean limited)
            throws org.json.JSONException {
        if (selection == null || selection.optJSONObject("params") == null
            || selection.optJSONObject("params").length() == 0) return;
        JSONObject schema = themeTuningSchema;
        if (schema == null) {
            try (java.io.InputStream in = context.getAssets().open("stage-pro-tuning-v1.json")) {
                java.io.ByteArrayOutputStream buffer = new java.io.ByteArrayOutputStream();
                byte[] bytes = new byte[2048];
                for (int n; (n = in.read(bytes)) >= 0;) {
                    if (buffer.size() + n > 65536) return;
                    buffer.write(bytes, 0, n);
                }
                schema = new JSONObject(buffer.toString("UTF-8"));
                themeTuningSchema = schema;
            } catch (java.io.IOException | org.json.JSONException ignored) { return; }
        }
        applyThemeTuning(config,selection,limited,schema);
    }

    static void applyThemeTuning(JSONObject config, JSONObject selection, boolean limited, JSONObject schema)
            throws org.json.JSONException {
        if (selection == null) return;
        final String mode = selection.optString("stage");
        if ("sonnet".equals(mode)) return; // renderer-only modulation, not legacy static tuning
        final JSONObject params = selection.optJSONObject("params");
        final JSONObject rules = schema.optJSONObject(mode);
        final JSONObject visualizerTunings = config.optJSONObject("visualizerTunings");
        final JSONObject existing = visualizerTunings == null ? null : visualizerTunings.optJSONObject(mode);
        if (params == null || rules == null || existing == null) return;
        final JSONObject mergedMode = new JSONObject(existing.toString());
        boolean changed = false;
        for (java.util.Iterator<String> keys = params.keys(); keys.hasNext();) {
            String key = keys.next();
            JSONObject rule = rules.optJSONObject(key);
            Object raw = params.opt(key);
            if (!existing.has(key) || rule == null || !(raw instanceof Number)) continue;
            double value = ((Number) raw).doubleValue();
            double min = rule.optDouble("min");
            double max = rule.optDouble(limited ? "default" : "max");
            if (Double.isFinite(value) && Double.isFinite(min) && Double.isFinite(max) && min <= max) {
                mergedMode.put(key, Math.max(min, Math.min(max, value)));
                changed = true;
            }
        }
        if (changed) config.put("visualizerTunings", new JSONObject(visualizerTunings.toString()).put(mode, mergedMode));
    }

    /** Only semantic changes invalidate an app-hosted cache, not 100 ms PCM telemetry. */
    static String sceneStamp(JSONObject selection) {
        if (selection == null) return "";
        return selection.optString("trackId") + ":" + selection.optString("epoch") + ":"
            + selection.optString("outputSessionId") + ":" + selection.optString("generation") + ":"
            + selection.optString("stage") + ":" + selection.optString("sceneId") + ":"
            + selection.optBoolean("rhythm") + ":" + selection.optString("spectrumStrength") + ":"
            + selection.optBoolean("musicSupported") + ":" + String.valueOf(selection.optJSONObject("params"));
    }

    /** Receive first-frame receipts only from a live, app-owned display reader. */
    static boolean acceptsSceneReceipt() {
        return available() && !themeDemand && demandUntil > SystemClock.elapsedRealtime();
    }

    static String stamp(JSONObject selection) {
        if (selection == null) return "";
        return selection.optString("trackId") + ":" + selection.optString("epoch") + ":"
            + selection.optString("outputSessionId") + ":" + selection.optString("stage") + ":"
            + selection.optBoolean("rhythm") + ":" + String.valueOf(selection.optJSONObject("params"));
    }

    /** Wake and teardown still belong to the existing renderer. */
    private static synchronized void syncDemandOnMain() {
        if (main == null) return;
        final long remaining = demandUntil - SystemClock.elapsedRealtime();
        if (remaining <= 0L) { expireOnMain(); return; }
        modeCapabilitiesChanged(app);
        StageProRuntime.setScreenActive(app, "rear", true, demandEco);
        main.removeCallbacks(expire);
        main.postDelayed(expire, remaining);
    }

    private static synchronized void expireOnMain() {
        final long remaining = demandUntil - SystemClock.elapsedRealtime();
        if (remaining > 0L) { main.postDelayed(expire, remaining); return; }
        demandUntil = 0L;
        if (updates != null) {
            try { updates.close(); } catch (Exception ignored) { }
            updates = null;
            lastObservedProjection = "";
        }
        StageProRuntime.setScreenActive(app, "rear", false, false);
    }

    static boolean themeDemand() { return themeDemand; }

    static JSONObject selection(JSONObject config, JSONObject track, boolean theme) {
        if (config == null || demandUntil <= SystemClock.elapsedRealtime()
            || "stage".equals(config.optString("activePlaybackContext"))) return null;
        if (track == null || !"media3".equals(track.optString("engine"))) return null;
        final String key = track.optString("songKey");
        if (key.isEmpty() || track.optString("epoch").isEmpty() || track.optString("outputSessionId").isEmpty()) return null;
        final JSONObject result = validated(StageProRuntime.rearSelection(key, track.optString("epoch"), track.optString("outputSessionId")), track, theme, ThemeRearRuntime.tuneSupported(), ThemeRearRuntime.miroSupported());
        if (result != null) {
            // No beat payloads reach static/AOD fallback or legacy theme documents. A visible
            // application-owned AOD stage (not staticMode) retains a bounded live stream.
            if (theme || config.optBoolean("staticMode") || !track.optBoolean("playing") || track.optBoolean("buffering") || !result.optBoolean("rhythm")) {
                result.remove("music");
            } else {
                refreshMusicAge(result, SystemClock.elapsedRealtime());
            }
            result.remove("sceneProposal");
        }
        return result;
    }

    /** Timestamp the current app payload, not the stored tick; a stalled producer goes quiet. */
    static void refreshMusicAge(JSONObject result, long now) {
        final JSONObject pulse = result.optJSONObject("music");
        if (pulse == null) return;
        final long observed = pulse.optLong("observedElapsedMs", -1L);
        final long age = now - observed;
        if (observed < 0L || age < 0L || age > 450L) {
            result.remove("music");
        } else {
            try { pulse.put("ageMs", age); } catch (org.json.JSONException ignored) { result.remove("music"); }
        }
    }

    static JSONObject validated(JSONObject selection, JSONObject track, boolean theme) {
        return validated(selection, track, theme, false);
    }
    static JSONObject validated(JSONObject selection, JSONObject track, boolean theme, boolean tuneCapable) {
        return validated(selection,track,theme,tuneCapable,false);
    }
    static JSONObject validated(JSONObject selection, JSONObject track, boolean theme, boolean tuneCapable, boolean miroCapable) {
        if (selection == null || track == null || !"media3".equals(track.optString("engine"))) return null;
        final String key = track.optString("songKey"), epoch = track.optString("epoch"), session = track.optString("outputSessionId");
        final String mode = selection.optString("stage");
        if (key.isEmpty() || epoch.isEmpty() || session.isEmpty() || !key.equals(selection.optString("trackId"))
                || !allowedStyles(theme, tuneCapable, miroCapable).contains(mode)) return null;
        if (!epoch.equals(selection.optString("epoch"))) return null;
        if (!session.equals(selection.optString("outputSessionId"))) return null;
        return selection;
    }
}
