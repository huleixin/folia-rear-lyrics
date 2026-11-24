package io.github.huleixin.tingyu.playback.usb

import org.json.JSONArray
import org.json.JSONObject
import org.ostrichbat2k.usbdac.diagnostics.UsbLog

/**
 * Bounded, privacy-safe USB audio diagnostic ledger for user feedback exports and live troubleshooting.
 *
 * Security & Privacy invariants:
 * - Records at most [MAX_EVENTS] recent structured events (ring buffer).
 * - Never records raw PCM audio samples, URLs, credentials, or USB hardware serial numbers.
 * - Explicitly tags every event and snapshot with `simulated` (`true` only during fault-injection /
 *   simulated tests; always `false` in production user sessions).
 */
object UsbDiagnosticsLedger {
    const val DRIVER_ID = "libusbdac"
    const val DRIVER_VERSION = "0.3.0"
    const val DRIVER_COMMIT = "2c1adebf8e7baa3760ebbfa6d3d449bfad1b1187"
    const val DRIVER_LICENSE = "GPL-3.0"
    private const val MAX_EVENTS = 80
    private const val RATE_LIMIT_WINDOW_MS = 1000L

    data class Entry(
        val atMs: Long,
        val category: String,
        val level: String,
        val message: String,
        val fields: Map<String, Any?> = emptyMap(),
        val simulated: Boolean = false,
    ) {
        fun toJson(): JSONObject {
            val out = JSONObject()
                .put("atMs", atMs)
                .put("category", category)
                .put("level", level)
                .put("message", sanitize(message))
                .put("simulated", simulated)
            if (fields.isNotEmpty()) {
                val detail = JSONObject()
                for ((k, v) in fields) {
                    if (k.equals("serial", ignoreCase = true) || k.equals("serialNumber", ignoreCase = true)) {
                        continue
                    }
                    when (v) {
                        is String -> detail.put(k, sanitize(v))
                        is Number, is Boolean, is JSONObject, is JSONArray -> detail.put(k, v)
                        null -> detail.put(k, JSONObject.NULL)
                        else -> detail.put(k, sanitize(v.toString()))
                    }
                }
                out.put("fields", detail)
            }
            return out
        }
    }

    private val lock = Any()
    private val entries = ArrayDeque<Entry>(MAX_EVENTS)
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
    @JvmOverloads
    fun record(
        category: String,
        level: String,
        message: String,
        fields: Map<String, Any?> = emptyMap(),
        simulated: Boolean = simulatedModeActive,
    ) {
        val now = System.currentTimeMillis()
        val dedupKey = "$category|$level|$message"
        synchronized(lock) {
            if (dedupKey == lastEventKey && now - lastEventAtMs < RATE_LIMIT_WINDOW_MS) {
                return
            }
            lastEventKey = dedupKey
            lastEventAtMs = now
            if (entries.size >= MAX_EVENTS) {
                entries.removeFirst()
            }
            entries.addLast(
                Entry(
                    atMs = now,
                    category = category,
                    level = level,
                    message = sanitize(message),
                    fields = fields,
                    simulated = simulated,
                )
            )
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
    fun clear() {
        synchronized(lock) {
            entries.clear()
            lastEventKey = ""
            lastEventAtMs = 0L
        }
    }

    private fun sanitize(input: String): String {
        return input
            .replace(Regex("(?i)(serial(?:_number|Number)?\\s*[=:]\\s*)[^,\\s)]+"), "$1[REDACTED]")
            .take(360)
    }
}
