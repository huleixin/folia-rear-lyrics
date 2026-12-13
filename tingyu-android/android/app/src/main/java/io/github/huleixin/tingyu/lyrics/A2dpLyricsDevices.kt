package io.github.huleixin.tingyu.lyrics

import android.Manifest
import android.app.AppOpsManager
import android.bluetooth.*
import android.content.*
import android.content.pm.PackageManager
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.*
import androidx.core.content.ContextCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.security.MessageDigest

enum class LyricsDeviceKind {
    CAR, HEADPHONES, SPEAKER, UNKNOWN;

    companion object {
        fun from(value: String): LyricsDeviceKind? = values().firstOrNull { it.name.equals(value, true) }
    }
}

/**
 * A2DP device with a heuristic kind. The kind is a hint only: every user-facing decision can
 * be overridden per device, and the classifier never treats a device name as authoritative.
 */
data class LyricsDevice(
    val id: String,
    val name: String,
    val kind: LyricsDeviceKind = LyricsDeviceKind.UNKNOWN,
    val streaming: Boolean = false,
    val deviceClass: Int = 0,
    val manualKind: LyricsDeviceKind? = null,
) {
    val effectiveKind: LyricsDeviceKind get() = manualKind ?: kind
    val accent: Boolean get() = effectiveKind == LyricsDeviceKind.CAR
}

data class LyricsDevicesState(
    val status: String = "loading",
    val devices: List<LyricsDevice> = emptyList(),
    val lastStreamingId: String = "",
    val reportedAt: Long = 0L,
) {
    fun device(id: String): LyricsDevice? = devices.firstOrNull { it.id == id }
}

// Connected A2DP profiles only. A scoped observer owns no playback session or lyric clock.
internal class A2dpLyricsDevices(private val context: Context) {
    private val mutable = MutableStateFlow(LyricsDevicesState())
    val state = mutable.asStateFlow()
    private val handler = Handler(Looper.getMainLooper())
    private val adapter = context.getSystemService(BluetoothManager::class.java)?.adapter
    private val audio = context.getSystemService(AudioManager::class.java)
    private var proxy: BluetoothA2dp? = null
    private var requested = false

    @Volatile private var closed = false
    private var lastStreamingId = ""

    private val listener = object : BluetoothProfile.ServiceListener {
        override fun onServiceConnected(profile: Int, service: BluetoothProfile) {
            handler.post {
                if (closed) { runCatching { adapter?.closeProfileProxy(profile, service) }; return@post }
                proxy = service as? BluetoothA2dp; requested = false; refresh()
            }
        }
        override fun onServiceDisconnected(profile: Int) {
            handler.post {
                proxy = null; requested = false
                if (!closed) mutable.value = LyricsDevicesState("disconnected", reportedAt = SystemClock.elapsedRealtime())
            }
        }
    }
    private val receiver = object : BroadcastReceiver() { override fun onReceive(c: Context?, intent: Intent?) { refresh() } }
    private val routes = object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(devices: Array<out AudioDeviceInfo>) { refresh() }
        override fun onAudioDevicesRemoved(devices: Array<out AudioDeviceInfo>) { refresh() }
    }
    private val ops = context.getSystemService(AppOpsManager::class.java)
    private val permissionListener = AppOpsManager.OnOpChangedListener { _, pkg -> if (pkg == context.packageName) handler.post { refresh() } }

    init {
        runCatching {
            ContextCompat.registerReceiver(context, receiver, IntentFilter().apply {
                addAction(BluetoothAdapter.ACTION_STATE_CHANGED)
                addAction(BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED)
                addAction(BluetoothA2dp.ACTION_PLAYING_STATE_CHANGED)
                addAction(BluetoothDevice.ACTION_NAME_CHANGED)
                addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
            }, ContextCompat.RECEIVER_EXPORTED)
        }
        runCatching { audio?.registerAudioDeviceCallback(routes, handler) }
        if (Build.VERSION.SDK_INT >= 31) runCatching {
            ops?.startWatchingMode("android:bluetooth_connect", context.packageName, permissionListener)
        }
        refresh()
    }

    fun refresh() {
        if (closed) return
        try {
            if (!hasPermission(context)) { publish("permission-required"); return }
            if (adapter == null) { publish("unavailable"); return }
            if (!adapter.isEnabled) { publish("bluetooth-off"); return }
            if (proxy == null) {
                if (!requested) { requested = adapter.getProfileProxy(context, listener, BluetoothProfile.A2DP) }
                publish(if (requested) "loading" else "unavailable")
                return
            }
            val devices = proxy!!.connectedDevices.mapNotNull { device ->
                runCatching {
                    val id = deviceId(context, device.address)
                    val name = runCatching { device.name }.getOrNull()?.takeIf { it.isNotBlank() } ?: "蓝牙音频设备"
                    val kind = classify(device, name)
                    val streaming = runCatching { proxy!!.isA2dpPlaying(device) }.getOrDefault(false)
                    if (streaming) lastStreamingId = id
                    LyricsDevice(id, name, kind, streaming, device.bluetoothClass?.deviceClass ?: 0)
                }.getOrNull()
            }
            publish(if (devices.isEmpty()) "disconnected" else "connected", devices)
        } catch (_: SecurityException) { publish("permission-required") }
        catch (_: RuntimeException) { publish("unavailable") }
    }

    private fun publish(status: String, devices: List<LyricsDevice> = emptyList()) {
        val now = SystemClock.elapsedRealtime()
        if (devices.isEmpty() && status != "connected") lastStreamingId = ""
        // Keep the last streaming id while the device is still connected: pause makes
        // isA2dpPlaying false, but the car is still the active route. This deliberately
        // replaces the old global isBluetoothA2dpOn fallback, which was true for any
        // A2DP device and could keep a headset alive as a "car".
        if (lastStreamingId.isNotEmpty() && devices.none { it.id == lastStreamingId }) lastStreamingId = ""
        // If no A2DP device is playing and Bluetooth is no longer the active media route,
        // drop the remembered sink. A paused car keeps isBluetoothA2dpOn true; a route
        // switch back to the phone speaker (or another output) does not.
        if (devices.none { it.streaming } && audio?.isBluetoothA2dpOn != true) lastStreamingId = ""
        mutable.value = LyricsDevicesState(status, devices, lastStreamingId, now)
    }

    fun routeHeld(deviceId: String): Boolean {
        if (deviceId.isEmpty()) return false
        val value = mutable.value
        val device = value.device(deviceId) ?: return false
        if (device.streaming) return true
        if (value.lastStreamingId != deviceId) return false
        // Another A2DP sink is actually streaming: the remembered car is not the route.
        if (value.devices.any { it.streaming && it.id != deviceId }) return false
        return audio?.isBluetoothA2dpOn == true
    }

    fun close() {
        // Let already queued profile callbacks run: they must close a proxy delivered during teardown.
        closed = true
        runCatching { context.unregisterReceiver(receiver) }
        runCatching { audio?.unregisterAudioDeviceCallback(routes) }
        runCatching { ops?.stopWatchingMode(permissionListener) }
        proxy?.let { runCatching { adapter?.closeProfileProxy(BluetoothProfile.A2DP, it) } }
        proxy = null
    }

    companion object {
        fun hasPermission(context: Context) = Build.VERSION.SDK_INT < 31 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

        fun deviceId(context: Context, address: String): String =
            MessageDigest.getInstance("SHA-256").digest((context.packageName + address).toByteArray())
                .joinToString("") { "%02x".format(it) }.take(24)

        private fun classify(device: BluetoothDevice, name: String): LyricsDeviceKind =
            classifyBluetoothAudioKind(runCatching { device.bluetoothClass?.deviceClass }.getOrNull() ?: 0, name)
    }
}

/**
 * Bluetooth class is authoritative for car/headset decisions. A name alone is never enough
 * to auto-enable car lyrics: many head units expose only HANDSFREE/PORTABLE_AUDIO and some
 * unrelated speakers carry "car" in their names. Those devices stay UNKNOWN and require the
 * user to mark them as a car once; the saved identity then auto-selects on reconnect.
 */
internal fun classifyBluetoothAudioKind(deviceClass: Int, name: String): LyricsDeviceKind {
    if (deviceClass == BluetoothClass.Device.AUDIO_VIDEO_CAR_AUDIO) return LyricsDeviceKind.CAR
    if (deviceClass == BluetoothClass.Device.AUDIO_VIDEO_WEARABLE_HEADSET ||
        deviceClass == BluetoothClass.Device.AUDIO_VIDEO_HEADPHONES
    ) return LyricsDeviceKind.HEADPHONES
    val strongHeadsetName = Regex(
        "(?i)(headphone|earbud|\\bbuds\\b|airpods|耳机|耳麦|headset|freebuds|soundcore|cardo|sena)"
    ).containsMatchIn(name)
    return when (deviceClass) {
        BluetoothClass.Device.AUDIO_VIDEO_LOUDSPEAKER ->
            if (strongHeadsetName) LyricsDeviceKind.HEADPHONES else LyricsDeviceKind.SPEAKER
        BluetoothClass.Device.AUDIO_VIDEO_HANDSFREE,
        BluetoothClass.Device.AUDIO_VIDEO_PORTABLE_AUDIO,
        BluetoothClass.Device.AUDIO_VIDEO_HIFI_AUDIO ->
            if (strongHeadsetName) LyricsDeviceKind.HEADPHONES else LyricsDeviceKind.UNKNOWN
        else -> if (strongHeadsetName) LyricsDeviceKind.HEADPHONES else LyricsDeviceKind.UNKNOWN
    }
}
