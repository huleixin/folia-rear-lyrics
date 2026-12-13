package io.github.huleixin.tingyu;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Binder;
import android.os.SystemClock;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

// Opt-in desktop demo bridge. The player and the launcher share selection, while the player owns time.
public final class WidgetDemoProvider extends ContentProvider {
    private static final String[] COLUMNS = {"payload", "request_id"};
    private static final Set<String> HOSTS = Set.of("com.miui.home", "com.mi.android.globallauncher",
        "com.android.thememanager", "com.miui.personalassistant");
    private static final int CHUNK = 12_000;
    private static final int MAX_LYRICS = 1_200_000;
    private final Map<String, JSONObject> results = new LinkedHashMap<>();
    private SharedPreferences preferences;
    private Set<String> stages = Set.of();
    private String defaultStage = "";
    private String trackKey = "", lyricJson = "";
    private byte[] lyrics = new byte[0];
    private byte[] cover = new byte[0];
    private Bitmap coverSource;
    private long coverRevision;
    private long lyricRevision, selectionStamp, nextLyricRead;
    private String lyricState = "";

    @Override public boolean onCreate() {
        Context context = getContext();
        preferences = context.getSharedPreferences("widget_demo", Context.MODE_PRIVATE);
        try (InputStream stream = context.getAssets().open("desktop-widget/catalog.json")) {
            JSONObject catalog = new JSONObject(new String(stream.readAllBytes(), StandardCharsets.UTF_8));
            defaultStage = catalog.getString("defaultStage");
            JSONArray entries = catalog.getJSONArray("stages");
            java.util.HashSet<String> ids = new java.util.HashSet<>();
            for (int i = 0; i < entries.length(); i++) ids.add(entries.getJSONObject(i).getString("id"));
            stages = Set.copyOf(ids);
            JSONObject previous = new JSONObject(preferences.getString("reports", "{}"));
            java.util.Iterator<String> keys = previous.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                JSONObject report = previous.optJSONObject(key);
                if (report != null && stages.contains(report.optString("stage"))) results.put(key, report);
            }
        } catch (Exception error) {
            android.util.Log.e("TingyuDesktopDemo", "Cannot read stage catalog", error);
        }
        return true;
    }

    @Override public synchronized Cursor query(Uri uri, String[] projection, String selection,
            String[] selectionArgs, String sortOrder) {
        boolean app = Binder.getCallingUid() == android.os.Process.myUid();
        if (!app && !trustedHost()) throw new SecurityException("Desktop host denied");
        if (!"/bridge".equals(uri.getPath()) || uri.toString().length() > 2500)
            throw new IllegalArgumentException("Invalid desktop route");
        String request = value(uri, "id");
        if (!request.matches("[a-z0-9-]{1,64}")) throw new IllegalArgumentException("Invalid request id");
        JSONObject response;
        try {
            String operation = value(uri, "op");
            response = switch (operation) {
                case "state" -> snapshot(app);
                case "select" -> select(uri, false);
                case "source" -> {
                    if (!app) throw new SecurityException("Only the controls can change source");
                    yield select(uri, true);
                }
                case "lyrics" -> chunk(uri, lyrics, lyricRevision);
                case "cover" -> chunk(uri, cover, coverRevision);
                case "report" -> report(uri);
                default -> throw new IllegalArgumentException("Unknown desktop operation");
            };
        } catch (Exception error) {
            response = new JSONObject();
            try { response.put("error", error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage()); }
            catch (Exception ignored) {}
        }
        MatrixCursor result = new MatrixCursor(COLUMNS, 1);
        result.addRow(new Object[]{Base64.encodeToString(response.toString()
            .getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP), request});
        return result;
    }

    private boolean trustedHost() {
        PackageManager manager = getContext().getPackageManager();
        String[] callers = manager.getPackagesForUid(Binder.getCallingUid());
        if (callers == null) return false;
        for (String caller : callers) {
            if (!HOSTS.contains(caller)) continue;
            try {
                int flags = manager.getApplicationInfo(caller, 0).flags;
                if ((flags & (ApplicationInfo.FLAG_SYSTEM | ApplicationInfo.FLAG_UPDATED_SYSTEM_APP)) != 0)
                    return true;
            } catch (PackageManager.NameNotFoundException ignored) {}
        }
        return false;
    }

    private JSONObject select(Uri uri, boolean source) throws Exception {
        String value = value(uri, "value");
        long stamp = Long.parseLong(value(uri, "stamp"));
        if (source) {
            if (!Set.of("loop", "live").contains(value)) throw new IllegalArgumentException("Invalid source");
            preferences.edit().putString("source", value).apply();
        } else {
            if (!stages.contains(value)) throw new IllegalArgumentException("Unknown stage");
            if (stamp > selectionStamp && Math.abs(System.currentTimeMillis() - stamp / 1000) < 60_000) {
                selectionStamp = stamp;
                preferences.edit().putString("stage", value).apply();
            }
        }
        return selection();
    }

    private JSONObject selection() throws Exception {
        String stage = preferences.getString("stage", defaultStage);
        if (!stages.contains(stage)) stage = defaultStage;
        long now = SystemClock.elapsedRealtime();
        long origin = preferences.getLong("loopOrigin", -1);
        if (origin < 0 || origin > now) {
            origin = now;
            preferences.edit().putLong("loopOrigin", origin).apply();
        }
        return new JSONObject().put("stage", stage).put("stamp", selectionStamp)
            .put("source", preferences.getString("source", "loop")).put("loopMs", now - origin);
    }

    private JSONObject snapshot(boolean controls) throws Exception {
        JSONObject response = selection();
        if (controls) response.put("reports", new JSONArray(results.values()));
        if (!"live".equals(response.getString("source"))) return response;
        JSONObject track = RearNativeTrack.snapshot();
        String song = track.optString("songKey");
        String epoch = track.optString("epoch");
        String identity = epoch + ":" + song;
        long now = SystemClock.elapsedRealtime();
        if (!identity.equals(trackKey)) {
            trackKey = identity;
            lyricJson = "";
            lyrics = new byte[0];
            lyricState = "";
            lyricRevision++;
            cover = new byte[0];
            coverSource = null;
            coverRevision++;
            nextLyricRead = 0;
        }
        if (!song.isEmpty() && now >= nextLyricRead) {
            nextLyricRead = now + 1000;
            refreshCover(song);
            String json = RearNativeLyricLines.json(getContext(), song, epoch);
            if (!json.equals(lyricJson)) {
                JSONObject document = new JSONObject(json);
                lyricState = document.optString("state");
                byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
                if (bytes.length <= MAX_LYRICS && !"stale".equals(lyricState)) {
                    lyricJson = json;
                    lyrics = bytes;
                    lyricRevision++;
                } else {
                    lyrics = new byte[0];
                    lyricState = bytes.length > MAX_LYRICS ? "size-limit" : lyricState;
                }
            }
        }
        return response.put("song", song).put("epoch", epoch)
            .put("clockRevision", track.optString("sessionId") + ":" + track.optLong("eventRevision"))
            .put("title", track.optString("title")).put("artist", track.optString("artist"))
            .put("positionMs", track.optLong("positionMs")).put("durationMs", track.optLong("durationMs"))
            .put("capturedWallMs", track.optLong("sentAtMs")).put("rate", track.optDouble("playbackRate", 1))
            .put("playing", track.optBoolean("playing") && !track.optBoolean("buffering"))
            .put("lyricState", lyricState).put("lyricRevision", lyricRevision)
            .put("lyricChunks", chunks(lyrics)).put("coverRevision", coverRevision)
            .put("coverChunks", chunks(cover));
    }

    private void refreshCover(String song) {
        Bitmap source = io.github.huleixin.tingyu.playback.NativeArtworkRepository.get(getContext()).peek(song);
        if (source == null || source == coverSource || source.isRecycled()) return;
        float factor = Math.min(1f, 400f / Math.max(source.getWidth(), source.getHeight()));
        Bitmap image = Bitmap.createScaledBitmap(source, Math.max(1, Math.round(source.getWidth() * factor)),
            Math.max(1, Math.round(source.getHeight() * factor)), true);
        try {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            if (image.compress(Bitmap.CompressFormat.JPEG, 87, bytes)) {
                cover = bytes.toByteArray();
                coverSource = source;
                coverRevision++;
            }
        } finally {
            if (image != source) image.recycle();
        }
    }

    private static int chunks(byte[] bytes) { return (bytes.length + CHUNK - 1) / CHUNK; }

    private static JSONObject chunk(Uri uri, byte[] bytes, long currentRevision) throws Exception {
        long revision = Long.parseLong(value(uri, "revision"));
        int index = Integer.parseInt(value(uri, "chunk"));
        if (revision != currentRevision) return new JSONObject().put("stale", true);
        if (index < 0 || index >= chunks(bytes))
            throw new IllegalArgumentException("Invalid resource chunk");
        int start = index * CHUNK;
        return new JSONObject().put("revision", revision).put("chunk", index).put("data",
            Base64.encodeToString(bytes, start, Math.min(CHUNK, bytes.length - start), Base64.NO_WRAP));
    }

    private JSONObject report(Uri uri) throws Exception {
        String stage = value(uri, "stage"), status = value(uri, "status");
        String host = value(uri, "host"), detail = value(uri, "detail");
        if (!stages.contains(stage) || !Set.of("preview", "desktop").contains(host)
            || !Set.of("loaded", "failed").contains(status) || detail.length() > 220)
            throw new IllegalArgumentException("Invalid stage report");
        JSONObject report = new JSONObject().put("stage", stage).put("host", host)
            .put("status", status).put("detail", detail).put("time", System.currentTimeMillis());
        results.put(host + ":" + stage + ":" + status, report);
        preferences.edit().putString("reports", new JSONObject(results).toString()).apply();
        android.util.Log.i("TingyuDesktopDemo", report.toString());
        return new JSONObject().put("saved", true);
    }

    private static String value(Uri uri, String name) {
        String value = uri.getQueryParameter(name);
        return value == null ? "" : value;
    }

    @Override public String getType(Uri uri) { return "vnd.android.cursor.item/vnd.tingyu.desktop-demo"; }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
}
