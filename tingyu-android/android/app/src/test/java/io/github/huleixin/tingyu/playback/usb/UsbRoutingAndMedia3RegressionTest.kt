package io.github.huleixin.tingyu.playback.usb

import android.content.Context
import android.hardware.usb.UsbDevice
import android.media.AudioFormat
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.PlaybackParameters
import androidx.media3.exoplayer.audio.AudioOutput
import androidx.media3.exoplayer.audio.AudioOutputProvider
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.UsbPcmAudioSink
import androidx.test.core.app.ApplicationProvider
import io.github.huleixin.tingyu.playback.PcmEqualizerProcessor
import io.github.huleixin.tingyu.playback.PlaybackSpectrumProcessor
import io.github.huleixin.tingyu.pro.ProAuthStore
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.ostrichbat2k.usbdac.UsbAudioManager
import org.ostrichbat2k.usbdac.discovery.UsbAudioDevice
import org.ostrichbat2k.usbdac.streaming.RoutingAudioSink
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import java.io.ByteArrayOutputStream
import java.lang.reflect.Proxy
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.time.Duration
import java.util.Random

// Software-only integration: real Media3 buffering/processors, simulated outputs and USB devices.
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class UsbRoutingAndMedia3RegressionTest {
    private val context: Context get() = ApplicationProvider.getApplicationContext()
    private fun format(encoding: Int, rate: Int = 96000) = Format.Builder()
        .setSampleMimeType("audio/raw").setPcmEncoding(encoding).setSampleRate(rate).setChannelCount(2).build()
    private fun defaultValue(type: Class<*>): Any? = when (type) {
        java.lang.Boolean.TYPE -> false
        java.lang.Integer.TYPE -> 0
        java.lang.Long.TYPE -> 0L
        java.lang.Float.TYPE -> 1f
        else -> null
    }
    private inline fun <reified T> proxy(crossinline body: (String, Array<out Any?>?) -> Any?): T =
        Proxy.newProxyInstance(T::class.java.classLoader, arrayOf(T::class.java)) { obj, method, args ->
            when (method.name) {
                "equals" -> obj === args?.get(0)
                "hashCode" -> System.identityHashCode(obj)
                "toString" -> "Simulated audio endpoint"
                else -> body(method.name, args) ?: defaultValue(method.returnType)
            }
        } as T

    private fun runSink(encoding: Int, bypass: Boolean): Pair<ByteArray, ByteArray> {
        val bytes = ByteArray(240 * 2 * when (encoding) { C.ENCODING_PCM_16BIT -> 2; C.ENCODING_PCM_24BIT -> 3; else -> 4 })
        Random(7347).nextBytes(bytes) // low bits catch 32-bit -> float truncation
        val captured = ByteArrayOutputStream()
        val output = proxy<AudioOutput> { name, args -> when (name) {
            "write" -> { val b = args!![0] as ByteBuffer; val out = ByteArray(b.remaining()); b.get(out); captured.write(out); true }
            "getAudioSessionId" -> 1
            "getSampleRate" -> 96000
            "getBufferSizeInFrames" -> 4096L
            "getPlaybackParameters" -> PlaybackParameters.DEFAULT
            "canReuseAudioOutput" -> true
            else -> null
        } }
        val provider = proxy<AudioOutputProvider> { name, args -> when (name) {
            "getFormatSupport" -> {
                assertEquals(encoding, (args!![0] as AudioOutputProvider.FormatConfig).format.pcmEncoding)
                AudioOutputProvider.FormatSupport.Builder().setFormatSupportLevel(AudioOutputProvider.FORMAT_SUPPORTED_DIRECTLY).build()
            }
            "getOutputConfig" -> {
                val f = (args!![0] as AudioOutputProvider.FormatConfig).format
                assertEquals(encoding, f.pcmEncoding)
                AudioOutputProvider.OutputConfig.Builder().setEncoding(f.pcmEncoding).setSampleRate(f.sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).setAudioSessionId(1).build()
            }
            "getAudioOutput" -> output
            else -> null
        } }
        val eq = PcmEqualizerProcessor().apply {
            configure(org.json.JSONObject().put("enabled", true).put("headroomDb", -3), 0.5)
            setBitPerfectBypass(bypass)
        }
        val spectrum = PlaybackSpectrumProcessor { }.apply { setEnabled(true) }
        val sink = UsbPcmAudioSink.Builder(context).setEnableFloatOutput(true)
            .setAudioOutputProvider(provider).setAudioProcessors(arrayOf(eq, spectrum)).build()
        try {
            assertEquals(AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY, sink.getFormatSupport(format(encoding)))
            sink.configure(format(encoding), 0, null)
            sink.setPlaybackParameters(PlaybackParameters(1.5f, 0.8f))
            sink.setSkipSilenceEnabled(true)
            assertEquals(PlaybackParameters.DEFAULT, sink.playbackParameters)
            assertFalse(sink.skipSilenceEnabled)
            sink.play()
            val buffer = ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.LITTLE_ENDIAN).put(bytes)
            buffer.flip()
            repeat(10) { if (buffer.hasRemaining()) sink.handleBuffer(buffer, 0L, 1) }
            assertFalse("Real Media3 sink must consume input", buffer.hasRemaining())
            return bytes to captured.toByteArray()
        } finally {
            sink.release()
            PlaybackSpectrumProcessor::class.java.getDeclaredMethod("close").apply { isAccessible = true }.invoke(spectrum)
        }
    }

    @Test fun realMedia3SinkPreserves16Packed24And32BitLowBits() {
        for (encoding in listOf(C.ENCODING_PCM_16BIT, C.ENCODING_PCM_24BIT, C.ENCODING_PCM_32BIT)) {
            val (input, output) = runSink(encoding, true)
            assertArrayEquals("PCM must survive actual sink configuration and write", input, output)
        }
    }

    @Test fun realMedia3SinkRunsDspAt24And32Bits() {
        for (encoding in listOf(C.ENCODING_PCM_24BIT, C.ENCODING_PCM_32BIT)) {
            val (input, output) = runSink(encoding, false)
            assertEquals(input.size, output.size)
            assertFalse("Native-depth DSP must actually change samples", input.contentEquals(output))
        }
    }

    @Test fun fallbackGuardBlocksFirstSampleAndAllowsExplicitRecovery() {
        var writes = 0; var allowed = false; var plays = 0
        val fallback = proxy<AudioSink> { name, args -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "play" -> { plays++; null }
            "handleBuffer" -> { writes++; (args!![0] as ByteBuffer).position((args[0] as ByteBuffer).limit()); true }
            else -> null
        } }
        val manager = proxy<UsbAudioManager> { _, _ -> null }
        val routing = RoutingAudioSink(manager, fallback, allowFallback = { allowed })
        routing.configure(format(C.ENCODING_PCM_16BIT), 0, null); routing.play()
        val input = ByteBuffer.allocateDirect(32)
        assertFalse(routing.handleBuffer(input, 0, 1)); assertEquals(0, writes); assertEquals(0, plays)
        allowed = true; routing.play()
        assertTrue(routing.handleBuffer(input, 0, 1)); assertEquals(1, writes); assertEquals(1, plays)
    }

    @Test fun promotedDeckCanUpgradeAndWarmDeckNeverClaimsUsb() {
        var owner = false; var activation = 0; var usbWrites = 0; var systemWrites = 0
        val usb = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> { usbWrites++; true }
            else -> null
        } }
        val fallback = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> { systemWrites++; true }
            else -> null
        } }
        val manager = proxy<UsbAudioManager> { name, _ -> when (name) {
            "resolveActiveSink" -> { activation++; usb }
            else -> null
        } }
        val routing = RoutingAudioSink(manager, fallback, canUseUsb = { owner })
        routing.configure(format(C.ENCODING_PCM_16BIT), 0, null); routing.play()
        routing.handleBuffer(ByteBuffer.allocateDirect(16), 0, 1)
        assertEquals(0, activation); assertEquals(1, systemWrites)
        owner = true
        routing.handleBuffer(ByteBuffer.allocateDirect(16), 0, 1)
        assertEquals(1, usbWrites)
        owner = false
        routing.handleBuffer(ByteBuffer.allocateDirect(16), 0, 1)
        assertEquals(2, systemWrites)
    }

    @Test fun deferredTrackSwitchRechecksRevokedUsbTarget() {
        var entitled = true; var live: AudioSink? = null; var staleConfigures = 0; var systemWrites = 0
        val oldUsb = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "hasPendingData" -> true
            else -> null
        } }
        val newUsb = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "configure" -> { staleConfigures++; null }
            else -> null
        } }
        val fallback = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> { systemWrites++; true }
            else -> null
        } }
        val manager = proxy<UsbAudioManager> { name, _ -> if (name == "resolveActiveSink") live else null }
        val routing = RoutingAudioSink(manager, fallback, canUseUsb = { entitled })
        live = oldUsb
        routing.configure(format(C.ENCODING_PCM_16BIT), 0, null); routing.play()
        live = newUsb
        routing.configure(format(C.ENCODING_PCM_24BIT), 0, null)
        entitled = false; live = null
        assertTrue(routing.handleBuffer(ByteBuffer.allocateDirect(24), 0, 1))
        assertEquals(0, staleConfigures); assertEquals(1, systemWrites)
    }

    private fun withHost(block: (AudioOutputManager, ProAuthStore) -> Unit) {
        context.getSharedPreferences("tingyu_usb_audio_output_prefs_v1", Context.MODE_PRIVATE).edit().clear().commit()
        val store = ProAuthStore(context)
        store.saveEntitlement(ProEntitlementRecord(isPro = true, tier = "pro", isLifetime = true,
            hifiProActive = true, hifiIsLifetime = true, aiCallsRemaining = 17))
        val constructor = AudioOutputManager::class.java.getDeclaredConstructor(Context::class.java).apply { isAccessible = true }
        val host = constructor.newInstance(context)
        try { block(host, store) } finally {
            val hostStore = ReflectionHelpers.getField<ProAuthStore>(host, "proStore")
            val hostPrefs = ReflectionHelpers.getField<android.content.SharedPreferences>(hostStore, "prefs")
            hostPrefs.unregisterOnSharedPreferenceChangeListener(ReflectionHelpers.getField(host, "entitlementObserver"))
            ReflectionHelpers.getField<android.os.Handler>(host, "mainHandler").removeCallbacksAndMessages(null)
            ReflectionHelpers.getField<CoroutineScope>(host, "scope").cancel()
            host.usbAudioManager.shutdownExecutorsForTest()
        }
    }

    @Test fun entitlementRevocationBlocksFallbackAndPreservesSoundProAndAi() = withHost { host, store ->
        assertTrue(host.setOutputMode(AudioOutputManager.OutputMode.USB_EXCLUSIVE).getBoolean("ok"))
        store.saveEntitlement(store.loadEntitlement().copy(hifiProActive = false))
        shadowOf(Looper.getMainLooper()).idle()
        assertFalse(host.isHifiProEntitled()); assertFalse(host.allowSystemFallback())
        assertNull(host.usbAudioManager.resolveActiveSink(false))
        assertTrue(store.loadEntitlement().isCurrentlyPro()); assertEquals(17, store.loadEntitlement().aiCallsRemaining)
        host.setOutputMode(AudioOutputManager.OutputMode.AUTO)
        assertTrue(host.allowSystemFallback())
    }

    @Test fun expiryTimerDisablesExclusiveWithoutAnyUserSettingChange() = withHost { host, store ->
        store.saveEntitlement(store.loadEntitlement().copy(hifiIsLifetime = false, hifiExpiresAtMs = System.currentTimeMillis() + 1500))
        shadowOf(Looper.getMainLooper()).idle()
        host.setOutputMode(AudioOutputManager.OutputMode.USB_EXCLUSIVE)
        // Android Handler uses uptime, but entitlement deadlines use wall time. Advance both.
        Thread.sleep(1600)
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2))
        assertFalse(host.isHifiProEntitled()); assertFalse(host.isBitPerfectBypassRequired())
        assertFalse(host.allowSystemFallback())
    }

    @Test fun systemUsbCannotClaimBitPerfectAndPausePolicyBlocksNoDevice() = withHost { host, _ ->
        host.setOutputMode(AudioOutputManager.OutputMode.USB_HIFI)
        assertFalse(host.snapshot.value.bitPerfectActive); assertTrue(host.snapshot.value.systemMixerActive)
        host.setFallbackPolicy(AudioOutputManager.FallbackPolicy.PAUSE_AND_NOTIFY)
        host.setOutputMode(AudioOutputManager.OutputMode.USB_EXCLUSIVE)
        assertFalse(host.allowSystemFallback())
        host.setFallbackPolicy(AudioOutputManager.FallbackPolicy.AUTO_FALLBACK)
        host.setOutputMode(AudioOutputManager.OutputMode.USB_EXCLUSIVE)
        assertTrue(host.allowSystemFallback()); assertFalse(host.isBitPerfectBypassRequired())
    }

    private fun device(name: String, authorized: Boolean): UsbAudioDevice {
        val readerType = Class.forName("android.hardware.usb.IUsbSerialReader")
        val reader = Proxy.newProxyInstance(readerType.classLoader, arrayOf(readerType)) { _, _, _ -> null }
        val constructor = UsbDevice::class.java.declaredConstructors.first { it.parameterCount == 16 }.apply { isAccessible = true }
        val dev = constructor.newInstance(name, 1, 2, 1, 0, 0, "Simulator", "Simulated DAC", "1.0",
            emptyArray<android.hardware.usb.UsbConfiguration>(), reader, true, false, false, false, false) as UsbDevice
        return UsbAudioDevice(dev, authorized)
    }

    private fun transition(host: AudioOutputManager, devices: List<UsbAudioDevice>) {
        AudioOutputManager::class.java.getDeclaredMethod("handleUsbDeviceListTransition", List::class.java)
            .apply { isAccessible = true }.invoke(host, devices)
    }

    @Test fun hotplugManualPromptAndPermissionDenialNeverArmExclusive() = withHost { host, _ ->
        host.setOutputMode(AudioOutputManager.OutputMode.USB_EXCLUSIVE)
        host.setOutputMode(AudioOutputManager.OutputMode.AUTO)
        host.setAttachPolicy(AudioOutputManager.PlugAttachPolicy.MANUAL)
        transition(host, listOf(device("/usb/manual", true)))
        assertEquals(AudioOutputManager.OutputMode.AUTO, host.snapshot.value.outputMode)
        host.setAttachPolicy(AudioOutputManager.PlugAttachPolicy.PROMPT)
        transition(host, listOf(device("/usb/prompt", true)))
        assertEquals(AudioOutputManager.OutputMode.AUTO, host.snapshot.value.outputMode)
        host.setAttachPolicy(AudioOutputManager.PlugAttachPolicy.AUTO_SWITCH)
        transition(host, listOf(device("/usb/denied", false)))
        assertEquals(AudioOutputManager.OutputMode.AUTO, host.snapshot.value.outputMode)
    }

    @Test fun autoSwitchRequiresNewAuthorizationAndDetachDoesNotRearmOnStats() = withHost { host, _ ->
        host.setOutputMode(AudioOutputManager.OutputMode.USB_EXCLUSIVE)
        host.setOutputMode(AudioOutputManager.OutputMode.AUTO)
        host.setAttachPolicy(AudioOutputManager.PlugAttachPolicy.AUTO_SWITCH)
        val a = device("/usb/a", false); val b = device("/usb/b", true)
        transition(host, listOf(a))
        assertEquals(AudioOutputManager.OutputMode.AUTO, host.snapshot.value.outputMode)
        transition(host, listOf(a.copy(hasPermission = true), b))
        assertEquals(AudioOutputManager.OutputMode.USB_EXCLUSIVE, host.snapshot.value.outputMode)
        var pauses = 0; host.onDetachPauseRequired = { pauses++ }
        transition(host, listOf(b)) // identity removal matters even while another DAC remains
        transition(host, listOf(b)); transition(host, listOf(b)) // stats/control emissions
        assertEquals(1, pauses); assertFalse(host.isBitPerfectBypassRequired())
        assertFalse(host.allowSystemFallback())
    }

    @Test fun compatibleDecoderReleasesExclusiveGateAndRestoresDsp() = withHost { host, _ ->
        host.setOutputMode(AudioOutputManager.OutputMode.USB_EXCLUSIVE)
        assertTrue(host.isBitPerfectBypassRequired())
        var bypass: Boolean? = null; host.onOutputConfigChanged = { bypass = it }
        host.notifySourceAndDecodedFormat(null, null, true, true, 0.5, 0.6f, false, true)
        assertFalse(host.isBitPerfectBypassRequired()); assertEquals(false, bypass)
        val prefs = ReflectionHelpers.getField<org.ostrichbat2k.usbdac.UsbDacPreferences>(host, "usbPrefs")
        assertFalse(prefs.enabled); assertNull(host.usbAudioManager.resolveActiveSink(false))
        host.notifySourceAndDecodedFormat(null, format(C.ENCODING_PCM_24BIT), false, true, 1.0, 1f, false, false)
        assertTrue(prefs.enabled); assertTrue(host.isBitPerfectBypassRequired())
    }

    @Test fun fatalUsbWriteRetriesSameBytesOnlyThroughAllowedFallback() {
        var allowed = false; var fatal = 0; var systemWrites = 0
        val usb = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> throw AudioSink.WriteException(-1, format(C.ENCODING_PCM_16BIT), false)
            else -> null
        } }
        val fallback = proxy<AudioSink> { name, args -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> { systemWrites++; (args!![0] as ByteBuffer).position((args[0] as ByteBuffer).limit()); true }
            else -> null
        } }
        val manager = proxy<UsbAudioManager> { name, _ -> when (name) {
            "resolveActiveSink" -> usb
            "notifyStreamFatalError" -> { fatal++; null }
            else -> null
        } }
        val routing = RoutingAudioSink(manager, fallback, allowFallback = { allowed })
        routing.configure(format(C.ENCODING_PCM_16BIT), 0, null); routing.play()
        val input = ByteBuffer.allocateDirect(32)
        assertFalse(routing.handleBuffer(input, 0, 1)); assertEquals(0, input.position()); assertEquals(1, fatal)
        assertFalse(routing.handleBuffer(input, 0, 1)); assertEquals(0, systemWrites)
        allowed = true
        assertTrue(routing.handleBuffer(input, 0, 1)); assertEquals(1, systemWrites); assertEquals(1, fatal)
    }

    @Test fun disabledAutoRateRejectsDifferentClockAndVolumePreferenceReachesDriver() = withHost { host, _ ->
        val dev = device("/usb/rate", true).device
        val iface = android.hardware.usb.UsbInterface::class.java.getDeclaredConstructor(
            Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, String::class.java,
            Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, Int::class.javaPrimitiveType
        ).newInstance(1, 0, "Simulated interface", 1, 2, 0)
        val connection = android.hardware.usb.UsbDeviceConnection::class.java.getDeclaredConstructor(UsbDevice::class.java).newInstance(dev)
        val fmt = org.ostrichbat2k.usbdac.protocol.UacStreamFormat(1, 24, 3, 0, 1, 1024, sampleRates = listOf(48000, 96000))
        val topology = org.ostrichbat2k.usbdac.protocol.UacPlaybackTopology(1, 0, 1, 1, -1, -1, -1, -1, -1, 0, 0, 2, listOf(fmt))
        val session = org.ostrichbat2k.usbdac.protocol.UsbAudioSession(dev, connection, topology, iface, mapOf(1 to iface))
        val ctrl = org.ostrichbat2k.usbdac.control.UsbControlState("Simulated DAC", listOf(fmt), fmt, 48000, null, null, null, emptyList(), emptyMap(), null, emptyList())
        val manager = proxy<UsbAudioManager> { name, _ -> if (name == "getControlState") MutableStateFlow(ctrl) else null }
        val prefs = ReflectionHelpers.getField<org.ostrichbat2k.usbdac.UsbDacPreferences>(host, "usbPrefs")
        val provider = org.ostrichbat2k.usbdac.streaming.UsbAudioOutputProvider(manager, session, prefs)
        fun supported(rate: Int) = provider.getFormatSupport(AudioOutputProvider.FormatConfig.Builder(
            format(C.ENCODING_PCM_24BIT, rate)).build()).supportLevel != AudioOutputProvider.FORMAT_UNSUPPORTED
        assertTrue(supported(96000))
        host.setAutoMatchSampleRate(false)
        assertFalse(supported(96000)); assertTrue(supported(48000))
        host.setAutoMatchSampleRate(true); assertTrue(supported(96000))
        host.setHardwareVolumeEnabled(false); assertFalse(prefs.hardwareVolumeEnabled)
        prefs.volumeDb = -9000
        host.usbAudioManager.setVolume(-1000)
        assertEquals(-9000, prefs.volumeDb)
    }
}
