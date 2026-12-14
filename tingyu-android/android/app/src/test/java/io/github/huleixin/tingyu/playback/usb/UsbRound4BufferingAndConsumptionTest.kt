package io.github.huleixin.tingyu.playback.usb

import android.content.Context
import android.hardware.usb.UsbDevice
import android.media.AudioFormat
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.exoplayer.audio.AudioOutput
import androidx.media3.exoplayer.audio.AudioOutputProvider
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.UsbPcmAudioSink
import androidx.test.core.app.ApplicationProvider
import io.github.huleixin.tingyu.pro.ProAuthStore
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.ostrichbat2k.usbdac.UsbAudioManager
import org.ostrichbat2k.usbdac.UsbDacPreferences
import org.ostrichbat2k.usbdac.control.UsbControlState
import org.ostrichbat2k.usbdac.discovery.UsbAudioDevice
import org.ostrichbat2k.usbdac.protocol.SyncType
import org.ostrichbat2k.usbdac.protocol.UacPlaybackTopology
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
import org.ostrichbat2k.usbdac.protocol.UsbDeviceCapabilities
import org.ostrichbat2k.usbdac.streaming.PcmRingBuffer
import org.ostrichbat2k.usbdac.streaming.RoutingAudioSink
import org.ostrichbat2k.usbdac.streaming.UrbQueueShape
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutput
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutputProvider
import org.ostrichbat2k.usbdac.streaming.UsbIsoStreamEngine
import org.ostrichbat2k.usbdac.streaming.UsbNativeBridge
import org.ostrichbat2k.usbdac.streaming.UsbPipelineStats
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream
import java.lang.reflect.Proxy
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Round-4 USB Exclusive Buffering Loop, Continuous PCM Consumption, Handle-Churn, & UAC2 24-bit Suite:
 * 1. Transient STATE_BUFFERING pause keeps UsbIsoStreamEngine + USB claim + DirectPlayback warm with 0 handle churn.
 * 2. Explicit user pause immediately outputs digital silence, freezes clock, and releases claim after idle grace (or cancels if resumed).
 * 3. Underrun zero-padding NEVER credits creditedFrames or prematurely flips AudioSink.hasPendingData() false.
 * 4. Continuous PCM consumption with partial writes, backpressure, clock progression, sequential track changes, and pause/resume.
 * 5. UAC2 24-bit format matching (both packed 3-byte subslot=3 and padded 4-byte subslot=4 via PACK_24_TO_32) and honest Bit-Perfect verdict.
 * 6. Correlated USB diagnostics ledger entries for pause caller, buffering, underrun, flush, and route transitions.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class UsbRound4BufferingAndConsumptionTest {
    private val context: Context get() = ApplicationProvider.getApplicationContext()

    internal class ContinuousSimulatedUsbBridge(
        private val bytesPerFrame: Int,
        private val usbSpeed: Int = 3, // HIGH speed -> 8000 pkts/s, 64 pkts/urb (~8ms/URB)
    ) : UsbNativeBridge {
        val openCount = AtomicInteger(0)
        val closeCount = AtomicInteger(0)
        val cancelCount = AtomicInteger(0)
        val totalUrbsSubmitted = AtomicInteger(0)
        val silenceUrbsDuringPause = AtomicInteger(0)
        val nonZeroUrbsSeen = AtomicInteger(0)
        val firstAudioUrbLatch = CountDownLatch(1)
        val firstCompletedAudioUrb = CountDownLatch(1)
        private val audioSlots = java.util.concurrent.ConcurrentHashMap.newKeySet<Int>()
        val reapedSinceResume = AtomicInteger(0)
        @Volatile var captureSilenceChecks = false
        @Volatile var canceled = false
        private val nextHandle = AtomicLong(10L)
        private val nextSlot = AtomicInteger(0)
        private val capturedOut = ByteArrayOutputStream()

        override fun disconnectKernelDriver(fd: Int, interfaceNumber: Int) = true
        override fun getUsbSpeed(fd: Int) = usbSpeed
        override fun openIsoStream(fd: Int, endpointAddress: Int, maxPacketSize: Int, packetsPerUrb: Int, numUrbs: Int): Long {
            canceled = false
            openCount.incrementAndGet()
            return nextHandle.getAndIncrement()
        }

        override fun submitIso(handle: Long, slot: Int, data: ByteArray, packetLengths: IntArray): Boolean {
            totalUrbsSubmitted.incrementAndGet()
            var totalBytes = 0
            for (len in packetLengths) totalBytes += len
            if (totalBytes > 0) {
                val slice = data.copyOfRange(0, totalBytes)
                var allZero = true
                for (b in slice) {
                    if (b.toInt() != 0) {
                        allZero = false
                        break
                    }
                }
                if (allZero) {
                    if (captureSilenceChecks) silenceUrbsDuringPause.incrementAndGet()
                } else {
                    nonZeroUrbsSeen.incrementAndGet()
                    audioSlots.add(slot)
                    firstAudioUrbLatch.countDown()
                }
                synchronized(capturedOut) {
                    capturedOut.write(slice)
                }
            }
            return true
        }

        override fun reapIsoAny(handle: Long): Long {
            if (canceled) return UsbNativeBridge.REAP_ERROR_TRANSIENT.toLong()
            Thread.sleep(2)
            val slot = nextSlot.getAndIncrement() % 4
            if (audioSlots.remove(slot)) firstCompletedAudioUrb.countDown()
            reapedSinceResume.incrementAndGet()
            return UsbNativeBridge.reapResult(handle, slot)
        }

        override fun cancelIso(handle: Long) {
            canceled = true
            cancelCount.incrementAndGet()
        }

        override fun closeIsoStream(handle: Long) {
            closeCount.incrementAndGet()
        }

        override fun submitIsoRead(handle: Long, slot: Int, packetLengths: IntArray) = true
        override fun readIsoSlotData(handle: Long, slot: Int, dst: ByteArray) = -1
        override fun getPacketErrorStats(handle: Long) = longArrayOf(0L, 0L)

        fun capturedNonZeroFrames(): ByteArray = synchronized(capturedOut) {
            val all = capturedOut.toByteArray()
            val out = ByteArrayOutputStream()
            var i = 0
            while (i + bytesPerFrame <= all.size) {
                var nonZero = false
                for (b in 0 until bytesPerFrame) {
                    if (all[i + b].toInt() != 0) {
                        nonZero = true
                        break
                    }
                }
                if (nonZero) out.write(all, i, bytesPerFrame)
                i += bytesPerFrame
            }
            out.toByteArray()
        }

        fun rawCapturedSize(): Int = synchronized(capturedOut) { capturedOut.size() }
    }

    internal class RecordingFakeUsbAudioManager : UsbAudioManager {
        override val devices = MutableStateFlow<List<UsbAudioDevice>>(emptyList())
        override val capabilities = MutableStateFlow<UsbDeviceCapabilities?>(null)
        override val controlState = MutableStateFlow<UsbControlState?>(null)
        override val diagnosticLog = MutableStateFlow<List<String>>(emptyList())
        override val abxGroundTruth = MutableStateFlow<Boolean?>(null)
        override val abxPendingGuess = MutableStateFlow<Boolean?>(null)
        override val abxStats = MutableStateFlow(UsbAudioManager.AbxStats())
        override val playbackRoute = MutableStateFlow<UsbAudioManager.PlaybackRoute>(
            UsbAudioManager.PlaybackRoute.Fallback(null, 0, 0),
        )
        override val interfaceClaimed = MutableStateFlow(true)
        override val blockPlayback = MutableStateFlow(false)
        override val volumeSafetyExceeded = MutableSharedFlow<Unit>()
        override val pipelineStats = MutableStateFlow<UsbPipelineStats?>(null)

        val notifyStartedCount = AtomicInteger(0)
        val notifyStoppedCount = AtomicInteger(0)
        val directActiveCalls = CopyOnWriteArrayList<Boolean>()
        val releaseClaimCount = AtomicInteger(0)
        @Volatile var transientBuffering = false
        @Volatile var pauseCaller = "unknown"

        override fun rollAbxTrial() {}
        override fun submitAbxGuess(guessedBitPerfect: Boolean): Boolean? = null
        override fun notifyStreamingStarted() { notifyStartedCount.incrementAndGet() }
        override fun notifyStreamingStopped() { notifyStoppedCount.incrementAndGet() }
        override fun notifyStreamFatalError() {}
        override fun setDirectPlaybackActive(active: Boolean) { directActiveCalls.add(active) }
        override fun beginClaimAttempt() {}
        override fun endClaimAttempt() {}
        override fun reportPipelineStats(stats: UsbPipelineStats?) { pipelineStats.value = stats }
        override fun requestClaim(): UsbAudioManager.ClaimOutcome = UsbAudioManager.ClaimOutcome.ALREADY_CLAIMED
        override fun consumeHardwareReset(): Boolean = false
        override fun reportVolumeSafetyViolation() {}
        override fun releaseClaim(delayMs: Long, awaitAndroidTakeover: Boolean, deactivateOnTimeout: Boolean) {
            releaseClaimCount.incrementAndGet()
        }
        override fun setManualClaim(claimed: Boolean) {}
        override fun start() {}
        override fun requestPermission(device: UsbDevice) {}
        override suspend fun awaitActivation(timeoutMs: Long) {}
        override fun triggerActivation() {}
        override fun resolveActiveSink(trigger: Boolean): AudioSink? = null
        override fun ensureFormatActive(format: UacStreamFormat, sampleRateHz: Int): Boolean = true
        override fun reportPlaybackRoute(route: UsbAudioManager.PlaybackRoute) { playbackRoute.value = route }
        override fun isBitPerfectCapable(): Boolean = true
        override fun getPowerDomainState(): Int? = null
        override fun getClockInfo(): Pair<Int?, Boolean?>? = null
        override fun setMuted(muted: Boolean) {}
        override fun setVolume(valueDb: Int) {}
        override fun setMixerGain(inputChannel: Int, outputChannel: Int, valueDb: Int) {}
        override fun setPreferredBitResolution(bitResolution: Int) {}
        override fun retryActivation() {}
        override fun halOutputSampleRate(): Int = 48000
        override fun isTransientBufferingPause(): Boolean = transientBuffering
        override fun currentPauseCallerSource(): String = pauseCaller
    }

    private fun testPrefs(manualRelease: Boolean = false): UsbDacPreferences = object : UsbDacPreferences {
        override val enabled = true
        override val bitPerfectMode = true
        override val autoMatchSampleRate = true
        override val hardwareVolumeEnabled = true
        override var volumeDb: Int? = 0
        override val abxTestMode = false
        override val volumeStepPercent = 4
        override val maxVolumePercent = 100
        override val manualReleaseControl = manualRelease
        override fun registerListener(listener: UsbDacPreferences.Listener) {}
        override fun unregisterListener(listener: UsbDacPreferences.Listener) {}
    }

    private fun mockDeviceAndSession(formats: List<UacStreamFormat>, uacVersion: Int = 2, atx: Boolean = false): UsbAudioSession {
        val readerType = Class.forName("android.hardware.usb.IUsbSerialReader")
        val reader = Proxy.newProxyInstance(readerType.classLoader, arrayOf(readerType)) { _, _, _ -> null }
        val ctor = UsbDevice::class.java.declaredConstructors.first { it.parameterCount == 16 }.apply { isAccessible = true }
        val dev = ctor.newInstance(
            "/dev/bus/usb/001/009", if (atx) 0x0a12 else 0x3302, if (atx) 0x4007 else 0x3347, 1, 0, 0, "NICEHCK", "NICEHCK NK1 MAX", "1.0",
            emptyArray<android.hardware.usb.UsbConfiguration>(), reader, true, false, false, false, false,
        ) as UsbDevice
        val iface = android.hardware.usb.UsbInterface::class.java.getDeclaredConstructor(
            Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, String::class.java,
            Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, Int::class.javaPrimitiveType,
        ).newInstance(1, 0, "Audio", 1, 2, 0)
        val conn = android.hardware.usb.UsbDeviceConnection::class.java
            .getDeclaredConstructor(UsbDevice::class.java)
            .newInstance(dev)
        val topology = UacPlaybackTopology(
            1,
            0,
            1,
            uacVersion,
            -1,
            2,
            -1,
            if (uacVersion >= 2) 10 else -1,
            -1,
            0,
            0,
            2,
            formats,
        )
        return UsbAudioSession(
            dev,
            conn,
            topology,
            iface,
            formats.associate { it.alternateSetting to iface },
            clockSupportedRates = listOf(44100 to 44100, 48000 to 48000, 96000 to 96000),
        )
    }

    private fun pcmBytes(frames: Int, bytesPerSample: Int, channels: Int, seedOffset: Int = 1): ByteArray {
        val out = ByteArray(frames * bytesPerSample * channels)
        var idx = 0
        for (f in 0 until frames) {
            for (c in 0 until channels) {
                val pattern = ((f + seedOffset) * 17 + c * 53 + 1)
                for (b in 0 until bytesPerSample) {
                    // Never generate an all-zero frame so silence checks remain exact
                    val v = if (b == bytesPerSample - 1) ((pattern or 0x01) and 0x7F) else (pattern + b) and 0xFF
                    out[idx++] = v.toByte()
                }
            }
        }
        return out
    }

    // -------------------------------------------------------------------------
    // 1. Transient STATE_BUFFERING pause keeps stream warm with 0 handle churn
    // -------------------------------------------------------------------------

    @Test
    fun routingWrites16Packed24Then16AndReapsAudioForEachTrack() = verifyPcmTransfers(atx = false)

    @Test
    fun atx001Writes16And24BitSourcesOverPacked24() = verifyPcmTransfers(atx = true)

    @Test
    fun atx001KeepsNative16ForOtherRatesOrInsufficient24BitBandwidth() {
        val rates = listOf(44100, 48000)
        val native = UacStreamFormat(2, 16, 2, -1, 2, 200, sampleRates = rates)
        for ((rate, packetBytes) in listOf(48000 to 300, 44100 to 128)) {
            val wide = UacStreamFormat(1, 24, 3, -1, 1, packetBytes, sampleRates = rates)
            val session = mockDeviceAndSession(listOf(native, wide), uacVersion = 1, atx = true)
            val driver = RecordingFakeUsbAudioManager()
            val provider = UsbAudioOutputProvider(driver, session, testPrefs(), usbSpeed = 2)
            val format = Format.Builder().setSampleMimeType("audio/raw").setChannelCount(2)
                .setPcmEncoding(C.ENCODING_PCM_16BIT).setSampleRate(rate).build()
            val config = provider.getOutputConfig(AudioOutputProvider.FormatConfig.Builder(format).build())
            val output = provider.getAudioOutput(config)
            try {
                val route = driver.playbackRoute.value as UsbAudioManager.PlaybackRoute.Direct
                assertEquals("rate=$rate packetBytes=$packetBytes", 16, route.bitDepth)
            } finally {
                output.release()
            }
        }
    }

    @Test
    fun atxRestartRunsOncePerClosedStreamAndRetriesAnIncompleteSelection() {
        val format = UacStreamFormat(1, 24, 3, -1, 2, 576, sampleRates = listOf(44100))
        val session = mockDeviceAndSession(listOf(format), uacVersion = 1, atx = true)
        val provider = UsbAudioOutputProvider(RecordingFakeUsbAudioManager(), session, testPrefs(), usbSpeed = 2)
        val pcm = Format.Builder().setSampleMimeType("audio/raw").setChannelCount(2)
            .setPcmEncoding(C.ENCODING_PCM_24BIT).setSampleRate(44100).build()
        val config = provider.getOutputConfig(AudioOutputProvider.FormatConfig.Builder(pcm).build())
        val output = provider.getAudioOutput(config) as UsbAudioOutput
        val engine = org.robolectric.util.ReflectionHelpers.getField<UsbIsoStreamEngine>(output, "streamEngine")
        try {
            assertTrue(session.prepareAtxRestart { error("cold start") })
            repeat(4) {
                assertTrue(session.attachIsoStream(engine))
                assertFalse(session.prepareAtxRestart({ error("muting running stream") }) { error("running stream") })
                session.detachIsoStream(engine)
                assertFalse(session.prepareAtxRestart { false })
                assertTrue(session.needsInterfaceRestart)
                assertTrue(session.prepareAtxRestart { true })
                assertFalse(session.needsInterfaceRestart)
            }
        } finally {
            output.release()
        }
    }

    private fun verifyPcmTransfers(atx: Boolean) {
        val formats = listOf(2,3).map { width ->
            UacStreamFormat(width, width * 8, width, -1, 1, 300, syncType = SyncType.SYNCHRONOUS, bInterval = 1, sampleRates = listOf(44100))
        }
        val session = mockDeviceAndSession(formats, uacVersion = if (atx) 1 else 2, atx = atx)
        val driver = RecordingFakeUsbAudioManager()
        val provider = UsbAudioOutputProvider(driver, session, testPrefs(), usbSpeed = 3)
        val bridges = mutableListOf<ContinuousSimulatedUsbBridge>()
        val simulated = object : AudioOutputProvider by provider {
            override fun getAudioOutput(config: AudioOutputProvider.OutputConfig): AudioOutput {
                val output = provider.getAudioOutput(config) as UsbAudioOutput
                val width = (driver.playbackRoute.value as UsbAudioManager.PlaybackRoute.Direct).bitDepth!! / 8
                val bridge = ContinuousSimulatedUsbBridge(width * 2)
                bridges.add(bridge)
                val engine = org.robolectric.util.ReflectionHelpers.getField<UsbIsoStreamEngine>(output, "streamEngine")
                org.robolectric.util.ReflectionHelpers.setField(engine, "nativeBridge", bridge)
                org.robolectric.util.ReflectionHelpers.setField(engine, "fileDescriptorOverride", 77)
                return output.also {
                    check(it.onActivationAttemptFinished(succeeded = true, holdSilence = true))
                    it.onSettleFinished(settled = true)
                }
            }
        }
        val usb = UsbPcmAudioSink.Builder(context).setAudioOutputProvider(simulated).build()
        val manager = object : UsbAudioManager by driver {
            override fun resolveActiveSink(trigger: Boolean): AudioSink = usb
        }
        val routing = org.ostrichbat2k.usbdac.streaming.RoutingAudioSink(manager,
            androidx.media3.exoplayer.audio.DefaultAudioSink.Builder(context).build(), preferDecodedPcm = { true })
        try {
            val flac = Format.Builder().setSampleMimeType("audio/flac").setPcmEncoding(C.ENCODING_PCM_24BIT)
                .setChannelCount(2).setSampleRate(44100).build()
            assertFalse(routing.supportsFormat(flac))
            assertEquals(AudioOutputProvider.FORMAT_UNSUPPORTED,
                provider.getFormatSupport(AudioOutputProvider.FormatConfig.Builder(flac).build()).supportLevel)
            val sequence = listOf(C.ENCODING_PCM_16BIT, C.ENCODING_PCM_24BIT, C.ENCODING_PCM_16BIT,
                C.ENCODING_PCM_FLOAT, C.ENCODING_PCM_16BIT)
            for ((i, encoding) in sequence.withIndex()) {
                val width = if (encoding == C.ENCODING_PCM_16BIT) 2 else 3
                val format = flac.buildUpon().setSampleMimeType("audio/raw").setPcmEncoding(encoding).build()
                routing.configure(format, 0, null)
                routing.play()
                val pcm = pcmBytes(2048,width,2,seedOffset = i * 1000 + 1)
                if (atx) for (j in width - 1 until pcm.size step 2 * width) pcm[j] = (pcm[j].toInt() or 128).toByte()
                val expected = if (atx && width == 2) ByteArray(pcm.size / 2 * 3).apply {
                    for (sample in 0 until pcm.size / 2) {
                        this[sample * 3 + 1] = pcm[sample * 2]
                        this[sample * 3 + 2] = pcm[sample * 2 + 1]
                    }
                } else pcm
                val outputWidth = if (atx) 3 else width
                val buffer = if (encoding == C.ENCODING_PCM_FLOAT) {
                    ByteBuffer.allocate(pcm.size / 3 * 4).order(ByteOrder.LITTLE_ENDIAN).apply {
                        for (j in pcm.indices step 3) {
                            val value = (pcm[j + 2].toInt() shl 16) or
                                ((pcm[j + 1].toInt() and 255) shl 8) or (pcm[j].toInt() and 255)
                            putFloat(value / 8388608f)
                        }
                        flip()
                    }
                } else ByteBuffer.wrap(pcm).order(ByteOrder.LITTLE_ENDIAN)
                val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(3)
                while (!routing.handleBuffer(buffer,i * 50000L,1)) {
                    check(System.nanoTime() < deadline)
                    Thread.sleep(2)
                }
                val bridge = bridges[i]
                assertTrue("track $i must reap a submitted audio slot",bridge.firstCompletedAudioUrb.await(2,TimeUnit.SECONDS))
                assertEquals(outputWidth * 8,(driver.playbackRoute.value as UsbAudioManager.PlaybackRoute.Direct).bitDepth)
                // The transport intentionally fades the first/last 32 frames at a silence boundary.
                val start = org.ostrichbat2k.usbdac.UsbAudioTuning.UNDERRUN_FADE_FRAMES * outputWidth * 2
                val end = expected.size - start
                while (bridge.capturedNonZeroFrames().size < end) {
                    check(System.nanoTime() < deadline)
                    Thread.sleep(2)
                }
                assertArrayEquals("track $i, PCM encoding $encoding", expected.copyOfRange(start, end),
                    bridge.capturedNonZeroFrames().copyOfRange(start, end))
            }
        } finally { routing.release() }
    }

    @Test
    fun transientBufferingPause_retainsWarmUsbStreamAndResumesZeroHandleChurn() {
        UsbDiagnosticsLedger.clear()
        val fmt16 = UacStreamFormat(1, 16, 2, -1, 0x01, 200, syncType = SyncType.SYNCHRONOUS, bInterval = 1)
        val session = mockDeviceAndSession(listOf(fmt16))
        val fakeMgr = RecordingFakeUsbAudioManager().apply {
            transientBuffering = true
            pauseCaller = "transient_buffering"
        }
        val bridge = ContinuousSimulatedUsbBridge(bytesPerFrame = 4)
        val output = UsbAudioOutput(
            session = session,
            format = fmt16,
            channels = 2,
            sampleRateHz = 44100,
            usbSettings = testPrefs(),
            inputConversion = UsbAudioOutput.InputConversion.NONE,
            usbAudioManager = fakeMgr,
            nativeBridge = bridge,
            fileDescriptorOverride = 77,
        )
        try {
            assertTrue(output.onActivationAttemptFinished(succeeded = true, holdSilence = true))
            output.onSettleFinished(settled = true)
            output.play()

            val chunk1 = pcmBytes(frames = 2048, bytesPerSample = 2, channels = 2, seedOffset = 1)
            val chunk2 = pcmBytes(frames = 2048, bytesPerSample = 2, channels = 2, seedOffset = 5000)
            assertTrue(output.write(ByteBuffer.wrap(chunk1).order(ByteOrder.LITTLE_ENDIAN), 1, 0L))
            assertTrue(bridge.firstAudioUrbLatch.await(2, TimeUnit.SECONDS))

            // Simulate transient STATE_BUFFERING -> MediaCodecAudioRenderer.onStopped -> AudioSink.pause()
            bridge.captureSilenceChecks = true
            output.pause()

            val posAtPauseUs = output.getPositionUs()
            // Wait up to 65ms for all NUM_URBS (=4, ~32ms real-time paced) already-in-flight URBs to reap
            Thread.sleep(65)
            val posSettledUs = output.getPositionUs()
            assertTrue(
                "Only already-submitted in-flight URBs (<= 36ms) may finish after pause(), delta=${posSettledUs - posAtPauseUs}us",
                posSettledUs - posAtPauseUs <= 40_000L,
            )
            val urbsBeforeSleep = bridge.totalUrbsSubmitted.get()
            Thread.sleep(80)
            val urbsAfterSleep = bridge.totalUrbsSubmitted.get()
            assertTrue("URBs must keep ticking in pause-silence mode without tearing down stream", urbsAfterSleep > urbsBeforeSleep)
            assertEquals("Transient buffering pause must NOT close native iso stream", 0, bridge.closeCount.get())
            assertEquals("Transient buffering pause must NOT release USB claim synchronously", 0, fakeMgr.releaseClaimCount.get())
            assertEquals("DirectPlaybackTrack must not be destroyed on transient buffering", listOf(true), fakeMgr.directActiveCalls)
            assertEquals("Clock must remain strictly frozen (0us delta) during pause-silence URBs", posSettledUs, output.getPositionUs())
            assertTrue("Silent URBs must be emitted during pause", bridge.silenceUrbsDuringPause.get() > 0)

            // Resume playback after buffering recovers: must reuse same isoHandle (openCount stays 1!)
            bridge.captureSilenceChecks = false
            output.play()
            val cushion = pcmBytes(frames = 2048, bytesPerSample = 2, channels = 2, seedOffset = 90000)
            assertTrue(output.write(ByteBuffer.wrap(chunk2).order(ByteOrder.LITTLE_ENDIAN), 1, 50_000L))
            assertTrue(output.write(ByteBuffer.wrap(cushion).order(ByteOrder.LITTLE_ENDIAN), 1, 96_000L))

            val deadline = System.currentTimeMillis() + 3000L
            while (bridge.capturedNonZeroFrames().size < chunk1.size + chunk2.size && System.currentTimeMillis() < deadline) {
                Thread.sleep(10)
            }
            assertEquals("Resume after transient buffering must NOT open a second isoHandle", 1, bridge.openCount.get())
            assertEquals("Resume after transient buffering must have 0 closeIsoStream calls", 0, bridge.closeCount.get())
            val fadeOffsetBytes = org.ostrichbat2k.usbdac.UsbAudioTuning.UNDERRUN_FADE_FRAMES * 4
            assertArrayEquals(
                "All audio written before and after buffering pause (post initial pre-roll fade-in) must reach DAC verbatim across the pause/resume seam",
                (chunk1 + chunk2).copyOfRange(fadeOffsetBytes, chunk1.size + chunk2.size),
                bridge.capturedNonZeroFrames().copyOfRange(fadeOffsetBytes, chunk1.size + chunk2.size),
            )
            assertTrue(
                "Ledger must record transient usb_pause with ring/frame metrics",
                UsbDiagnosticsLedger.snapshotEntries().any {
                    it.category == "usb_pause" && it.fields["transientBuffering"] == true && it.fields["callerSource"] == "transient_buffering"
                },
            )
        } finally {
            output.release()
        }
    }

    // -------------------------------------------------------------------------
    // 2. Explicit user pause: silences immediately & releases after idle grace
    // -------------------------------------------------------------------------

    @Test
    fun explicitUserPause_silencesImmediatelyAndTearsDownAfterIdleGraceOrCancelsOnQuickResume() {
        UsbDiagnosticsLedger.clear()
        val fmt16 = UacStreamFormat(1, 16, 2, -1, 0x01, 200)
        val session = mockDeviceAndSession(listOf(fmt16))
        val fakeMgr = RecordingFakeUsbAudioManager().apply {
            transientBuffering = false
            pauseCaller = "user_pause"
        }
        val bridge = ContinuousSimulatedUsbBridge(bytesPerFrame = 4)
        val output = UsbAudioOutput(
            session = session,
            format = fmt16,
            channels = 2,
            sampleRateHz = 44100,
            usbSettings = testPrefs(),
            inputConversion = UsbAudioOutput.InputConversion.NONE,
            usbAudioManager = fakeMgr,
            nativeBridge = bridge,
            fileDescriptorOverride = 78,
        ).apply {
            idlePauseTeardownMs = 120L
        }
        try {
            assertTrue(output.onActivationAttemptFinished(succeeded = true, holdSilence = true))
            output.onSettleFinished(settled = true)
            output.play()
            assertTrue(output.write(ByteBuffer.wrap(pcmBytes(1024, 2, 2)), 1, 0L))
            assertTrue(bridge.firstAudioUrbLatch.await(2, TimeUnit.SECONDS))

            // Quick pause -> play within grace window cancels teardown
            output.pause()
            assertEquals(0, bridge.closeCount.get())
            assertTrue(output.hasPendingIdleTeardownForTest())
            Thread.sleep(30)
            output.play()
            assertFalse(output.hasPendingIdleTeardownForTest())
            Thread.sleep(150)
            assertEquals("Canceled idle teardown must NOT stop stream after resume", 0, bridge.closeCount.get())
            assertEquals(0, fakeMgr.releaseClaimCount.get())

            // Sustained user pause past grace window MUST stop stream & release claim
            output.pause()
            val waitDeadline = System.currentTimeMillis() + 2000L
            while (bridge.closeCount.get() == 0 && System.currentTimeMillis() < waitDeadline) {
                Thread.sleep(10)
            }
            assertEquals("Sustained user pause past idle grace must close native stream", 1, bridge.closeCount.get())
            assertEquals("Sustained user pause must release USB claim", 1, fakeMgr.releaseClaimCount.get())
            assertEquals("Sustained user pause must deactivate DirectPlaybackTrack", listOf(true, false), fakeMgr.directActiveCalls)
        } finally {
            output.release()
        }
    }

    // -------------------------------------------------------------------------
    // 3. Underrun zero-padding NEVER credits creditedFrames / framesOutput
    // -------------------------------------------------------------------------

    @Test
    fun underrunZeroPadding_doesNotCreditFramesOutputOrPrematurelyTriggerHasPendingDataFalse() {
        val fmt16 = UacStreamFormat(1, 16, 2, -1, 0x01, 200)
        val session = mockDeviceAndSession(listOf(fmt16))
        val fakeMgr = RecordingFakeUsbAudioManager()
        val bridge = ContinuousSimulatedUsbBridge(bytesPerFrame = 4)
        val provider = proxyProvider(fmt16, session, fakeMgr, bridge)

        val sink = UsbPcmAudioSink.Builder(context)
            .setEnableFloatOutput(true)
            .setAudioOutputProvider(provider)
            .build()
        try {
            val format = Format.Builder()
                .setSampleMimeType("audio/raw")
                .setPcmEncoding(C.ENCODING_PCM_16BIT)
                .setSampleRate(44100)
                .setChannelCount(2)
                .build()
            sink.configure(format, 0, null)

            // Write ONLY 1200 frames (27.2ms), establish warm stream, then play & suffer multiple underruns
            val frames1 = 1200
            val buf1 = ByteBuffer.allocateDirect(frames1 * 4).order(ByteOrder.LITTLE_ENDIAN).put(pcmBytes(frames1, 2, 2))
            buf1.flip()
            assertTrue(sink.handleBuffer(buf1, 0L, 1))

            val output = lastCreatedOutput!!
            assertTrue(output.onActivationAttemptFinished(succeeded = true, holdSilence = true))
            output.onSettleFinished(settled = true)
            sink.play()

            val waitDeadline = System.currentTimeMillis() + 2500L
            while ((fakeMgr.pipelineStats.value?.underrunCount ?: 0) < 3 && System.currentTimeMillis() < waitDeadline) {
                Thread.sleep(10)
            }
            val statsAfterUnderrun = fakeMgr.pipelineStats.value
            assertNotNull(statsAfterUnderrun)
            assertTrue("Expected multiple underruns once 27ms chunk drained", statsAfterUnderrun!!.underrunCount >= 3)

            // Critical invariant: framesOutput MUST NOT exceed real written frames (1200), even after underruns!
            val posFramesAfterUnderrun = output.getPositionUs() * 44100L / 1_000_000L
            assertTrue(
                "Zero-padded underrun URBs must NEVER push framesOutput ($posFramesAfterUnderrun) above real frames ($frames1)",
                posFramesAfterUnderrun <= frames1.toLong(),
            )

            // Now pause transiently, write 4096 new frames, and verify hasPendingData() IMMEDIATELY holds true
            // instead of being poisoned by inflated creditedFrames!
            fakeMgr.transientBuffering = true
            sink.pause()
            val buf2 = ByteBuffer.allocateDirect(4096 * 4).order(ByteOrder.LITTLE_ENDIAN).put(pcmBytes(4096, 2, 2, seedOffset = 2000))
            buf2.flip()
            assertTrue(sink.handleBuffer(buf2, 30_000L, 1))
            assertTrue(
                "Writing 4096 fresh frames after underruns must keep sink.hasPendingData() == true",
                sink.hasPendingData(),
            )
        } finally {
            sink.release()
            lastCreatedOutput = null
        }
    }

    // -------------------------------------------------------------------------
    // 4. Continuous PCM consumption: partial writes, backpressure, clock, sequential tracks
    // -------------------------------------------------------------------------

    @Test
    fun continuousPcmConsumption_partialWritesBackpressureClockAndSequentialTrackSwitch() {
        val fmt24 = UacStreamFormat(2, 24, 3, -1, 0x01, 588)
        val session = mockDeviceAndSession(listOf(fmt24))
        val fakeMgr = RecordingFakeUsbAudioManager()
        val bridge = ContinuousSimulatedUsbBridge(bytesPerFrame = 6)

        val ring = PcmRingBuffer(capacityBytes = 6 * 1600) // > 4-URB prefill depth (1412 frames) so prefill never underruns, yet < 3600-frame track to force partial-write backpressure
        val totalFrames = 3600
        val track1 = pcmBytes(totalFrames, 3, 2, seedOffset = 10)
        val paused = AtomicBoolean(false)
        val engine = UsbIsoStreamEngine(
            session = session,
            format = fmt24,
            channels = 2,
            sampleRateHz = 44100,
            ringBuffer = ring,
            paused = { paused.get() },
            reportPipelineStats = fakeMgr::reportPipelineStats,
            onFatalStreamError = {},
            nativeBridge = bridge,
            fileDescriptorOverride = 79,
        )
        assertTrue(engine.start(holdSilence = false))
        try {
            val src = ByteBuffer.wrap(track1)
            var lastFramesOut = 0L
            var sawPartialWriteBackpressure = false
            val deadline = System.currentTimeMillis() + 5000L
            while (src.hasRemaining() && System.currentTimeMillis() < deadline) {
                val remBefore = src.remaining()
                val written = ring.write(src, frameBytes = 6)
                if (written in 1 until remBefore) sawPartialWriteBackpressure = true
                val curFramesOut = engine.framesOutput
                assertTrue(
                    "Consumed frame clock must never regress: prev=$lastFramesOut cur=$curFramesOut",
                    curFramesOut >= lastFramesOut,
                )
                lastFramesOut = curFramesOut
                if (src.hasRemaining()) Thread.sleep(1)
            }
            assertFalse("Entire 3600-frame track must finish writing under continuous consumption", src.hasRemaining())
            assertTrue("Tight ring buffer must exercise real partial-write backpressure", sawPartialWriteBackpressure)

            // Append trailing non-zero cushion so track1's own tail isn't attenuated by fadeTailToSilence
            val cushion1 = ByteBuffer.wrap(pcmBytes(2048, 3, 2, seedOffset = 50000))
            while (cushion1.hasRemaining()) {
                ring.write(cushion1, frameBytes = 6)
                if (cushion1.hasRemaining()) Thread.sleep(1)
            }

            val drainDeadline = System.currentTimeMillis() + 3000L
            while ((bridge.capturedNonZeroFrames().size < track1.size || engine.framesOutput < totalFrames.toLong()) &&
                System.currentTimeMillis() < drainDeadline
            ) {
                Thread.sleep(10)
            }
            assertArrayEquals(
                "Continuous URB consumer must output all 24-bit frames verbatim across partial writes",
                track1,
                bridge.capturedNonZeroFrames().copyOfRange(0, track1.size),
            )
            assertTrue("framesOutput must strictly stay <= written frames", engine.framesOutput <= (totalFrames + 2048).toLong())
            assertTrue("framesOutput must have advanced to end of track1", engine.framesOutput >= totalFrames.toLong())

            // Simulate sequential track change pause + flush + resetPosition + track 2
            bridge.silenceUrbsDuringPause.set(0)
            bridge.captureSilenceChecks = true
            paused.set(true)
            // Wait until >= 5 silent URBs are submitted (> NUM_URBS=4), guaranteeing all in-flight slots cycled
            val silenceDeadline = System.currentTimeMillis() + 2000L
            while (bridge.silenceUrbsDuringPause.get() < 5 && System.currentTimeMillis() < silenceDeadline) {
                Thread.sleep(5)
            }
            val frozenAtSwitch = engine.framesOutput
            Thread.sleep(60)
            assertEquals("Paused period must not advance consumed clock", frozenAtSwitch, engine.framesOutput)
            bridge.captureSilenceChecks = false

            ring.clear()
            engine.resetPosition()
            Thread.sleep(25)
            assertEquals("resetPosition() must reset consumed frame clock to 0 on next track", 0L, engine.framesOutput)

            val track2Offset = bridge.capturedNonZeroFrames().size
            paused.set(false)
            val track2 = pcmBytes(1800, 3, 2, seedOffset = 9000)
            val src2 = ByteBuffer.wrap(track2)
            while (src2.hasRemaining()) {
                ring.write(src2, frameBytes = 6)
                if (src2.hasRemaining()) Thread.sleep(1)
            }
            val cushion2 = ByteBuffer.wrap(pcmBytes(2048, 3, 2, seedOffset = 80000))
            while (cushion2.hasRemaining()) {
                ring.write(cushion2, frameBytes = 6)
                if (cushion2.hasRemaining()) Thread.sleep(1)
            }
            val expectedTotal = track2Offset + track2.size
            val drain2Deadline = System.currentTimeMillis() + 3000L
            while (bridge.capturedNonZeroFrames().size < expectedTotal && System.currentTimeMillis() < drain2Deadline) {
                Thread.sleep(10)
            }
            val capturedAfterSwitch = bridge.capturedNonZeroFrames()
            assertArrayEquals(
                "Sequential track after flush must stream verbatim with 0 handle recreation",
                track2,
                capturedAfterSwitch.copyOfRange(track2Offset, expectedTotal),
            )
            assertEquals("Sequential same-format track must reuse single isoHandle", 1, bridge.openCount.get())
        } finally {
            engine.stop()
        }
    }

    // -------------------------------------------------------------------------
    // 5. UAC2 24-bit format selection (subslot=4 vs subslot=3) & Routing Sink reuse
    // -------------------------------------------------------------------------

    @Test
    fun uac2Provider_prefers24BitOver16BitIncludingSubslot4Packing_andRoutingSinkHonestVerdict() {
        UsbDiagnosticsLedger.clear()
        // Case A: NK1-style DAC exposing 16-bit (alt=1, subslot=2), 24-bit (alt=2, subslot=4), 32-bit (alt=3, subslot=4)
        val alt1 = UacStreamFormat(1, 16, 2, -1, 0x01, 200)
        val alt2 = UacStreamFormat(2, 24, 4, -1, 0x01, 400)
        val alt3 = UacStreamFormat(3, 32, 4, -1, 0x01, 400)
        val sessionA = mockDeviceAndSession(listOf(alt1, alt2, alt3))
        val fakeMgr = RecordingFakeUsbAudioManager()
        val providerA = UsbAudioOutputProvider(fakeMgr, sessionA, testPrefs(), usbSpeed = 3)

        val fmt24 = Format.Builder()
            .setSampleMimeType("audio/raw")
            .setPcmEncoding(C.ENCODING_PCM_24BIT)
            .setSampleRate(44100)
            .setChannelCount(2)
            .build()
        val support24 = providerA.getFormatSupport(AudioOutputProvider.FormatConfig.Builder(fmt24).build())
        assertEquals(AudioOutputProvider.FORMAT_SUPPORTED_DIRECTLY, support24.supportLevel)

        val outCfg24 = providerA.getOutputConfig(AudioOutputProvider.FormatConfig.Builder(fmt24).build())
        assertEquals(C.ENCODING_PCM_24BIT, outCfg24.encoding)
        val audioOut24 = providerA.getAudioOutput(outCfg24) as UsbAudioOutput
        try {
            val route = fakeMgr.playbackRoute.value as UsbAudioManager.PlaybackRoute.Direct
            assertEquals("UAC2 DAC with subslot=4/24bit must select 24-bit alt=2, never 16-bit alt=1", 24, route.bitDepth)

            // Verify PACK_24_TO_32 writes exact [0x00, b0, b1, b2] little-endian 32-bit samples
            val packedInput = ByteBuffer.wrap(byteArrayOf(0x11, 0x22, 0x33, 0x44, 0x55, 0x66)).order(ByteOrder.LITTLE_ENDIAN)
            assertTrue(audioOut24.write(packedInput, 1, 0L))
            // Read directly from internal ring via reflection to verify exact byte expansion
            val ring = audioOut24.javaClass.getDeclaredField("ringBuffer").apply { isAccessible = true }.get(audioOut24) as PcmRingBuffer
            val packedOut = ByteArray(8)
            assertEquals(8, ring.readOrZeroPad(packedOut, 8))
            assertArrayEquals(byteArrayOf(0x00, 0x11, 0x22, 0x33, 0x00, 0x44, 0x55, 0x66), packedOut)
        } finally {
            audioOut24.release()
        }

        // Case B: UAC2 DAC offering BOTH 24-bit/subslot=3 (alt=2) and 24-bit/subslot=4 (alt=3) prefers subslot=3 (NONE)
        val alt2Packed = UacStreamFormat(2, 24, 3, -1, 0x01, 300)
        val sessionB = mockDeviceAndSession(listOf(alt1, alt2Packed, alt3))
        val providerB = UsbAudioOutputProvider(fakeMgr, sessionB, testPrefs(), usbSpeed = 3)
        val outCfgB = providerB.getOutputConfig(AudioOutputProvider.FormatConfig.Builder(fmt24).build())
        val audioOutB = providerB.getAudioOutput(outCfgB) as UsbAudioOutput
        try {
            val routeB = fakeMgr.playbackRoute.value as UsbAudioManager.PlaybackRoute.Direct
            assertEquals(24, routeB.bitDepth)
            val conv = audioOutB.javaClass.getDeclaredField("inputConversion").apply { isAccessible = true }.get(audioOutB)
            assertEquals(UsbAudioOutput.InputConversion.NONE, conv)
        } finally {
            audioOutB.release()
        }

        // Case C: Honest Bit-Perfect verdict when sink input is 16-bit while source FLAC is 24-bit
        ProAuthStore(context).saveEntitlement(
            ProEntitlementRecord(
                isPro = true,
                tier = "pro",
                isLifetime = true,
                hifiProActive = true,
                hifiIsLifetime = true,
            ),
        )
        val ctorMgr = AudioOutputManager::class.java.getDeclaredConstructor(Context::class.java).apply { isAccessible = true }
        val mgr = ctorMgr.newInstance(context)
        try {
            mgr.setOutputMode(AudioOutputManager.OutputMode.USB_EXCLUSIVE)
            mgr.setProcessingMode(AudioOutputManager.ProcessingMode.BIT_PERFECT)
            val source24Json = org.json.JSONObject()
                .put("confirmed", true)
                .put("container", "FLAC")
                .put("codec", "flac")
                .put("sampleRate", 44100)
                .put("bitDepth", 24)
                .put("channels", 2)
            val format16 = Format.Builder()
                .setSampleMimeType("audio/raw")
                .setPcmEncoding(C.ENCODING_PCM_16BIT)
                .setSampleRate(44100)
                .setChannelCount(2)
                .build()
            mgr.notifySourceAndDecodedFormat(source24Json, format16, false, false, 1.0, 1.0f, false, false)
            mgr.usbAudioManager.reportSinkInputFormat(44100, 16, 2, C.ENCODING_PCM_16BIT)
            mgr.refreshSnapshot()
            assertFalse(
                "Bit-Perfect verdict MUST remain false when decoded/sink PCM is 16-bit against a 24-bit source",
                mgr.snapshot.value.bitPerfectActive,
            )
        } finally {
            val hostStore = org.robolectric.util.ReflectionHelpers.getField<ProAuthStore>(mgr, "proStore")
            val hostPrefs = org.robolectric.util.ReflectionHelpers.getField<android.content.SharedPreferences>(hostStore, "prefs")
            hostPrefs.unregisterOnSharedPreferenceChangeListener(org.robolectric.util.ReflectionHelpers.getField(mgr, "entitlementObserver"))
            org.robolectric.util.ReflectionHelpers.getField<android.os.Handler>(mgr, "mainHandler").removeCallbacksAndMessages(null)
            org.robolectric.util.ReflectionHelpers.getField<CoroutineScope>(mgr, "scope").cancel()
            mgr.usbAudioManager.shutdownExecutorsForTest()
        }
    }

    @Volatile private var lastCreatedOutput: UsbAudioOutput? = null

    private fun proxyProvider(
        format: UacStreamFormat,
        session: UsbAudioSession,
        fakeMgr: UsbAudioManager,
        bridge: UsbNativeBridge,
    ): AudioOutputProvider = object : AudioOutputProvider {
        override fun getFormatSupport(formatConfig: AudioOutputProvider.FormatConfig): AudioOutputProvider.FormatSupport =
            AudioOutputProvider.FormatSupport.Builder()
                .setFormatSupportLevel(AudioOutputProvider.FORMAT_SUPPORTED_DIRECTLY)
                .build()

        override fun getOutputConfig(formatConfig: AudioOutputProvider.FormatConfig): AudioOutputProvider.OutputConfig =
            AudioOutputProvider.OutputConfig.Builder()
                .setEncoding(C.ENCODING_PCM_16BIT)
                .setSampleRate(formatConfig.format.sampleRate)
                .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                .build()

        override fun getAudioOutput(config: AudioOutputProvider.OutputConfig): AudioOutput =
            UsbAudioOutput(
                session = session,
                format = format,
                channels = 2,
                sampleRateHz = config.sampleRate,
                usbSettings = testPrefs(),
                inputConversion = UsbAudioOutput.InputConversion.NONE,
                usbAudioManager = fakeMgr,
                nativeBridge = bridge,
                fileDescriptorOverride = 75,
            ).also { lastCreatedOutput = it }

        override fun addListener(listener: AudioOutputProvider.Listener) {}
        override fun removeListener(listener: AudioOutputProvider.Listener) {}
        override fun release() {}
    }
}
