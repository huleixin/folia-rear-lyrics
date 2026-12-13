package io.github.huleixin.tingyu.playback.usb

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import org.ostrichbat2k.usbdac.diagnostics.UsbLog

/**
 * Bounded, privacy-safe, crash-durable USB audio diagnostic ledger for user feedback exports
 * and live troubleshooting.
 *
 * Security & Privacy invariants:
 * - Records at most [MAX_EVENTS] recent structured events (ring buffer) persisted in [SharedPreferences]
 *   so events survive process death and restarts before diagnostics export.
 * - Critical events (`ERROR`, `WARN`, `permission`, `claim`, `release`, `route`, `route_switch`,
 *   `routing_error`, `pcm_buffer`, `player_error`, `fallback`, `mode`, `activation`, `lifecycle`)
 *   flush synchronously with `commit()`.
 * - Never records raw PCM audio samples, URLs, credentials, or USB hardware serial numbers.
 * - Explicitly tags every event and snapshot with `simulated` (`true` only during fault-injection /
 *   simulated tests; always `false` in production user sessions).
 */
object UsbDiagnosticsLedger {
    const val DRIVER_ID = "libusbdac"
    const val DRIVER_VERSION = "0.3.0"
    const val DRIVER_COMMIT = "2c1adebf8e7baa3760ebbfa6d3d449bfad1b1187"
    const val DRIVER_LICENSE = "GPL-3.0"
    private const val PREFS_NAME = "tingyu_usb_diagnostics_ledger_v1"
    private const val KEY_EVENTS = "events"
    private const val KEY_EPOCH = "epoch"
    private const val KEY_LAST_EXCLUSIVE_ATTEMPT = "last_exclusive_attempt"
    private const val MAX_EVENTS = 120
    private const val RATE_LIMIT_WINDOW_MS = 1000L

    private val criticalCategories = setOf(
        "permission",
        "claim",
        "release",
        "route",
        "route_switch",
        "routing_error",
        "pcm_buffer",
        "player_error",
        "fallback",
        "mode",
        "activation",
        "lifecycle",
    )

    data class Entry(
        val atMs: Long,
        val category: String,
        val level: String,
        val message: String,
        val fields: Map<String, Any?> = emptyMap(),
        val simulated: Boolean = false,
        val epoch: Int = 0,
    ) {
        fun toJson(): JSONObject {
            val out = JSONObject()
                .put("atMs", atMs)
                .put("category", category)
                .put("level", level)
                .put("message", sanitize(message))
                .put("simulated", simulated)
            if (epoch > 0) {
                out.put("epoch", epoch)
            }
            if (fields.isNotEmpty()) {
                val detail = JSONObject()
                for ((k, v) in fields) {
                    if (isSensitiveKey(k)) continue
                    when (v) {
                        is String -> detail.put(k, sanitize(v))
                        is Number, is Boolean, is JSONObject, is JSONArray -> detail.put(k, v)
                        null -> detail.put(k, JSONObject.NULL)
                        else -> detail.put(k, sanitize(v.toString()))
                    }
                }
                if (detail.length() > 0) {
                    out.put("fields", detail)
                }
            }
            return out
        }

        companion object {
            fun fromJson(obj: JSONObject?): Entry? {
                if (obj == null) return null
                val category = obj.optString("category", "")
                val message = obj.optString("message", "")
                if (category.isEmpty() && message.isEmpty()) return null
                val fieldsObj = obj.optJSONObject("fields")
                val fields = LinkedHashMap<String, Any?>()
                if (fieldsObj != null) {
                    val keys = fieldsObj.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        if (isSensitiveKey(key)) continue
                        val raw = fieldsObj.opt(key)
                        fields[key] = if (raw === JSONObject.NULL) null else raw
                    }
                }
                return Entry(
                    atMs = obj.optLong("atMs", 0L),
                    category = category.ifEmpty { "usb" },
                    level = obj.optString("level", "INFO"),
                    message = sanitize(message),
                    fields = fields,
                    simulated = obj.optBoolean("simulated", false),
                    epoch = obj.optInt("epoch", 0),
                )
            }
        }
    }

    private val lock = Any()
    private val entries = ArrayDeque<Entry>(MAX_EVENTS)
    private var prefs: SharedPreferences? = null
    private var initialized = false
    private var currentEpoch = 0
    private var lastExclusiveAttempt: JSONObject? = null
    private var lastEventKey: String = ""
    private var lastEventAtMs: Long = 0L

    @Volatile
    var simulatedModeActive: Boolean = false

    init {
        UsbLog.externalSink = { level, message ->
            record(
                category = "driver",
                level = level,
                message = message,
                simulated = simulatedModeActive,
            )
        }
    }

    @JvmStatic
    fun initialize(context: Context?) {
        if (context == null) return
        val app = context.applicationContext ?: context
        synchronized(lock) {
            if (initialized) return
            val sp = app.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs = sp
            initialized = true
            currentEpoch = sp.getInt(KEY_EPOCH, 0) + 1
            val preInitEntries = entries.toList()
            entries.clear()
            loadPersistedLocked(sp)
            lastExclusiveAttempt = runCatching { JSONObject(sp.getString(KEY_LAST_EXCLUSIVE_ATTEMPT, "")!!) }.getOrNull()
            for (early in preInitEntries) {
                appendLocked(early.copy(epoch = if (early.epoch > 0) early.epoch else currentEpoch))
            }
            appendLocked(
                Entry(
                    atMs = System.currentTimeMillis(),
                    category = "lifecycle",
                    level = "INFO",
                    message = "USB diagnostic session started (epoch=$currentEpoch)",
                    fields = mapOf("epoch" to currentEpoch),
                    simulated = simulatedModeActive,
                    epoch = currentEpoch,
                )
            )
            persistLocked(sp, synchronous = true, saveEpoch = true)
        }
    }

    @JvmStatic
    fun processEpoch(): Int = synchronized(lock) { currentEpoch }

    @JvmStatic
    @JvmOverloads
    fun record(
        category: String,
        level: String,
        message: String,
        fields: Map<String, Any?> = emptyMap(),
        simulated: Boolean = simulatedModeActive,
    ) {
        val now = System.currentTimeMillis()
        val dedupKey = if (category in criticalCategories || level == "ERROR" || level == "WARN") {
            "$category|$level|$message|${fields["stage"] ?: fields["code"] ?: fields["reason"] ?: ""}"
        } else {
            "$category|$level|$message"
        }
        synchronized(lock) {
            if (!category.startsWith("usb-") && category !in setOf("pcm_buffer", "player_error", "permission") &&
                dedupKey == lastEventKey &&
                now - lastEventAtMs < RATE_LIMIT_WINDOW_MS
            ) {
                return
            }
            lastEventKey = dedupKey
            lastEventAtMs = now
            val attemptId = fields["attemptId"] as? String
            if (attemptId != null && (category == "usb-exclusive-init" && fields["status"] == "started" ||
                    lastExclusiveAttempt?.optString("attemptId") == attemptId)) {
                val summary = lastExclusiveAttempt?.takeIf { it.optString("attemptId") == attemptId } ?: JSONObject().put("startedAtMs", now)
                for ((key, value) in sanitizeFields(fields)) summary.put(key, value)
                summary.put("updatedAtMs", now)
                if (fields["status"] == "failed") {
                    summary.put("failureStage", fields["stage"]).put("failureReason", fields["reason"])
                } else if (category == "usb-exclusive-init" && fields["stage"] == "ready" && fields["status"] == "success") {
                    summary.remove("failureStage")
                    summary.remove("failureReason")
                }
                lastExclusiveAttempt = summary
            }
            appendLocked(
                Entry(
                    atMs = now,
                    category = category,
                    level = level,
                    message = sanitize(message),
                    fields = sanitizeFields(fields),
                    simulated = simulated,
                    epoch = currentEpoch,
                )
            )
            prefs?.let { sp ->
                val isCritical = level == "ERROR" || level == "WARN" || category in criticalCategories || category == "usb-exclusive-init"
                persistLocked(sp, synchronous = isCritical, saveEpoch = false)
            }
        }
    }

    @JvmStatic
    fun snapshotEntries(): List<Entry> = synchronized(lock) { entries.toList() }

    @JvmStatic
    fun snapshotJsonArray(): JSONArray {
        val arr = JSONArray()
        for (entry in snapshotEntries()) {
            arr.put(entry.toJson())
        }
        return arr
    }

    @JvmStatic
    fun lastExclusiveAttemptJson(): JSONObject? = synchronized(lock) {
        lastExclusiveAttempt?.let { JSONObject(it.toString()) }
    }

    /** Cloud event shape; export the structured ledger even if the live event ring has moved on. */
    @JvmStatic
    fun exclusiveEventsJsonl(): String = snapshotEntries().filter { it.category.startsWith("usb-") }.joinToString("\n") {
        JSONObject().put("t", it.atMs).put("m", "audio").put("l", it.level.lowercase())
            .put("e", it.category).put("f", it.toJson().optJSONObject("fields") ?: JSONObject()).toString()
    }

    @JvmStatic
    fun clear() {
        synchronized(lock) {
            entries.clear()
            lastExclusiveAttempt = null
            lastEventKey = ""
            lastEventAtMs = 0L
            prefs?.edit()?.putString(KEY_EVENTS, "[]")?.remove(KEY_LAST_EXCLUSIVE_ATTEMPT)?.commit()
        }
    }

    /** Test hook: resets in-memory initialization state so process restart recovery can be exercised cleanly. */
    @JvmStatic
    internal fun resetForProcessRestartTest() {
        synchronized(lock) {
            entries.clear()
            prefs = null
            initialized = false
            currentEpoch = 0
            lastExclusiveAttempt = null
            lastEventKey = ""
            lastEventAtMs = 0L
        }
    }

    private fun appendLocked(entry: Entry) {
        while (entries.size >= MAX_EVENTS) {
            entries.removeFirst()
        }
        entries.addLast(entry)
    }

    private fun loadPersistedLocked(sp: SharedPreferences) {
        val raw = sp.getString(KEY_EVENTS, null) ?: return
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val parsed = Entry.fromJson(arr.optJSONObject(i)) ?: continue
                appendLocked(parsed)
            }
        } catch (_: Throwable) {
            // Corrupt persisted ledger should not block USB playback initialization.
        }
    }

    private fun persistLocked(sp: SharedPreferences, synchronous: Boolean, saveEpoch: Boolean) {
        try {
            val arr = JSONArray()
            for (entry in entries) {
                arr.put(entry.toJson())
            }
            val editor = sp.edit().putString(KEY_EVENTS, arr.toString())
            lastExclusiveAttempt?.let { editor.putString(KEY_LAST_EXCLUSIVE_ATTEMPT, it.toString()) }
            if (saveEpoch) {
                editor.putInt(KEY_EPOCH, currentEpoch)
            }
            if (synchronous) {
                editor.commit()
            } else {
                editor.apply()
            }
        } catch (_: Throwable) {
            // Best-effort persistence must never crash the audio thread.
        }
    }

    private fun sanitizeFields(fields: Map<String, Any?>): Map<String, Any?> {
        if (fields.isEmpty()) return emptyMap()
        val clean = LinkedHashMap<String, Any?>(fields.size)
        for ((k, v) in fields) {
            if (isSensitiveKey(k)) continue
            clean[k] = when (v) {
                is String -> sanitize(v)
                else -> v
            }
        }
        return clean
    }

    private fun isSensitiveKey(key: String): Boolean {
        return key.equals("serial", ignoreCase = true) ||
            key.equals("serialNumber", ignoreCase = true) ||
            key.equals("url", ignoreCase = true) ||
            key.equals("cookie", ignoreCase = true) ||
            key.equals("token", ignoreCase = true) ||
            key.equals("authorization", ignoreCase = true)
    }

    private fun sanitize(input: String): String {
        return input
            .replace(Regex("(?i)(serial(?:_number|Number)?\\s*[=:]\\s*)[^,\\s)]+"), "$1[REDACTED]")
            .replace(Regex("https?://[^\\s)]+"), "[URL_REDACTED]")
            .take(360)
    }
}
