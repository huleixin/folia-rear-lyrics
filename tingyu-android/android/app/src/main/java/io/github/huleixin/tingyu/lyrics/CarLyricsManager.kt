package io.github.huleixin.tingyu.lyrics

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.os.Bundle
import android.os.SystemClock
import io.github.huleixin.tingyu.coloros.ColorOsLyricBridge
import io.github.huleixin.tingyu.diagnostics.DiagnosticLog
import io.github.huleixin.tingyu.minimal.MinimalLyricsStatus
import io.github.huleixin.tingyu.minimal.MinimalPlayerState
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.collect
import org.json.JSONObject

/** The playback service owns the one MediaSession; the manager only asks it to publish. */
interface CarLyricsSessionSink {
    fun publishMetadata(metadata: MediaMetadata, syncQueue: Boolean)
    fun publishSessionExtras(extras: Bundle)
}

/**
 * CarLyricsManager: the single owner of car device selection, protocol choice, timeline
 * projection, degradation and per-device memory. It reads the existing lyric projection and
 * playback clock; it never fetches, parses or re-times lyrics itself.
 */
internal class CarLyricsManager(
    private val context: Context,
    private val source: LyricsProjectionSource,
    private val sink: CarLyricsSessionSink,
    private val prefs: LyricsPreferences,
    private val devices: A2dpLyricsDevices,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var canonical: MediaMetadata? = null
    private var closed = false
    private var projected = false
    private var activeProtocol: CarLyricsProtocol? = null
    private var activeDeviceId = ""
    private var lastSignature = ""
    private var lastApplyElapsed = 0L
    private var lastVivoSongKey = ""
    private var lastVivoId = ""
    private var lastVivoSignature = ""
    private var lastSongKey = ""
    private var lastBaselineSignature = ""
    private var boundary: Job? = null
    private var pending: Job? = null
    private var testRestore: Job? = null
    private var testUntil = 0L

    init {
        scope.launch { prefs.state.collect { refresh(force = true) } }
        scope.launch { devices.state.collect { refresh(force = true) } }
        scope.launch { source.state.collect { refresh(force = false) } }
        refresh(force = true)
    }

    /** Called for every metadata build. Never publishes the unprojected value first. */
    fun canonical(value: MediaMetadata) {
        canonical = value
        if (!closed) refresh(force = false)
    }

    fun test(): Boolean {
        if (closed) return false
        val settings = prefs.state.value
        if (!settings.carEnabled) return false
        if (!A2dpLyricsDevices.hasPermission(context)) {
            CarLyricsDiagnostics.recordTest(CarLyricsProtocol.AVRCP, false, "缺少蓝牙连接权限")
            log("car-lyrics-test", "warn", JSONObject().put("ok", false).put("reason", "permission"))
            return false
        }
        refresh(force = true)
        val original = canonical ?: return false
        val device = selectedDevice(settings) ?: return false
        if (CarLyricsEnvironment.androidAutoUi(context)) {
            CarLyricsDiagnostics.update(CarLyricsDiagnosticState(
                enabled = true, deviceConnected = true, deviceIdHash = device.id,
                deviceKind = device.effectiveKind.name.lowercase(), protocol = CarLyricsProtocol.AVRCP.key,
                protocolAvailable = true, reason = CarLyricsReason.ANDROID_AUTO_LIMITATION,
                detail = "Android Auto 官方媒体卡片不提供第三方歌词字段，已跳过测试",
            ))
            return false
        }
        if (!devices.routeHeld(device.id)) {
            CarLyricsDiagnostics.recordTest(CarLyricsProtocol.AVRCP, false, "设备未处于蓝牙音频输出")
            return false
        }
        var protocol = resolveProtocol(settings, profileFor(device.id).first).first
        if (protocol == CarLyricsProtocol.VIVO_UCAR && !CarLyricsEnvironment.vivoAvailable(context)) {
            protocol = CarLyricsProtocol.AVRCP
        }
        return try {
            when (protocol) {
                CarLyricsProtocol.VIVO_UCAR -> {
                    val state = source.state.value.state
                    val lrc = buildVivoLrc(state, settings, contentFor(device.id, settings), offsetFor(device.id, settings))
                    if (lrc == null) {
                        CarLyricsDiagnostics.recordTest(protocol, false, "当前歌曲没有可推送的时间轴歌词")
                        false
                    } else {
                        sink.publishSessionExtras(VivoUcarProtocol.lyricEvent(vivoId(original), lrc.text))
                        sink.publishMetadata(VivoUcarProtocol.metadataWithLyrics(original, lrc.text), true)
                        projected = true
                        activeProtocol = protocol
                        lastVivoSongKey = state.playback.track.key
                        lastVivoId = vivoId(original)
                        lastVivoSignature = ""
                        CarLyricsDiagnostics.recordTest(protocol, true, "整首 LRC 已提交；请在车机端确认")
                        log("car-lyrics-test", "info", JSONObject().put("protocol", protocol.key)
                            .put("bytes", lrc.byteLength).put("submitted", true).put("vehicleVerified", false))
                        true
                    }
                }
                CarLyricsProtocol.AVRCP -> {
                    val metadata = CarLyricsAvrcpMetadata.projectTest(original, "听屿 · 车载歌词测试")
                    sink.publishMetadata(metadata, true)
                    projected = true
                    activeProtocol = protocol
                    testUntil = SystemClock.elapsedRealtime() + TEST_MS
                    CarLyricsDiagnostics.recordTest(protocol, true, "测试文本已提交；请在车机端确认")
                    log("car-lyrics-test", "info", JSONObject().put("protocol", protocol.key).put("submitted", true)
                        .put("vehicleVerified", false))
                    testRestore?.cancel()
                    testRestore = scope.launch {
                        delay(TEST_MS)
                        testUntil = 0
                        restore(clearVivo = false)
                        refresh(force = true)
                    }
                    true
                }
                else -> false
            }
        } catch (error: Throwable) {
            CarLyricsDiagnostics.recordTest(protocol, false, error.javaClass.simpleName)
            log("car-lyrics-test", "warn", JSONObject().put("protocol", protocol.key).put("error", error.javaClass.simpleName))
            restore(clearVivo = true)
            false
        }
    }

    private fun refresh(force: Boolean) {
        if (closed) return
        val settings = prefs.state.value
        if (!settings.carEnabled) {
            stopOutput(CarLyricsReason.DISABLED, "车载歌词已关闭")
            return
        }
        if (!A2dpLyricsDevices.hasPermission(context)) {
            stopOutput(CarLyricsReason.PERMISSION_MISSING, "缺少蓝牙连接权限")
            return
        }
        if (!force && SystemClock.elapsedRealtime() < testUntil) return

        val device = selectedDevice(settings)
        if (device == null) {
            if (projected) restore(clearVivo = true)
            activeDeviceId = ""
            CarLyricsDiagnostics.confirmVehicle(null)
            stopOutput(CarLyricsReason.NO_DEVICE, "未选择车载设备")
            return
        }
        if (device.id != activeDeviceId) {
            // A new device starts with a fresh confirmation and clean protocol state.
            if (projected) restore(clearVivo = true)
            activeDeviceId = device.id
            CarLyricsDiagnostics.confirmVehicle(null)
        }
        val held = devices.routeHeld(device.id)
        if (!held) {
            stopOutput(CarLyricsReason.WAITING_ROUTE, "设备已连接，但当前不是蓝牙音频输出")
            return
        }

        val profile = profileFor(device.id).first
        val offset = profile?.offsetMs ?: settings.carOffsetMs
        val content = profile?.content?.let(CarLyricsContent::from) ?: CarLyricsContent.from(settings.btContent)
        val (requested, degradation) = resolveProtocol(settings, profile)
        var protocol = requested
        var unavailable = false
        if (protocol == CarLyricsProtocol.VIVO_UCAR && !CarLyricsEnvironment.vivoAvailable(context)) {
            protocol = CarLyricsProtocol.AVRCP
            unavailable = true
            CarLyricsDiagnostics.degrade(protocol, "vivo 车联不可用，已降级为蓝牙兼容")
        }
        val degradationText = if (unavailable) "vivo 车联不可用，已降级为蓝牙兼容" else degradation
        if (protocol == CarLyricsProtocol.AVRCP && CarLyricsEnvironment.androidAutoUi(context)) {
            stopOutput(CarLyricsReason.ANDROID_AUTO_LIMITATION, "Android Auto 官方媒体卡片不提供第三方歌词字段", protocol)
            return
        }
        if (protocol != activeProtocol) {
            if (projected) restore(clearVivo = true)
            activeProtocol = protocol
            lastVivoSongKey = ""
            lastVivoId = ""
            lastVivoSignature = ""
        }

        val state = source.state.value.state
        if (state.playback.track.key != lastSongKey) {
            lastSongKey = state.playback.track.key
            CarLyricsDiagnostics.confirmVehicle(null)
        }
        val baseFields = JSONObject().put("protocol", protocol.key)
            .put("deviceKind", device.effectiveKind.name.lowercase())
            .put("offsetMs", offset)
            .put("degraded", degradationText.isNotBlank())
        if (unavailable) {
            log("car-lyrics-degrade", "warn", baseFields.put("from", CarLyricsProtocol.VIVO_UCAR.key)
                .put("to", protocol.key).put("reason", "vivo_stack_absent"))
        }
        val reason = lyricProblem(state, protocol, content, offset)
        if (reason != null) {
            stopOutput(reason.first, reason.second, protocol, degradationText)
            return
        }

        when (protocol) {
            CarLyricsProtocol.AVRCP -> publishAvrcp(state, settings, device, offset, content, force, degradationText)
            CarLyricsProtocol.VIVO_UCAR -> publishVivo(state, settings, device, offset, content, force, degradationText)
            CarLyricsProtocol.AUTO -> Unit
        }
    }

    private fun publishAvrcp(
        state: MinimalPlayerState,
        settings: LyricsPreferencesState,
        device: LyricsDevice,
        offset: Int,
        content: CarLyricsContent,
        force: Boolean,
        degradation: String,
    ) {
        val original = canonical ?: return
        val index = CarLyricsTimeline.indexAt(state, SystemClock.elapsedRealtime(), offset)
        if (index < 0) {
            stopOutput(CarLyricsReason.LYRICS_NOT_STARTED, "歌词尚未到达第一句", CarLyricsProtocol.AVRCP, degradation)
            return
        }
        val metadata = CarLyricsAvrcpMetadata.project(original, state, index, content, settings.btMode, settings.btMaxChars)
        if (metadata == null) {
            stopOutput(CarLyricsReason.NO_LYRICS, "当前行没有可显示文本", CarLyricsProtocol.AVRCP, degradation)
            return
        }
        val signature = CarLyricsAvrcpMetadata.signature(state, index, settings) +
            "|" + offset + "|" + content.key + "|" + device.id + "|" + fingerprint(original)
        if (!force && signature == lastSignature) {
            scheduleBoundary(state, offset)
            return
        }
        val now = SystemClock.elapsedRealtime()
        val interval = settings.btIntervalMs.toLong().coerceIn(1500L, 5000L)
        if (!force && lastApplyElapsed > 0 && now - lastApplyElapsed < interval) {
            pending?.cancel()
            pending = scope.launch {
                delay(interval - (now - lastApplyElapsed))
                pending = null
                refresh(force = false)
            }
            scheduleBoundary(state, offset)
            return
        }
        try {
            sink.publishMetadata(metadata, true)
            projected = true
            lastSignature = signature
            lastApplyElapsed = now
            activeProtocol = CarLyricsProtocol.AVRCP
            publishDiagnostics(state, device, CarLyricsProtocol.AVRCP, offset, index, degradation)
            CarLyricsDiagnostics.recordPush(CarLyricsProtocol.AVRCP, true, "仅 AVRCP 字段，车机是否刷新无法确认")
            log("car-lyrics-publish", "info", JSONObject().put("protocol", "avrcp")
                .put("line", index).put("lineCount", state.lyrics.lines.size).put("offsetMs", offset)
                .put("submitted", true).put("vehicleVerified", false)
                .put("deviceKind", device.effectiveKind.name.lowercase()))
        } catch (error: Throwable) {
            log("car-lyrics-error", "warn", JSONObject().put("protocol", "avrcp").put("error", error.javaClass.simpleName))
            restore(clearVivo = false)
            CarLyricsDiagnostics.update(CarLyricsDiagnosticState(
                enabled = true, deviceConnected = true, deviceIdHash = device.id,
                deviceKind = device.effectiveKind.name.lowercase(), protocol = CarLyricsProtocol.AVRCP.key,
                lyricsStatus = state.lyrics.status.name.lowercase(), lineIndex = index, lineCount = state.lyrics.lines.size,
                offsetMs = offset, metadataSubmitted = false, reason = CarLyricsReason.INTERNAL_ERROR,
                detail = error.javaClass.simpleName, degradation = degradation,
                vehicleConfirmed = CarLyricsDiagnostics.state.value.vehicleConfirmed,
            ))
        }
        scheduleBoundary(state, offset)
    }

    private fun publishVivo(
        state: MinimalPlayerState,
        settings: LyricsPreferencesState,
        device: LyricsDevice,
        offset: Int,
        content: CarLyricsContent,
        force: Boolean,
        degradation: String,
    ) {
        val original = canonical ?: return
        val lrc = buildVivoLrc(state, settings, content, offset) ?: return
        val index = CarLyricsTimeline.indexAt(state, SystemClock.elapsedRealtime(), offset)
        val carId = vivoId(original)
        val signature = listOf(state.playback.track.key, state.playback.epoch, lrc.text.hashCode().toString(), content.key, offset.toString(), fingerprint(original)).joinToString("|")
        // The full LRC is a once-per-track payload. Per-line source ticks must not republish
        // metadata or extras: on vivo that resets the car progress bar and can duplicate lines.
        if (!force && projected && activeProtocol == CarLyricsProtocol.VIVO_UCAR && signature == lastVivoSignature) return
        if (force || state.playback.track.key != lastVivoSongKey) {
            // Clear the previous track's lyric before the new text arrives; the bridge keys
            // cached lines by "title|artist", so the empty event must carry the previous id.
            if (lastVivoSongKey.isNotEmpty() && lastVivoSongKey != state.playback.track.key) {
                runCatching { sink.publishSessionExtras(VivoUcarProtocol.lyricEvent(lastVivoId.ifEmpty { carId }, "")) }
            }
            lastVivoSongKey = state.playback.track.key
            lastVivoId = carId
            lastVivoSignature = ""
        }
        val metadata = VivoUcarProtocol.metadataWithLyrics(original, lrc.text)
        try {
            // Jovi reads session extras inside onMetadataChanged. Extras must be in place
            // before metadata, otherwise the car sees the previous song's empty payload.
            if (force || signature != lastVivoSignature) {
                sink.publishSessionExtras(VivoUcarProtocol.lyricEvent(carId, lrc.text))
                lastVivoSignature = signature
            }
            sink.publishMetadata(metadata, true)
            projected = true
            activeProtocol = CarLyricsProtocol.VIVO_UCAR
            publishDiagnostics(state, device, CarLyricsProtocol.VIVO_UCAR, offset, index, degradation)
            CarLyricsDiagnostics.recordPush(CarLyricsProtocol.VIVO_UCAR, true, "整首 LRC 已提交；车机端滚动无法确认")
            log("car-lyrics-publish", "info", JSONObject().put("protocol", "vivo_ucar")
                .put("line", index).put("lineCount", lrc.lineCount).put("bytes", lrc.byteLength)
                .put("truncated", lrc.truncated).put("offsetMs", offset).put("submitted", true)
                .put("vehicleVerified", false).put("deviceKind", device.effectiveKind.name.lowercase()))
        } catch (error: Throwable) {
            log("car-lyrics-error", "warn", JSONObject().put("protocol", "vivo_ucar").put("error", error.javaClass.simpleName))
            restore(clearVivo = true)
            CarLyricsDiagnostics.update(CarLyricsDiagnosticState(
                enabled = true, deviceConnected = true, deviceIdHash = device.id,
                deviceKind = device.effectiveKind.name.lowercase(), protocol = CarLyricsProtocol.VIVO_UCAR.key,
                lyricsStatus = state.lyrics.status.name.lowercase(), lineIndex = index, lineCount = lrc.lineCount,
                offsetMs = offset, metadataSubmitted = false, reason = CarLyricsReason.INTERNAL_ERROR,
                detail = error.javaClass.simpleName, degradation = degradation,
                vehicleConfirmed = CarLyricsDiagnostics.state.value.vehicleConfirmed,
            ))
        }
        // The full LRC carries its own timeline; no per-line boundary job is needed.
    }

    private fun buildVivoLrc(
        state: MinimalPlayerState,
        settings: LyricsPreferencesState,
        content: CarLyricsContent,
        offset: Int,
    ): CarLyricsLrcBuild? {
        if (state.lyrics.status != MinimalLyricsStatus.READY || state.lyrics.lines.isEmpty()) return null
        if (CarLyricsLrc.isUnsynced(state.lyrics.lines)) return null
        return CarLyricsLrc.build(state.lyrics.lines, content, offset)
    }

    /** Returns a user-facing reason when this snapshot has no usable lyric for the chosen channel. */
    private fun lyricProblem(
        state: MinimalPlayerState,
        protocol: CarLyricsProtocol,
        content: CarLyricsContent,
        offset: Int,
    ): Pair<CarLyricsReason, String>? {
        if (!state.playback.track.present) return CarLyricsReason.NO_LYRICS to "当前没有播放歌曲"
        val lyrics = state.lyrics
        if (lyrics.songKey != state.playback.track.key || lyrics.epoch != state.playback.epoch) {
            return CarLyricsReason.NO_LYRICS to "歌词与当前歌曲不匹配"
        }
        return when (lyrics.status) {
            MinimalLyricsStatus.LOADING -> CarLyricsReason.LYRICS_LOADING to "歌词正在加载"
            MinimalLyricsStatus.NONE -> CarLyricsReason.NO_LYRICS to "当前歌曲没有歌词"
            MinimalLyricsStatus.STALE -> CarLyricsReason.NO_LYRICS to "歌词版本已过期，等待重新绑定"
            MinimalLyricsStatus.READY -> {
                if (CarLyricsLrc.isUnsynced(lyrics.lines)) {
                    CarLyricsReason.UNSYNCED_LYRICS to "歌词没有时间轴，无法同步到车机"
                } else if (protocol == CarLyricsProtocol.VIVO_UCAR && CarLyricsLrc.build(lyrics.lines, content, offset) == null) {
                    CarLyricsReason.NO_LYRICS to "歌词为空"
                } else null
            }
        }
    }

    private fun scheduleBoundary(state: MinimalPlayerState, offset: Int) {
        boundary?.cancel()
        if (SystemClock.elapsedRealtime() < testUntil) return
        val wait = CarLyricsTimeline.nextDelayMs(state, SystemClock.elapsedRealtime(), offset) ?: return
        boundary = scope.launch {
            delay(wait)
            boundary = null
            refresh(force = false)
        }
    }

    private fun stopOutput(reason: CarLyricsReason, detail: String, requested: CarLyricsProtocol = CarLyricsProtocol.AUTO, degradation: String = "") {
        boundary?.cancel(); boundary = null
        pending?.cancel(); pending = null
        if (projected) restore(clearVivo = true)
        ensureBaselinePublished()
        val settings = prefs.state.value
        val device = selectedDevice(settings)
        val protocol = if (requested == CarLyricsProtocol.AUTO) {
            resolveProtocol(settings, if (device == null) null else profileFor(device.id).first).first
        } else requested
        CarLyricsDiagnostics.update(CarLyricsDiagnosticState(
            enabled = settings.carEnabled,
            deviceConnected = device != null,
            deviceIdHash = device?.id ?: "",
            deviceKind = device?.effectiveKind?.name?.lowercase() ?: "",
            protocol = protocol.key,
            protocolAvailable = protocol == CarLyricsProtocol.AVRCP || CarLyricsEnvironment.protocolAvailable(context, protocol),
            lyricsStatus = source.state.value.state.lyrics.status.name.lowercase(),
            lineIndex = -1,
            lineCount = source.state.value.state.lyrics.lines.size,
            offsetMs = device?.let { profileFor(it.id).first?.offsetMs ?: settings.carOffsetMs } ?: settings.carOffsetMs,
            metadataSubmitted = false,
            reason = reason,
            detail = detail,
            degradation = degradation,
            vehicleConfirmed = CarLyricsDiagnostics.state.value.vehicleConfirmed,
            lastPushAtMs = CarLyricsDiagnostics.state.value.lastPushAtMs,
            lastTestAtMs = CarLyricsDiagnostics.state.value.lastTestAtMs,
        ))
    }

    private fun publishDiagnostics(
        state: MinimalPlayerState,
        device: LyricsDevice,
        protocol: CarLyricsProtocol,
        offset: Int,
        index: Int,
        degradation: String,
    ) {
        if (state.playback.track.key != lastSongKey) {
            lastSongKey = state.playback.track.key
            CarLyricsDiagnostics.confirmVehicle(null)
        }
        CarLyricsDiagnostics.update(CarLyricsDiagnosticState(
            enabled = true, deviceConnected = true, deviceIdHash = device.id,
            deviceKind = device.effectiveKind.name.lowercase(), protocol = protocol.key,
            protocolAvailable = CarLyricsEnvironment.protocolAvailable(context, protocol),
            lyricsStatus = state.lyrics.status.name.lowercase(),
            lineIndex = index, lineCount = state.lyrics.lines.size, offsetMs = offset,
            metadataSubmitted = true, reason = if (degradation.isNotBlank()) CarLyricsReason.PROTOCOL_UNAVAILABLE else CarLyricsReason.SUBMITTED_UNCONFIRMED,
            detail = if (protocol == CarLyricsProtocol.AVRCP) "已提交 AVRCP 元数据，车机是否刷新无法确认"
            else "已提交整首 LRC，车机是否滚动无法确认",
            degradation = degradation,
            vehicleConfirmed = CarLyricsDiagnostics.state.value.vehicleConfirmed,
            lastTestAtMs = CarLyricsDiagnostics.state.value.lastTestAtMs,
        ))
    }

    private fun restore(clearVivo: Boolean) {
        val original = canonical
        val oldProtocol = activeProtocol
        if (projected && original != null) {
            runCatching { sink.publishMetadata(original, true) }
            lastBaselineSignature = fingerprint(original)
        }
        projected = false
        lastSignature = ""
        lastApplyElapsed = 0
        if (clearVivo && oldProtocol == CarLyricsProtocol.VIVO_UCAR && original != null) {
            val carId = lastVivoId.ifEmpty { vivoId(original) }
            runCatching { sink.publishSessionExtras(VivoUcarProtocol.lyricEvent(carId, "")) }
            lastVivoSongKey = ""
            lastVivoId = ""
            lastVivoSignature = ""
        }
    }

    /**
     * A MediaSession must still receive normal metadata when no car projection is active.
     * The playback service no longer publishes around the manager, so this is the baseline path.
     */
    private fun ensureBaselinePublished() {
        val original = canonical ?: return
        val signature = fingerprint(original)
        if (!projected && signature != lastBaselineSignature) {
            runCatching { sink.publishMetadata(original, true) }
            lastBaselineSignature = signature
        }
    }

    private fun fingerprint(metadata: MediaMetadata): String = listOf(
        metadata.getString(MediaMetadata.METADATA_KEY_MEDIA_ID).orEmpty(),
        metadata.getString(MediaMetadata.METADATA_KEY_TITLE).orEmpty(),
        metadata.getString(MediaMetadata.METADATA_KEY_ARTIST).orEmpty(),
        metadata.getString(MediaMetadata.METADATA_KEY_ALBUM).orEmpty(),
        metadata.getLong(MediaMetadata.METADATA_KEY_DURATION).toString(),
        metadata.getString(MediaMetadata.METADATA_KEY_ART_URI).orEmpty(),
        metadata.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI).orEmpty(),
        metadata.getString(ColorOsLyricBridge.METADATA_KEY_LYRIC_INFO).orEmpty(),
        metadata.getString(VivoUcarProtocol.KEY_LYRICS_WHOLE).orEmpty(),
        bitmapSignature(metadata.getBitmap(MediaMetadata.METADATA_KEY_ART)),
        bitmapSignature(metadata.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)),
    ).joinToString("|")

    private fun bitmapSignature(bitmap: Bitmap?): String =
        if (bitmap == null || bitmap.isRecycled) "" else "${bitmap.width}x${bitmap.height}@${System.identityHashCode(bitmap)}"

    private fun selectedDevice(settings: LyricsPreferencesState): LyricsDevice? =
        selectCarLyricsDevice(decoratedDevices(settings), settings)

    private fun decoratedDevices(settings: LyricsPreferencesState): List<LyricsDevice> =
        decorateCarDevices(devices.state.value.devices, settings.carProfiles)

    private fun profileFor(deviceId: String): Pair<CarDeviceProfile?, LyricsPreferencesState> {
        val settings = prefs.state.value
        return settings.carProfiles.firstOrNull { it.id == deviceId } to settings
    }

    private fun contentFor(deviceId: String, settings: LyricsPreferencesState): CarLyricsContent =
        profileFor(deviceId).first?.content?.let(CarLyricsContent::from) ?: CarLyricsContent.from(settings.btContent)

    private fun offsetFor(deviceId: String, settings: LyricsPreferencesState): Int =
        profileFor(deviceId).first?.offsetMs ?: settings.carOffsetMs

    private fun resolveProtocol(settings: LyricsPreferencesState, profile: CarDeviceProfile?): Pair<CarLyricsProtocol, String> {
        val requested = when {
            profile != null && profile.protocol != CarDeviceProfile.PROTOCOL_INHERIT -> CarLyricsProtocol.from(profile.protocol)
            else -> CarLyricsProtocol.from(settings.carMode)
        }
        if (requested != CarLyricsProtocol.AUTO) return requested to ""
        return if (CarLyricsEnvironment.vivoAvailable(context)) {
            CarLyricsProtocol.VIVO_UCAR to ""
        } else {
            // Smart mode choosing AVRCP on a non-vivo phone is normal capability selection,
            // not a degradation. Only an explicitly requested dedicated channel can degrade.
            CarLyricsProtocol.AVRCP to ""
        }
    }

    /** Jovi / Atomic service keys the lyric by "title|artist", not by MediaSession media id. */
    private fun vivoId(metadata: MediaMetadata): String {
        val title = metadata.getString(MediaMetadata.METADATA_KEY_TITLE).orEmpty().trim()
        val artist = metadata.getString(MediaMetadata.METADATA_KEY_ARTIST).orEmpty().trim()
        return "$title|$artist".take(160)
    }

    private fun log(name: String, level: String, fields: JSONObject) {
        runCatching { DiagnosticLog.event("lyrics", level, name, null, fields) }
    }

    fun close() {
        if (closed) return
        runCatching { restore(clearVivo = true) }
        closed = true
        boundary?.cancel(); pending?.cancel(); testRestore?.cancel(); scope.cancel()
        devices.close()
        CarLyricsDiagnostics.update(CarLyricsDiagnosticState(enabled = false, reason = CarLyricsReason.DISABLED, detail = "已释放"))
    }

    private companion object {
        const val TEST_MS = 3000L
    }
}
