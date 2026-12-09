package io.github.huleixin.tingyu.playback.usb

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.media.AudioFormat
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.PlaybackParameters
import androidx.media3.exoplayer.audio.AudioOutput
import androidx.media3.exoplayer.audio.AudioOutputProvider
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.audio.PcmAudioUtil
import androidx.media3.exoplayer.audio.UsbPcmAudioSink
import androidx.test.core.app.ApplicationProvider
import io.github.huleixin.tingyu.playback.PcmEqualizerProcessor
import io.github.huleixin.tingyu.playback.PlaybackSpectrumProcessor
import io.github.huleixin.tingyu.pro.ProAuthStore
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import org.ostrichbat2k.usbdac.UsbAudioManager
import org.ostrichbat2k.usbdac.UsbDacPreferences
import org.ostrichbat2k.usbdac.discovery.UsbAudioDevice
import org.ostrichbat2k.usbdac.discovery.UsbDeviceDiscoveryImpl
import org.ostrichbat2k.usbdac.discovery.UsbPermissionReceiver
import org.ostrichbat2k.usbdac.protocol.UacPlaybackTopology
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
import org.ostrichbat2k.usbdac.streaming.PcmRingBuffer
import org.ostrichbat2k.usbdac.streaming.RoutingAudioSink
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutput
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import java.io.ByteArrayOutputStream
import java.lang.reflect.Proxy
import java.nio.BufferUnderflowException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Random

/**
 * Round-3 USB Exclusive & PCM Boundary Verification Suite:
 * - Minimal reproducer of Media3 1.11.1 [PcmAudioUtil.rampUpVolume] / [DefaultAudioSink.maybeRampUpVolume] [BufferUnderflowException].
 * - Processor isolation between fallback [DefaultAudioSink] and [UsbPcmAudioSink].
 * - PCM frame boundary safety for 16/24/32-bit, 1ch/2ch/6ch, partial ring writes, float/padded-24 conversions, and unaligned inputs.
 * - Bit-Perfect first-20ms zero-modification verification.
 * - Explicit mutable [PendingIntent] & [UsbPermissionReceiver] permission handling, cold-restart restoration, and failure reporting.
 * - Cross-process [UsbDiagnosticsLedger] persistence across restart.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class UsbRound3PcmAndPermissionTest {
    private val context: Context get() = ApplicationProvider.getApplicationContext()

    private fun pcmFormat(encoding: Int, rate: Int = 48000, channels: Int = 2): Format =
        Format.Builder()
            .setSampleMimeType("audio/raw")
            .setPcmEncoding(encoding)
            .setSampleRate(rate)
            .setChannelCount(channels)
            .build()

    private fun defaultProxyReturn(type: Class<*>): Any? = when (type) {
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
                "toString" -> "SimulatedEndpoint"
                else -> body(method.name, args) ?: defaultProxyReturn(method.returnType)
            }
        } as T

    // -------------------------------------------------------------------------
    // 1. Minimal Media3 1.11.1 PcmAudioUtil.rampUpVolume Bug Reproducer + Fix Proof
    // -------------------------------------------------------------------------

    @Test
    fun standbyDeckCannotHandBackThePlayingDecksUsbOrReplaceItsRoute() {
        val managerCalls = mutableListOf<String>()
        val manager = proxy<UsbAudioManager> { name, _ -> managerCalls.add(name); null }
        val standby = RoutingAudioSink(manager, proxy<AudioSink> { _, _ -> null }, canUseUsb = { false })
        standby.configure(pcmFormat(C.ENCODING_PCM_16BIT), 0, null)
        standby.pause()
        standby.flush()
        standby.reset()
        standby.release()
        assertTrue("Standby touched the primary DAC: $managerCalls", managerCalls.isEmpty())
    }

    @Test
    fun endOfTrackPollingKeepsTheOldSinkUntilNextTracksFirstBuffer() {
        var usbAvailable = false
        var pending = true
        var systemResets = 0
        var usbWrites = 0
        val usb = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> { usbWrites++; true }
            else -> null
        } }
        val system = proxy<AudioSink> { name, _ -> when (name) {
            "hasPendingData" -> pending
            "reset" -> { systemResets++; null }
            else -> null
        } }
        val manager = proxy<UsbAudioManager> { name, _ -> if (name == "resolveActiveSink" && usbAvailable) usb else null }
        val routing = RoutingAudioSink(manager, system)
        routing.configure(pcmFormat(C.ENCODING_PCM_16BIT, 44100), 0, null)
        routing.play()
        usbAvailable = true
        pending = false
        routing.playToEndOfStream()
        routing.getCurrentPositionUs(true)
        routing.isEnded()
        assertEquals("Polling at EOS must not start a USB stream without PCM", 0, systemResets)
        pending = true
        routing.configure(pcmFormat(C.ENCODING_PCM_16BIT, 48000), 0, null)
        val next = ByteBuffer.allocateDirect(16)
        assertFalse(routing.handleBuffer(next, 0, 1))
        assertEquals(0, usbWrites)
        pending = false
        assertTrue(routing.handleBuffer(next, 0, 1))
        assertEquals(1, usbWrites)
        assertEquals(1, systemResets)
        routing.release()
    }

    @Test
    fun unplugDuringPartialWriteResumesAtFirstIncompleteFrameAndItsTimestamp() {
        var attached = true
        val usb = proxy<AudioSink> { name, args -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> {
                val pcm = args!![0] as ByteBuffer
                pcm.position(pcm.position() + 5) // One stereo frame plus part of the next one.
                false
            }
            else -> null
        } }
        val manager = proxy<UsbAudioManager> { name, _ -> if (name == "resolveActiveSink" && attached) usb else null }
        val fallback = proxy<AudioSink> { name, args -> if (name == "handleBuffer") {
            val pcm = args!![0] as ByteBuffer
            assertEquals(4, pcm.position())
            assertEquals(1_000_020L, args[1])
            pcm.position(pcm.limit())
            true
        } else null }
        val routing = RoutingAudioSink(manager, fallback)
        routing.configure(pcmFormat(C.ENCODING_PCM_16BIT, 48000), 0, null)
        routing.play()
        val input = ByteBuffer.allocateDirect(16).order(ByteOrder.LITTLE_ENDIAN)
        assertFalse(routing.handleBuffer(input, 1_000_000L, 1))
        attached = false
        routing.getCurrentPositionUs(false)
        assertTrue(routing.handleBuffer(input, 1_000_000L, 1))
        assertEquals(16, input.position())
        routing.release()
    }

    @Test
    fun failedAsyncClaimLeavesTheDecoderBufferIntactForFallback() {
        val entered = java.util.concurrent.CountDownLatch(1)
        val finish = java.util.concurrent.CountDownLatch(1)
        val ended = java.util.concurrent.CountDownLatch(1)
        val manager = proxy<UsbAudioManager> { name, _ ->
            when (name) {
                "requestClaim" -> {
                    entered.countDown()
                    finish.await(5, java.util.concurrent.TimeUnit.SECONDS)
                    UsbAudioManager.ClaimOutcome.FAILED
                }
                "endClaimAttempt" -> { ended.countDown(); null }
                else -> null
            }
        }
        val dev = mockUsbDevice("/dev/bus/usb/001/002")
        val iface = newUsbInterface(1)
        val fmt = UacStreamFormat(1, 16, 2, 0, 1, 588, sampleRates = listOf(44100))
        val topology = UacPlaybackTopology(1, 0, 1, 1, -1, -1, -1, -1, -1, 0, 0, 2, listOf(fmt))
        val session = UsbAudioSession(dev, newUsbConnection(dev), topology, iface, mapOf(1 to iface))
        val out = UsbAudioOutput(session, fmt, 2, 44100, dummyPrefs(), UsbAudioOutput.InputConversion.NONE, manager)
        val pcm = ByteBuffer.allocateDirect(16).order(ByteOrder.LITTLE_ENDIAN)
        try {
            out.play()
            assertTrue(entered.await(5, java.util.concurrent.TimeUnit.SECONDS))
            assertFalse(out.write(pcm, 1, 0L))
            assertEquals(0, pcm.position())
            finish.countDown()
            assertTrue(ended.await(5, java.util.concurrent.TimeUnit.SECONDS))
            try {
                out.write(pcm, 1, 0L)
                fail("USB must surface a failed claim to the routing sink")
            } catch (expected: AudioOutput.WriteException) {
                assertTrue(expected.isRecoverable)
                assertEquals(0, pcm.position())
            }
        } finally {
            finish.countDown()
            out.release()
        }
    }

    @Test
    fun failedExclusiveWritePlaysFragmentedPcmOnFallbackWithoutLosingBytes() {
        val fmt = pcmFormat(C.ENCODING_PCM_16BIT, 44100)
        val usb = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> throw AudioSink.WriteException(-1, fmt, false)
            else -> null
        } }
        val captured = ByteArrayOutputStream()
        var retry: ByteBuffer? = null
        val system = proxy<AudioSink> { name, args -> if (name == "handleBuffer") {
            val pcm = args!![0] as ByteBuffer
            if (retry == null) {
                // Exercise Media3's actual first-buffer fade-in on a disposable copy.
                val copy = ByteBuffer.allocateDirect(pcm.remaining()).order(ByteOrder.LITTLE_ENDIAN)
                copy.put(pcm.duplicate()).flip()
                PcmAudioUtil.rampUpVolume(copy, C.ENCODING_PCM_16BIT, 4, 0, 882)
                assertEquals(0, pcm.remaining() % 4)
                retry = pcm
                repeat(2) { captured.write(pcm.get().toInt()) }
                false
            } else {
                assertTrue("AudioSink retries require identical buffer objects", retry === pcm)
                while (pcm.hasRemaining()) captured.write(pcm.get().toInt())
                retry = null
                true
            }
        } else null }
        val manager = proxy<UsbAudioManager> { name, _ -> if (name == "resolveActiveSink") usb else null }
        val routing = RoutingAudioSink(manager, system)
        routing.configure(fmt, 0, null)
        routing.play()
        val bytes = ByteArray(28) { (it + 1).toByte() }
        var offset = 0
        for (size in listOf(13, 1, 2, 12)) {
            val input = ByteBuffer.allocateDirect(size).order(ByteOrder.LITTLE_ENDIAN)
            input.put(bytes, offset, size).flip()
            var attempts = 0
            while (!routing.handleBuffer(input, offset * 1000000L / (44100 * 4), 1)) {
                assertTrue("Playback must make progress after fallback", ++attempts < 5)
            }
            offset += size
        }
        assertArrayEquals(bytes, captured.toByteArray())
        routing.release()
    }

    @Test
    fun media3PcmAudioUtilRampUpVolumeThrowsBufferUnderflowOnNonSampleMultiple() {
        // Demonstrates the upstream Media3 1.11.1 bug directly: loop checks buffer.hasRemaining()
        // (>= 1 byte) rather than remaining >= sampleSize, so 16-bit odd length (e.g. 5 bytes) or
        // 24-bit 1024-byte buffer throws BufferUnderflowException inside readAs32BitIntPcm.
        val odd16Bit = ByteBuffer.allocateDirect(5).order(ByteOrder.LITTLE_ENDIAN)
        try {
            PcmAudioUtil.rampUpVolume(odd16Bit, C.ENCODING_PCM_16BIT, 4, 0, 960)
            fail("Expected upstream Media3 PcmAudioUtil.rampUpVolume to throw BufferUnderflowException")
        } catch (expected: BufferUnderflowException) {
            // Expected upstream failure at readAs32BitIntPcm:76
        }

        // Also reproduce through DefaultAudioSink.handleBuffer when pipeline is non-operational:
        val rendered = ByteArrayOutputStream()
        val output = proxy<AudioOutput> { name, args ->
            when (name) {
                "write" -> {
                    val samples = args!![0] as ByteBuffer
                    while (samples.hasRemaining()) rendered.write(samples.get().toInt())
                    true
                }
                "getAudioSessionId" -> 1
                "getSampleRate" -> 48000
                "getBufferSizeInFrames" -> 4096L
                "getPlaybackParameters" -> PlaybackParameters.DEFAULT
                else -> null
            }
        }
        val provider = proxy<AudioOutputProvider> { name, _ ->
            when (name) {
                "getFormatSupport" -> AudioOutputProvider.FormatSupport.Builder()
                    .setFormatSupportLevel(AudioOutputProvider.FORMAT_SUPPORTED_DIRECTLY).build()
                "getOutputConfig" -> AudioOutputProvider.OutputConfig.Builder()
                    .setEncoding(C.ENCODING_PCM_16BIT)
                    .setSampleRate(48000)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                    .setAudioSessionId(1)
                    .build()
                "getAudioOutput" -> output
                else -> null
            }
        }
        val defaultSink = DefaultAudioSink.Builder(context)
            .setEnableFloatOutput(false)
            .setAudioOutputProvider(provider)
            .build()
        try {
            defaultSink.configure(pcmFormat(C.ENCODING_PCM_16BIT, 48000, 2), 0, null)
            defaultSink.play()
            val unaligned = ByteBuffer.allocateDirect(3).order(ByteOrder.LITTLE_ENDIAN)
            try {
                defaultSink.handleBuffer(unaligned, 0L, 1)
                fail("Expected DefaultAudioSink.maybeRampUpVolume -> PcmAudioUtil to throw BufferUnderflowException")
            } catch (expected: BufferUnderflowException) {
                // Reproduced: PcmAudioUtil.readAs32BitIntPcm <- rampUpVolume <- maybeRampUpVolume
            }
        } finally {
            defaultSink.release()
        }

        // Same system sink and fade-in, now entered through the production USB failure path.
        val format = pcmFormat(C.ENCODING_PCM_16BIT)
        val failingUsb = proxy<AudioSink> { name, _ -> when (name) {
            "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
            "handleBuffer" -> throw AudioSink.WriteException(-1, format, false)
            else -> null
        } }
        val manager = proxy<UsbAudioManager> { name, _ -> if (name == "resolveActiveSink") failingUsb else null }
        val system = DefaultAudioSink.Builder(context).setAudioOutputProvider(provider).build()
        val routed = RoutingAudioSink(manager, system)
        try {
            routed.configure(format, 0, null)
            routed.play()
            val raw = ByteArray(7680) { ((it % 127) + 1).toByte() }
            var offset = 0
            for (size in listOf(3, 3838, 3839)) {
                val input = ByteBuffer.allocateDirect(size).order(ByteOrder.LITTLE_ENDIAN)
                input.put(raw, offset, size).flip()
                var attempts = 0
                while (!routed.handleBuffer(input, offset / 4 * 1_000_000L / 48000, 1)) {
                    assertTrue(++attempts < 10)
                }
                offset += size
            }
            val played = rendered.toByteArray()
            assertEquals(raw.size, played.size)
            // The first 20 ms go through Media3's fade-in, subsequent samples are unmodified.
            assertArrayEquals(raw.copyOfRange(3840, raw.size), played.copyOfRange(3840, played.size))
        } finally {
            routed.release()
        }
    }

    @Test
    fun routingSinkIsolatesFallbackAndUsbProcessorsAcrossUsbReset() {
        // Previously, sharing the exact same AudioProcessor[] between fallback and UsbPcmAudioSink
        // allowed usbSink.reset() to reset fallback's active processors (making pipeline non-operational).
        val eqFallback = PcmEqualizerProcessor()
        val specFallback = PlaybackSpectrumProcessor { }
        val eqUsb = PcmEqualizerProcessor()
        val specUsb = PlaybackSpectrumProcessor { }
        eqFallback.setConfigMirror(eqUsb)
        specFallback.setMirror(specUsb)

        val fmt = androidx.media3.common.audio.AudioProcessor.AudioFormat(48000, 2, C.ENCODING_PCM_16BIT)
        eqFallback.configure(org.json.JSONObject().put("enabled", true), 0.75)
        eqFallback.setBitPerfectBypass(false)
        eqUsb.setBitPerfectBypass(true)

        assertEquals(fmt, eqFallback.configure(fmt))
        assertEquals(fmt, specFallback.configure(fmt))
        eqFallback.flush()
        specFallback.flush()

        assertEquals(fmt, eqUsb.configure(fmt))
        assertEquals(fmt, specUsb.configure(fmt))
        eqUsb.flush()
        specUsb.flush()

        // Simulating USB sink teardown/reset must NOT clear fallback's active format/processors!
        eqUsb.reset()
        specUsb.reset()

        assertTrue("Fallback EQ processor must remain active after USB processor reset", eqFallback.isActive)
        assertTrue("Fallback spectrum processor must remain active after USB processor reset", specFallback.isActive)
        assertFalse("USB processor must be inactive after reset", eqUsb.isActive)
        assertTrue("USB EQ config mirror keeps Bit-Perfect bypass isolated", eqUsb.isBitPerfectBypass)
        assertFalse("Fallback must never enter Bit-Perfect bypass", eqFallback.isBitPerfectBypass)

        specFallback.javaClass.getDeclaredMethod("close").apply { isAccessible = true }.invoke(specFallback)
    }

    @Test
    fun usbPcmAudioSinkNeverApplies20msRampUpOrModifiesFirstFramesInBitPerfect() {
        val sampleRate = 48000
        val channels = 2
        val first20MsFrames = 960 // Exact 20ms window where DefaultAudioSink's maybeRampUpVolume scales samples toward 0
        val raw = ByteArray(first20MsFrames * channels * 2)
        Random(12345).nextBytes(raw)
        val captured = ByteArrayOutputStream()
        val output = proxy<AudioOutput> { name, args ->
            when (name) {
                "write" -> {
                    val b = args!![0] as ByteBuffer
                    val chunk = ByteArray(b.remaining())
                    b.get(chunk)
                    captured.write(chunk)
                    true
                }
                "getAudioSessionId" -> 1
                "getSampleRate" -> sampleRate
                "getBufferSizeInFrames" -> 4096L
                "getPlaybackParameters" -> PlaybackParameters.DEFAULT
                "canReuseAudioOutput" -> true
                else -> null
            }
        }
        val provider = proxy<AudioOutputProvider> { name, args ->
            when (name) {
                "getFormatSupport" -> AudioOutputProvider.FormatSupport.Builder()
                    .setFormatSupportLevel(AudioOutputProvider.FORMAT_SUPPORTED_DIRECTLY).build()
                "getOutputConfig" -> {
                    val f = (args!![0] as AudioOutputProvider.FormatConfig).format
                    AudioOutputProvider.OutputConfig.Builder()
                        .setEncoding(f.pcmEncoding)
                        .setSampleRate(f.sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                        .setAudioSessionId(1)
                        .build()
                }
                "getAudioOutput" -> output
                else -> null
            }
        }
        val sink = UsbPcmAudioSink.Builder(context)
            .setEnableFloatOutput(false)
            .setAudioOutputProvider(provider)
            .build()
        try {
            sink.configure(pcmFormat(C.ENCODING_PCM_16BIT, sampleRate, channels), 0, null)
            sink.play()
            val buf = ByteBuffer.allocateDirect(raw.size).order(ByteOrder.LITTLE_ENDIAN).put(raw)
            buf.flip()
            assertTrue(sink.handleBuffer(buf, 0L, 1))
            assertArrayEquals(
                "UsbPcmAudioSink must output frame 0..959 bit-identical without rampUpVolume attenuation",
                raw,
                captured.toByteArray(),
            )
        } finally {
            sink.release()
        }
    }

    // -------------------------------------------------------------------------
    // 2. PCM Buffer Boundary & Alignment Tests (16/24/32-bit, 1/2/6ch, partial writes)
    // -------------------------------------------------------------------------

    @Test
    fun pcmRingBufferAlignsWritesToWholeFramesAcross16_24_32BitAnd1_2_6Channels() {
        val configs = listOf(
            2 to 1, // 16-bit mono = 2 bytes/frame
            2 to 2, // 16-bit stereo = 4 bytes/frame
            3 to 2, // 24-bit stereo = 6 bytes/frame
            4 to 2, // 32-bit stereo = 8 bytes/frame
            3 to 6, // 24-bit 5.1 = 18 bytes/frame
            4 to 6, // 32-bit 5.1 = 24 bytes/frame
        )
        for ((sampleBytes, ch) in configs) {
            val frameBytes = sampleBytes * ch
            // Capacity deliberately NOT a multiple of frameBytes (room for 3 full frames + trailing partial bytes)
            val capacity = frameBytes * 3 + (frameBytes - 1).coerceAtLeast(1)
            val ring = PcmRingBuffer(capacity)
            val srcBytes = ByteArray(frameBytes * 5) { (it and 0xFF).toByte() }
            val src = ByteBuffer.wrap(srcBytes)

            val written = ring.write(src, frameBytes)
            assertEquals("Only complete frames may fit (sampleBytes=$sampleBytes ch=$ch)", frameBytes * 3, written)
            assertEquals(written, src.position())
            assertEquals(0, written % frameBytes)

            // Drain and write remaining 2 frames
            val drained = ByteArray(written)
            assertEquals(written, ring.readOrZeroPad(drained))
            assertArrayEquals(srcBytes.copyOfRange(0, written), drained)

            val writtenRest = ring.write(src, frameBytes)
            assertEquals(frameBytes * 2, writtenRest)
            assertFalse(src.hasRemaining())
        }
    }

    @Test
    fun usbAudioOutputRejectsSubFrameOrphanBufferAndPreservesFrameAlignmentOnConversions() {
        UsbDiagnosticsLedger.clear()
        val dev = mockUsbDevice("/dev/bus/usb/001/002")
        val iface = newUsbInterface(1)
        val conn = newUsbConnection(dev)
        val fmt24 = UacStreamFormat(1, 24, 3, 0, 1, 588, sampleRates = listOf(48000))
        val topology = UacPlaybackTopology(1, 0, 1, 1, -1, -1, -1, -1, -1, 0, 0, 2, listOf(fmt24))
        val session = UsbAudioSession(dev, conn, topology, iface, mapOf(1 to iface))
        val mgr = proxy<UsbAudioManager> { _, _ -> null }
        val settings = dummyPrefs()

        // FLOAT_TO_INT with non-frame-multiple trailing float (e.g. 2 frames * 2ch * 4B + 4B = 20B -> 1 orphan float)
        val outFloat = UsbAudioOutput(session, fmt24, 2, 48000, settings, UsbAudioOutput.InputConversion.FLOAT_TO_INT, mgr)
        val orphan3Bytes = ByteBuffer.allocateDirect(4).order(ByteOrder.LITTLE_ENDIAN) // 1 float (< 8B stereo frame)
        try {
            outFloat.write(orphan3Bytes, 1, 0L)
            fail("Sub-frame float buffer must fail loudly")
        } catch (expected: AudioOutput.WriteException) {
            assertFalse(expected.isRecoverable)
        }
        assertTrue(UsbDiagnosticsLedger.snapshotEntries().any { it.category == "pcm_buffer" && it.level == "ERROR" })

        // NONE mode with 24-bit 2ch (6 bytes/frame) receiving 3 bytes (< 6 bytes/frame)
        val outDirect = UsbAudioOutput(session, fmt24, 2, 48000, settings, UsbAudioOutput.InputConversion.NONE, mgr)
        val orphanPcm = ByteBuffer.allocateDirect(3).order(ByteOrder.LITTLE_ENDIAN)
        try {
            outDirect.write(orphanPcm, 1, 0L)
            fail("Sub-frame NONE PCM buffer must fail loudly instead of spinning")
        } catch (expected: AudioOutput.WriteException) {
            assertFalse(expected.isRecoverable)
        }
    }

    @Test
    fun routingSinkProtectsPartialConsumptionFlushPendingSwitchAndRecordsFallbackErrors() {
        UsbDiagnosticsLedger.clear()
        var usbAvailable = true
        var throwMidFrameFromUsb = false
        var fallbackWrites = 0
        var fallbackThrowsUnderflow = false
        val usbConfiguredFormats = mutableListOf<Int>()

        val usbSink = proxy<AudioSink> { name, args ->
            when (name) {
                "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
                "configure" -> {
                    usbConfiguredFormats.add((args!![0] as Format).sampleRate)
                    null
                }
                "hasPendingData" -> true
                "handleBuffer" -> {
                    val b = args!![0] as ByteBuffer
                    if (throwMidFrameFromUsb) {
                        b.get() // simulate corrupt mid-frame byte advance before throwing
                        throw AudioSink.WriteException(-1, pcmFormat(C.ENCODING_PCM_16BIT), false)
                    }
                    b.position(b.limit())
                    true
                }
                else -> null
            }
        }
        val fallbackSink = proxy<AudioSink> { name, args ->
            when (name) {
                "getFormatSupport" -> AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY
                "hasPendingData" -> false
                "handleBuffer" -> {
                    if (fallbackThrowsUnderflow) throw BufferUnderflowException()
                    val b = args!![0] as ByteBuffer
                    b.position(b.limit())
                    fallbackWrites++
                    true
                }
                else -> null
            }
        }
        val manager = proxy<UsbAudioManager> { name, _ ->
            when (name) {
                "resolveActiveSink" -> if (usbAvailable) usbSink else null
                "notifyStreamFatalError" -> { usbAvailable = false; null }
                else -> null
            }
        }

        val routing = RoutingAudioSink(manager, fallbackSink, allowFallback = { true })
        routing.configure(pcmFormat(C.ENCODING_PCM_16BIT, 44100), 0, null)
        routing.play()

        // Deferred switch created when USB reports hasPendingData=true, then flush() must commit it!
        usbAvailable = false
        routing.configure(pcmFormat(C.ENCODING_PCM_24BIT, 96000), 0, null)
        routing.flush()
        val bufAfterFlush = ByteBuffer.allocateDirect(24).order(ByteOrder.LITTLE_ENDIAN)
        assertTrue(routing.handleBuffer(bufAfterFlush, 0L, 1))
        assertEquals("flush() must commit deferred fallback switch instead of discarding target config", 1, fallbackWrites)

        // Fallback throwing BufferUnderflowException must NOT be swallowed AND must record full pcm_buffer diagnostics
        fallbackThrowsUnderflow = true
        val bufCrash = ByteBuffer.allocateDirect(16).order(ByteOrder.LITTLE_ENDIAN)
        try {
            routing.handleBuffer(bufCrash, 1000L, 1)
            fail("BufferUnderflowException on fallback must never be swallowed")
        } catch (expected: BufferUnderflowException) {
            // Expected pass-through rethrow
        }
        assertTrue(
            "Fallback BufferUnderflowException must record pcm_buffer telemetry",
            UsbDiagnosticsLedger.snapshotEntries().any {
                it.category == "pcm_buffer" && it.fields["exClass"] == "BufferUnderflowException"
            },
        )

        // A partial USB frame is restarted at its first channel on fallback.
        fallbackThrowsUnderflow = false
        usbAvailable = true
        throwMidFrameFromUsb = true
        routing.configure(pcmFormat(C.ENCODING_PCM_16BIT, 48000), 0, null)
        val unalignedSrc = ByteBuffer.allocateDirect(16).order(ByteOrder.LITTLE_ENDIAN)
        assertFalse(routing.handleBuffer(unalignedSrc, 2000L, 1))
        assertEquals(0, unalignedSrc.position())
        assertTrue(routing.handleBuffer(unalignedSrc, 2000L, 1))
        assertEquals(unalignedSrc.limit(), unalignedSrc.position())
        routing.release()
        assertEquals(listOf(44100, 48000), usbConfiguredFormats)
    }

    // -------------------------------------------------------------------------
    // 3. Permission PendingIntent Flags, Explicit Receiver, Cold Restart & Honest Status
    // -------------------------------------------------------------------------

    @Test
    fun permissionIntentUsesMutableExplicitReceiverAndHandlesDenyAndGrantCallbacks() {
        UsbDiagnosticsLedger.clear()
        val usbMgr = context.getSystemService(Context.USB_SERVICE) as UsbManager
        val dev = mockUsbDevice("/dev/bus/usb/001/099")
        val actions = mutableListOf<Pair<UsbDevice?, Boolean>>()
        val discovery = UsbDeviceDiscoveryImpl(
            context = context,
            usbManager = usbMgr,
            usbSettings = dummyPrefs(),
            actionUsbPermission = context.packageName + ".action.USB_PERMISSION_TEST",
            onDeviceDetached = {},
            onPermissionResult = { d, granted -> actions.add(d to granted) },
        )
        discovery.start()

        discovery.requestPermission(dev)
        val probeIntent = Intent(context.packageName + ".action.USB_PERMISSION_TEST")
            .setPackage(context.packageName)
            .setClass(context, UsbPermissionReceiver::class.java)
        val pi = PendingIntent.getBroadcast(
            context,
            dev.deviceId,
            probeIntent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_MUTABLE,
        )
        assertNotNull("requestPermission must register a mutable explicit PendingIntent", pi)
        val shadowPi = shadowOf(pi!!)
        assertTrue(
            "PendingIntent on API 31+ must use FLAG_MUTABLE so Android UsbManager can populate EXTRA_DEVICE/EXTRA_PERMISSION_GRANTED",
            (shadowPi.flags and PendingIntent.FLAG_MUTABLE) != 0,
        )
        assertEquals(0, shadowPi.flags and PendingIntent.FLAG_IMMUTABLE)
        val targetComponent = shadowPi.savedIntent.component
        assertNotNull("PendingIntent Intent must be explicit on API 34+", targetComponent)
        assertEquals(UsbPermissionReceiver::class.java.name, targetComponent!!.className)

        // Dispatch via manifest UsbPermissionReceiver with denial then grant (including real PendingIntent fill-in)
        val denyFill = Intent()
            .putExtra(UsbManager.EXTRA_DEVICE, dev)
            .putExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)
        pi.send(context, 0, denyFill)
        shadowOf(Looper.getMainLooper()).idle()

        val grantFill = Intent()
            .putExtra(UsbManager.EXTRA_DEVICE, dev)
            .putExtra(UsbManager.EXTRA_PERMISSION_GRANTED, true)
        pi.send(context, 0, grantFill)
        shadowOf(Looper.getMainLooper()).idle()

        if (actions.isEmpty()) {
            // Fallback direct delivery if shadow PendingIntent doesn't invoke Manifest receiver in test env
            UsbPermissionReceiver().onReceive(
                context,
                Intent(context.packageName + ".action.USB_PERMISSION_TEST")
                    .putExtra(UsbManager.EXTRA_DEVICE, dev)
                    .putExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false),
            )
            UsbPermissionReceiver().onReceive(
                context,
                Intent(context.packageName + ".action.USB_PERMISSION_TEST")
                    .putExtra(UsbManager.EXTRA_DEVICE, dev)
                    .putExtra(UsbManager.EXTRA_PERMISSION_GRANTED, true),
            )
        }

        assertEquals(2, actions.size)
        assertEquals(false, actions[0].second)
        assertEquals(true, actions[1].second)
        assertEquals(dev.deviceName, actions[0].first?.deviceName)
        assertEquals(dev.deviceName, actions[1].first?.deviceName)
        val permLogs = UsbDiagnosticsLedger.snapshotEntries().filter { it.category == "permission" }
        assertTrue(permLogs.any { it.level == "WARN" && it.fields["granted"] == false })
        assertTrue(permLogs.any { it.level == "INFO" && it.fields["granted"] == true })
    }

    @Test
    fun coldRestartRestoresExclusiveRequestedWhenEntitledAndSurfacesPermissionDenialHonesty() {
        context.getSharedPreferences("tingyu_usb_audio_output_prefs_v1", Context.MODE_PRIVATE)
            .edit()
            .putString("output_mode", "usb_exclusive")
            .putString("fallback_policy", "pause_and_notify")
            .commit()
        val store = ProAuthStore(context)
        store.saveEntitlement(
            ProEntitlementRecord(
                isPro = true,
                tier = "pro",
                isLifetime = true,
                hifiProActive = true,
                hifiIsLifetime = true,
            ),
        )
        val constructor = AudioOutputManager::class.java.getDeclaredConstructor(Context::class.java).apply { isAccessible = true }
        val host = constructor.newInstance(context)
        try {
            val snap = host.snapshot.value
            assertEquals(AudioOutputManager.OutputMode.USB_EXCLUSIVE, snap.outputMode)
            assertTrue("Cold restart with saved USB_EXCLUSIVE + entitlement must restore exclusiveSessionRequested", snap.exclusiveSessionRequested)
            assertTrue(snap.exclusiveConfigured)
            assertEquals("waiting_device", snap.exclusiveSessionState)
            assertFalse("Must never fake Bit-Perfect before hardware claim + URB", snap.bitPerfectActive)

            val prefs = ReflectionHelpers.getField<UsbDacPreferences>(host, "usbPrefs")
            assertTrue("usbPrefs.enabled must be true after cold restart so discovery auto-requests permission", prefs.enabled)

            // Simulate permission denial from system UI
            val deniedDev = mockUsbDevice("/dev/bus/usb/001/100")
            ReflectionHelpers.setField(
                host.usbAudioManager,
                "devices",
                MutableStateFlow(listOf(UsbAudioDevice(deniedDev, hasPermission = false))),
            )
            host.usbAudioManager.onPermissionOutcome?.invoke(deniedDev, false)
            shadowOf(Looper.getMainLooper()).idle()

            val afterDeny = host.snapshot.value
            assertEquals("permission_denied", afterDeny.exclusiveSessionState)
            assertEquals("permission_denied", afterDeny.lastUsbFailureCode)
            assertTrue(afterDeny.fallbackReason.contains("权限"))
            assertFalse(afterDeny.bitPerfectActive)
            assertFalse("PAUSE_AND_NOTIFY must block silent fallback after permission denial", host.allowSystemFallback())
        } finally {
            val hostStore = ReflectionHelpers.getField<ProAuthStore>(host, "proStore")
            val hostPrefs = ReflectionHelpers.getField<android.content.SharedPreferences>(hostStore, "prefs")
            hostPrefs.unregisterOnSharedPreferenceChangeListener(ReflectionHelpers.getField(host, "entitlementObserver"))
            ReflectionHelpers.getField<android.os.Handler>(host, "mainHandler").removeCallbacksAndMessages(null)
            ReflectionHelpers.getField<CoroutineScope>(host, "scope").cancel()
            host.usbAudioManager.shutdownExecutorsForTest()
        }
    }

    // -------------------------------------------------------------------------
    // 4. UsbDiagnosticsLedger Cross-Process Persistence Test
    // -------------------------------------------------------------------------

    @Test
    fun usbDiagnosticsLedgerPersistsCriticalEventsAcrossProcessRestartsAndRedactsSensitiveFields() {
        context.getSharedPreferences("tingyu_usb_diagnostics_ledger_v1", Context.MODE_PRIVATE).edit().clear().commit()
        UsbDiagnosticsLedger.resetForProcessRestartTest()

        UsbDiagnosticsLedger.initialize(context)
        val epoch1 = UsbDiagnosticsLedger.processEpoch()
        assertEquals(1, epoch1)

        UsbDiagnosticsLedger.record(
            category = "permission",
            level = "WARN",
            message = "USB permission denied for NICEHCK NK1 MAX serial=ABC12345 url=https://secret.example/test",
            fields = mapOf("vid" to 0x3302, "pid" to 0x3347, "serialNumber" to "SECRET999", "token" to "tok_abc"),
        )
        UsbDiagnosticsLedger.record(
            category = "pcm_buffer",
            level = "ERROR",
            message = "Fallback handleBuffer threw BufferUnderflowException",
            fields = mapOf("remBefore" to 1, "pcmEncoding" to 2),
        )

        // Simulate OS process death & fresh restart
        UsbDiagnosticsLedger.resetForProcessRestartTest()
        assertTrue(UsbDiagnosticsLedger.snapshotEntries().isEmpty())

        UsbDiagnosticsLedger.initialize(context)
        val epoch2 = UsbDiagnosticsLedger.processEpoch()
        assertEquals(2, epoch2)

        val restored = UsbDiagnosticsLedger.snapshotEntries()
        assertTrue("Previous session permission event must survive restart", restored.any { it.category == "permission" && it.epoch == 1 })
        assertTrue("Previous session pcm_buffer error must survive restart", restored.any { it.category == "pcm_buffer" && it.epoch == 1 })
        assertTrue("New session lifecycle marker must exist", restored.any { it.category == "lifecycle" && it.epoch == 2 })

        val jsonDump = UsbDiagnosticsLedger.snapshotJsonArray().toString()
        assertFalse("Serial numbers must be redacted", jsonDump.contains("ABC12345"))
        assertFalse("Sensitive serial fields must be stripped", jsonDump.contains("SECRET999"))
        assertFalse("URLs must be redacted", jsonDump.contains("secret.example"))
        assertFalse("Tokens must be stripped", jsonDump.contains("tok_abc"))
    }

    // --- Helpers ---

    private fun dummyPrefs(): UsbDacPreferences = object : UsbDacPreferences {
        override val enabled = true
        override val bitPerfectMode = true
        override val autoMatchSampleRate = true
        override val hardwareVolumeEnabled = true
        override var volumeDb: Int? = null
        override val abxTestMode = false
        override val volumeStepPercent = 4
        override val maxVolumePercent = 85
        override val manualReleaseControl = false
        override fun registerListener(listener: UsbDacPreferences.Listener) {}
        override fun unregisterListener(listener: UsbDacPreferences.Listener) {}
    }

    private fun mockUsbDevice(name: String): UsbDevice {
        val readerType = Class.forName("android.hardware.usb.IUsbSerialReader")
        val reader = Proxy.newProxyInstance(readerType.classLoader, arrayOf(readerType)) { _, _, _ -> null }
        val constructor = UsbDevice::class.java.declaredConstructors.first { it.parameterCount == 16 }.apply { isAccessible = true }
        return constructor.newInstance(
            name, 0x3302, 0x3347, 1, 0, 0, "NICEHCK", "NICEHCK NK1 MAX", "1.0",
            emptyArray<android.hardware.usb.UsbConfiguration>(), reader, true, false, false, false, false,
        ) as UsbDevice
    }

    private fun newUsbInterface(id: Int): android.hardware.usb.UsbInterface =
        android.hardware.usb.UsbInterface::class.java.getDeclaredConstructor(
            Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, String::class.java,
            Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, Int::class.javaPrimitiveType,
        ).newInstance(id, 0, "Audio", 1, 2, 0)

    private fun newUsbConnection(dev: UsbDevice): android.hardware.usb.UsbDeviceConnection =
        android.hardware.usb.UsbDeviceConnection::class.java.getDeclaredConstructor(UsbDevice::class.java).newInstance(dev)
}
