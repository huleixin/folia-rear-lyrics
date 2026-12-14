package io.github.huleixin.tingyu.playback.usb

import android.content.Context
import android.hardware.usb.UsbDevice
import android.media.AudioFormat
import android.os.Looper
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.runComposeUiTest
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.PlaybackParameters
import androidx.media3.exoplayer.audio.AudioOutput
import androidx.media3.exoplayer.audio.AudioOutputProvider
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.audio.UsbPcmAudioSink
import androidx.test.core.app.ApplicationProvider
import io.github.huleixin.tingyu.chrome.UsbAudioSettingsPage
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
import org.ostrichbat2k.usbdac.UsbDacPreferences
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutput
import org.ostrichbat2k.usbdac.SessionState
import org.ostrichbat2k.usbdac.activation.UsbDacActivator
import org.ostrichbat2k.usbdac.claim.UsbClaimController
import org.ostrichbat2k.usbdac.control.UsbControlWriter
import org.ostrichbat2k.usbdac.protocol.UacPlaybackTopology
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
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
            "isEnded" -> true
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

    @Test fun takeoverFinishesAnOutstandingSystemWriteAndCanBeWithdrawnWhileDraining() {
        var available = false
        var pending = true
        var drained = false
        var systemWrites = 0
        var flushes = 0
        val usb = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> fail("Detached DAC received PCM")
            else -> null
        } }
        val system = proxy<AudioSink> { name, args -> when (name) {
            "handleBuffer" -> {
                assertFalse("Stopped output was reused without a flush", drained)
                val pcm = args!![0] as ByteBuffer
                systemWrites++
                if (systemWrites == 1) { pcm.position(4); false } else { pcm.position(pcm.limit()); true }
            }
            "playToEndOfStream" -> { drained = true; null }
            "hasPendingData" -> pending
            "isEnded" -> drained && !pending
            "flush" -> { drained = false; flushes++; null }
            else -> null
        } }
        val manager = proxy<UsbAudioManager> { name, _ -> if (name == "resolveActiveSink" && available) usb else null }
        val routing = RoutingAudioSink(manager, system)
        routing.configure(format(C.ENCODING_PCM_16BIT, 44100), 0, null)
        routing.play()
        val old = ByteBuffer.allocateDirect(16)
        assertFalse(routing.handleBuffer(old, 0, 1))
        available = true
        assertTrue(routing.handleBuffer(old, 0, 1))
        assertEquals(0, old.remaining())
        val next = ByteBuffer.allocateDirect(16)
        assertFalse(routing.handleBuffer(next, 90, 1))
        assertEquals(0, next.position())
        available = false
        pending = false
        assertTrue(routing.handleBuffer(next, 90, 1))
        assertEquals(1, flushes)
        assertEquals(3, systemWrites)
        routing.release()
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

    /**
     * The exact regression behind TY-4e5b78d1: a long queue with mixed rates used to release the
     * USB AudioOutput (and therefore the raw interface claim) on every format change, then race
     * Android's USB-audio HAL to reclaim it for the next track. That produced real dropouts/full
     * relocks and made the route/claim state visibly flap. This drives the real Media3 sink through
     * 20 consecutive configure/flush/write cycles using a simulated USB endpoint.
     */
    @Test fun twentyTrackMixedRateRunKeepsClaimAndNeverWritesFallback() {
        var claimReleases = 0
        var claimHeld = true
        var providerReleases = 0
        var outputBuilds = 0
        var outputFlushes = 0
        var outputReleases = 0
        var currentRate = 96000
        lateinit var manager: UsbAudioManager
        lateinit var usbSink: AudioSink

        val output = proxy<AudioOutput> { name, args -> when (name) {
            "write" -> { val b = args!![0] as ByteBuffer; b.position(b.limit()); true }
            "canReuseAudioOutput" -> {
                val current = args!![0] as AudioOutputProvider.OutputConfig
                val next = args[2] as AudioOutputProvider.OutputConfig
                current.encoding == next.encoding && current.sampleRate == next.sampleRate &&
                    current.channelMask == next.channelMask
            }
            "flush" -> { outputFlushes++; null }
            "release" -> { outputReleases++; null }
            "getAudioSessionId" -> 1
            "getSampleRate" -> currentRate
            "getBufferSizeInFrames" -> 4096L
            "getPlaybackParameters" -> PlaybackParameters.DEFAULT
            "isOffloadedPlayback" -> false
            "isStalled" -> false
            else -> null
        } }
        val provider = proxy<AudioOutputProvider> { name, args -> when (name) {
            "getFormatSupport" ->
                AudioOutputProvider.FormatSupport.Builder()
                    .setFormatSupportLevel(AudioOutputProvider.FORMAT_SUPPORTED_DIRECTLY).build()
            "getOutputConfig" -> {
                val f = (args!![0] as AudioOutputProvider.FormatConfig).format
                AudioOutputProvider.OutputConfig.Builder()
                    .setEncoding(f.pcmEncoding).setSampleRate(f.sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).setAudioSessionId(1).build()
            }
            "getAudioOutput" -> {
                currentRate = (args!![0] as AudioOutputProvider.OutputConfig).sampleRate
                outputBuilds++
                output
            }
            "release" -> {
                providerReleases++
                if (claimHeld) { claimReleases++; claimHeld = false }
                null
            }
            else -> null
        } }
        val fallback = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> fail("Fallback must never receive PCM during a healthy USB run")
            else -> null
        } }
        manager = proxy { name, _ -> when (name) {
            "resolveActiveSink" -> usbSink
            "getControlState" -> MutableStateFlow<org.ostrichbat2k.usbdac.control.UsbControlState?>(null)
            "releaseClaim" -> {
                if (claimHeld) { claimReleases++; claimHeld = false }
                null
            }
            else -> null
        } }
        usbSink = UsbPcmAudioSink.Builder(context).setEnableFloatOutput(true)
            .setAudioOutputProvider(provider).build()
        val routing = RoutingAudioSink(manager, fallback, canUseUsb = { true }, allowFallback = { true })

        val rates = listOf(44100, 48000, 96000, 192000)
        routing.configure(format(C.ENCODING_PCM_16BIT, 96000), 0, null)
        routing.play()
        // Tracks 1-10: identical 16-bit/96 kHz queue -> the output must be flushed and reused.
        for (index in 0 until 10) {
            routing.configure(format(C.ENCODING_PCM_16BIT, 96000), 0, null)
            routing.flush()
            val buffer = ByteBuffer.allocateDirect(1024).order(ByteOrder.LITTLE_ENDIAN)
            assertTrue(routing.handleBuffer(buffer, index * 1_000_000L, 1))
            assertEquals("PCM must be fully consumed by the real sink", 0, buffer.remaining())
        }
        // Tracks 11-20: mix encoding and rates -> the output must be rebuilt, but the claim kept.
        for (index in 10 until 20) {
            val encoding = if (index % 3 == 0) C.ENCODING_PCM_16BIT else C.ENCODING_PCM_24BIT
            val rate = rates[index % rates.size]
            routing.configure(format(encoding, rate), 0, null)
            routing.flush()
            val buffer = ByteBuffer.allocateDirect(1024).order(ByteOrder.LITTLE_ENDIAN)
            assertTrue(routing.handleBuffer(buffer, index * 1_000_000L, 1))
            assertEquals("PCM must be fully consumed by the real sink", 0, buffer.remaining())
        }
        assertEquals("Cross-track flush must never hand the interface back", 0, claimReleases)
        assertTrue("Mixed rates must rebuild the USB output at least once", outputBuilds > 1)
        assertTrue("Same-rate tracks must reuse, not rebuild, the USB output", outputFlushes > 0)
        assertEquals("Only format changes may dispose the old output", outputBuilds - 1, outputReleases)

        routing.release()
        assertEquals(1, providerReleases)
        assertEquals("Only a real sink release may hand the claim back", 1, claimReleases)
    }

    /**
     * Route truth must come from RoutingAudioSink, not from the momentary claim/URB counters.
     * While a direct USB route is configured but the first URB has not been observed yet, the
     * screen is allowed to say "transport confirming", but must not claim Android system mixing.
     */
    @Test fun directRouteWithoutLiveStatsIsNotReportedAsSystemMixer() = withHost { host, _ ->
        host.setAttachPolicy(AudioOutputManager.PlugAttachPolicy.MANUAL)
        host.setOutputMode(AudioOutputManager.OutputMode.USB_EXCLUSIVE)
        val attached = device("/usb/route", true)
        // The real manager's device list is still the OS-backed empty flow under Robolectric;
        // install the simulated attachment so connected/hasPermission reflect a real DAC.
        ReflectionHelpers.setField(host.usbAudioManager, "devices", MutableStateFlow(listOf(attached)))
        transition(host, listOf(attached))
        host.usbAudioManager.reportPlaybackRoute(
            UsbAudioManager.PlaybackRoute.Direct(bitDepth = 24, sampleRateHz = 96000, channels = 2))
        host.refreshSnapshot()
        val snapshot = host.snapshot.value
        assertEquals("usb_exclusive_dac", snapshot.effectiveRouteId)
        assertFalse("Direct USB route must not be labelled as system mixer", snapshot.systemMixerActive)
        assertFalse("Bit-Perfect still needs a live URB to be proven", snapshot.bitPerfectActive)
        assertTrue(snapshot.bitPerfectReason.contains("等待首帧 PCM"))

        host.usbAudioManager.reportPlaybackRoute(
            UsbAudioManager.PlaybackRoute.Fallback(bitDepth = 16, sampleRateHz = 48000, channels = 2))
        host.refreshSnapshot()
        assertTrue("An actual fallback route must still be shown as system mixer", host.snapshot.value.systemMixerActive)
        assertEquals("system_mixer", host.snapshot.value.effectiveRouteId)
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

    @OptIn(ExperimentalTestApi::class)
    private fun clickActivateInSettings(host: AudioOutputManager, afterFirstClick: () -> Unit) {
        val previous = ReflectionHelpers.getStaticField<AudioOutputManager?>(AudioOutputManager::class.java, "instance")
        ReflectionHelpers.setStaticField(AudioOutputManager::class.java, "instance", host)
        try {
            runComposeUiTest {
                setContent { UsbAudioSettingsPage(onBack = {}) }
                val label = "立即激活 USB 独占"
                onNode(hasScrollToIndexAction()).performScrollToNode(hasText(label))
                onNodeWithText(label).performClick()
                afterFirstClick()
                repeat(3) { onNodeWithText(label).performClick() }
            }
        } finally {
            ReflectionHelpers.setStaticField(AudioOutputManager::class.java, "instance", previous)
        }
    }

    @Test fun activatingFromSettingsDuringSystemPlaybackHandsOverOneSongOnce() = withHost { host, _ ->
        val manager = host.usbAudioManager
        val attached = device("/usb/mid-song", true)
        val discovery = MutableStateFlow(listOf(attached))
        manager.deviceDiscovery = proxy { method, _ -> if (method == "getDevices") discovery else null }
        ReflectionHelpers.setField(manager, "devices", discovery)
        val deviceFormat = UacStreamFormat(1, 16, 2, 0, 1, 192, sampleRates = listOf(44100))
        val topology = UacPlaybackTopology(1, 0, 1, 1, -1, -1, -1, -1, -1, 0, 0, 2, listOf(deviceFormat))
        val iface = android.hardware.usb.UsbInterface::class.java.declaredConstructors.first { it.parameterCount == 6 }
            .apply { isAccessible = true }.newInstance(1, 0, "Audio", 1, 2, 0) as android.hardware.usb.UsbInterface
        fun openSession(): UsbAudioSession {
            val connection = android.hardware.usb.UsbDeviceConnection::class.java.getDeclaredConstructor(UsbDevice::class.java)
                .newInstance(attached.device)
            connection.claimInterface(iface, true)
            return UsbAudioSession(attached.device, connection, topology, iface, mapOf(1 to iface))
        }
        val session = openSession()
        val attempts = java.util.concurrent.atomic.AtomicInteger()
        val activationStarted = java.util.concurrent.CountDownLatch(1)
        val allowActivation = java.util.concurrent.CountDownLatch(1)
        val closes = java.util.concurrent.atomic.AtomicInteger()
        val claims = ReflectionHelpers.getField<UsbClaimController>(manager, "claimController")
        val controls = ReflectionHelpers.getField<UsbControlWriter>(manager, "controlWriter")
        ReflectionHelpers.setField(manager, "claimController", proxy<UsbClaimController> { name, _ ->
            if (name == "releaseForDeactivation") closes.incrementAndGet()
            null
        })
        val publishedControl = ReflectionHelpers.getField<MutableStateFlow<org.ostrichbat2k.usbdac.control.UsbControlState?>>(
            manager, "_controlState")
        ReflectionHelpers.setField(manager, "controlWriter", proxy<UsbControlWriter> { name, _ ->
            if (name == "refreshControlState") {
                publishedControl.value = org.ostrichbat2k.usbdac.control.UsbControlState("DAC", listOf(deviceFormat),
                    deviceFormat, 44100, null, null, null, emptyList(), emptyMap(), null, emptyList())
            }
            null
        })
        manager.dacActivator = object : UsbDacActivator {
            override fun activate(device: UsbDevice): UsbDacActivator.Result {
                attempts.incrementAndGet()
                activationStarted.countDown()
                check(allowActivation.await(25, java.util.concurrent.TimeUnit.SECONDS))
                return UsbDacActivator.Result(if (attempts.get() == 1) session else openSession(), deviceFormat, 44100)
            }
        }
        class Endpoint {
            val bytes = ByteArrayOutputStream()
            var playedUs = 0L
            var failNextWrite = false
            var stops = 0
            var opens = 0
            val output = proxy<AudioOutput> { name, args -> when (name) {
                "write" -> {
                    if (failNextWrite) {
                        failNextWrite = false
                        throw IllegalStateException("Injected USB write failure")
                    }
                    val pcm = args!![0] as ByteBuffer
                    while (pcm.hasRemaining()) bytes.write(pcm.get().toInt())
                    true
                }
                "stop" -> { stops++; null }
                "getPositionUs" -> playedUs
                "getSampleRate" -> 44100
                "getAudioSessionId" -> 1
                "getBufferSizeInFrames" -> 4096L
                "getPlaybackParameters" -> PlaybackParameters.DEFAULT
                else -> null
            } }
            val provider = proxy<AudioOutputProvider> { name, _ -> when (name) {
                "getFormatSupport" -> AudioOutputProvider.FormatSupport.Builder()
                    .setFormatSupportLevel(AudioOutputProvider.FORMAT_SUPPORTED_DIRECTLY).build()
                "getOutputConfig" -> AudioOutputProvider.OutputConfig.Builder().setEncoding(C.ENCODING_PCM_16BIT)
                    .setSampleRate(44100).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).setAudioSessionId(1).build()
                "getAudioOutput" -> { opens++; output }
                else -> null
            } }
        }
        val hal = Endpoint()
        val dac = Endpoint()
        val usb = UsbPcmAudioSink.Builder(context).setAudioOutputProvider(dac.provider).build()
        val system = DefaultAudioSink.Builder(context).setAudioOutputProvider(hal.provider).build()
        val recoveredBridge = UsbRound4BufferingAndConsumptionTest.ContinuousSimulatedUsbBridge(4)
        val prefs = ReflectionHelpers.getField<UsbDacPreferences>(host, "usbPrefs")
        val recoveredProvider = object : AudioOutputProvider by dac.provider {
            override fun getAudioOutput(config: AudioOutputProvider.OutputConfig): AudioOutput {
                val hardware = UsbRound4BufferingAndConsumptionTest.RecordingFakeUsbAudioManager()
                return UsbAudioOutput(checkNotNull(manager.activeSessionForTest()), deviceFormat, 2, config.sampleRate, prefs,
                    UsbAudioOutput.InputConversion.NONE, hardware, recoveredBridge, 77).also {
                    check(it.onActivationAttemptFinished(succeeded = true, holdSilence = true))
                    it.onSettleFinished(settled = true)
                }
            }
        }
        val recovered = UsbPcmAudioSink.Builder(context).setAudioOutputProvider(recoveredProvider).build()
        val routedManager = object : UsbAudioManager by manager {
            override fun resolveActiveSink(trigger: Boolean): AudioSink? {
                val live = manager.resolveActiveSink(trigger) ?: return null
                return if (attempts.get() > 1) recovered else live
            }
        }
        val routing = RoutingAudioSink(routedManager, system)
        fun configureTrack(id: String) {
            val period = androidx.media3.exoplayer.source.MediaSource.MediaPeriodId(id)
            routing.configure(AudioSink.AudioSinkConfig.Builder(format(C.ENCODING_PCM_16BIT, 44100))
                .setMediaPeriodId(period).build())
        }
        val first = ByteArray(1323 * 4) { (it % 113).toByte() }
        val second = ByteArray(441 * 4) { (it % 107 + 2).toByte() }
        val next = ByteBuffer.wrap(second).order(ByteOrder.LITTLE_ENDIAN)
        val mode = AudioOutputManager.OutputMode.USB_EXCLUSIVE
        try {
            configureTrack("track-A")
            routing.play()
            assertTrue(routing.handleBuffer(ByteBuffer.wrap(first).order(ByteOrder.LITTLE_ENDIAN), 5_000_000, 1))
            assertEquals(0, attempts.get())
            clickActivateInSettings(host) {
                assertTrue("One tap must start the DAC", activationStarted.await(5, java.util.concurrent.TimeUnit.SECONDS))
            }
            allowActivation.countDown()
            manager.joinActivationThreadForTest()
            assertSame(session, manager.activeSessionForTest())
            // Supply a recording PCM endpoint for the simulated hardware session.
            val state = ReflectionHelpers.getField<java.util.concurrent.atomic.AtomicReference<SessionState>>(manager, "sessionStateRef")
            state.updateAndGet { (it as SessionState.Active).copy(sink = usb) }
            assertFalse(routing.handleBuffer(next, 5_030_000, 1))
            assertEquals(0, next.position())
            hal.playedUs = 6_000
            assertEquals(5_006_000L, routing.getCurrentPositionUs(false))
            repeat(3) { host.setOutputMode(mode) }
            assertFalse(routing.handleBuffer(next, 5_030_000, 1))
            assertEquals(1, hal.stops)
            hal.playedUs = 30_000
            assertEquals(5_030_000L, routing.getCurrentPositionUs(false))
            assertTrue(routing.handleBuffer(next, 5_030_000, 1))
            assertEquals(5_030_000L, routing.getCurrentPositionUs(false))
            repeat(3) { host.setOutputMode(mode) }
            assertTrue(routing.handleBuffer(ByteBuffer.wrap(second).order(ByteOrder.LITTLE_ENDIAN), 5_040_000, 1))
            dac.playedUs = 20_000
            assertEquals(5_050_000L, routing.getCurrentPositionUs(false))
            assertEquals(first.size, hal.bytes.size())
            // After the system output's normal 20 ms fade-in, compare the tail byte for byte.
            assertArrayEquals(first.copyOfRange(882 * 4, first.size), hal.bytes.toByteArray().copyOfRange(882 * 4, first.size))
            assertArrayEquals(second + second, dac.bytes.toByteArray())
            assertEquals(1, dac.opens)
            assertEquals(1, attempts.get())
            assertEquals(0, closes.get())
            assertSame(session, manager.activeSessionForTest())

            fun buffer() = ByteBuffer.wrap(second).order(ByteOrder.LITTLE_ENDIAN)
            dac.failNextWrite = true
            val failed = buffer()
            assertFalse(routing.handleBuffer(failed, 5_050_000, 1))
            assertEquals(0, failed.position())
            assertTrue(routing.handleBuffer(failed, 5_050_000, 1))
            assertTrue(manager.playbackRoute.value is UsbAudioManager.PlaybackRoute.Fallback)
            assertTrue(hal.bytes.size() > first.size)
            repeat(2) { configureTrack("track-A") }
            assertEquals(1, attempts.get())

            routing.flush()
            configureTrack("track-B")
            assertEquals(2, attempts.get())
            val recoveredBuffer = buffer()
            val deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(3)
            while (!routing.handleBuffer(recoveredBuffer, 0, 1)) {
                check(System.nanoTime() < deadline)
                Thread.sleep(2)
            }
            assertTrue("Recovered track must complete an audio URB: " +
                UsbDiagnosticsLedger.snapshotEntries().takeLast(8).joinToString { it.message },
                recoveredBridge.firstCompletedAudioUrb.await(2, java.util.concurrent.TimeUnit.SECONDS))
            val captured = recoveredBridge.capturedNonZeroFrames()
            val fade = org.ostrichbat2k.usbdac.UsbAudioTuning.UNDERRUN_FADE_FRAMES * 4
            val end = minOf(captured.size, second.size - fade)
            assertTrue(end > fade)
            assertArrayEquals(second.copyOfRange(fade, end), captured.copyOfRange(fade, end))
            assertTrue(manager.playbackRoute.value is UsbAudioManager.PlaybackRoute.Direct)
            assertEquals(2, attempts.get())

            host.setOutputMode(AudioOutputManager.OutputMode.AUTO)
            routing.flush()
            configureTrack("track-C")
            val systemBefore = hal.bytes.size()
            assertTrue(routing.handleBuffer(buffer(), 0, 1))
            assertTrue(hal.bytes.size() > systemBefore)
            assertEquals(2, attempts.get())
        } finally {
            allowActivation.countDown()
            routing.release()
            ReflectionHelpers.setField(manager, "claimController", claims)
            ReflectionHelpers.setField(manager, "controlWriter", controls)
        }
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

    @Test fun stalledAudioOutputIsReleasedInsteadOfReusedAndBoundedBeforeWriteException() {
        var releases = 0
        var builtOutputs = 0
        var stalled = true
        val provider = proxy<AudioOutputProvider> { name, args ->
            when (name) {
                "getFormatSupport" -> AudioOutputProvider.FormatSupport.Builder()
                    .setFormatSupportLevel(AudioOutputProvider.FORMAT_SUPPORTED_DIRECTLY).build()
                "getOutputConfig" -> {
                    val f = (args!![0] as AudioOutputProvider.FormatConfig).format
                    AudioOutputProvider.OutputConfig.Builder()
                        .setEncoding(f.pcmEncoding).setSampleRate(f.sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).setAudioSessionId(1).build()
                }
                "getAudioOutput" -> {
                    builtOutputs++
                    proxy<AudioOutput> { fn, _ ->
                        when (fn) {
                            "write" -> false
                            "isStalled" -> stalled
                            "release" -> { releases++; null }
                            "getAudioSessionId" -> 1
                            "getSampleRate" -> 48000
                            "getBufferSizeInFrames" -> 4096L
                            "getPlaybackParameters" -> PlaybackParameters.DEFAULT
                            else -> null
                        }
                    }
                }
                else -> null
            }
        }
        val sink = UsbPcmAudioSink.Builder(context).setEnableFloatOutput(false).setAudioOutputProvider(provider).build()
        try {
            sink.configure(format(C.ENCODING_PCM_16BIT, 48000), 0, null)
            sink.play()
            val frameBytes = 128 * 4
            // Attempt 1 & 2: stall must release (not reuse) the stalled AudioOutput and return false cleanly.
            for (attempt in 1..2) {
                val buf = ByteBuffer.allocateDirect(frameBytes).order(ByteOrder.LITTLE_ENDIAN)
                assertFalse(sink.handleBuffer(buf, attempt * 10_000L, 1))
                assertEquals(attempt, releases)
                assertEquals(attempt, builtOutputs)
            }
            // Attempt 3: bounded stall cap throws WriteException instead of spinning/dropping buffers forever.
            val buf3 = ByteBuffer.allocateDirect(frameBytes).order(ByteOrder.LITTLE_ENDIAN)
            try {
                sink.handleBuffer(buf3, 30_000L, 1)
                fail("Expected AudioSink.WriteException after repeated stalls")
            } catch (expected: AudioSink.WriteException) {
                assertFalse(expected.isRecoverable)
                assertEquals(3, releases)
            }
            stalled = false
        } finally {
            sink.release()
        }
    }

    @Test fun routingSinkDoesNotLeakCheckedConfigurationExceptionAs1004DuringHandleBuffer() {
        var usbActive = true
        var fatalCount = 0
        val usb = proxy<AudioSink> { name, _ ->
            when (name) {
                "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
                "handleBuffer" -> throw AudioSink.WriteException(-1, format(C.ENCODING_PCM_16BIT), false)
                else -> null
            }
        }
        val fallback = proxy<AudioSink> { name, _ ->
            when (name) {
                "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
                "configure" -> throw AudioSink.ConfigurationException("simulated fallback mismatch", format(C.ENCODING_PCM_16BIT))
                else -> null
            }
        }
        val manager = proxy<UsbAudioManager> { name, _ ->
            when (name) {
                "resolveActiveSink" -> if (usbActive) usb else null
                "notifyStreamFatalError" -> { usbActive = false; fatalCount++; null }
                else -> null
            }
        }
        UsbDiagnosticsLedger.clear()
        val routing = RoutingAudioSink(manager, fallback, allowFallback = { false })
        routing.configure(format(C.ENCODING_PCM_16BIT), 0, null)
        routing.play()
        val input = ByteBuffer.allocateDirect(64).order(ByteOrder.LITTLE_ENDIAN)
        assertFalse(routing.handleBuffer(input, 0, 1))
        assertEquals(1, fatalCount)
        assertTrue(UsbDiagnosticsLedger.snapshotEntries().any { it.category == "routing_error" })
    }

    @Test fun routingSinkMultiTrackTransitionsCoverRateBitDepthSeekPauseResumeAndHotplug() {
        var usbAvailable = true
        val usbRates = setOf(44100, 48000, 96000)
        var fallbackWrites = 0
        var usbWrites = 0
        var usbFlushes = 0
        var usbResets = 0
        var fallbackPaused = false

        val usbSink = proxy<AudioSink> { name, args ->
            when (name) {
                "getFormatSupport" -> {
                    val f = args!![0] as Format
                    if (usbAvailable && f.sampleRate in usbRates) AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
                    else AudioSink.SINK_FORMAT_UNSUPPORTED
                }
                "supportsFormat" -> {
                    val f = args!![0] as Format
                    usbAvailable && f.sampleRate in usbRates
                }
                "handleBuffer" -> {
                    val b = args!![0] as ByteBuffer
                    b.position(b.limit())
                    usbWrites++
                    true
                }
                "flush" -> { usbFlushes++; null }
                "reset" -> { usbResets++; null }
                "hasPendingData" -> false
                else -> null
            }
        }
        val fallbackSink = proxy<AudioSink> { name, args ->
            when (name) {
                "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
                "supportsFormat" -> true
                "handleBuffer" -> {
                    val b = args!![0] as ByteBuffer
                    b.position(b.limit())
                    fallbackWrites++
                    true
                }
                "pause" -> { fallbackPaused = true; null }
                "play" -> { fallbackPaused = false; null }
                "hasPendingData" -> false
                else -> null
            }
        }
        val manager = proxy<UsbAudioManager> { name, _ ->
            when (name) {
                "resolveActiveSink" -> if (usbAvailable) usbSink else null
                "getControlState" -> MutableStateFlow(null)
                "notifyStreamFatalError" -> { usbAvailable = false; null }
                else -> null
            }
        }
        val routing = RoutingAudioSink(manager, fallbackSink, allowFallback = { true })
        val schedule = listOf(
            C.ENCODING_PCM_16BIT to 44100,
            C.ENCODING_PCM_16BIT to 44100,
            C.ENCODING_PCM_24BIT to 48000,
            C.ENCODING_PCM_24BIT to 96000,
            C.ENCODING_PCM_32BIT to 192000, // unsupported on DAC -> fallback
            C.ENCODING_PCM_16BIT to 44100,
            C.ENCODING_PCM_24BIT to 48000,
            C.ENCODING_PCM_16BIT to 48000,
            C.ENCODING_PCM_24BIT to 96000,
            C.ENCODING_PCM_16BIT to 44100,
        )
        routing.play()
        // 20 tracks: run schedule twice, including seek(flush), pause/resume, and DAC unplug/replug.
        for (round in 0 until 2) {
            for ((idx, spec) in schedule.withIndex()) {
                val (enc, rate) = spec
                val fmt = format(enc, rate)
                if (round == 1 && idx == 3) {
                    usbAvailable = false // hot-unplug mid-session
                } else if (round == 1 && idx == 6) {
                    usbAvailable = true // hot-replug
                }
                routing.configure(fmt, 0, null)
                val buf = ByteBuffer.allocateDirect(256).order(ByteOrder.LITTLE_ENDIAN)
                assertTrue(routing.handleBuffer(buf, (idx + 1) * 20_000L, 1))
                if (idx % 4 == 0) {
                    routing.pause()
                    routing.flush()
                    routing.play()
                }
            }
        }
        assertTrue(usbWrites >= 10)
        assertTrue(fallbackWrites >= 2)
        assertTrue(usbFlushes >= 2)
        assertFalse(fallbackPaused)
        routing.release()
    }
}
