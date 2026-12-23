package io.github.huleixin.tingyu.lyrics

import android.os.SystemClock
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject

enum class CarLyricsReason(val key: String) {
    DISABLED("disabled"),
    PERMISSION_MISSING("permission_missing"),
    NO_DEVICE("no_device"),
    WAITING_ROUTE("waiting_route"),
    NO_LYRICS("no_lyrics"),
    LYRICS_LOADING("lyrics_loading"),
    LYRICS_NOT_STARTED("lyrics_not_started"),
    UNSYNCED_LYRICS("unsynced_lyrics"),
    PROTOCOL_UNAVAILABLE("protocol_unavailable"),
    ANDROID_AUTO_LIMITATION("android_auto_limitation"),
    INTERNAL_ERROR("internal_error"),
    SUBMITTED_UNCONFIRMED("submitted_unconfirmed");

    companion object {
        fun from(value: String): CarLyricsReason = values().firstOrNull { it.key == value } ?: INTERNAL_ERROR
    }
}

data class CarLyricsDiagnosticState(
    val enabled: Boolean = false,
    val deviceConnected: Boolean = false,
    val deviceIdHash: String = "",
    val deviceKind: String = "",
    val protocol: String = CarLyricsProtocol.AUTO.key,
    val protocolAvailable: Boolean = true,
    val requestedProtocol: String = protocol,
    val outputRoute: String = "none",
    val emittedLines: Int = 0,
    val lrcBytes: Int = 0,
    val truncated: Boolean = false,
    val wholeWritten: Boolean = false,
    val statusWritten: Boolean = false,
    val lineWritten: Boolean = false,
    val lyricsStatus: String = "unknown",
    val lineIndex: Int = -1,
    val lineCount: Int = 0,
    val offsetMs: Int = 0,
    val lastPushAtMs: Long = 0L,
    val lastTestAtMs: Long = 0L,
    val metadataSubmitted: Boolean = false,
    /** null = not asked, true/false = the user looked at the head unit. */
    val vehicleConfirmed: Boolean? = null,
    val reason: CarLyricsReason = CarLyricsReason.DISABLED,
    val detail: String = "",
    val degradation: String = "",
    val updatedAtMs: Long = System.currentTimeMillis(),
) {
    val fieldSummary: String get() =
        "WHOLE=$wholeWritten · STATUS=" + (if (statusWritten) "0L" else "—") + " · LINE=$lineWritten"
    val submittedLabel: String get() = if (metadataSubmitted) "submitted-unconfirmed" else "not-submitted"
}

object CarLyricsDiagnostics {
    private val mutable = MutableStateFlow(CarLyricsDiagnosticState())
    val state = mutable.asStateFlow()

    fun update(value: CarLyricsDiagnosticState) {
        mutable.value = value.copy(updatedAtMs = System.currentTimeMillis())
    }

    fun recordPush(protocol: CarLyricsProtocol, metadataSubmitted: Boolean, detail: String = "") {
        val current = mutable.value
        mutable.value = current.copy(
            protocol = protocol.key,
            metadataSubmitted = metadataSubmitted,
            lastPushAtMs = if (metadataSubmitted) System.currentTimeMillis() else current.lastPushAtMs,
            reason = when {
                !metadataSubmitted -> CarLyricsReason.INTERNAL_ERROR
                current.degradation.isNotBlank() -> CarLyricsReason.PROTOCOL_UNAVAILABLE
                else -> CarLyricsReason.SUBMITTED_UNCONFIRMED
            },
            detail = detail.take(240),
            updatedAtMs = System.currentTimeMillis(),
        )
    }

    fun recordTest(protocol: CarLyricsProtocol, submitted: Boolean, detail: String = "") {
        val current = mutable.value
        mutable.value = current.copy(
            protocol = protocol.key,
            metadataSubmitted = submitted,
            lastTestAtMs = System.currentTimeMillis(),
            lastPushAtMs = if (submitted) System.currentTimeMillis() else current.lastPushAtMs,
            reason = when {
                !submitted -> CarLyricsReason.INTERNAL_ERROR
                current.degradation.isNotBlank() -> CarLyricsReason.PROTOCOL_UNAVAILABLE
                else -> CarLyricsReason.SUBMITTED_UNCONFIRMED
            },
            detail = detail.take(240),
            updatedAtMs = System.currentTimeMillis(),
        )
    }

    fun confirmVehicle(visible: Boolean?) {
        mutable.value = mutable.value.copy(vehicleConfirmed = visible, updatedAtMs = System.currentTimeMillis())
    }

    fun degrade(protocol: CarLyricsProtocol, detail: String) {
        mutable.value = mutable.value.copy(
            protocol = protocol.key,
            degradation = detail.take(240),
            reason = CarLyricsReason.PROTOCOL_UNAVAILABLE,
            updatedAtMs = System.currentTimeMillis(),
        )
    }

    @JvmStatic
    fun snapshotJson(): JSONObject {
        val value = mutable.value
        val now = System.currentTimeMillis()
        return JSONObject()
            .put("enabled", value.enabled)
            .put("deviceConnected", value.deviceConnected)
            .put("deviceIdHash", value.deviceIdHash)
            .put("deviceKind", value.deviceKind)
            .put("protocol", value.protocol)
            .put("requestedProtocol", value.requestedProtocol)
            .put("outputRoute", value.outputRoute)
            .put("emittedLines", value.emittedLines)
            .put("lrcBytes", value.lrcBytes)
            .put("truncated", value.truncated)
            .put("wholeWritten", value.wholeWritten)
            .put("statusWritten", value.statusWritten)
            .put("lineWritten", value.lineWritten)
            .put("protocolAvailable", value.protocolAvailable)
            .put("lyricsStatus", value.lyricsStatus)
            .put("lineIndex", value.lineIndex)
            .put("lineCount", value.lineCount)
            .put("offsetMs", value.offsetMs)
            .put("lastPushAtMs", value.lastPushAtMs)
            .put("lastPushAgeMs", if (value.lastPushAtMs > 0) now - value.lastPushAtMs else -1L)
            .put("lastTestAtMs", value.lastTestAtMs)
            .put("metadataSubmitted", value.metadataSubmitted)
            .put("vehicleConfirmed", value.vehicleConfirmed ?: JSONObject.NULL)
            .put("reason", value.reason.key)
            .put("detail", value.detail)
            .put("degradation", value.degradation)
            .put("updatedAtMs", value.updatedAtMs)
    }

    // The settings screen may be open before the playback service has ever started.
    // Never attribute a previous session's protocol or success to another device.
    internal fun forSettings(settings: LyricsPreferencesState, device: LyricsDevice?,
        profile: CarDeviceProfile?, permission: Boolean): CarLyricsDiagnosticState {
        val requested = requestedCarProtocol(settings, profile).key
        val current = mutable.value
        if (settings.carEnabled && permission && current.enabled &&
            current.deviceIdHash == device?.id.orEmpty() && current.requestedProtocol == requested &&
            current.reason != CarLyricsReason.PERMISSION_MISSING) return current
        val reason = when {
            !settings.carEnabled -> CarLyricsReason.DISABLED
            !permission -> CarLyricsReason.PERMISSION_MISSING
            device == null -> CarLyricsReason.NO_DEVICE
            else -> CarLyricsReason.WAITING_ROUTE
        }
        return CarLyricsDiagnosticState(enabled = settings.carEnabled, requestedProtocol = requested,
            deviceConnected = device != null, deviceIdHash = device?.id.orEmpty(),
            deviceKind = device?.effectiveKind?.name?.lowercase().orEmpty(), reason = reason,
            offsetMs = profile?.offsetMs ?: settings.carOffsetMs)
    }

    fun localSummary(value: CarLyricsDiagnosticState = mutable.value): String {
        return buildString {
            append("车载歌词诊断\n")
            append("状态: ").append(value.reason.key).append('\n')
            append("设备: ").append(if (value.deviceConnected) value.deviceKind else "未连接").append('\n')
            append("请求协议: ").append(value.requestedProtocol).append('\n')
            append("实际输出: ").append(if (value.metadataSubmitted) value.protocol else "无").append('\n')
            append("路由: ").append(value.outputRoute).append('\n')
            append("LRC: ").append(value.emittedLines).append(" 行 / ").append(value.lrcBytes)
                .append(" B · 截断=").append(value.truncated).append('\n')
            append(value.fieldSummary).append('\n')
            if (value.metadataSubmitted) append("已提交协议: ").append(value.protocol).append('\n')
            append("歌词: ").append(value.lyricsStatus).append(' ')
                .append(value.lineIndex).append('/').append(value.lineCount).append('\n')
            append("偏移: ").append(value.offsetMs).append("ms\n")
            append("手机端已提交: ").append(value.metadataSubmitted).append('\n')
            append("车机已确认: ").append(value.vehicleConfirmed?.toString() ?: "未确认").append('\n')
            append("最近推送: ").append(if (value.lastPushAtMs > 0) (System.currentTimeMillis() - value.lastPushAtMs) / 1000 else -1).append("s 前\n")
            if (value.degradation.isNotBlank()) append("降级: ").append(value.degradation).append('\n')
            if (value.detail.isNotBlank()) append("说明: ").append(value.detail)
        }.trim()
    }
}
