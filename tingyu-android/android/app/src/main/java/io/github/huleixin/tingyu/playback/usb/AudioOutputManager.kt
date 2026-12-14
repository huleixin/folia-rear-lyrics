package io.github.huleixin.tingyu.playback.usb

import android.content.Context
import android.hardware.usb.UsbDevice
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import io.github.huleixin.tingyu.pro.ProAuthStore
import java.util.concurrent.CopyOnWriteArraySet
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import org.ostrichbat2k.usbdac.UsbAudioManager
import org.ostrichbat2k.usbdac.UsbAudioManagerImpl
import org.ostrichbat2k.usbdac.UsbDacPreferences
import org.ostrichbat2k.usbdac.control.UsbControlState
import org.ostrichbat2k.usbdac.discovery.UsbAudioDevice
import org.ostrichbat2k.usbdac.protocol.UsbDeviceCapabilities
import org.ostrichbat2k.usbdac.streaming.RoutingAudioSink
import org.ostrichbat2k.usbdac.streaming.UsbPipelineStats

/**
 * Unified Audio Output Manager for Tingyu Android:
 * - Modes:
 *   1. [OutputMode.AUTO] ("auto"): Standard Android system audio output (Speaker / Bluetooth / Wired / System USB).
 *   2. [OutputMode.USB_HIFI] ("usb_hifi"): Android system USB Hi-Fi output (Android 14+ Bit-Perfect attribute when available).
 *   3. [OutputMode.USB_EXCLUSIVE] ("usb_exclusive"): Userspace libusbdac v0.3.0 direct USB Audio Class 1.0/2.0/3.0 driver.
 * - Exclusive Processing Modes:
 *   1. [ProcessingMode.BIT_PERFECT] ("bit_perfect"): Raw PCM passthrough, bypassing all DSP/EQ/ReplayGain/Software Volume/Automix.
 *   2. [ProcessingMode.DSP_ENHANCED] ("dsp_enhanced"): Runs Tingyu Sound / EQ / AI recipes on 16/24/32-bit PCM before USB Exclusive output.
 */
class AudioOutputManager private constructor(private val appContext: Context) {

    enum class OutputMode(val id: String, val label: String) {
        AUTO("auto", "自动输出"),
        USB_HIFI("usb_hifi", "USB 高保真"),
        USB_EXCLUSIVE("usb_exclusive", "USB 独占");

        companion object {
            @JvmStatic
            fun fromId(id: String?): OutputMode =
                entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: AUTO
        }
    }

    enum class ProcessingMode(val id: String, val label: String) {
        BIT_PERFECT("bit_perfect", "Bit-Perfect 原始直通"),
        DSP_ENHANCED("dsp_enhanced", "音效增强输出");

        companion object {
            @JvmStatic
            fun fromId(id: String?): ProcessingMode =
                entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: BIT_PERFECT
        }
    }

    enum class PlugAttachPolicy(val id: String, val label: String) {
        PROMPT("prompt", "插入时提示切换"),
        AUTO_SWITCH("auto_switch", "插入已授权 DAC 自动进入最后模式"),
        MANUAL("manual", "仅手动切换");

        companion object {
            @JvmStatic
            fun fromId(id: String?): PlugAttachPolicy =
                entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: PROMPT
        }
    }

    enum class PlugDetachPolicy(val id: String, val label: String) {
        PAUSE("pause", "拔出立即暂停播放（推荐）"),
        FALLBACK_SYSTEM("fallback_system", "拔出回退到系统输出");

        companion object {
            @JvmStatic
            fun fromId(id: String?): PlugDetachPolicy =
                entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: PAUSE
        }
    }

    enum class FallbackPolicy(val id: String, val label: String) {
        PAUSE_AND_NOTIFY("pause_and_notify", "独占异常时暂停并提示"),
        AUTO_FALLBACK("auto_fallback", "独占异常时自动回退系统输出");

        companion object {
            @JvmStatic
            fun fromId(id: String?): FallbackPolicy =
                entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: AUTO_FALLBACK
        }
    }

    data class SourceChainFormat(
        val container: String = "",
        val codec: String = "",
        val sampleRateHz: Int = 0,
        val bitDepth: Int = 0,
        val channels: Int = 0,
        val bitrateKbps: Int = 0,
        val confirmed: Boolean = false,
    )

    data class DecodedPcmFormat(
        val sampleRateHz: Int = 0,
        val bitDepth: Int = 0,
        val channels: Int = 0,
        val pcmEncoding: Int = C.ENCODING_PCM_16BIT,
    )

    data class LivePipelineSnapshot(
        val outputMode: OutputMode = OutputMode.AUTO,
        val effectiveRouteId: String = "system_auto",
        val effectiveRouteLabel: String = "Android 系统混音器",
        val processingMode: ProcessingMode = ProcessingMode.BIT_PERFECT,
        val autoMatchSampleRate: Boolean = true,
        val hardwareVolumeEnabled: Boolean = true,
        val attachPolicy: PlugAttachPolicy = PlugAttachPolicy.PROMPT,
        val detachPolicy: PlugDetachPolicy = PlugDetachPolicy.PAUSE,
        val fallbackPolicy: FallbackPolicy = FallbackPolicy.AUTO_FALLBACK,
        val deviceConnected: Boolean = false,
        val deviceName: String = "未连接 USB DAC",
        val vendorId: Int = 0,
        val productId: Int = 0,
        val uacVersion: Int = 0,
        val hasUsbPermission: Boolean = false,
        val interfaceClaimed: Boolean = false,
        val supportedSampleRates: List<Int> = emptyList(),
        val supportedBitDepths: List<Int> = emptyList(),
        val supportedChannels: Int = 2,
        val syncTypeLabel: String = "",
        val hardwareVolumeSupported: Boolean = false,
        val hardwareVolumeDb: Int? = null,
        val hardwareVolumeRangeDb: Pair<Int, Int>? = null,
        val hardwareMuted: Boolean = false,
        val maxVolumePercent: Int = 85,
        val sourceFormat: SourceChainFormat = SourceChainFormat(),
        val decodedFormat: DecodedPcmFormat = DecodedPcmFormat(),
        val sinkInputFormat: DecodedPcmFormat = DecodedPcmFormat(),
        val processingBitDepth: Int = 16,
        val finalOutputSampleRateHz: Int = 48000,
        val finalOutputBitDepth: Int = 16,
        val finalOutputChannels: Int = 2,
        val dspActive: Boolean = false,
        val userDspConfigured: Boolean = false,
        val resamplingActive: Boolean = false,
        val softwareGainActive: Boolean = false,
        val systemMixerActive: Boolean = true,
        val automixActive: Boolean = false,
        val compatibleChannelActive: Boolean = false,
        val bitPerfectActive: Boolean = false,
        val bitPerfectBypassActive: Boolean = false,
        val bitPerfectReason: String = "当前处于系统自动输出模式（经过 Android 系统音频混音器）",
        val fallbackReason: String = "",
        val hifiProEntitled: Boolean = false,
        val entitlementScope: String = "free",
        val hifiIsLifetime: Boolean = false,
        val hifiExpiresAtMs: Long = 0L,
        val pipelineStats: UsbPipelineStats? = null,
        val systemUsbConnected: Boolean = false,
        val systemUsbDeviceName: String = "",
        val android14BitPerfectSupported: Boolean = false,
        val exclusiveConfigured: Boolean = false,
        val exclusiveSessionRequested: Boolean = false,
        val exclusiveSessionState: String = "disabled",
        val lastUsbFailureCode: String = "",
        val lastUsbFailureDetail: String = "",
        /** Null until the descriptor parser has resolved the playback topology. */
        val supportsExclusive: Boolean? = null,
        val usbExclusiveReason: String = "topologyNotParsed",
    ) {
        fun toJson(): JSONObject = JSONObject().apply {
            put("outputMode", outputMode.id)
            put("outputModeLabel", outputMode.label)
            put("effectiveRouteId", effectiveRouteId)
            put("effectiveRouteLabel", effectiveRouteLabel)
            put("processingMode", processingMode.id)
            put("processingModeLabel", processingMode.label)
            put("autoMatchSampleRate", autoMatchSampleRate)
            put("hardwareVolumeEnabled", hardwareVolumeEnabled)
            put("attachPolicy", attachPolicy.id)
            put("detachPolicy", detachPolicy.id)
            put("fallbackPolicy", fallbackPolicy.id)
            put("deviceConnected", deviceConnected)
            put("deviceName", deviceName)
            put("vendorId", vendorId)
            put("productId", productId)
            put("vidPidHex", if (vendorId > 0 || productId > 0) "%04x:%04x".format(vendorId, productId) else "")
            put("uacVersion", uacVersion)
            put("uacVersionLabel", if (uacVersion > 0) "UAC $uacVersion.0" else "未识别")
            put("hasUsbPermission", hasUsbPermission)
            put("interfaceClaimed", interfaceClaimed)
            put("supportedSampleRates", JSONArray(supportedSampleRates))
            put("supportedBitDepths", JSONArray(supportedBitDepths))
            put("supportedChannels", supportedChannels)
            put("syncTypeLabel", syncTypeLabel)
            put("hardwareVolumeSupported", hardwareVolumeSupported)
            put("hardwareVolumeDb", hardwareVolumeDb ?: JSONObject.NULL)
            if (hardwareVolumeRangeDb != null) {
                put("hardwareVolumeMinDb", hardwareVolumeRangeDb.first)
                put("hardwareVolumeMaxDb", hardwareVolumeRangeDb.second)
            }
            put("hardwareMuted", hardwareMuted)
            put("maxVolumePercent", maxVolumePercent)
            put("sourceFormat", JSONObject().apply {
                put("container", sourceFormat.container)
                put("codec", sourceFormat.codec)
                put("sampleRateHz", sourceFormat.sampleRateHz)
                put("bitDepth", sourceFormat.bitDepth)
                put("channels", sourceFormat.channels)
                put("bitrateKbps", sourceFormat.bitrateKbps)
                put("confirmed", sourceFormat.confirmed)
            })
            put("decodedFormat", JSONObject().apply {
                put("sampleRateHz", decodedFormat.sampleRateHz)
                put("bitDepth", decodedFormat.bitDepth)
                put("channels", decodedFormat.channels)
                put("pcmEncoding", decodedFormat.pcmEncoding)
            })
            put("sinkInputFormat", JSONObject().apply {
                put("sampleRateHz", sinkInputFormat.sampleRateHz)
                put("bitDepth", sinkInputFormat.bitDepth)
                put("channels", sinkInputFormat.channels)
                put("pcmEncoding", sinkInputFormat.pcmEncoding)
            })
            put("processingBitDepth", processingBitDepth)
            put("finalOutputSampleRateHz", finalOutputSampleRateHz)
            put("finalOutputBitDepth", finalOutputBitDepth)
            put("finalOutputChannels", finalOutputChannels)
            put("dspActive", dspActive)
            put("userDspConfigured", userDspConfigured)
            put("resamplingActive", resamplingActive)
            put("softwareGainActive", softwareGainActive)
            put("systemMixerActive", systemMixerActive)
            put("automixActive", automixActive)
            put("compatibleChannelActive", compatibleChannelActive)
            put("bitPerfectActive", bitPerfectActive)
            put("bitPerfectBypassActive", bitPerfectBypassActive)
            put("bitPerfectReason", bitPerfectReason)
            put("fallbackReason", fallbackReason)
            put("hifiProEntitled", hifiProEntitled)
            put("entitlementScope", entitlementScope)
            put("hifiIsLifetime", hifiIsLifetime)
            put("hifiExpiresAtMs", hifiExpiresAtMs)
            put("systemUsbConnected", systemUsbConnected)
            put("systemUsbDeviceName", systemUsbDeviceName)
            put("android14BitPerfectSupported", android14BitPerfectSupported)
            put("exclusiveConfigured", exclusiveConfigured)
            put("exclusiveSessionRequested", exclusiveSessionRequested)
            put("exclusiveSessionState", exclusiveSessionState)
            put("lastUsbFailureCode", lastUsbFailureCode)
            put("lastUsbFailureDetail", lastUsbFailureDetail)
            if (supportsExclusive != null) put("supportsExclusive", supportsExclusive)
            put("usbExclusiveReason", usbExclusiveReason)
            put("lastExclusiveInitAttempt", UsbDiagnosticsLedger.lastExclusiveAttemptJson())
            if (pipelineStats != null) {
                put("pipelineStats", JSONObject().apply {
                    put("urbsSubmitted", pipelineStats.urbsSubmitted)
                    put("reapErrors", pipelineStats.reapErrors)
                    put("underrunCount", pipelineStats.underrunCount)
                    put("bufferedBytes", pipelineStats.bufferedBytes)
                    put("bufferCapacityBytes", pipelineStats.bufferCapacityBytes)
                    put("badPacketCount", pipelineStats.badPacketCount)
                    put("shortBytesCount", pipelineStats.shortBytesCount)
                    put("queueRanDryCount", pipelineStats.queueRanDryCount)
                })
            }
            put("driver", JSONObject().apply {
                put("id", UsbDiagnosticsLedger.DRIVER_ID)
                put("version", UsbDiagnosticsLedger.DRIVER_VERSION)
                put("commit", UsbDiagnosticsLedger.DRIVER_COMMIT)
                put("license", UsbDiagnosticsLedger.DRIVER_LICENSE)
                put("simulated", UsbDiagnosticsLedger.simulatedModeActive)
            })
        }
    }

    private val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val proStore = ProAuthStore(appContext)
    private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    private val mainHandler = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    @Volatile private var outputMode: OutputMode =
        OutputMode.fromId(prefs.getString(KEY_OUTPUT_MODE, OutputMode.AUTO.id))
    @Volatile private var processingMode: ProcessingMode =
        ProcessingMode.fromId(prefs.getString(KEY_PROCESSING_MODE, ProcessingMode.BIT_PERFECT.id))
    @Volatile private var autoMatchSampleRate: Boolean =
        prefs.getBoolean(KEY_AUTO_MATCH_SAMPLE_RATE, true)
    @Volatile private var hardwareVolumeEnabled: Boolean =
        prefs.getBoolean(KEY_HARDWARE_VOLUME_ENABLED, true)
    @Volatile private var attachPolicy: PlugAttachPolicy =
        PlugAttachPolicy.fromId(prefs.getString(KEY_ATTACH_POLICY, PlugAttachPolicy.PROMPT.id))
    @Volatile private var detachPolicy: PlugDetachPolicy =
        PlugDetachPolicy.fromId(prefs.getString(KEY_DETACH_POLICY, PlugDetachPolicy.PAUSE.id))
    @Volatile private var fallbackPolicy: FallbackPolicy =
        FallbackPolicy.fromId(prefs.getString(KEY_FALLBACK_POLICY, FallbackPolicy.AUTO_FALLBACK.id))

    @Volatile private var sourceFormat = SourceChainFormat()
    @Volatile private var decodedFormat = DecodedPcmFormat()
    @Volatile private var lastStateDiagnosticKey: String = ""
    @Volatile private var dspActive = false
    @Volatile private var userDspConfigured = false
    @Volatile private var replayGainValue = 1.0
    @Volatile private var playerVolumeValue = 1.0f
    @Volatile private var automixEnabled = false
    @Volatile private var compatibleChannelActive = false
    @Volatile private var fallbackReason = ""
    @Volatile private var systemUsbConnected = false
    @Volatile private var systemUsbDeviceName = ""
    @Volatile private var android14BitPerfectSupported = false
    @Volatile private var knownDeviceNames: Set<String> = emptySet()
    private var knownAuthorizedNames: Set<String> = emptySet()
    @Volatile private var exclusiveSessionRequested =
        outputMode == OutputMode.USB_EXCLUSIVE && isHifiProEntitled()
    @Volatile private var lastUsbFailureCode = ""
    @Volatile private var lastUsbFailureDetail = ""
    // Dedup key for the route-transition ledger; deliberately separate from the high-frequency
    // stats/control collectors so a 20-track skip sequence leaves a readable trail instead of
    // flooding the 80-entry USB ledger with identical rows.
    @Volatile private var lastRouteDiagnosticKey = ""
    @Volatile private var fallbackBlocked = false
    @Volatile private var systemFallbackActive = false
    private var lastEntitled = isHifiProEntitled()
    private val entitlementExpiryCheck = Runnable { refreshEntitlementGate() }
    private val entitlementObserver = proStore.observeEntitlement { refreshEntitlementGate() }

    @Volatile var onDetachPauseRequired: (() -> Unit)? = null
    @Volatile var onOutputConfigChanged: ((bitPerfectBypass: Boolean) -> Unit)? = null

    private val usbPrefs = object : UsbDacPreferences {
        private val listeners = CopyOnWriteArraySet<UsbDacPreferences.Listener>()

        override val enabled: Boolean
            get() = outputMode == OutputMode.USB_EXCLUSIVE && exclusiveSessionRequested && !compatibleChannelActive && isHifiProEntitled()

        override val bitPerfectMode: Boolean
            get() = enabled
        override val autoMatchSampleRate: Boolean get() = this@AudioOutputManager.autoMatchSampleRate
        override val hardwareVolumeEnabled: Boolean get() = this@AudioOutputManager.hardwareVolumeEnabled

        override fun verifiedVolume(deviceKey: String, channel: Int): Int? {
            val key = "verified_volume_${deviceKey}_$channel"
            return if (prefs.contains(key)) prefs.getInt(key, 0) else null
        }
        override fun storeVerifiedVolume(deviceKey: String, channel: Int, value: Int) {
            prefs.edit().putInt("verified_volume_${deviceKey}_$channel", value).apply()
        }
        override var volumeDb: Int?
            get() = if (prefs.contains(KEY_HARDWARE_VOLUME_DB)) prefs.getInt(KEY_HARDWARE_VOLUME_DB, 0) else null
            set(value) {
                if (value == null) prefs.edit().remove(KEY_HARDWARE_VOLUME_DB).apply()
                else prefs.edit().putInt(KEY_HARDWARE_VOLUME_DB, value).apply()
            }

        override val abxTestMode: Boolean = false
        override val volumeStepPercent: Int
            get() = prefs.getInt(KEY_VOLUME_STEP_PERCENT, 4).coerceIn(1, UsbDacPreferences.MAX_VOLUME_STEP_PERCENT)
        override val maxVolumePercent: Int
            get() = prefs.getInt(KEY_MAX_VOLUME_PERCENT, 85).coerceIn(10, 100)
        override val manualReleaseControl: Boolean
            get() = prefs.getBoolean(KEY_MANUAL_RELEASE_CONTROL, false)

        override fun registerListener(listener: UsbDacPreferences.Listener) {
            listeners.add(listener)
        }

        override fun unregisterListener(listener: UsbDacPreferences.Listener) {
            listeners.remove(listener)
        }

        fun notifyEnabledChanged() {
            listeners.forEach { it.onUsbEnabledChanged() }
        }

        fun notifyBitPerfectChanged() {
            listeners.forEach { it.onBitPerfectModeChanged() }
        }

        fun notifyMaxVolumeChanged() {
            listeners.forEach { it.onMaxVolumePercentChanged() }
        }
    }

    @Volatile private var activePrimaryProcessorProvider: (() -> Array<AudioProcessor>) = { emptyArray() }

    val usbAudioManager: UsbAudioManagerImpl = UsbAudioManagerImpl(
        context = appContext,
        usbSettings = usbPrefs,
        realBitsPerSample = { format ->
            val srcBits = sourceFormat.bitDepth
            if (srcBits in 1..24) srcBits else null
        },
        audioProcessorsProvider = { activePrimaryProcessorProvider() },
    )

    private val _snapshot = MutableStateFlow(LivePipelineSnapshot())
    val snapshot: StateFlow<LivePipelineSnapshot> = _snapshot.asStateFlow()

    init {
        UsbDiagnosticsLedger.initialize(appContext)
        UsbDiagnosticsLedger.record(
            category = "lifecycle",
            level = "INFO",
            message = "AudioOutputManager initialized: mode=${outputMode.id} exclusiveRequested=$exclusiveSessionRequested",
            fields = mapOf(
                "mode" to outputMode.id,
                "exclusiveRequested" to exclusiveSessionRequested,
                "entitled" to isHifiProEntitled(),
                "attachPolicy" to attachPolicy.id,
                "detachPolicy" to detachPolicy.id,
                "fallbackPolicy" to fallbackPolicy.id,
            ),
        )
        inspectSystemUsbDevices()
        registerSystemAudioDeviceCallback()
        usbAudioManager.onPermissionOutcome = { device, granted ->
            if (granted && device != null) {
                lastUsbFailureCode = ""
                lastUsbFailureDetail = ""
                fallbackBlocked = false
                fallbackReason = ""
                if (outputMode == OutputMode.USB_EXCLUSIVE && isHifiProEntitled()) {
                    exclusiveSessionRequested = true
                    usbPrefs.notifyEnabledChanged()
                }
            } else if (!granted) {
                val label = device?.productName ?: device?.deviceName ?: "USB DAC"
                val msg = "未获得 $label 的 USB 独占访问权限（系统授权被拒绝或取消），请重新点击「申请 USB 权限」并允许授权"
                lastUsbFailureCode = "permission_denied"
                lastUsbFailureDetail = msg
                fallbackReason = msg
                if (outputMode == OutputMode.USB_EXCLUSIVE &&
                    exclusiveSessionRequested &&
                    fallbackPolicy == FallbackPolicy.PAUSE_AND_NOTIFY
                ) {
                    fallbackBlocked = true
                    onDetachPauseRequired?.invoke()
                }
            }
            refreshSnapshot()
        }
        usbAudioManager.onActivationOutcome = { success, code, reason ->
            if (success) {
                lastUsbFailureCode = ""
                lastUsbFailureDetail = ""
                if (fallbackReason.contains("失败") || fallbackReason.contains("权限")) {
                    fallbackReason = ""
                }
            } else {
                lastUsbFailureCode = code
                lastUsbFailureDetail = reason
                if (reason.isNotBlank()) fallbackReason = reason
                if (outputMode == OutputMode.USB_EXCLUSIVE &&
                    exclusiveSessionRequested &&
                    fallbackPolicy == FallbackPolicy.PAUSE_AND_NOTIFY
                ) {
                    fallbackBlocked = true
                    onDetachPauseRequired?.invoke()
                }
            }
            refreshSnapshot()
        }
        try {
            usbAudioManager.start()
        } catch (t: Throwable) {
            UsbDiagnosticsLedger.record("init", "WARN", "UsbAudioManager.start failed: ${t.message}")
        }
        scope.launch {
            combine(
                usbAudioManager.devices,
                usbAudioManager.capabilities,
                usbAudioManager.controlState,
                usbAudioManager.interfaceClaimed,
                usbAudioManager.playbackRoute,
            ) { devices, caps, ctrl, claimed, route ->
                Tuple5(devices, caps, ctrl, claimed, route)
            }.collect { (devices, caps, ctrl, claimed, route) ->
                handleUsbDeviceListTransition(devices)
                rebuildSnapshot(devices, caps, ctrl, claimed, route, usbAudioManager.pipelineStats.value)
            }
        }
        scope.launch {
            usbAudioManager.pipelineStats.collect { stats ->
                rebuildSnapshot(
                    usbAudioManager.devices.value,
                    usbAudioManager.capabilities.value,
                    usbAudioManager.controlState.value,
                    usbAudioManager.interfaceClaimed.value,
                    usbAudioManager.playbackRoute.value,
                    stats,
                )
            }
        }
        refreshSnapshot()
        refreshEntitlementGate()
    }

    private data class Tuple5<A, B, C, D, E>(val a: A, val b: B, val c: C, val d: D, val e: E)

    fun isHifiProEntitled(nowMs: Long = System.currentTimeMillis()): Boolean =
        proStore.loadEntitlement().isCurrentlyHifiPro(nowMs)

    fun isBitPerfectBypassRequired(): Boolean =
        outputMode == OutputMode.USB_EXCLUSIVE &&
            processingMode == ProcessingMode.BIT_PERFECT &&
            !compatibleChannelActive &&
            isHifiProEntitled() &&
            exclusiveSessionRequested &&
            !systemFallbackActive

    fun wantsExclusivePcm(): Boolean = usbPrefs.enabled

    /** Server revocation and local expiry release the driver without altering Sound Pro. */
    private fun refreshEntitlementGate() {
        val ent = proStore.loadEntitlement()
        val entitled = ent.isCurrentlyHifiPro()
        mainHandler.removeCallbacks(entitlementExpiryCheck)
        if (entitled && !ent.isInternalTester && !ent.hifiIsLifetime && ent.hifiExpiresAtMs > 0) {
            mainHandler.postDelayed(entitlementExpiryCheck, (ent.hifiExpiresAtMs - System.currentTimeMillis()).coerceAtLeast(1))
        }
        if (lastEntitled && !entitled) {
            fallbackBlocked = exclusiveSessionRequested
            exclusiveSessionRequested = false
            fallbackReason = "Hi-Fi Pro 权益已失效，独占会话已停止，请选择系统输出或重新激活权益"
            usbPrefs.notifyEnabledChanged()
            activePrimaryProcessorProvider().forEach { if (it is io.github.huleixin.tingyu.playback.PcmEqualizerProcessor) it.setBitPerfectBypass(false) }
            onDetachPauseRequired?.invoke()
            onOutputConfigChanged?.invoke(false)
        }
        lastEntitled = entitled
        refreshSnapshot()
    }


    /** Runs synchronously on the audio thread BEFORE any fallback samples can reach Android. */
    internal fun allowSystemFallback(): Boolean {
        if (outputMode != OutputMode.USB_EXCLUSIVE) return true
        val currentNames = usbAudioManager.devices.value.map { it.device.deviceName }.toSet()
        val detached = (knownDeviceNames - currentNames).isNotEmpty()
        if (fallbackBlocked || (detached && detachPolicy == PlugDetachPolicy.PAUSE) ||
            (exclusiveSessionRequested && fallbackPolicy == FallbackPolicy.PAUSE_AND_NOTIFY)) {
            val newlyBlocked = !fallbackBlocked
            fallbackBlocked = true
            fallbackReason = if (detached) "USB DAC 已拔出，播放已暂停" else "USB 独占不可用，已按策略暂停；请重试独占或选择系统输出"
            if (newlyBlocked) {
                UsbDiagnosticsLedger.record(
                    category = "fallback",
                    level = "WARN",
                    message = "System fallback blocked (detached=$detached policy=${fallbackPolicy.id})",
                    fields = mapOf("detached" to detached, "fallbackPolicy" to fallbackPolicy.id),
                )
                onDetachPauseRequired?.invoke()
            }
            return false
        }
        if (!systemFallbackActive) {
            systemFallbackActive = true
            UsbDiagnosticsLedger.record(
                category = "fallback",
                level = "WARN",
                message = "Switching to system fallback (detached=$detached)",
                fields = mapOf("detached" to detached, "fallbackPolicy" to fallbackPolicy.id),
            )
            activePrimaryProcessorProvider().forEach { if (it is io.github.huleixin.tingyu.playback.PcmEqualizerProcessor) it.setBitPerfectBypass(false) }
            onOutputConfigChanged?.invoke(false)
        }
        return true
    }

    fun shouldSuppressAutomixOverlap(): Boolean =
        outputMode == OutputMode.USB_EXCLUSIVE || isBitPerfectBypassRequired()

    /**
     * Builds the Media3 AudioSink for a deck.
     * Dual-deck arbitration: Only the primary deck ([isPrimaryDeck] == true) wraps with [RoutingAudioSink]
     * so warm/secondary decks never contend for the raw USB interface claim.
     */
    fun buildDeckAudioSink(
        context: Context,
        isPrimaryDeck: Boolean,
        processors: Array<AudioProcessor>,
    ): AudioSink {
        val fallbackSink = DefaultAudioSink.Builder(context)
            .setEnableFloatOutput(false)
            .setAudioProcessors(processors)
            .build()
        if (!isPrimaryDeck) {
            return fallbackSink
        }
        activePrimaryProcessorProvider = { processors }
        return RoutingAudioSink(usbAudioManager, fallbackSink, allowFallback = { allowSystemFallback() },
            fallbackVolume = { playerVolumeValue }, onUsbSelected = { prepareUsbProcessors() },
            preferDecodedPcm = ::wantsExclusivePcm)
    }

    /** A promoted mixer deck becomes the sole USB owner at the existing promotion boundary. */
    fun buildDeckAudioSink(context: Context, processors: Array<AudioProcessor>, isOwner: () -> Boolean): AudioSink =
        buildDeckAudioSink(context, processors, processors, isOwner)

    /** Builds the Media3 AudioSink keeping fallback and USB processor instances strictly isolated. */
    fun buildDeckAudioSink(
        context: Context,
        fallbackProcessors: Array<AudioProcessor>,
        usbProcessors: Array<AudioProcessor>,
        isOwner: () -> Boolean,
    ): AudioSink {
        val fallback = DefaultAudioSink.Builder(context).setEnableFloatOutput(false).setAudioProcessors(fallbackProcessors).build()
        if (isOwner()) selectDeckProcessors(usbProcessors)
        return RoutingAudioSink(usbAudioManager, fallback, canUseUsb = isOwner,
            allowFallback = { !isOwner() || allowSystemFallback() }, fallbackVolume = { playerVolumeValue },
            onUsbSelected = { prepareUsbProcessors() }, preferDecodedPcm = ::wantsExclusivePcm)
    }

    private fun prepareUsbProcessors() {
        systemFallbackActive = false
        val bypass = isBitPerfectBypassRequired()
        activePrimaryProcessorProvider().forEach { if (it is io.github.huleixin.tingyu.playback.PcmEqualizerProcessor) it.setBitPerfectBypass(bypass) }
        onOutputConfigChanged?.invoke(bypass)
    }

    fun selectDeckProcessors(processors: Array<AudioProcessor>) {
        activePrimaryProcessorProvider = { processors }
        usbAudioManager.invalidateAudioSink()
    }

    fun setOutputMode(nextMode: OutputMode): JSONObject {
        val entitled = isHifiProEntitled()
        if (nextMode == OutputMode.USB_EXCLUSIVE && !entitled) {
            val msg = "USB 独占与 Bit-Perfect 直通为听屿 Hi-Fi Pro 专属功能，请先激活 Hi-Fi Pro 卡密（普通 USB 播放与系统高保真模式永久免费）。"
            UsbDiagnosticsLedger.record("entitlement", "INFO", "Blocked switch to USB_EXCLUSIVE: not entitled")
            return JSONObject().put("ok", false).put("code", "hifi_pro_required").put("message", msg)
        }
        val prev = outputMode
        if (prev == OutputMode.USB_EXCLUSIVE && nextMode == prev && exclusiveSessionRequested &&
            lastUsbFailureCode.isEmpty() && !fallbackBlocked) {
            // A tap can arrive during discovery, the AudioTrack drain, or direct playback.
            // Let the manager coalesce it without resetting the active route or DSP state.
            usbAudioManager.retryActivation()
            refreshSnapshot()
            return JSONObject().put("ok", true).put("snapshot", _snapshot.value.toJson())
        }
        outputMode = nextMode
        exclusiveSessionRequested = nextMode == OutputMode.USB_EXCLUSIVE
        fallbackBlocked = false
        systemFallbackActive = false
        lastUsbFailureCode = ""
        lastUsbFailureDetail = ""
        if (nextMode != OutputMode.AUTO) prefs.edit().putString("last_usb_mode", nextMode.id).apply()
        prefs.edit().putString(KEY_OUTPUT_MODE, nextMode.id).apply()
        fallbackReason = ""
        UsbDiagnosticsLedger.record(
            category = "mode",
            level = "INFO",
            message = "Output mode changed: ${prev.id} -> ${nextMode.id}",
            fields = mapOf("from" to prev.id, "to" to nextMode.id),
        )
        usbPrefs.notifyEnabledChanged()
        usbPrefs.notifyBitPerfectChanged()
        onOutputConfigChanged?.invoke(isBitPerfectBypassRequired())
        refreshSnapshot()
        return JSONObject().put("ok", true).put("snapshot", _snapshot.value.toJson())
    }

    fun setProcessingMode(nextMode: ProcessingMode): JSONObject {
        val prev = processingMode
        processingMode = nextMode
        prefs.edit().putString(KEY_PROCESSING_MODE, nextMode.id).apply()
        UsbDiagnosticsLedger.record(
            category = "processing",
            level = "INFO",
            message = "Processing mode changed: ${prev.id} -> ${nextMode.id}",
            fields = mapOf("from" to prev.id, "to" to nextMode.id),
        )
        onOutputConfigChanged?.invoke(isBitPerfectBypassRequired())
        refreshSnapshot()
        return JSONObject().put("ok", true).put("snapshot", _snapshot.value.toJson())
    }

    fun setAutoMatchSampleRate(enabled: Boolean) {
        autoMatchSampleRate = enabled
        prefs.edit().putBoolean(KEY_AUTO_MATCH_SAMPLE_RATE, enabled).apply()
        refreshSnapshot()
    }


    fun setHardwareVolumeEnabled(enabled: Boolean) {
        hardwareVolumeEnabled = enabled
        prefs.edit().putBoolean(KEY_HARDWARE_VOLUME_ENABLED, enabled).apply()
        refreshSnapshot()
    }


    fun directVolumeFraction(): Float? {
        if (!hardwareVolumeEnabled || usbAudioManager.playbackRoute.value !is UsbAudioManager.PlaybackRoute.Direct) return null
        val state = usbAudioManager.controlState.value ?: return null
        val (min, max) = state.volumeRange ?: return null
        val value = state.volume ?: return null
        return ((value - min).toFloat() / (max - min)).coerceIn(0f, 1f)
    }

    private var lastVolumeHintMs = -3000L
    fun explainUnavailableDirectVolume(): Boolean {
        if (usbAudioManager.playbackRoute.value !is UsbAudioManager.PlaybackRoute.Direct || directVolumeFraction() != null) return false
        mainHandler.post {
            val now = android.os.SystemClock.elapsedRealtime()
            if (now - lastVolumeHintMs >= 3000) {
                lastVolumeHintMs = now
                val hint = if (!hardwareVolumeEnabled) "可在 USB 音频设置中开启 UAC 硬件音量控制"
                    else "当前未读到可调硬件音量。请用耳放或 DAC 实体键，或切换到系统输出后调节。"
                android.widget.Toast.makeText(appContext, hint, android.widget.Toast.LENGTH_SHORT).show()
            }
        }
        return true
    }

    fun setDirectVolumeFraction(value: Float, source: String): Boolean {
        if (!value.isFinite()) return false
        if (directVolumeFraction() == null) return explainUnavailableDirectVolume()
        val (min, max) = usbAudioManager.controlState.value?.volumeRange ?: return false
        usbAudioManager.setHardwareVolume(min + kotlin.math.round(value.coerceIn(0f, 1f) * (max - min)).toInt(), source)
        return true
    }

    fun setHardwareVolumeDb(valueDb: Int) {
        if (hardwareVolumeEnabled) usbAudioManager.setVolume(valueDb)
        refreshSnapshot()
    }


    fun setHardwareMuted(muted: Boolean) {
        usbAudioManager.setMuted(muted)
        refreshSnapshot()
    }


    fun setMaxVolumePercent(percent: Int) {
        val clamped = percent.coerceIn(10, 100)
        prefs.edit().putInt(KEY_MAX_VOLUME_PERCENT, clamped).apply()
        usbPrefs.notifyMaxVolumeChanged()
        refreshSnapshot()
    }


    fun setAttachPolicy(policy: PlugAttachPolicy) {
        attachPolicy = policy
        prefs.edit().putString(KEY_ATTACH_POLICY, policy.id).apply()
        refreshSnapshot()
    }


    fun setDetachPolicy(policy: PlugDetachPolicy) {
        detachPolicy = policy
        prefs.edit().putString(KEY_DETACH_POLICY, policy.id).apply()
        refreshSnapshot()
    }


    fun setFallbackPolicy(policy: FallbackPolicy) {
        fallbackPolicy = policy
        prefs.edit().putString(KEY_FALLBACK_POLICY, policy.id).apply()
        refreshSnapshot()
    }


    fun requestUsbPermissionForCurrentDevice(): Boolean {
        val dev = usbAudioManager.devices.value.firstOrNull() ?: return false
        return if (!dev.hasPermission) {
            UsbDiagnosticsLedger.record(
                category = "permission",
                level = "INFO",
                message = "Requesting USB permission for ${dev.displayName}",
                fields = mapOf("vid" to dev.device.vendorId, "pid" to dev.device.productId),
            )
            usbAudioManager.requestPermission(dev.device)
            true
        } else {
            usbAudioManager.retryActivation()
            true
        }
    }

    fun retryUsbActivation() {
        if (outputMode == OutputMode.USB_EXCLUSIVE) {
            setOutputMode(OutputMode.USB_EXCLUSIVE)
            return
        }
        fallbackReason = ""
        usbAudioManager.retryActivation()
        refreshSnapshot()
    }


    fun notifySourceAndDecodedFormat(
        sourceSpec: JSONObject?,
        decodedAudioFormat: Format?,
        dspNeeded: Boolean,
        userHasDsp: Boolean,
        replayGain: Double,
        playerVolume: Float,
        automixActive: Boolean,
        compatibleActive: Boolean,
    ) {
        sourceFormat = if (sourceSpec != null && sourceSpec.optBoolean("confirmed", false)) {
            SourceChainFormat(
                container = sourceSpec.optString("container", ""),
                codec = sourceSpec.optString("codec", ""),
                sampleRateHz = sourceSpec.optInt("sampleRate", 0),
                bitDepth = sourceSpec.optInt("bitDepth", 0),
                channels = sourceSpec.optInt("channels", 0),
                bitrateKbps = sourceSpec.optInt("bitrateKbps", 0),
                confirmed = true,
            )
        } else {
            SourceChainFormat()
        }
        decodedFormat = if (decodedAudioFormat != null) {
            val enc = decodedAudioFormat.pcmEncoding.takeIf { it != Format.NO_VALUE } ?: C.ENCODING_PCM_16BIT
            DecodedPcmFormat(
                sampleRateHz = decodedAudioFormat.sampleRate.takeIf { it > 0 } ?: sourceFormat.sampleRateHz,
                bitDepth = io.github.huleixin.tingyu.playback.PcmEqualizerProcessor.bitDepthOf(enc),
                channels = decodedAudioFormat.channelCount.takeIf { it > 0 } ?: sourceFormat.channels.coerceAtLeast(2),
                pcmEncoding = enc,
            )
        } else {
            DecodedPcmFormat()
        }
        this.dspActive = dspNeeded
        this.userDspConfigured = userHasDsp
        this.replayGainValue = replayGain
        this.playerVolumeValue = playerVolume
        this.automixEnabled = automixActive
        val compatibilityChanged = this.compatibleChannelActive != compatibleActive
        this.compatibleChannelActive = compatibleActive
        if (compatibilityChanged) {
            usbPrefs.notifyEnabledChanged()
            activePrimaryProcessorProvider().forEach { if (it is io.github.huleixin.tingyu.playback.PcmEqualizerProcessor) it.setBitPerfectBypass(isBitPerfectBypassRequired()) }
            onOutputConfigChanged?.invoke(isBitPerfectBypassRequired())
        }
        if (compatibleActive && outputMode == OutputMode.USB_EXCLUSIVE) {
            fallbackReason = "当前曲目使用兼容解码通道（WebView），无法直连原生 USB 独占驱动，已安全回退系统输出"
            UsbDiagnosticsLedger.record("fallback", "WARN", fallbackReason)
        }
        refreshSnapshot()
    }


    fun notePlayerState(
        playbackState: Int,
        playWhenReady: Boolean,
        playWhenReadyReason: Int,
        suppressionReason: Int,
        pauseSource: String,
    ) {
        val transientBuffering = playbackState == androidx.media3.common.Player.STATE_BUFFERING && playWhenReady
        usbAudioManager.setTransientBufferingPause(transientBuffering, pauseSource)
        if (outputMode != OutputMode.USB_EXCLUSIVE && usbAudioManager.devices.value.isEmpty()) {
            return
        }
        val stateName = when (playbackState) {
            androidx.media3.common.Player.STATE_IDLE -> "IDLE"
            androidx.media3.common.Player.STATE_BUFFERING -> "BUFFERING"
            androidx.media3.common.Player.STATE_READY -> "READY"
            androidx.media3.common.Player.STATE_ENDED -> "ENDED"
            else -> playbackState.toString()
        }
        val stats = usbAudioManager.pipelineStats.value
        val sinkIn = usbAudioManager.currentSinkInputFormat()
        val key = "$stateName|$playWhenReady|$playWhenReadyReason|$suppressionReason|$pauseSource"
        if (key != lastStateDiagnosticKey) {
            lastStateDiagnosticKey = key
            UsbDiagnosticsLedger.record(
                category = "player_usb_state",
                level = if (transientBuffering) "WARN" else "INFO",
                message = "Player state $stateName playWhenReady=$playWhenReady src=$pauseSource",
                fields = mapOf(
                    "state" to stateName,
                    "playWhenReady" to playWhenReady,
                    "pwrReason" to playWhenReadyReason,
                    "suppression" to suppressionReason,
                    "pauseSource" to pauseSource,
                    "transientBuffering" to transientBuffering,
                    "claimed" to usbAudioManager.interfaceClaimed.value,
                    "urbsSubmitted" to (stats?.urbsSubmitted ?: 0L),
                    "underruns" to (stats?.underrunCount ?: 0),
                    "bufferedBytes" to (stats?.bufferedBytes ?: 0),
                    "sinkInBits" to sinkIn[1],
                    "sinkInRate" to sinkIn[0],
                ),
            )
        }
    }

    fun refreshSnapshot() {
        rebuildSnapshot(
            usbAudioManager.devices.value,
            usbAudioManager.capabilities.value,
            usbAudioManager.controlState.value,
            usbAudioManager.interfaceClaimed.value,
            usbAudioManager.playbackRoute.value,
            usbAudioManager.pipelineStats.value,
        )
    }

    private fun handleUsbDeviceListTransition(devices: List<UsbAudioDevice>) {
        val names = devices.map { it.device.deviceName }.toSet()
        val removed = knownDeviceNames - names
        val added = names - knownDeviceNames
        val authorizedNames = devices.filter { it.hasPermission }.map { it.device.deviceName }.toSet()
        val newlyAuthorized = authorizedNames - knownAuthorizedNames
        knownDeviceNames = names
        knownAuthorizedNames = authorizedNames
        if (removed.isNotEmpty() && exclusiveSessionRequested) {
            exclusiveSessionRequested = false
            fallbackBlocked = detachPolicy == PlugDetachPolicy.PAUSE
            fallbackReason = "USB DAC 已拔出，已按策略停止独占输出"
            usbPrefs.notifyEnabledChanged()
            if (fallbackBlocked) onDetachPauseRequired?.invoke()
        }
        if (added.isNotEmpty() && attachPolicy == PlugAttachPolicy.PROMPT &&
            !(outputMode == OutputMode.USB_EXCLUSIVE && exclusiveSessionRequested)
        ) {
            fallbackReason = "检测到 USB DAC，请在 USB 音频设置中手动选择输出模式"
            android.widget.Toast.makeText(appContext, fallbackReason, android.widget.Toast.LENGTH_LONG).show()
        }
        if (removed.isEmpty() && newlyAuthorized.isNotEmpty() && attachPolicy == PlugAttachPolicy.AUTO_SWITCH && !exclusiveSessionRequested) {
            val lastMode = OutputMode.fromId(prefs.getString("last_usb_mode", null))
            if (lastMode != OutputMode.AUTO && (lastMode != OutputMode.USB_EXCLUSIVE || isHifiProEntitled())) setOutputMode(lastMode)
        }
    }

    private fun inspectSystemUsbDevices() {
        val am = audioManager ?: return
        try {
            val outputs = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
            val usbDev = outputs.firstOrNull {
                it.type == AudioDeviceInfo.TYPE_USB_HEADSET ||
                    it.type == AudioDeviceInfo.TYPE_USB_DEVICE ||
                    it.type == AudioDeviceInfo.TYPE_USB_ACCESSORY
            }
            systemUsbConnected = usbDev != null
            systemUsbDeviceName = usbDev?.productName?.toString().orEmpty()
            // Direct/offload support is NOT evidence of configured BIT_PERFECT mixer behavior.
            android14BitPerfectSupported = false
        } catch (_: Throwable) {
            systemUsbConnected = false
            android14BitPerfectSupported = false
        }
    }

    private fun registerSystemAudioDeviceCallback() {
        val am = audioManager ?: return
        try {
            am.registerAudioDeviceCallback(
                object : AudioDeviceCallback() {
                    override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>?) {
                        val types = addedDevices?.joinToString(",") { it.type.toString() }.orEmpty()
                        inspectSystemUsbDevices()
                        if (types.isNotEmpty()) {
                            UsbDiagnosticsLedger.record(
                                category = "audio_device",
                                level = "INFO",
                                message = "System audio devices added: types=[$types] systemUsb=$systemUsbConnected",
                                fields = mapOf("types" to types, "systemUsb" to systemUsbConnected),
                            )
                        }
                        refreshSnapshot()
                    }

                    override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>?) {
                        val types = removedDevices?.joinToString(",") { it.type.toString() }.orEmpty()
                        val hadUsb = removedDevices?.any {
                            it.type == AudioDeviceInfo.TYPE_USB_HEADSET ||
                                it.type == AudioDeviceInfo.TYPE_USB_DEVICE ||
                                it.type == AudioDeviceInfo.TYPE_USB_ACCESSORY
                        } == true
                        inspectSystemUsbDevices()
                        if (types.isNotEmpty()) {
                            UsbDiagnosticsLedger.record(
                                category = "audio_device",
                                level = if (hadUsb) "WARN" else "INFO",
                                message = "System audio devices removed: types=[$types] hadUsb=$hadUsb",
                                fields = mapOf("types" to types, "hadUsb" to hadUsb, "systemUsb" to systemUsbConnected),
                            )
                        }
                        if (hadUsb && detachPolicy == PlugDetachPolicy.PAUSE) {
                            onDetachPauseRequired?.invoke()
                        }
                        refreshSnapshot()
                    }
                },
                mainHandler,
            )
        } catch (_: Throwable) {}
    }

    private fun rebuildSnapshot(
        devices: List<UsbAudioDevice>,
        caps: UsbDeviceCapabilities?,
        ctrl: UsbControlState?,
        claimed: Boolean,
        route: UsbAudioManager.PlaybackRoute,
        stats: UsbPipelineStats?,
    ) {
        val ent = proStore.loadEntitlement()
        val nowMs = System.currentTimeMillis()
        val hifiEntitled = ent.isCurrentlyHifiPro(nowMs)
        val firstDevice = devices.firstOrNull()
        val connected = firstDevice != null || systemUsbConnected
        val devName = when {
            ctrl != null -> ctrl.deviceName
            caps != null -> caps.deviceName
            firstDevice != null -> firstDevice.displayName
            systemUsbConnected && systemUsbDeviceName.isNotBlank() -> systemUsbDeviceName
            else -> "未连接 USB DAC"
        }
        val vid = caps?.vendorId ?: firstDevice?.device?.vendorId ?: 0
        val pid = caps?.productId ?: firstDevice?.device?.productId ?: 0
        val uacVer = caps?.topology?.uacVersion ?: 0
        val hasPerm = firstDevice?.hasPermission ?: false

        val ratesSet = sortedSetOf<Int>()
        val bitsSet = sortedSetOf<Int>()
        var chCount = 2
        var syncLabel = ""
        if (caps != null) {
            chCount = caps.topology.channelCount.coerceAtLeast(2)
            for (fmt in caps.topology.formats) {
                bitsSet.add(fmt.bitResolution)
                ratesSet.addAll(fmt.sampleRates)
                if (syncLabel.isEmpty()) {
                    syncLabel = fmt.syncType.name
                }
            }
        }
        if (ctrl != null) {
            for ((minR, maxR) in ctrl.clockSupportedRates) {
                if (minR == maxR) {
                    ratesSet.add(minR)
                } else {
                    for (std in STANDARD_RATES) {
                        if (std in minR..maxR) ratesSet.add(std)
                    }
                }
            }
            syncLabel = ctrl.activeFormat.syncType.name
        }

        val halRate = usbAudioManager.halOutputSampleRate().takeIf { it > 0 } ?: 48000
        val bypassWanted = isBitPerfectBypassRequired()
        val directRoute = route as? UsbAudioManager.PlaybackRoute.Direct
        val exclusiveRouteRequested = outputMode == OutputMode.USB_EXCLUSIVE &&
            hifiEntitled &&
            !compatibleChannelActive &&
            exclusiveSessionRequested
        val directActive = exclusiveRouteRequested && claimed && stats != null &&
            stats.urbsSubmitted > 0 && directRoute?.bitDepth != null
        // RoutingAudioSink's reported route is the authority for *where samples go*. The old
        // logic treated "not enough live stats right now" as "Android system mixer", which made
        // the screen flip to 系统混音 for a few hundred ms on every format-change track even though
        // the same USB session/claim was still the actual output. Keep the route state separate
        // from the stricter Bit-Perfect proof (claim + first submitted URB + exact PCM match).
        val usbTransportActive = exclusiveRouteRequested && directRoute != null && connected
        val usbTransportSwitching = exclusiveRouteRequested && route is UsbAudioManager.PlaybackRoute.Switching

        val effectiveRouteId: String
        val effectiveRouteLabel: String
        val systemMixer: Boolean
        val outRate: Int
        val outBits: Int
        val outCh: Int

        when {
            usbTransportActive -> {
                effectiveRouteId = "usb_exclusive_dac"
                effectiveRouteLabel = if (directActive) {
                    "USB 独占直通 ($devName)"
                } else {
                    "USB 独占直通 · 传输确认中 ($devName)"
                }
                systemMixer = false
                outRate = directRoute?.sampleRateHz?.takeIf { it > 0 }
                    ?: ctrl?.sampleRateHz?.takeIf { it > 0 }
                    ?: decodedFormat.sampleRateHz.takeIf { it > 0 }
                    ?: 48000
                outBits = directRoute?.bitDepth?.takeIf { it > 0 }
                    ?: ctrl?.activeFormat?.bitResolution
                    ?: decodedFormat.bitDepth.takeIf { it > 0 }
                    ?: 16
                outCh = directRoute?.channels?.takeIf { it > 0 } ?: chCount
            }
            usbTransportSwitching -> {
                effectiveRouteId = "usb_exclusive_dac"
                effectiveRouteLabel = "USB 独占直通 · 切换中 ($devName)"
                systemMixer = false
                outRate = ctrl?.sampleRateHz?.takeIf { it > 0 }
                    ?: decodedFormat.sampleRateHz.takeIf { it > 0 }
                    ?: 48000
                outBits = ctrl?.activeFormat?.bitResolution
                    ?: decodedFormat.bitDepth.takeIf { it > 0 }
                    ?: 16
                outCh = chCount
            }
            outputMode == OutputMode.USB_HIFI && connected -> {
                effectiveRouteId = "system_usb_hifi"
                effectiveRouteLabel = "Android 系统 USB 输出 ($devName)"
                systemMixer = true
                outRate = halRate
                outBits = decodedFormat.bitDepth.takeIf { it > 0 } ?: 16
                outCh = decodedFormat.channels.takeIf { it > 0 } ?: 2
            }
            else -> {
                effectiveRouteId = "system_mixer"
                effectiveRouteLabel = if (connected) "Android 系统混音器 ($devName)" else "Android 系统混音器"
                systemMixer = true
                outRate = halRate
                outBits = decodedFormat.bitDepth.takeIf { it > 0 } ?: 16
                outCh = 2
            }
        }

        val routeDiagnosticKey = when (val r = route) {
            is UsbAudioManager.PlaybackRoute.Direct ->
                "direct:${r.bitDepth}:${r.sampleRateHz}:${r.channels}"
            is UsbAudioManager.PlaybackRoute.Fallback ->
                "fallback:${r.bitDepth}:${r.sampleRateHz}:${r.channels}"
            else -> "switching"
        }
        if (routeDiagnosticKey != lastRouteDiagnosticKey) {
            lastRouteDiagnosticKey = routeDiagnosticKey
            UsbDiagnosticsLedger.record(
                category = "route",
                level = if (route is UsbAudioManager.PlaybackRoute.Fallback) "WARN" else "INFO",
                message = "Playback route: $routeDiagnosticKey",
                fields = mapOf(
                    "mode" to outputMode.id,
                    "claimed" to claimed,
                    "exclusiveRequested" to exclusiveSessionRequested,
                    "systemFallbackActive" to systemFallbackActive,
                    "urbsSubmitted" to (stats?.urbsSubmitted ?: 0),
                    "systemMixer" to systemMixer,
                    "bitPerfect" to directActive,
                ),
            )
        }

        val decRate = decodedFormat.sampleRateHz.takeIf { it > 0 } ?: outRate
        val decBits = decodedFormat.bitDepth.takeIf { it > 0 } ?: outBits
        val sinkInRaw = usbAudioManager.currentSinkInputFormat()
        val sinkInput = DecodedPcmFormat(
            sampleRateHz = sinkInRaw[0],
            bitDepth = sinkInRaw[1],
            channels = sinkInRaw[2],
            pcmEncoding = sinkInRaw[3],
        )
        val resampling = decRate > 0 && outRate > 0 && decRate != outRate
        val effectiveDsp = !bypassWanted && dspActive
        val swGain = !bypassWanted && (kotlin.math.abs(replayGainValue - 1.0) > 1e-4 || playerVolumeValue < 0.999f)
        val effectiveAutomix = !shouldSuppressAutomixOverlap() && automixEnabled

        val bitPerfectHolds: Boolean
        val bitPerfectVerdictReason: String
        when {
            compatibleChannelActive -> {
                bitPerfectHolds = false
                bitPerfectVerdictReason = "非 Bit-Perfect：当前处于 WebView 兼容播放通道"
            }
            outputMode == OutputMode.AUTO -> {
                bitPerfectHolds = false
                bitPerfectVerdictReason = "非 Bit-Perfect：当前为自动输出模式，经过 Android 系统音频混音器"
            }
            outputMode == OutputMode.USB_HIFI -> {
                bitPerfectHolds = false
                bitPerfectVerdictReason = "系统 USB 路由与混音行为尚未确认，不能判定为 Bit-Perfect；可选择独占模式"
            }
            outputMode == OutputMode.USB_EXCLUSIVE -> {
                when {
                    !hifiEntitled -> {
                        bitPerfectHolds = false
                        bitPerfectVerdictReason = "非 Bit-Perfect：尚未激活听屿 Hi-Fi Pro 权益"
                    }
                    firstDevice == null -> {
                        bitPerfectHolds = false
                        bitPerfectVerdictReason = "非 Bit-Perfect：未连接支持 UAC 1.0/2.0/3.0 的 USB DAC（已安全回退系统输出）"
                    }
                    !hasPerm -> {
                        bitPerfectHolds = false
                        bitPerfectVerdictReason = "非 Bit-Perfect：尚未授予 USB 设备访问权限（点击上方授权后生效）"
                    }
                    !directActive -> {
                        bitPerfectHolds = false
                        bitPerfectVerdictReason = when {
                            fallbackReason.isNotBlank() -> "非 Bit-Perfect：$fallbackReason"
                            route is UsbAudioManager.PlaybackRoute.Fallback ->
                                "非 Bit-Perfect：当前曲目已回退 Android 系统输出"
                            directRoute != null ->
                                "非 Bit-Perfect：USB 独占直通已建立，正在等待首帧 PCM/URB 确认"
                            route is UsbAudioManager.PlaybackRoute.Switching ->
                                "非 Bit-Perfect：USB 独占输出正在切换曲目，等待新格式协商完成"
                            else ->
                                "非 Bit-Perfect：USB 独占会话待激活或当前曲目开始播放时自动接管"
                        }
                    }
                    processingMode == ProcessingMode.DSP_ENHANCED || effectiveDsp -> {
                        bitPerfectHolds = false
                        bitPerfectVerdictReason = "非 Bit-Perfect（已启用听屿音效 / DSP 增强，通过 USB 独占输出）"
                    }
                    decodedFormat.sampleRateHz <= 0 || decodedFormat.channels <= 0 ||
                        decodedFormat.pcmEncoding !in listOf(C.ENCODING_PCM_16BIT, C.ENCODING_PCM_24BIT, C.ENCODING_PCM_32BIT) ||
                        decodedFormat.bitDepth != outBits || decodedFormat.channels != outCh ||
                        (sinkInput.bitDepth in listOf(16, 24, 32) && sinkInput.bitDepth != outBits) -> {
                        bitPerfectHolds = false
                        bitPerfectVerdictReason =
                            if (sinkInput.bitDepth in listOf(16, 24, 32) && sourceFormat.confirmed && sourceFormat.bitDepth > sinkInput.bitDepth) {
                                "非 Bit-Perfect：解码输出为 ${sinkInput.bitDepth}-bit（源文件 ${sourceFormat.bitDepth}-bit，DAC 实际输出 ${outBits}-bit）"
                            } else if (vid == 0x0a12 && pid == 0x4007 && sinkInput.bitDepth == 16 &&
                                decodedFormat.bitDepth == 16 && outBits == 24 && decRate == 44100 &&
                                outRate == decRate && outCh == 2 && decodedFormat.channels == outCh) {
                                "USB 独占：ATX001 使用 24-bit 传输，16-bit PCM 无损补零"
                            } else {
                                "非 Bit-Perfect：PCM 格式未确认或发生位深/声道转换"
                            }
                    }
                    ctrl?.feedbackRateMismatchHz != null || ctrl?.activeFormat?.needsImplicitFeedback == true -> {
                        bitPerfectHolds = false
                        bitPerfectVerdictReason = "非 Bit-Perfect：设备反馈时钟不一致或需要尚不支持的隐式反馈"
                    }
                    resampling -> {
                        bitPerfectHolds = false
                        bitPerfectVerdictReason = "非 Bit-Perfect：音源采样率 (${decRate}Hz) 与 DAC 当前硬件采样率 (${outRate}Hz) 不一致"
                    }
                    swGain -> {
                        bitPerfectHolds = false
                        bitPerfectVerdictReason = "非 Bit-Perfect：软件增益或音量衰减已介入"
                    }
                    else -> {
                        bitPerfectHolds = true
                        bitPerfectVerdictReason = "Bit-Perfect 原始直通已生效（绕过 Android 混音器、零重采样、零 DSP 改动）"
                    }
                }
            }
            else -> {
                bitPerfectHolds = false
                bitPerfectVerdictReason = "非 Bit-Perfect"
            }
        }

        val exclusiveConfigured = outputMode == OutputMode.USB_EXCLUSIVE && hifiEntitled
        val exclusiveSessionState = when {
            outputMode != OutputMode.USB_EXCLUSIVE -> "disabled"
            !hifiEntitled -> "not_entitled"
            compatibleChannelActive -> "compatible_channel_fallback"
            !connected -> if (fallbackBlocked) "paused_fallback_blocked" else "waiting_device"
            !hasPerm -> if (lastUsbFailureCode == "permission_denied") "permission_denied" else "waiting_permission"
            directActive -> "active"
            usbTransportActive -> "transport_confirming"
            usbTransportSwitching -> "switching"
            lastUsbFailureCode.isNotEmpty() && (fallbackBlocked || route is UsbAudioManager.PlaybackRoute.Fallback) -> "claim_or_stream_failed"
            fallbackBlocked -> "paused_fallback_blocked"
            !exclusiveSessionRequested -> "disarmed_after_detach"
            else -> "waiting_activation"
        }

        _snapshot.value = LivePipelineSnapshot(
            outputMode = outputMode,
            effectiveRouteId = effectiveRouteId,
            effectiveRouteLabel = effectiveRouteLabel,
            processingMode = processingMode,
            autoMatchSampleRate = autoMatchSampleRate,
            hardwareVolumeEnabled = hardwareVolumeEnabled,
            attachPolicy = attachPolicy,
            detachPolicy = detachPolicy,
            fallbackPolicy = fallbackPolicy,
            deviceConnected = connected,
            deviceName = devName,
            vendorId = vid,
            productId = pid,
            uacVersion = uacVer,
            hasUsbPermission = hasPerm,
            interfaceClaimed = claimed,
            supportedSampleRates = ratesSet.toList(),
            supportedBitDepths = bitsSet.toList(),
            supportedChannels = chCount,
            syncTypeLabel = syncLabel,
            hardwareVolumeSupported = ctrl?.volumeRange != null && ctrl.volume != null,
            hardwareVolumeDb = ctrl?.volume,
            hardwareVolumeRangeDb = ctrl?.volumeRange,
            hardwareMuted = ctrl?.muted == true,
            maxVolumePercent = usbPrefs.maxVolumePercent,
            sourceFormat = sourceFormat,
            decodedFormat = decodedFormat,
            sinkInputFormat = sinkInput,
            processingBitDepth = decBits,
            finalOutputSampleRateHz = outRate,
            finalOutputBitDepth = outBits,
            finalOutputChannels = outCh,
            dspActive = effectiveDsp,
            userDspConfigured = userDspConfigured,
            resamplingActive = resampling,
            softwareGainActive = swGain,
            systemMixerActive = systemMixer,
            automixActive = effectiveAutomix,
            compatibleChannelActive = compatibleChannelActive,
            bitPerfectActive = bitPerfectHolds,
            bitPerfectBypassActive = isBitPerfectBypassRequired(),
            bitPerfectReason = bitPerfectVerdictReason,
            fallbackReason = fallbackReason,
            hifiProEntitled = hifiEntitled,
            entitlementScope = ent.effectiveEntitlementScope(nowMs),
            hifiIsLifetime = ent.hifiIsLifetime || (hifiEntitled && ent.hifiExpiresAtMs == 0L),
            hifiExpiresAtMs = ent.hifiExpiresAtMs,
            pipelineStats = stats,
            systemUsbConnected = systemUsbConnected,
            systemUsbDeviceName = systemUsbDeviceName,
            android14BitPerfectSupported = android14BitPerfectSupported,
            exclusiveConfigured = exclusiveConfigured,
            exclusiveSessionRequested = exclusiveSessionRequested,
            exclusiveSessionState = exclusiveSessionState,
            lastUsbFailureCode = lastUsbFailureCode,
            lastUsbFailureDetail = lastUsbFailureDetail,
            supportsExclusive = caps?.let { parsed ->
                parsed.topology.formats.isNotEmpty() &&
                    parsed.interfaces.any { it.role == org.ostrichbat2k.usbdac.protocol.UsbInterfaceInfo.Role.STREAMING }
            },
            usbExclusiveReason = when {
                caps == null -> "topologyNotParsed"
                caps.topology.formats.isEmpty() || caps.interfaces.none {
                    it.role == org.ostrichbat2k.usbdac.protocol.UsbInterfaceInfo.Role.STREAMING
                } -> "noAudioStreamingInterface"
                else -> "supportedByParsedPlaybackTopology"
            },
        )
    }

    companion object {
        private const val PREFS_NAME = "tingyu_usb_audio_output_prefs_v1"
        private const val KEY_OUTPUT_MODE = "output_mode"
        private const val KEY_PROCESSING_MODE = "processing_mode"
        private const val KEY_AUTO_MATCH_SAMPLE_RATE = "auto_match_sample_rate"
        private const val KEY_HARDWARE_VOLUME_ENABLED = "hardware_volume_enabled"
        private const val KEY_HARDWARE_VOLUME_DB = "hardware_volume_db"
        private const val KEY_VOLUME_STEP_PERCENT = "volume_step_percent"
        private const val KEY_MAX_VOLUME_PERCENT = "max_volume_percent"
        private const val KEY_MANUAL_RELEASE_CONTROL = "manual_release_control"
        private const val KEY_ATTACH_POLICY = "attach_policy"
        private const val KEY_DETACH_POLICY = "detach_policy"
        private const val KEY_FALLBACK_POLICY = "fallback_policy"

        private val STANDARD_RATES = listOf(44100, 48000, 88200, 96000, 176400, 192000, 352800, 384000, 705600, 768000)

        @Volatile
        private var instance: AudioOutputManager? = null

        @JvmStatic
        fun get(context: Context): AudioOutputManager {
            return instance ?: synchronized(this) {
                instance ?: AudioOutputManager(context.applicationContext).also { instance = it }
            }
        }
    }
}
