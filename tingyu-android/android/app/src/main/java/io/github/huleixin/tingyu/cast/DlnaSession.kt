package io.github.huleixin.tingyu.cast

import java.io.Closeable
import java.util.concurrent.atomic.AtomicBoolean

/** Controller owns one instance per generation. Network I/O is blocking and must run off UI.
 * Publishing is nonblocking and only this selected receiver can consume stream bytes. */
class DlnaSession internal constructor(val device: DlnaDevice) : Closeable {
    private val stream = DlnaHttpStream(device.route.local, device.remote, device.mime)
    private val cancelled = AtomicBoolean(false)
    private val closed = AtomicBoolean(false)
    private val setAttempted = AtomicBoolean(false)
    private val commandLock = Any()
    val uri: String get() = stream.uri
    val hasReceiver: Boolean get() = !cancelled.get() && device.route.valid() && stream.hasReceiver
    val isReceiverPresent: Boolean get() = hasReceiver
    val receiverBytes: Long get() = stream.receiverBytes
    val receiverAudioPackets: Long get() = stream.receiverAudioPackets
    val receiverVideoPackets: Long get() = stream.receiverVideoPackets
    /** Unknown after additional GET readers, since their relative clock origins may differ. */
    val receiverGeneration: Long get() = stream.receiverGeneration
    val receiverFirstVideoPtsMs: Long? get() = stream.receiverFirstVideoPtsMs
    val receiverFirstAudioPtsMs: Long? get() = stream.receiverFirstAudioPtsMs
    private var lastPosition: Long? = null // guarded by commandLock
    private var positionReliable = false
    @Volatile var transportState: String? = null
        private set
    @Volatile var failure: String? = null
        private set

    fun publish(bytes: ByteArray) { if (!cancelled.get()) stream.publish(bytes) }
    fun publish(bytes: ByteArray, randomAccess: Boolean) { if (!cancelled.get()) stream.publish(bytes, randomAccess) }

    /** Old live buffers are never used after a seek/track transition. */
    fun discontinuity() { if (!cancelled.get()) stream.discontinuity() }

    private fun checkActive(external: () -> Boolean = { false }) {
        if (cancelled.get() || external()) throw DlnaException(DlnaFailure.CANCELLED, "已取消投屏")
        if (!device.route.valid()) throw DlnaException(DlnaFailure.DEVICE_OFFLINE, "局域网连接已断开")
    }

    private fun action(name: String, fields: Map<String, String> = emptyMap()): Map<String, String> =
        DlnaProtocol.soap(device, device.avTransport, name, linkedMapOf("InstanceID" to "0") + fields)

    private fun currentState(): String {
        val state = action("GetTransportInfo")["CurrentTransportState"]
            ?: throw DlnaException(DlnaFailure.CONTROL, "电视未返回播放状态")
        transportState = state
        return state
    }

    private fun currentUri(): String? {
        val media = runCatching { action("GetMediaInfo")["CurrentURI"] }.getOrNull()
        if (!media.isNullOrBlank() && media != "NOT_IMPLEMENTED") return media
        val track = runCatching { action("GetPositionInfo")["TrackURI"] }.getOrNull()
        return track?.takeUnless { it.isBlank() || it == "NOT_IMPLEMENTED" }
    }

    /** Includes paused or transitioning contents to avoid silently replacing another owner's session. */
    fun isAlreadyPlaying(): Boolean = synchronized(commandLock) {
        checkActive()
        currentState() in setOf("PLAYING", "PAUSED_PLAYBACK", "TRANSITIONING", "RECORDING", "PAUSED_RECORDING") &&
            currentUri() != uri
    }

    /** Starts the receiver and waits for corroborating actual audio/video pull plus stable PLAYING state.
     * Caller must already connect production encoding to publish(). */
    @JvmOverloads
    fun start(cancelled: () -> Boolean = { false }, allowTakeover: Boolean = false) {
        try {
            synchronized(commandLock) {
                checkActive(cancelled)
                val protocol = DlnaProtocol.soap(device, device.connectionManager, "GetProtocolInfo")
                if (DlnaProtocol.supportedVideoMime(protocol["Sink"].orEmpty()) != device.mime)
                    throw DlnaException(DlnaFailure.UNSUPPORTED, "电视不支持当前实时音视频流")
                checkActive(cancelled)
                if (!allowTakeover && isAlreadyPlaying())
                    throw DlnaException(DlnaFailure.BUSY, "电视正在播放其他内容，请确认是否替换")
                checkActive(cancelled)
                setAttempted.set(true)
                action("SetAVTransportURI", mapOf("CurrentURI" to uri,
                    "CurrentURIMetaData" to DlnaProtocol.didl(uri, device.mime)))
                checkActive(cancelled)
                action("Play", mapOf("Speed" to "1"))
            }
            val started = System.nanoTime()
            var firstPlaying = 0L
            var bytesAtFirstPlaying = 0L
            var observedOwnership = false
            while ((System.nanoTime() - started) / 1_000_000 < 12_000L) {
                checkActive(cancelled)
                val now = System.nanoTime()
                val state = synchronized(commandLock) {
                    checkActive(cancelled)
                    currentState()
                }
                if (state == "PLAYING" && hasReceiver && receiverAudioPackets > 0 && receiverVideoPackets > 0) {
                    if (firstPlaying == 0L) {
                        firstPlaying = now
                        bytesAtFirstPlaying = receiverBytes
                        // An available URI check must identify this session; if the device doesn't offer
                        // that capability, continuous dual-track pull still corroborates playback.
                        val owner = synchronized(commandLock) { currentUri() }
                        if (owner != null && owner != uri)
                            throw DlnaException(DlnaFailure.BUSY, "电视已由其他内容接管")
                        observedOwnership = owner == uri
                        synchronized(commandLock) { readPosition() }
                    } else if ((now - firstPlaying) / 1_000_000 >= 900 && receiverBytes > bytesAtFirstPlaying &&
                        receiverBytes >= 16 * 188L) {
                        checkActive(cancelled)
                        if (observedOwnership) {
                            val owner = synchronized(commandLock) { currentUri() }
                            if (owner != uri) throw DlnaException(DlnaFailure.BUSY, "电视已由其他内容接管")
                        }
                        synchronized(commandLock) { readPosition() }
                        return
                    }
                } else {
                    firstPlaying = 0
                }
                try { Thread.sleep(400) } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    throw DlnaException(DlnaFailure.CANCELLED, "已取消投屏")
                }
            }
            throw DlnaException(DlnaFailure.STREAM, "电视未确认播放实时音视频流，可能不支持实时舞台投屏")
        } catch (e: DlnaException) {
            failure = e.message
            throw e
        } catch (_: Exception) {
            val e = DlnaException(DlnaFailure.CONTROL, "电视连接失败，请重新搜索重试")
            failure = e.message
            throw e
        }
    }

    /** Returns receiver-reported media position, never sender progress. Null = unavailable. */
    fun positionMs(): Long? = synchronized(commandLock) {
        checkActive()
        val owner = currentUri()
        if (owner != uri) return@synchronized null
        readPosition()
    }

    private fun readPosition(): Long? {
        val response = runCatching { action("GetPositionInfo") }.getOrNull() ?: return null
        if (!response["TrackURI"].isNullOrBlank() && response["TrackURI"] != uri) return null
        val value = parseDlnaTime(response["RelTime"]) ?: return null
        val previous = lastPosition
        if (previous != null) {
            if (value < previous) positionReliable = false
            else if (value - previous >= 250) positionReliable = true
        }
        lastPosition = value
        return value.takeIf { positionReliable && stream.receiverGeneration == 1L }
    }

    /** Queries live transport state and confirms current ownership when exposed by renderer. */
    fun verifyReceiver(): Boolean = synchronized(commandLock) {
        if (cancelled.get() || !device.route.valid() || !stream.hasReceiver) return@synchronized false
        runCatching {
            val owner = currentUri()
            (owner == null || owner == uri) && currentState() in setOf("PLAYING", "PAUSED_PLAYBACK", "TRANSITIONING")
        }.getOrDefault(false)
    }

    fun pause() = synchronized(commandLock) {
        checkActive()
        if (currentUri() != uri) throw DlnaException(DlnaFailure.BUSY, "无法确认电视仍在播放本次投屏")
        action("Pause")
        transportState = "PAUSED_PLAYBACK"
    }

    fun resume() = synchronized(commandLock) {
        checkActive()
        if (currentUri() != uri) throw DlnaException(DlnaFailure.BUSY, "无法确认电视仍在播放本次投屏")
        action("Play", mapOf("Speed" to "1"))
        transportState = "TRANSITIONING"
    }

    /** For rapid cancellation, close local network immediately; close() subsequently stops only our URI. */
    fun cancel() {
        cancelled.set(true)
        stream.close()
    }

    override fun close() {
        cancel()
        if (!closed.compareAndSet(false, true)) return
        synchronized(commandLock) {
            if (setAttempted.get() && device.route.valid()) runCatching {
                if (currentUri() == uri) action("Stop")
            }
        }
    }
}

internal fun parseDlnaTime(value: String?): Long? {
    val match = value?.let { Regex("^([0-9]{1,4}):([0-5][0-9]):([0-5][0-9])(?:\\.([0-9]{1,3}))?$").matchEntire(it) } ?: return null
    val hours = match.groupValues[1].toLong()
    val minutes = match.groupValues[2].toLong()
    val seconds = match.groupValues[3].toLong()
    val fraction = match.groupValues[4].padEnd(3, '0').toLongOrNull() ?: 0L
    return (hours * 3600 + minutes * 60 + seconds) * 1000 + fraction
}
