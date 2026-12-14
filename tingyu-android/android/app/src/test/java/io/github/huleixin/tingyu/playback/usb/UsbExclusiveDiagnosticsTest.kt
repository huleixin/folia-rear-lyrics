package io.github.huleixin.tingyu.playback.usb

import android.content.Context
import android.content.Intent
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbDeviceConnection
import android.hardware.usb.UsbConfiguration
import android.hardware.usb.UsbInterface
import android.hardware.usb.UsbManager
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.ostrichbat2k.usbdac.UsbDacPreferences
import org.ostrichbat2k.usbdac.discovery.UsbDeviceDiscoveryImpl
import org.ostrichbat2k.usbdac.control.*
import org.ostrichbat2k.usbdac.UsbAudioManager
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
import org.ostrichbat2k.usbdac.protocol.UsbAudioController
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutput
import org.ostrichbat2k.usbdac.protocol.UsbAudioDescriptorHelper
import org.ostrichbat2k.usbdac.protocol.UacPlaybackTopology
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.activation.*
import org.ostrichbat2k.usbdac.streaming.UsbNativeBridge
import org.ostrichbat2k.usbdac.streaming.UsbNativeBridgeImpl
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import java.lang.reflect.Proxy

/** Software fault injection only; these assertions do not stand in for a physical DAC test. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], shadows = [UsbExclusiveDiagnosticsTest.FailedConnection::class, UsbExclusiveDiagnosticsTest.Manager::class])
class UsbExclusiveDiagnosticsTest {
    private val context: Context = ApplicationProvider.getApplicationContext()

    @Before fun reset() {
        UsbDiagnosticsLedger.resetForProcessRestartTest()
        UsbDiagnosticsLedger.initialize(context)
        UsbDiagnosticsLedger.clear()
        UsbDiagnosticsLedger.simulatedModeActive = true
        FailedConnection.volumeTransfer = null
        FailedConnection.claimAllowed = true
    }

    @org.junit.After fun finish() {
        UsbDiagnosticsLedger.simulatedModeActive = false
        UsbNativeBridgeImpl.overrideDelegate = null
    }

    @Test fun actualCachedUac1ActivationLogsSuccessAndClaimFailureWithoutChangingNegotiation() {
        UsbNativeBridgeImpl.overrideDelegate = Proxy.newProxyInstance(UsbNativeBridge::class.java.classLoader,
            arrayOf(UsbNativeBridge::class.java)) { _, method, _ ->
            when (method.returnType) { Boolean::class.javaPrimitiveType -> true; Int::class.javaPrimitiveType -> 3; else -> null }
        } as UsbNativeBridge
        val topology = UacPlaybackTopology(1, 0, 1, 1, -1, -1, -1, -1, -1, 0, 0, 2,
            listOf(UacStreamFormat(1, 16, 2, -1, 1, 192, sampleRates = listOf(48000), hasSamplingFrequencyControl = false)))
        val cache = object : UsbDacDescriptorCache {
            override fun get(vendorId: Int, productId: Int) = CachedUsbDacDescriptor(topology, emptyList())
            override fun put(vendorId: Int, productId: Int, topology: UacPlaybackTopology, clockSupportedRates: List<Pair<Int, Int>>) {}
        }
        val activator = UsbDacActivatorImpl(context, context.getSystemService(Context.USB_SERVICE) as UsbManager,
            cache, preferences(), { 16 }, {}, {})
        val device = device(audioConfiguration())
        UsbExclusiveDiagnostics.observe(device) { attempt ->
            val result = activator.activate(device)
            assertNotNull(result)
            assertEquals(48000, result!!.rateHz)
            attempt.event("usb-exclusive-init", "ready", "success")
        }
        val names = UsbDiagnosticsLedger.snapshotEntries().map { it.category }
        val expected = listOf("usb-exclusive-init", "usb-descriptor-read", "usb-descriptor-parse", "usb-connection-open",
            "usb-configuration-select", "usb-interface-claim", "usb-format-negotiate", "usb-sample-rate-negotiate")
        var cursor = -1
        for (name in expected) { cursor = names.withIndex().first { it.index > cursor && it.value == name }.index }
        assertEquals("success", UsbDiagnosticsLedger.lastExclusiveAttemptJson()!!.getString("status"))
        FailedConnection.claimAllowed = false
        UsbExclusiveDiagnostics.observe(device) { attempt ->
            assertNull(activator.activate(device))
            assertEquals("interface-claim", attempt.failureStage)
            assertTrue(attempt.failureLabel().contains("接口申请失败"))
        }
        assertEquals("claimInterface=false", UsbDiagnosticsLedger.lastExclusiveAttemptJson()!!.getString("failureReason"))
    }

    @Test fun permissionDenialUsesRealReceiverPathAndRetainsDeviceAfterDisconnectAndRestart() {
        val device = device()
        val discovery = UsbDeviceDiscoveryImpl(context, context.getSystemService(Context.USB_SERVICE) as UsbManager,
            preferences(), "test.permission", {})
        discovery.requestPermission(device)
        discovery.handlePermissionIntent(Intent("test.permission").putExtra(UsbManager.EXTRA_DEVICE, device)
            .putExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false))
        UsbExclusiveDiagnostics.deviceEvent(device, "usb-device-detached", "success", "Device detached")
        val before = UsbDiagnosticsLedger.lastExclusiveAttemptJson()!!
        assertEquals(0x12d1, before.getInt("vid"))
        assertEquals(0x3a07, before.getInt("pid"))
        assertEquals("permission", before.getString("failureStage"))
        assertTrue(before.getString("failureReason").contains("denied"))
        assertTrue(UsbDiagnosticsLedger.exclusiveEventsJsonl().contains("usb-permission-request"))
        assertTrue(UsbDiagnosticsLedger.exclusiveEventsJsonl().contains("usb-permission-result"))
        repeat(130) { UsbDiagnosticsLedger.record("noise", "INFO", "noise $it") }
        UsbDiagnosticsLedger.resetForProcessRestartTest()
        UsbDiagnosticsLedger.initialize(context)
        assertEquals(before.toString(), UsbDiagnosticsLedger.lastExclusiveAttemptJson()!!.toString())
    }

    @Test fun descriptorReadKeepsActualNegativeSystemReturnCode() {
        val device = device()
        val connection = UsbDeviceConnection::class.java.getDeclaredConstructor(UsbDevice::class.java).newInstance(device)
        UsbExclusiveDiagnostics.observe(device) { attempt ->
            assertNull(UsbAudioDescriptorHelper.fetchConfigurationDescriptor(connection, 0))
            assertEquals("descriptor-read", attempt.failureStage)
            assertEquals("读取 UAC 描述符失败", attempt.failureLabel())
        }
        val entry = UsbDiagnosticsLedger.snapshotEntries().last { it.category == "usb-descriptor-read" }
        assertEquals(-7, entry.fields["returnCode"])
        assertEquals("failed", entry.fields["status"])
    }

    @Test fun errorsKeepStageAndCauseAndDoNotEscapeTheDiagnosticScopeIntoNextAttempt() {
        val error = IllegalStateException("device disconnected")
        try {
            UsbExclusiveDiagnostics.observe(device()) {
                UsbExclusiveDiagnostics.stage("interface-claim")
                throw error
            }
            fail("Expected original failure")
        } catch (actual: IllegalStateException) { assertSame(error, actual) }
        val failure = UsbDiagnosticsLedger.lastExclusiveAttemptJson()!!
        assertEquals("interface-claim", failure.getString("failureStage"))
        assertTrue(failure.getString("failureReason").contains("IllegalStateException: device disconnected"))
        UsbExclusiveDiagnostics.observe(device()) { attempt ->
            attempt.event("usb-exclusive-init", "ready", "success")
        }
        val success = UsbDiagnosticsLedger.lastExclusiveAttemptJson()!!
        assertEquals("success", success.getString("status"))
        assertFalse(success.has("failureStage"))
        assertNotEquals(failure.getString("attemptId"), success.getString("attemptId"))
    }

    @Test fun olderInFlightCompletionCannotOverwriteNewerAttempt() {
        val older = UsbExclusiveDiagnostics.Attempt(device())
        older.event("usb-exclusive-init", "connection", "started")
        val newer = UsbExclusiveDiagnostics.Attempt(device())
        newer.event("usb-exclusive-init", "connection", "started")
        newer.event("usb-exclusive-init", "sample-rate", "failed", "No declared sample rate")
        older.event("usb-exclusive-init", "ready", "success")
        assertEquals(newer.id, UsbDiagnosticsLedger.lastExclusiveAttemptJson()!!.getString("attemptId"))
        assertEquals("所选 PCM 格式没有可用采样率", newer.failureLabel())
    }

    @Test fun hardwareStepWritesOnlyDeclaredMasterAndRelockRestoresReadback() {
        val config = audioConfiguration()
        val device = device(config)
        val conn = UsbDeviceConnection::class.java.getDeclaredConstructor(UsbDevice::class.java).newInstance(device)
        val fmt = UacStreamFormat(1, 16, 2, -1, 1, 192, sampleRates = listOf(48000))
        val topo = UacPlaybackTopology(1, 0, 1, 1, -1, 8, -1, -1, -1, 0, 0, 2, listOf(fmt))
        val ac = 4 to byteArrayOf(9, 4, 0, 0, 0, 1, 1, 0, 0)
        fun controls(vararg bits: Byte) = UsbAudioDescriptorHelper.volumeChannels(
            listOf(ac, 0x24 to (byteArrayOf(10, 0x24, 6, 8, 1, 1) + bits + byteArrayOf(0))), topo)
        assertEquals(listOf(1, 2), controls(1, 2, 2))
        assertEquals(listOf(0, 1, 2), controls(3, 2, 2))
        assertEquals(listOf(0), topo.copy(declaredVolumeChannels = controls(3, 2, 2)).volumeChannels)
        val master = controls(3, 0, 0)
        assertEquals(listOf(0), master)
        val session = UsbAudioSession(device, conn, topo.copy(declaredVolumeChannels = master), config.getInterface(0), emptyMap())
        var level = -5120
        var failRead = false
        var failRange = false
        var shortWrite = false
        val reads = mutableListOf<Int>()
        val writes = mutableListOf<Int>()
        FailedConnection.volumeTransfer = { type, request, channel, data ->
            assertEquals(0, channel)
            if (type == 0x21) {
                assertEquals(1, request)
                writes += (data[0].toInt() and 255) or (data[1].toInt() shl 8)
                if (shortWrite) 0 else { level = writes.last(); 2 }
            } else {
                assertEquals(0xa1, type)
                reads += request
                val v = when (request) {
                    0x81 -> level
                    0x82 -> -15360
                    0x83 -> 0
                    0x84 -> 256
                    else -> error("Wrong UAC1 volume request $request")
                }
                data[0] = v.toByte()
                data[1] = (v shr 8).toByte()
                if ((failRead && request == 0x81) || (failRange && request == 0x82)) -1 else 2
            }
        }
        val values = mutableMapOf<Int, Int>()
        val prefs = object : UsbDacPreferences by preferences() {
            override fun storeVerifiedVolume(deviceKey: String, channel: Int, value: Int) { values[channel] = value }
            override fun verifiedVolume(deviceKey: String, channel: Int) = values[channel]
        }
        val host = AudioOutputManager::class.java.getDeclaredConstructor(Context::class.java)
            .apply { isAccessible = true }.newInstance(context)
        val manager = host.usbAudioManager
        val state = org.robolectric.util.ReflectionHelpers.getField<kotlinx.coroutines.flow.MutableStateFlow<UsbControlState?>>(
            manager, "_controlState")
        manager.reportPlaybackRoute(UsbAudioManager.PlaybackRoute.Direct(16, 48000, 2))
        val completed = java.util.concurrent.LinkedBlockingQueue<Boolean>()
        val mirror = Proxy.newProxyInstance(UsbVolumeController::class.java.classLoader,
            arrayOf(UsbVolumeController::class.java)) { _, _, _ -> null } as UsbVolumeController
        val writer = UsbControlWriterImpl(prefs, mirror, { session }, { fmt }, { 48000 },
            { UsbAudioManager.ClaimOutcome.ALREADY_CLAIMED }, { completed.offer(true) }, { state.value }, { state.value = it }, {})
        writer.refreshControlState(session, fmt, "simulated")
        assertEquals(-15360 to 0, state.value?.volumeRange)
        org.robolectric.util.ReflectionHelpers.setField(manager, "controlWriter", writer)
        val previousHost = org.robolectric.util.ReflectionHelpers.getStaticField<AudioOutputManager?>(
            AudioOutputManager::class.java, "instance")
        org.robolectric.util.ReflectionHelpers.setStaticField(AudioOutputManager::class.java, "instance", host)
        try {
            val activity = org.robolectric.Robolectric.buildActivity(io.github.huleixin.tingyu.MainActivity::class.java).get()
            assertTrue(activity.dispatchKeyEvent(android.view.KeyEvent(android.view.KeyEvent.ACTION_DOWN,
                android.view.KeyEvent.KEYCODE_VOLUME_DOWN)))
            assertTrue(activity.dispatchKeyEvent(android.view.KeyEvent(android.view.KeyEvent.ACTION_UP,
                android.view.KeyEvent.KEYCODE_VOLUME_DOWN)))
        } finally {
            org.robolectric.util.ReflectionHelpers.setStaticField(AudioOutputManager::class.java, "instance", previousHost)
        }
        assertEquals(true, completed.poll(3, java.util.concurrent.TimeUnit.SECONDS))
        assertEquals(-5888, state.value?.volume)
        assertEquals(-5888, values[0])
        assertTrue(host.setDirectVolumeFraction(0.5f, "app_player"))
        assertEquals(true, completed.poll(3, java.util.concurrent.TimeUnit.SECONDS))
        assertEquals(-7680, state.value?.volume)
        host.setHardwareVolumeDb(-8192)
        assertEquals(true, completed.poll(3, java.util.concurrent.TimeUnit.SECONDS))
        assertEquals(-8192, level)
        val output = UsbAudioOutput(session, fmt, 2, 48000, prefs, UsbAudioOutput.InputConversion.NONE,
            UsbRound4BufferingAndConsumptionTest.RecordingFakeUsbAudioManager())
        level = 0 // device reset the register during a track's clock change
        output.restoreVolumeAfterRelock()
        assertEquals(-8192, level)
        val count = writes.size
        failRead = true
        output.restoreVolumeAfterRelock()
        failRead = false
        failRange = true
        output.restoreVolumeAfterRelock()
        assertEquals(count, writes.size)
        assertTrue(reads.containsAll(listOf(0x81, 0x82, 0x83, 0x84)))
        failRange = false
        shortWrite = true
        writer.setVolume(-12288, "app_settings")
        assertEquals(true, completed.poll(3, java.util.concurrent.TimeUnit.SECONDS))
        assertEquals(-8192, values[0])
        assertEquals(-8192, state.value?.volume)
        manager.shutdownExecutorsForTest()
        org.robolectric.util.ReflectionHelpers.getField<kotlinx.coroutines.CoroutineScope>(host, "scope")
            .coroutineContext[kotlinx.coroutines.Job]?.cancel()
    }

    @Test fun uacTwoAndThreeUseRangeRequest() {
        for (version in listOf(2, 3)) {
            val range = UsbAudioController.readVolumeLimits(version) { request, bytes ->
                assertEquals(2, request)
                byteArrayOf(1, 0, 0, -60, 0, 0, 0, 1).copyInto(bytes)
                8
            }
            assertEquals(UsbAudioController.VolumeLimits(-15360, 0, 256), range)
        }
    }

    @Implements(UsbDeviceConnection::class)
    class FailedConnection {
        companion object {
            var claimAllowed = true
            var volumeTransfer: ((Int, Int, Int, ByteArray) -> Int)? = null
        }
        @Implementation fun setConfiguration(configuration: UsbConfiguration): Boolean = true
        @Implementation fun claimInterface(iface: UsbInterface, force: Boolean): Boolean = claimAllowed
        @Implementation fun releaseInterface(iface: UsbInterface): Boolean = true
        @Implementation fun setInterface(iface: UsbInterface): Boolean = true
        @Implementation fun getFileDescriptor(): Int = 42
        @Implementation fun close() {}
        @Implementation fun controlTransfer(requestType: Int, request: Int, value: Int, index: Int,
            buffer: ByteArray?, length: Int, timeout: Int): Int =
            if (index == 0x800 && value ushr 8 == 2 && buffer != null)
                volumeTransfer?.invoke(requestType, request, value and 255, buffer) ?: -7 else -7
    }

    @Implements(UsbManager::class)
    class Manager {
        @Implementation fun openDevice(device: UsbDevice): UsbDeviceConnection =
            UsbDeviceConnection::class.java.getDeclaredConstructor(UsbDevice::class.java).newInstance(device)
    }

    private fun audioConfiguration(): UsbConfiguration {
        val interfaces = arrayOf(Triple(0, 0, 1), Triple(1, 0, 2), Triple(1, 1, 2)).map { (id, alt, subclass) ->
            UsbInterface::class.java.getDeclaredConstructor(Int::class.javaPrimitiveType, Int::class.javaPrimitiveType,
                String::class.java, Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, Int::class.javaPrimitiveType)
                .newInstance(id, alt, "Audio", 1, subclass, 0)
        }.toTypedArray()
        val config = UsbConfiguration::class.java.getDeclaredConstructor(Int::class.javaPrimitiveType, String::class.java,
            Int::class.javaPrimitiveType, Int::class.javaPrimitiveType).newInstance(1, "Audio", 0, 50)
        UsbConfiguration::class.java.getDeclaredMethod("setInterfaces", Array<android.os.Parcelable>::class.java)
            .invoke(config, interfaces as Any)
        return config
    }

    private fun device(configuration: UsbConfiguration? = null): UsbDevice {
        val readerType = Class.forName("android.hardware.usb.IUsbSerialReader")
        val reader = Proxy.newProxyInstance(readerType.classLoader, arrayOf(readerType)) { _, _, _ -> null }
        return UsbDevice::class.java.declaredConstructors.first { it.parameterCount == 16 }.apply { isAccessible = true }
            .newInstance("/dev/bus/usb/001/099", 0x12d1, 0x3a07, 1, 0, 0, "USB", "USB Audio", "1.0",
                listOfNotNull(configuration).toTypedArray(), reader, true, false, false, false, false) as UsbDevice
    }

    private fun preferences() = object : UsbDacPreferences {
        override val enabled = true
        override val bitPerfectMode = true
        override var volumeDb: Int? = null
        override val abxTestMode = false
        override val volumeStepPercent = 4
        override val maxVolumePercent = 85
        override val manualReleaseControl = false
        override fun registerListener(listener: UsbDacPreferences.Listener) {}
        override fun unregisterListener(listener: UsbDacPreferences.Listener) {}
    }
}
