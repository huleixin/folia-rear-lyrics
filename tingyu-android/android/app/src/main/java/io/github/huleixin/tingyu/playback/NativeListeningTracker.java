package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Pure wall-clock-bounded effective listening accumulator for Media3 native playback.
 *
 * <p>Counts only elapsed time while {@code player.isPlaying() == true}, completely ignoring
 * paused time, buffering time, and seek position jumps. Sessions meeting the effective threshold
 * ({@code >= 30_000ms}, or {@code >= 80%} / completed for short tracks {@code < 30_000ms}) are queued
 * for JS {@code listening_sessions} & Time Radar ingestion, and daily totals are persisted locally
 * for anonymous duration telemetry.
 */
public final class NativeListeningTracker {

    public static final long MIN_EFFECTIVE_MS = 30_000L;
    private static final long MAX_STEP_MS = 5_000L;
    private static final long PERIODIC_PERSIST_INTERVAL_MS = 10_000L;
    private static final String KEY_DAILY_PLAYS = "daily_valid_plays_v1";
    private static final int MAX_PENDING = 500;
    private static final int MAX_DAILY_RETENTION = 35;
    private static final String PREFS = "tingyu_native_listening_sessions";
    private static final String KEY_PENDING = "pending_json";
    private static final String KEY_DAILY_MS = "daily_effective_ms_json";

    public static final class TrackMeta {
        public final String songKey;
        public final String providerId;
        public final String mediaId;
        public final String title;
        public final String artist;
        public final String album;
        public final String artwork;
        public final long durationMs;

        public TrackMeta(String songKey, String providerId, String mediaId, String title,
                         String artist, String album, String artwork, long durationMs) {
            this.songKey = songKey == null ? "" : songKey;
            this.providerId = providerId == null ? "" : providerId;
            this.mediaId = mediaId == null ? "" : mediaId;
            this.title = title == null ? "" : title;
            this.artist = artist == null ? "" : artist;
            this.album = album == null ? "" : album;
            this.artwork = artwork == null ? "" : artwork;
            this.durationMs = Math.max(0L, durationMs);
        }
    }

    public static final class SessionSnapshot {
        public final String id;
        public final TrackMeta meta;
        public final long startedAtWallMs;
        public final long endedAtWallMs;
        public final double seconds;
        public final boolean completed;

        SessionSnapshot(String id, TrackMeta meta, long startedAtWallMs, long endedAtWallMs,
                        double seconds, boolean completed) {
            this.id = id;
            this.meta = meta;
            this.startedAtWallMs = startedAtWallMs;
            this.endedAtWallMs = endedAtWallMs;
            this.seconds = seconds;
            this.completed = completed;
        }

        public JSONObject toJson() {
            JSONObject obj = new JSONObject();
            try {
                obj.put("id", id);
                obj.put("songKey", meta.songKey);
                obj.put("providerId", meta.providerId);
                obj.put("mediaId", meta.mediaId);
                obj.put("title", meta.title);
                obj.put("artist", meta.artist);
                obj.put("album", meta.album);
                obj.put("artwork", meta.artwork);
                obj.put("durationMs", meta.durationMs);
                obj.put("startedAt", startedAtWallMs);
                obj.put("endedAt", endedAtWallMs);
                obj.put("seconds", seconds);
                obj.put("completed", completed);
            } catch (Exception ignored) {}
            return obj;
        }

        static SessionSnapshot fromJson(JSONObject obj) {
            if (obj == null) return null;
            String id = obj.optString("id", "");
            String songKey = obj.optString("songKey", "");
            if (id.isEmpty() || songKey.isEmpty()) return null;
            TrackMeta meta = new TrackMeta(
                songKey,
                obj.optString("providerId", ""),
                obj.optString("mediaId", ""),
                obj.optString("title", ""),
                obj.optString("artist", ""),
                obj.optString("album", ""),
                obj.optString("artwork", ""),
                obj.optLong("durationMs", 0L));
            return new SessionSnapshot(
                id, meta,
                obj.optLong("startedAt", 0L),
                obj.optLong("endedAt", 0L),
                obj.optDouble("seconds", 0.0),
                obj.optBoolean("completed", false));
        }
    }

    public interface Listener {
        void onSessionFinalized(SessionSnapshot snapshot);
        default void onDailyTotalsChanged(Map<String, Long> dailySeconds, Map<String, Long> dailyValidPlays, boolean flushNow) {}
    }

    private final List<SessionSnapshot> pending = new ArrayList<>();
    private final Map<String, Long> dailyEffectiveMs = new TreeMap<>();
    private final Map<String, Long> dailyValidPlays = new TreeMap<>();
    private final Map<String, Long> activeDayDeltasMs = new HashMap<>();
    private boolean activeCommittedToDaily = false;
    private boolean activeValidPlayCounted = false;
    private long lastPeriodicPersistMs = 0L;
    private SharedPreferences prefs;
    private Listener listener;

    private String activeId = "";
    private TrackMeta activeMeta = null;
    private long startedAtWallMs = 0L;
    private long accumulatedMs = 0L;
    private long lastPlayingElapsedMs = -1L;
    private boolean lastKnownPlaying = false;

    public NativeListeningTracker() {}

    public static long effectiveThresholdMs(long durationMs) {
        if (durationMs > 0L && durationMs < MIN_EFFECTIVE_MS) {
            return Math.max(1_000L, (long) Math.floor(durationMs * 0.8));
        }
        return MIN_EFFECTIVE_MS;
    }

    public static boolean isEffectiveSession(TrackMeta meta, long accumulatedMs) {
        if (meta == null || accumulatedMs <= 0L) return false;
        if (accumulatedMs >= effectiveThresholdMs(meta.durationMs)) return true;
        return meta.durationMs > 0L && accumulatedMs >= (long) Math.floor(meta.durationMs * 0.95);
    }

    public synchronized void attachContext(Context context, Listener listener) {
        this.listener = listener;
        if (context != null && this.prefs == null) {
            this.prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            loadPersistedLocked();
        }
    }

    public synchronized void onTrackOrPlayState(boolean isPlaying, long elapsedMs, long wallMs, TrackMeta meta) {
        onTrackTransition(isPlaying, elapsedMs, wallMs, meta, false);
    }

    public synchronized void onTrackTransition(boolean isPlaying, long elapsedMs, long wallMs, TrackMeta meta, boolean forceNewSession) {
        accumulateLocked(elapsedMs, wallMs);
        String nextKey = meta == null ? "" : meta.songKey;
        String currentKey = activeMeta == null ? "" : activeMeta.songKey;
        if (forceNewSession || !nextKey.equals(currentKey)) {
            finalizeActiveLocked(wallMs);
            if (meta != null && !nextKey.isEmpty()) {
                activeId = "native:" + UUID.randomUUID().toString();
                activeMeta = meta;
                startedAtWallMs = wallMs;
                accumulatedMs = 0L;
                activeDayDeltasMs.clear();
                activeCommittedToDaily = false;
                activeValidPlayCounted = false;
                lastPeriodicPersistMs = 0L;
            } else {
                clearActiveLocked();
            }
        } else if (meta != null && activeMeta != null) {
            // Enrich metadata if title/artwork/duration arrived late without resetting the active session.
            if ((activeMeta.title.isEmpty() && !meta.title.isEmpty())
                || (activeMeta.durationMs <= 0L && meta.durationMs > 0L)) {
                activeMeta = meta;
            }
        }
        boolean stoppedPlaying = lastKnownPlaying && !isPlaying;
        lastKnownPlaying = isPlaying;
        lastPlayingElapsedMs = isPlaying ? elapsedMs : -1L;
        if (stoppedPlaying && (activeCommittedToDaily || activeValidPlayCounted)) {
            savePersistedLocked();
            if (listener != null) {
                listener.onDailyTotalsChanged(snapshotDailyEffectiveSeconds(), snapshotDailyValidPlays(), false);
            }
        }
    }

    public synchronized void onTick(boolean isPlaying, long elapsedMs, long wallMs) {
        accumulateLocked(elapsedMs, wallMs);
        lastKnownPlaying = isPlaying;
        lastPlayingElapsedMs = isPlaying ? elapsedMs : -1L;
    }

    public synchronized void onSeekAnchor(boolean isPlaying, long elapsedMs, long wallMs) {
        lastKnownPlaying = isPlaying;
        lastPlayingElapsedMs = isPlaying ? elapsedMs : -1L;
    }

    public synchronized void onEndedOrStopped(long elapsedMs, long wallMs) {
        accumulateLocked(elapsedMs, wallMs);
        lastKnownPlaying = false;
        lastPlayingElapsedMs = -1L;
        boolean hadPending = !dailyEffectiveMs.isEmpty() || !dailyValidPlays.isEmpty();
        boolean hadEffective = isEffectiveSession(activeMeta, accumulatedMs);
        finalizeActiveLocked(wallMs);
        clearActiveLocked();
        if (!hadEffective && hadPending && listener != null) {
            listener.onDailyTotalsChanged(snapshotDailyEffectiveSeconds(), snapshotDailyValidPlays(), true);
        }
    }

    public synchronized SessionSnapshot peekActive(boolean isPlaying, long elapsedMs, long wallMs) {
        accumulateLocked(elapsedMs, wallMs);
        lastKnownPlaying = isPlaying;
        lastPlayingElapsedMs = isPlaying ? elapsedMs : -1L;
        if (!isEffectiveSession(activeMeta, accumulatedMs)) return null;
        return buildSnapshotLocked(wallMs);
    }

    public synchronized Map<String, Long> snapshotDailyEffectiveSeconds() {
        Map<String, Long> result = new TreeMap<>();
        for (Map.Entry<String, Long> entry : dailyEffectiveMs.entrySet()) {
            long sec = entry.getValue() / 1000L;
            if (sec > 0L) result.put(entry.getKey(), sec);
        }
        return Collections.unmodifiableMap(result);
    }

    public synchronized Map<String, Long> snapshotDailyValidPlays() {
        Map<String, Long> result = new TreeMap<>();
        for (Map.Entry<String, Long> entry : dailyValidPlays.entrySet()) {
            Long plays = entry.getValue();
            if (plays != null && plays > 0L) result.put(entry.getKey(), plays);
        }
        return Collections.unmodifiableMap(result);
    }

    public synchronized List<SessionSnapshot> drainPending() {
        List<SessionSnapshot> copy = new ArrayList<>(pending);
        pending.clear();
        savePersistedLocked();
        return copy;
    }

    public synchronized void clearAll() {
        pending.clear();
        dailyEffectiveMs.clear();
        dailyValidPlays.clear();
        clearActiveLocked();
        savePersistedLocked();
    }

    private void accumulateLocked(long elapsedMs, long wallMs) {
        if (activeMeta != null && lastKnownPlaying && lastPlayingElapsedMs >= 0L && elapsedMs > lastPlayingElapsedMs) {
            long delta = Math.min(MAX_STEP_MS, elapsedMs - lastPlayingElapsedMs);
            accumulatedMs += delta;
            long intervalStart = Math.max(0L, wallMs - delta);
            splitWallIntervalByDayLocked(intervalStart, wallMs);
        }
    }

    private void splitWallIntervalByDayLocked(long startWallMs, long endWallMs) {
        if (endWallMs <= startWallMs) return;
        Calendar cal = Calendar.getInstance();
        long cursor = startWallMs;
        while (cursor < endWallMs) {
            cal.setTimeInMillis(cursor);
            String dayKey = formatDay(cal.getTime());
            cal.set(Calendar.HOUR_OF_DAY, 0);
            cal.set(Calendar.MINUTE, 0);
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);
            cal.add(Calendar.DAY_OF_MONTH, 1);
            long nextMidnight = cal.getTimeInMillis();
            long sliceEnd = Math.min(endWallMs, nextMidnight);
            long sliceMs = Math.max(0L, sliceEnd - cursor);
            if (sliceMs > 0L) {
                if (activeCommittedToDaily) {
                    addDailyMsLocked(dayKey, sliceMs);
                } else {
                    activeDayDeltasMs.put(dayKey, activeDayDeltasMs.getOrDefault(dayKey, 0L) + sliceMs);
                }
            }
            cursor = sliceEnd;
        }
        boolean changed = false;
        if (!activeCommittedToDaily && isEffectiveSession(activeMeta, accumulatedMs)) {
            activeCommittedToDaily = true;
            for (Map.Entry<String, Long> entry : activeDayDeltasMs.entrySet()) {
                addDailyMsLocked(entry.getKey(), entry.getValue());
            }
            activeDayDeltasMs.clear();
            pruneDailyLocked();
            changed = true;
        }
        if (!activeValidPlayCounted && accumulatedMs >= MIN_EFFECTIVE_MS) {
            activeValidPlayCounted = true;
            String playDay = formatDay(new Date(endWallMs));
            dailyValidPlays.put(playDay, dailyValidPlays.getOrDefault(playDay, 0L) + 1L);
            pruneDailyLocked();
            changed = true;
        }
        if (activeCommittedToDaily && (changed || (accumulatedMs - lastPeriodicPersistMs >= PERIODIC_PERSIST_INTERVAL_MS))) {
            lastPeriodicPersistMs = accumulatedMs;
            savePersistedLocked();
            if (listener != null) {
                listener.onDailyTotalsChanged(snapshotDailyEffectiveSeconds(), snapshotDailyValidPlays(), false);
            }
        }
    }

    private void addDailyMsLocked(String dayKey, long deltaMs) {
        if (deltaMs <= 0L) return;
        dailyEffectiveMs.put(dayKey, dailyEffectiveMs.getOrDefault(dayKey, 0L) + deltaMs);
    }

    private void pruneDailyLocked() {
        while (dailyEffectiveMs.size() > MAX_DAILY_RETENTION) {
            Iterator<String> it = dailyEffectiveMs.keySet().iterator();
            if (it.hasNext()) {
                it.next();
                it.remove();
            } else {
                break;
            }
        }
        while (dailyValidPlays.size() > MAX_DAILY_RETENTION) {
            Iterator<String> it = dailyValidPlays.keySet().iterator();
            if (it.hasNext()) {
                it.next();
                it.remove();
            } else {
                break;
            }
        }
    }

    private static String formatDay(Date date) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(date);
    }

    private SessionSnapshot buildSnapshotLocked(long wallMs) {
        double seconds = accumulatedMs / 1000.0;
        boolean completed = activeMeta.durationMs > 0 && accumulatedMs >= activeMeta.durationMs * 0.95;
        return new SessionSnapshot(activeId, activeMeta, startedAtWallMs, Math.max(startedAtWallMs, wallMs), seconds, completed);
    }

    private void finalizeActiveLocked(long wallMs) {
        if (!isEffectiveSession(activeMeta, accumulatedMs)) return;
        if (!activeCommittedToDaily && !activeDayDeltasMs.isEmpty()) {
            activeCommittedToDaily = true;
            for (Map.Entry<String, Long> entry : activeDayDeltasMs.entrySet()) {
                addDailyMsLocked(entry.getKey(), entry.getValue());
            }
            activeDayDeltasMs.clear();
            pruneDailyLocked();
        }
        if (!activeValidPlayCounted && accumulatedMs >= MIN_EFFECTIVE_MS) {
            activeValidPlayCounted = true;
            String playDay = formatDay(new Date(wallMs));
            dailyValidPlays.put(playDay, dailyValidPlays.getOrDefault(playDay, 0L) + 1L);
            pruneDailyLocked();
        }
        SessionSnapshot snapshot = buildSnapshotLocked(wallMs);
        if (pending.size() >= MAX_PENDING) pending.remove(0);
        pending.add(snapshot);
        savePersistedLocked();
        if (listener != null) listener.onSessionFinalized(snapshot);
    }

    private void clearActiveLocked() {
        activeId = "";
        activeMeta = null;
        startedAtWallMs = 0L;
        accumulatedMs = 0L;
        lastPlayingElapsedMs = -1L;
        lastKnownPlaying = false;
        activeDayDeltasMs.clear();
        activeCommittedToDaily = false;
        activeValidPlayCounted = false;
        lastPeriodicPersistMs = 0L;
    }

    private void loadPersistedLocked() {
        if (prefs == null) return;
        try {
            String raw = prefs.getString(KEY_PENDING, "[]");
            JSONArray array = new JSONArray(raw);
            for (int i = 0; i < array.length(); i++) {
                SessionSnapshot item = SessionSnapshot.fromJson(array.optJSONObject(i));
                if (item != null) pending.add(item);
            }
        } catch (Exception ignored) {}
        try {
            String rawDaily = prefs.getString(KEY_DAILY_MS, "{}");
            JSONObject dailyObj = new JSONObject(rawDaily);
            Iterator<String> keys = dailyObj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                long val = dailyObj.optLong(k, 0L);
                if (val > 0L) dailyEffectiveMs.put(k, val);
            }
        } catch (Exception ignored) {}
        try {
            String rawPlays = prefs.getString(KEY_DAILY_PLAYS, "{}");
            JSONObject playsObj = new JSONObject(rawPlays);
            Iterator<String> keys = playsObj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                long val = playsObj.optLong(k, 0L);
                if (val > 0L) dailyValidPlays.put(k, val);
            }
        } catch (Exception ignored) {}
        pruneDailyLocked();
    }

    private void savePersistedLocked() {
        if (prefs == null) return;
        try {
            JSONArray array = new JSONArray();
            for (SessionSnapshot item : pending) array.put(item.toJson());
            JSONObject dailyObj = new JSONObject();
            for (Map.Entry<String, Long> entry : dailyEffectiveMs.entrySet()) {
                dailyObj.put(entry.getKey(), entry.getValue());
            }
            JSONObject playsObj = new JSONObject();
            for (Map.Entry<String, Long> entry : dailyValidPlays.entrySet()) {
                if (entry.getValue() != null && entry.getValue() > 0L) {
                    playsObj.put(entry.getKey(), entry.getValue());
                }
            }
            prefs.edit()
                .putString(KEY_PENDING, array.toString())
                .putString(KEY_DAILY_MS, dailyObj.toString())
                .putString(KEY_DAILY_PLAYS, playsObj.toString())
                .apply();
        } catch (Exception ignored) {}
    }
}
