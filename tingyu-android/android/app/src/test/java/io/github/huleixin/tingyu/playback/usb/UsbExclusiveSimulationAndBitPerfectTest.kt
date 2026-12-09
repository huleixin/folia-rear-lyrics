package io.github.huleixin.tingyu.playback.usb

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import io.github.huleixin.tingyu.playback.PcmEqualizerProcessor
import io.github.huleixin.tingyu.playback.PlaybackSpectrumProcessor
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.ostrichbat2k.usbdac.protocol.SyncType
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.protocol.UsbAudioDescriptorParserUac1
import org.ostrichbat2k.usbdac.protocol.UsbAudioDescriptorParserUac2
import org.ostrichbat2k.usbdac.protocol.UsbAudioDescriptorParserUac3
import org.ostrichbat2k.usbdac.streaming.FeedbackDecoder
import org.ostrichbat2k.usbdac.streaming.FeedbackRateCrossCheck
import org.ostrichbat2k.usbdac.streaming.IsoPacketScheduler
import org.ostrichbat2k.usbdac.streaming.PcmRingBuffer
import org.ostrichbat2k.usbdac.streaming.UrbQueueShape
import org.ostrichbat2k.usbdac.streaming.UsbIsoStreamEngine
import org.ostrichbat2k.usbdac.streaming.UsbNativeBridge
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.sin

/**
 * USB 独占驱动、UAC 1.0/2.0/3.0 描述符解析、异步反馈时钟、故障注入与
 * Bit-Perfect 采样级字节一致性自动化验证套件。
 *
 * 注：本测试套件在无实体 USB DAC 硬件条件下，通过真实音频处理链路
 * （PcmEqualizerProcessor -> PlaybackSpectrumProcessor -> PcmRingBuffer -> UsbIsoStreamEngine）
 * 与模拟 USB 等时传输桥接（UsbNativeBridge）验证软件层样本 1:1 无损透传与异常恢复。
 */
class UsbExclusiveSimulationAndBitPerfectTest {

    private fun buildActiveEqConfig(vararg gains: Double): JSONObject =
        JSONObject().apply {
            put("enabled", true)
            put("bypass", false)
            put("headroomDb", -3.0)
            val arr = JSONArray()
            for (i in 0 until 10) {
                arr.put(if (i < gains.size) gains[i] else 0.0)
            }
            put("gains", arr)
        }

    // =========================================================================
    // 1. Bit-Perfect 采样级一致性验证 (16-bit / 24-bit / 32-bit PCM)
    // =========================================================================

    @Test
    fun bitPerfect16Bit44k1_preservesExactPcmBytesThroughDspSpectrumAndUsbUrbStream() {
        val sampleRate = 44100
        val channels = 2
        val frameCount = 1764 // 40ms @ 44.1kHz (40 x 1ms USB frames)
        val inputBytes = generateDeterministic16BitPcm(frameCount, channels)

        val eq = PcmEqualizerProcessor().apply {
            // 故意配置大幅度 EQ 与 ReplayGain，验证 Bit-Perfect 直通模式下完全旁路且不产生任何样本改动
            configure(buildActiveEqConfig(8.0, 6.0, -5.0, -7.0, 4.0, 9.0, -6.0, 5.0, 7.0, 8.0), 0.72)
            setBitPerfectBypass(true)
        }
        val clockMs = AtomicLong(1000L)
        val spectrum = PlaybackSpectrumProcessor({ }, { clockMs.addAndGet(60L) }).apply {
            setEnabled(true)
        }

        val format = AudioProcessor.AudioFormat(sampleRate, channels, C.ENCODING_PCM_16BIT)
        val eqOutFormat = eq.configure(format)
        val specOutFormat = spectrum.configure(eqOutFormat)
        eq.flush()
        spectrum.flush()

        assertEquals(C.ENCODING_PCM_16BIT, eqOutFormat.encoding)
        assertEquals(C.ENCODING_PCM_16BIT, specOutFormat.encoding)

        val processedBytes = runThroughProcessors(inputBytes, eq, spectrum)
        assertArrayEquals(
            "Bit-Perfect 16-bit PCM 经过 EQ(bypass) + Spectrum 后必须与原始输入 100% 逐字节一致",
            inputBytes,
            processedBytes,
        )

        // 继续送入 PcmRingBuffer + UsbIsoStreamEngine，验证提交到 USB URB 的音频载荷逐字节一致
        val urbCapturedBytes = streamThroughSimulatedUsbUrbEngine(
            pcmBytes = processedBytes,
            sampleRateHz = sampleRate,
            channels = channels,
            bitResolution = 16,
            subslotSize = 2,
            maxPacketSize = 192,
        )
        assertTrue("USB Isochronous 引擎应当成功提交非空 URB 音频帧", urbCapturedBytes.size >= inputBytes.size)
        val actualPrefix = urbCapturedBytes.copyOfRange(0, inputBytes.size)
        assertArrayEquals(
            "Bit-Perfect 16-bit PCM 提交至 USB URB 的样本载荷必须与解码源 PCM 100% 逐字节一致",
            inputBytes,
            actualPrefix,
        )
    }

    @Test
    fun bitPerfect24Bit96k_preservesExact3BytePackedPcmWithout16BitTruncation() {
        val sampleRate = 96000
        val channels = 2
        val frameCount = 960 // 10ms @ 96kHz (960 frames * 6 bytes = 5760 bytes)
        val inputBytes = generateDeterministic24BitPackedPcm(frameCount, channels)

        val eq = PcmEqualizerProcessor().apply {
            configure(buildActiveEqConfig(10.0, -8.0, 6.0, -4.0, 7.0, -9.0, 5.0, 8.0, -6.0, 11.0), 0.65)
            setBitPerfectBypass(true)
        }
        val clockMs = AtomicLong(2000L)
        val spectrum = PlaybackSpectrumProcessor({ }, { clockMs.addAndGet(60L) }).apply {
            setEnabled(true)
        }

        val format = AudioProcessor.AudioFormat(sampleRate, channels, C.ENCODING_PCM_24BIT)
        val eqOutFormat = eq.configure(format)
        val specOutFormat = spectrum.configure(eqOutFormat)
        eq.flush()
        spectrum.flush()

        assertEquals("24-bit 输入不得被降级为 16-bit", C.ENCODING_PCM_24BIT, eqOutFormat.encoding)
        assertEquals("24-bit 频谱监听不得改变位深", C.ENCODING_PCM_24BIT, specOutFormat.encoding)

        val processedBytes = runThroughProcessors(inputBytes, eq, spectrum)
        assertArrayEquals(
            "Bit-Perfect 24-bit (S24_3LE) 样本（含最低有效字节 LSB）必须 100% 原样保留",
            inputBytes,
            processedBytes,
        )

        val urbCapturedBytes = streamThroughSimulatedUsbUrbEngine(
            pcmBytes = processedBytes,
            sampleRateHz = sampleRate,
            channels = channels,
            bitResolution = 24,
            subslotSize = 3,
            maxPacketSize = 588,
        )
        assertTrue(urbCapturedBytes.size >= inputBytes.size)
        assertArrayEquals(
            "Bit-Perfect 24-bit/96kHz 提交至 USB URB 的样本必须与输入 100% 逐字节相同",
            inputBytes,
            urbCapturedBytes.copyOfRange(0, inputBytes.size),
        )
    }

    @Test
    fun bitPerfect32Bit192k_preservesExact4BytePcmAndKeepsReadOnlySpectrumActive() {
        val sampleRate = 192000
        val channels = 2
        val frameCount = 1920 // 10ms @ 192kHz (1920 * 8 = 15360 bytes)
        val inputBytes = generateDeterministic32BitPcm(frameCount, channels)

        val eq = PcmEqualizerProcessor().apply {
            configure(buildActiveEqConfig(9.0, 9.0, 9.0, -9.0, -9.0, 6.0, 6.0, -6.0, 8.0, 10.0), 0.80)
            setBitPerfectBypass(true)
        }
        val spectrumLatch = CountDownLatch(1)
        val receivedNonZeroSpectrum = AtomicBoolean(false)
        val clockMs = AtomicLong(5000L)
        val spectrum = PlaybackSpectrumProcessor(
            { bins ->
                if (bins != null && bins.any { it > 0 }) {
                    receivedNonZeroSpectrum.set(true)
                    spectrumLatch.countDown()
                }
            },
            { clockMs.addAndGet(100L) },
        ).apply {
            setEnabled(true)
        }

        val format = AudioProcessor.AudioFormat(sampleRate, channels, C.ENCODING_PCM_32BIT)
        val eqOutFormat = eq.configure(format)
        val specOutFormat = spectrum.configure(eqOutFormat)
        eq.flush()
        spectrum.flush()

        assertEquals(C.ENCODING_PCM_32BIT, eqOutFormat.encoding)
        assertEquals(C.ENCODING_PCM_32BIT, specOutFormat.encoding)

        val processedBytes = runThroughProcessors(inputBytes, eq, spectrum)
        assertArrayEquals(
            "Bit-Perfect 32-bit/192kHz 样本必须 100% 逐字节无损直通",
            inputBytes,
            processedBytes,
        )
        spectrumLatch.await(1, TimeUnit.SECONDS)
        assertTrue("只读频谱分析器在 Bit-Perfect 直通期间仍须正常提取 FFT 能量而不修改 PCM 数据", receivedNonZeroSpectrum.get())

        val urbCapturedBytes = streamThroughSimulatedUsbUrbEngine(
            pcmBytes = processedBytes,
            sampleRateHz = sampleRate,
            channels = channels,
            bitResolution = 32,
            subslotSize = 4,
            maxPacketSize = 1560,
        )
        assertTrue(urbCapturedBytes.size >= inputBytes.size)
        assertArrayEquals(
            "Bit-Perfect 32-bit/192kHz 提交至 USB URB 的样本必须与输入 100% 逐字节相同",
            inputBytes,
            urbCapturedBytes.copyOfRange(0, inputBytes.size),
        )
    }

    // =========================================================================
    // 2. 音效增强模式 (DSP_ENHANCED, 非 Bit-Perfect) 高位深处理与模式切换验证
    // =========================================================================

    @Test
    fun dspEnhancedMode_processes24BitAnd32BitPcmAtNativeBitDepthAndRestoresOnBypassToggle() {
        val sampleRate = 96000
        val channels = 2
        val input24 = generateDeterministic24BitPackedPcm(480, channels)

        val eq = PcmEqualizerProcessor().apply {
            configure(buildActiveEqConfig(6.0, 5.0, 4.0, 3.0, 2.0, 3.0, 4.0, 5.0, 6.0, 6.0), 0.90)
            setBitPerfectBypass(false) // 音效增强输出模式（非 Bit-Perfect）
        }
        val format = AudioProcessor.AudioFormat(sampleRate, channels, C.ENCODING_PCM_24BIT)
        val configured = eq.configure(format)
        eq.flush()

        assertEquals(C.ENCODING_PCM_24BIT, configured.encoding)
        val dspOutput = runThroughSingleProcessor(input24, eq)
        assertEquals(input24.size, dspOutput.size)
        assertFalse(
            "音效增强模式 (DSP_ENHANCED) 下开启 EQ 应当对 24-bit PCM 进行真实滤波调音",
            input24.contentEquals(dspOutput),
        )

        // 切回 Bit-Perfect 原始直通模式后，无需销毁重建即可立即恢复 1:1 原始字节透传
        eq.setBitPerfectBypass(true)
        eq.flush()
        val bitPerfectOutput = runThroughSingleProcessor(input24, eq)
        assertArrayEquals(
            "从音效增强模式切换回 Bit-Perfect 模式后，必须立即恢复 100% 原始 PCM 直通",
            input24,
            bitPerfectOutput,
        )

        // 再次切回音效增强模式，原保存的 10 段 EQ 增益必须保持有效
        eq.setBitPerfectBypass(false)
        eq.flush()
        val restoredDspOutput = runThroughSingleProcessor(input24, eq)
        assertArrayEquals(
            "退出 Bit-Perfect 切回音效增强模式后，之前保存的 EQ 曲线必须完整恢复生效",
            dspOutput,
            restoredDspOutput,
        )
    }

    // =========================================================================
    // 3. UAC 1.0 / 2.0 / 3.0 描述符解析与损坏描述符防御测试
    // =========================================================================

    @Test
    fun descriptorParser_parsesUac1Uac2AndUac3TopologiesAndRejectsCorruptedDescriptors() {
        // 3.1 UAC 1.0 拓扑：24-bit 离散采样率 (44.1kHz, 48kHz, 96kHz) + Feature Unit
        val uac1Raw = concatDescriptors(
            configurationDesc(1),
            interfaceDesc(number = 0, alt = 0, cls = 0x01, sub = 0x01, proto = 0x00),
            uac1InputTerminal(id = 1, type = 0x0101),
            uac1FeatureUnit(id = 2, sourceId = 1),
            uac1OutputTerminal(id = 3, type = 0x0301, sourceId = 2),
            interfaceDesc(number = 1, alt = 0, cls = 0x01, sub = 0x02, proto = 0x00),
            interfaceDesc(number = 1, alt = 1, cls = 0x01, sub = 0x02, proto = 0x00),
            uac1AsGeneral(terminalLink = 1),
            uac1FormatTypeI(channels = 2, subslotSize = 3, bitResolution = 24, rates = listOf(44100, 48000, 96000)),
            endpointDesc(address = 0x01, attributes = 0x0D, maxPacketSize = 588, bInterval = 1),
        )
        val uac1Topology = UsbAudioDescriptorParserUac1.parseUac1Playback(uac1Raw)
        assertNotNull("UAC 1.0 描述符应当解析成功", uac1Topology)
        assertEquals(1, uac1Topology!!.uacVersion)
        assertEquals(2, uac1Topology.outputFeatureUnitId)
        assertEquals(1, uac1Topology.formats.size)
        assertEquals(24, uac1Topology.formats[0].bitResolution)
        assertEquals(listOf(44100, 48000, 96000), uac1Topology.formats[0].sampleRates)

        // 3.2 UAC 2.0 拓扑：Clock Source + Async Feedback Endpoint + 32-bit PCM
        val uac2Raw = concatDescriptors(
            configurationDesc(1),
            interfaceDesc(number = 0, alt = 0, cls = 0x01, sub = 0x01, proto = 0x20),
            uac2ClockSource(id = 10, bmControls = 0x03),
            uac2InputTerminal(id = 1, type = 0x0101, clockId = 10, channels = 2),
            uac2FeatureUnit(id = 5, sourceId = 1, channels = 2),
            uac2OutputTerminal(id = 3, type = 0x0302, sourceId = 5, clockId = 10),
            interfaceDesc(number = 1, alt = 0, cls = 0x01, sub = 0x02, proto = 0x20),
            interfaceDesc(number = 1, alt = 1, cls = 0x01, sub = 0x02, proto = 0x20),
            uac2AsGeneral(terminalLink = 1, channels = 2),
            uac2FormatTypeI(subslotSize = 4, bitResolution = 32),
            // Async Data Endpoint (bmAttributes bits 2..3 = 01 -> Async = 0x05)
            endpointDesc(address = 0x02, attributes = 0x05, maxPacketSize = 1024, bInterval = 1),
            // Explicit Async Feedback IN Endpoint (0x82, transfer=Isochronous, usage=Feedback 0x11)
            endpointDesc(address = 0x82, attributes = 0x11, maxPacketSize = 4, bInterval = 4),
        )
        val uac2Topology = UsbAudioDescriptorParserUac2.parseUac2Playback(uac2Raw)
        assertNotNull("UAC 2.0 异步拓扑应当解析成功", uac2Topology)
        assertEquals(2, uac2Topology!!.uacVersion)
        assertEquals(10, uac2Topology.clockSourceId)
        assertEquals(5, uac2Topology.outputFeatureUnitId)
        assertEquals(1, uac2Topology.formats.size)
        val uac2Fmt = uac2Topology.formats[0]
        assertEquals(32, uac2Fmt.bitResolution)
        assertEquals(4, uac2Fmt.subslotSize)
        assertEquals(SyncType.ASYNC, uac2Fmt.syncType)
        assertNotNull("UAC 2.0 异步反馈端点必须被识别", uac2Fmt.feedbackEndpoint)
        assertEquals(0x82, uac2Fmt.feedbackEndpoint!!.address)

        // 3.3 UAC 3.0 拓扑：Clock Source + Power Domain + 24-bit AsGeneral
        val uac3Raw = concatDescriptors(
            configurationDesc(1),
            interfaceDesc(number = 0, alt = 0, cls = 0x01, sub = 0x01, proto = 0x30),
            uac3ClockSource(id = 20),
            uac1InputTerminal(id = 1, type = 0x0101),
            uac1OutputTerminal(id = 2, type = 0x0302, sourceId = 1),
            uac3PowerDomain(id = 9, d1 = 10, d2 = 50, entities = listOf(1, 2)),
            interfaceDesc(number = 1, alt = 0, cls = 0x01, sub = 0x02, proto = 0x30),
            interfaceDesc(number = 1, alt = 1, cls = 0x01, sub = 0x02, proto = 0x30),
            uac3AsGeneral(terminalLink = 1, clusterId = 1, subslotSize = 3, bitResolution = 24),
            endpointDesc(address = 0x01, attributes = 0x05, maxPacketSize = 768, bInterval = 1),
        )
        val uac3Topology = UsbAudioDescriptorParserUac3.parseUac3Playback(uac3Raw)
        assertNotNull("UAC 3.0 拓扑应当解析成功", uac3Topology)
        assertEquals(3, uac3Topology!!.uacVersion)
        assertEquals(20, uac3Topology.clockSourceId)
        assertEquals(9, uac3Topology.powerDomainId)
        assertEquals(24, uac3Topology.formats[0].bitResolution)

        // 3.4 故障注入：截断、零长度与非法描述符防御
        assertNull(UsbAudioDescriptorParserUac1.parseUac1Playback(ByteArray(0)))
        assertNull(UsbAudioDescriptorParserUac2.parseUac2Playback(byteArrayOf(0x00, 0x02, 0x01)))
        assertNull(UsbAudioDescriptorParserUac3.parseUac3Playback(byteArrayOf(0x7F, 0x24, 0x01, 0x02)))
    }

    // =========================================================================
    // 4. 多采样率 (44.1kHz ~ 384kHz) 调度与异步反馈时钟解码测试
    // =========================================================================

    @Test
    fun asyncFeedbackClockAndPacketScheduler_handles44k1To384kSampleRatesAccurately() {
        val rates = listOf(44100, 48000, 88200, 96000, 176400, 192000, 352800, 384000)
        for (rate in rates) {
            // High-speed 8000 microframes/sec (bInterval=1)
            val scheduler = IsoPacketScheduler(sampleRateHz = rate, packetsPerSecond = 8000)
            var totalFramesInOneSecond = 0
            for (i in 0 until 8000) {
                totalFramesInOneSecond += scheduler.nextPacketSampleCount()
            }
            assertEquals(
                "采样率 $rate Hz 在 8000 microframes/s 下的每秒总帧数必须精确等于 $rate",
                rate,
                totalFramesInOneSecond,
            )
        }

        // 测试 UAC 2.0 High-Speed Q16.16 异步反馈时钟解码（例如设备真实晶振跑在 44102.5 Hz）
        val targetRate = 44102.5
        val q16_16 = Math.round(targetRate * (1 shl 16) / 8000).toInt()
        val feedbackPacket = byteArrayOf(
            (q16_16 and 0xFF).toByte(),
            ((q16_16 shr 8) and 0xFF).toByte(),
            ((q16_16 shr 16) and 0xFF).toByte(),
            ((q16_16 shr 24) and 0xFF).toByte(),
        )
        val decoder44k1 = FeedbackDecoder(nominalRateHz = 44100, packetsPerSecond = 8000)
        val decodedQ16 = decoder44k1.decode(feedbackPacket, 4)
        assertTrue("合法 Q16.16 异步时钟反馈包应当成功解码", decodedQ16 > 0L)
        val decodedRateHz = (decodedQ16.toDouble() / 65536.0) * 8000.0
        assertEquals(targetRate, decodedRateHz, 1.0)

        // 故障注入 1：超出 ±10% 容差范围的异常反馈包（例如请求 48kHz 时收到 38kHz 异常值或损坏包）必须被 FeedbackDecoder 直接拒绝
        val outOfToleranceQ16 = Math.round(38000.0 * (1 shl 16) / 8000).toInt()
        val outOfTolerancePacket = byteArrayOf(
            (outOfToleranceQ16 and 0xFF).toByte(),
            ((outOfToleranceQ16 shr 8) and 0xFF).toByte(),
            ((outOfToleranceQ16 shr 16) and 0xFF).toByte(),
            ((outOfToleranceQ16 shr 24) and 0xFF).toByte(),
        )
        val decoder48k = FeedbackDecoder(nominalRateHz = 48000, packetsPerSecond = 8000)
        assertEquals(
            "偏离 48kHz 标称采样率超过 ±10% 的异常反馈值必须被 FeedbackDecoder 拒绝",
            FeedbackDecoder.REJECTED,
            decoder48k.decode(outOfTolerancePacket, 4),
        )

        // 故障注入 2：当主机请求 48kHz 时，若设备晶振错误锁死在 44.1kHz（相差 8.125%，处于 ±10% 窗口内），
        // FeedbackRateCrossCheck 必须在连续 64 个反馈周期后准确识别出跨族时钟失配 (48kHz vs 44.1kHz)
        val crossCheck = FeedbackRateCrossCheck(requestedRateHz = 48000, packetsPerSecond = 8000)
        var detectedMismatchHz: Int? = null
        for (i in 0 until FeedbackRateCrossCheck.CONSECUTIVE_TO_REPORT) {
            decoder48k.decode(feedbackPacket, 4)
            val obs = crossCheck.observe(decoder48k.lastShiftedQ16)
            if (obs != null) detectedMismatchHz = obs
        }
        assertEquals("FeedbackRateCrossCheck 必须准确识别设备实际运行在 44100Hz", 44100, detectedMismatchHz)
    }

    // =========================================================================
    // 5. 故障注入：URB 传输超时、重试恢复、Fatal 回退与环形缓冲欠载保护
    // =========================================================================

    @Test
    fun faultInjection_urbTransientSubmitRetryAndFatalReapErrorTriggersCleanRecovery() {
        val fatalCallbackTriggered = AtomicBoolean(false)
        val fatalLatch = CountDownLatch(1)

        // 故障注入场景：
        // 1) 第 1 次 submitIso 返回 false（模拟瞬时内核 USB 忙），重试返回 true；
        // 2) 第 1 次 reapIsoAny 正常完成 slot 0，第 2 次返回 REAP_ERROR_FATAL（模拟运行中 USB 线被拔出或设备掉线）。
        val bridge = FaultInjectingUsbBridge(
            submitResults = listOf(false, true, true, true, true, true),
            reapResults = listOf(
                UsbNativeBridge.reapResult(1L, 0),
                UsbNativeBridge.REAP_ERROR_FATAL.toLong(),
            ),
        )

        val ringBuffer = PcmRingBuffer(16384)
        val pcmData = generateDeterministic16BitPcm(2048, 2)
        ringBuffer.write(ByteBuffer.wrap(pcmData))

        val engine = createTestEngine(
            bridge = bridge,
            ringBuffer = ringBuffer,
            sampleRateHz = 44100,
            channels = 2,
            bitResolution = 16,
            subslotSize = 2,
            maxPacketSize = 192,
            onFatalStreamError = {
                fatalCallbackTriggered.set(true)
                fatalLatch.countDown()
            },
        )

        engine.start()
        assertTrue(
            "注入 REAP_ERROR_FATAL 后必须触发 onFatalStreamError 以便 AudioOutputManager 执行安全暂停或回退",
            fatalLatch.await(2, TimeUnit.SECONDS),
        )
        assertTrue(fatalCallbackTriggered.get())
        // 4 个初始 URB 槽位 + 第 0 槽位首次失败重试 1 次 + reap 完成后重提 1 次 >= 5 次
        assertTrue("瞬时 submitIso 失败必须触发单次重试", bridge.submitCount.get() >= 5)
        engine.stop()
    }

    @Test
    fun faultInjection_ringBufferUnderrunZeroPadsCleanlyAndRecoversOnWrite() {
        val ring = PcmRingBuffer(1024)
        // 1. 欠载读取：当缓冲区为空时 availableToRead 为 0，readOrZeroPad 返回 0 且安全填充静音 0
        assertEquals(0, ring.availableToRead())
        val dst = ByteArray(256) { 0x7F }
        assertEquals(0, ring.readOrZeroPad(dst, dst.size))
        assertTrue("欠载时必须填充静音零字节以避免爆音", dst.all { it == 0.toByte() })

        // 2. 满载写入与精确读出恢复
        val payload = ByteArray(1024) { (it and 0x7F).toByte() }
        val written = ring.write(ByteBuffer.wrap(payload))
        assertEquals(1024, written)
        assertEquals(1024, ring.availableToRead())

        val readBack = ByteArray(written)
        val actualRead = ring.readOrZeroPad(readBack, written)
        assertEquals(written, actualRead)
        assertArrayEquals(payload, readBack)
    }

    // =========================================================================
    // 6. Hi-Fi Pro 独立卡密、音效 Pro 与全功能组合卡密权益边界验证
    // =========================================================================

    @Test
    fun hifiProEntitlement_enforcesIndependentValidityAndZeroAiQuotaBoundary() {
        val now = 1_800_000_000_000L

        // 场景 A：仅激活音效 Pro 的用户，不能解锁 USB 独占 (isCurrentlyHifiPro == false)
        val soundOnly = ProEntitlementRecord(
            accountId = "acc-sound",
            tier = "pro",
            isPro = true,
            isLifetime = true,
            proExpiresAtMs = 0L,
            aiCallsRemaining = 60,
            paidAiCallsRemaining = 60,
            hifiProActive = false,
            hifiIsLifetime = false,
            hifiExpiresAtMs = 0L,
            hifiSource = "free",
            lastVerifiedAtMs = now,
        )
        assertTrue(soundOnly.isCurrentlyPro(now))
        assertFalse("仅持有音效 Pro 卡密的用户不得自动获得 Hi-Fi Pro USB 独占权限", soundOnly.isCurrentlyHifiPro(now))
        assertEquals("sound_pro", soundOnly.effectiveEntitlementScope(now))

        // 场景 B：仅激活独立 Hi-Fi Pro 卡密的用户，解锁 USB 独占，但 AI 调音额度为 0 且不激活音效 Pro
        val hifiOnly = ProEntitlementRecord(
            accountId = "acc-hifi",
            tier = "free",
            isPro = false,
            isLifetime = false,
            proExpiresAtMs = 0L,
            aiCallsRemaining = 0,
            paidAiCallsRemaining = 0,
            hifiProActive = true,
            hifiIsLifetime = true,
            hifiExpiresAtMs = 0L,
            hifiSource = "hifi_card",
            lastVerifiedAtMs = now,
        )
        assertTrue("独立 Hi-Fi Pro 卡密必须解锁 USB 独占与 Bit-Perfect", hifiOnly.isCurrentlyHifiPro(now))
        assertFalse("独立 Hi-Fi Pro 卡密不得混同激活音效 Pro", hifiOnly.isCurrentlyPro(now))
        assertEquals("独立 Hi-Fi Pro 卡密不包含 AI 调音额度", 0, hifiOnly.effectiveAiCallsRemaining(now))
        assertEquals("hifi_pro", hifiOnly.effectiveEntitlementScope(now))

        // 场景 C：全功能组合卡密或双卡叠加用户，同时拥有两项权益；若其中一项限时过期，不影响另一项永久权益
        val combinedWithExpiringHifi = ProEntitlementRecord(
            accountId = "acc-combo",
            tier = "pro",
            isPro = true,
            isLifetime = true,
            proExpiresAtMs = 0L, // 音效 Pro 永久有效
            aiCallsRemaining = 60,
            paidAiCallsRemaining = 60,
            hifiProActive = true,
            hifiIsLifetime = false,
            hifiExpiresAtMs = now + 86_400_000L, // Hi-Fi Pro 24 小时后到期
            hifiSource = "hifi_card",
            lastVerifiedAtMs = now,
        )
        assertTrue(combinedWithExpiringHifi.isCurrentlyPro(now))
        assertTrue(combinedWithExpiringHifi.isCurrentlyHifiPro(now))
        assertEquals("full_pro", combinedWithExpiringHifi.effectiveEntitlementScope(now))

        val afterHifiExpiry = now + 2 * 86_400_000L
        assertTrue("Hi-Fi Pro 到期后不得降级用户原有的永久音效 Pro 权益", combinedWithExpiringHifi.isCurrentlyPro(afterHifiExpiry))
        assertFalse("Hi-Fi Pro 限时到期后应当准确收回 USB 独占权限", combinedWithExpiringHifi.isCurrentlyHifiPro(afterHifiExpiry))
        assertEquals("sound_pro", combinedWithExpiringHifi.effectiveEntitlementScope(afterHifiExpiry))
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    private fun runThroughSingleProcessor(input: ByteArray, processor: AudioProcessor): ByteArray {
        val out = ByteArrayOutputStream(input.size)
        val inBuf = ByteBuffer.wrap(input).order(ByteOrder.LITTLE_ENDIAN)
        processor.queueInput(inBuf)
        processor.queueEndOfStream()
        while (true) {
            val outBuf = processor.output
            if (outBuf.hasRemaining()) {
                val chunk = ByteArray(outBuf.remaining())
                outBuf.get(chunk)
                out.write(chunk)
            }
            if (processor.isEnded && !outBuf.hasRemaining()) break
        }
        return out.toByteArray()
    }

    private fun runThroughProcessors(
        input: ByteArray,
        first: AudioProcessor,
        second: AudioProcessor,
    ): ByteArray {
        val stage1 = runThroughSingleProcessor(input, first)
        return runThroughSingleProcessor(stage1, second)
    }

    private fun streamThroughSimulatedUsbUrbEngine(
        pcmBytes: ByteArray,
        sampleRateHz: Int,
        channels: Int,
        bitResolution: Int,
        subslotSize: Int,
        maxPacketSize: Int,
    ): ByteArray {
        // 追加充足的后续音频垫片，避免测试段末尾在 4-URB 预填充时因缓冲区耗尽而触发欠载淡出 (fadeTailToSilence)
        val trailingCushion = ByteArray(pcmBytes.size * 4 + 65536)
        val ringBuffer = PcmRingBuffer(pcmBytes.size + trailingCushion.size + 16384)
        val written = ringBuffer.write(ByteBuffer.wrap(pcmBytes))
        assertEquals("环形缓冲区应完整接收测试 PCM 样本", pcmBytes.size, written)
        ringBuffer.write(ByteBuffer.wrap(trailingCushion))

        val capturedUrbs = CopyOnWriteArrayList<ByteArray>()
        val targetSecuredLatch = CountDownLatch(1)
        val accumulatedBytes = AtomicInteger(0)

        val bridge = object : UsbNativeBridge {
            private val reapIndex = AtomicInteger(0)

            override fun disconnectKernelDriver(fd: Int, interfaceNumber: Int) = true
            override fun getUsbSpeed(fd: Int) = 2 // Full-speed (1000 packets/sec) for deterministic pacing
            override fun openIsoStream(
                fd: Int,
                endpointAddress: Int,
                maxPacketSize: Int,
                packetsPerUrb: Int,
                numUrbs: Int,
            ): Long = 1L

            override fun submitIso(
                handle: Long,
                slot: Int,
                data: ByteArray,
                packetLengths: IntArray,
            ): Boolean {
                val validBytes = packetLengths.sum().coerceAtMost(data.size)
                if (validBytes > 0) {
                    capturedUrbs.add(data.copyOfRange(0, validBytes))
                    if (accumulatedBytes.addAndGet(validBytes) >= pcmBytes.size) {
                        targetSecuredLatch.countDown()
                    }
                }
                return true
            }

            override fun reapIsoAny(handle: Long): Long {
                val idx = reapIndex.getAndIncrement()
                if (targetSecuredLatch.count == 0L || idx > 64) {
                    return UsbNativeBridge.REAP_ERROR_FATAL.toLong()
                }
                val slot = idx % 4
                return UsbNativeBridge.reapResult(1L, slot)
            }

            override fun cancelIso(handle: Long) {}
            override fun closeIsoStream(handle: Long) {}
            override fun submitIsoRead(handle: Long, slot: Int, packetLengths: IntArray) = true
            override fun readIsoSlotData(handle: Long, slot: Int, dst: ByteArray) = -1
            override fun getPacketErrorStats(handle: Long) = longArrayOf(0L, 0L)
        }

        val engine = createTestEngine(
            bridge = bridge,
            ringBuffer = ringBuffer,
            sampleRateHz = sampleRateHz,
            channels = channels,
            bitResolution = bitResolution,
            subslotSize = subslotSize,
            maxPacketSize = maxPacketSize,
            onFatalStreamError = {},
        )
        engine.start()
        targetSecuredLatch.await(2, TimeUnit.SECONDS)
        engine.stop()

        val out = ByteArrayOutputStream(accumulatedBytes.get())
        for (chunk in capturedUrbs) {
            out.write(chunk)
        }
        return out.toByteArray()
    }

    private fun createTestEngine(
        bridge: UsbNativeBridge,
        ringBuffer: PcmRingBuffer,
        sampleRateHz: Int,
        channels: Int,
        bitResolution: Int,
        subslotSize: Int,
        maxPacketSize: Int,
        onFatalStreamError: () -> Unit,
    ): UsbIsoStreamEngine {
        val format = UacStreamFormat(
            alternateSetting = 1,
            bitResolution = bitResolution,
            subslotSize = subslotSize,
            clusterDescriptorId = -1,
            endpointAddress = 0x02,
            maxPacketSize = maxPacketSize,
            syncType = SyncType.SYNCHRONOUS,
        )
        return UsbIsoStreamEngine(
            session = null,
            format = format,
            channels = channels,
            sampleRateHz = sampleRateHz,
            ringBuffer = ringBuffer,
            paused = { false },
            reportPipelineStats = {},
            nativeBridge = bridge,
            onFatalStreamError = onFatalStreamError,
            urbQueue = UrbQueueShape.DEFAULT,
            fileDescriptorOverride = 42,
        )
    }

    @Test
    fun allInitialSubmissionsFailWithoutReapingAndCloseExactlyOncePerRun() {
        val bridge = FaultInjectingUsbBridge(
            submitResults = List(10 * UrbQueueShape.DEFAULT.numUrbs * 2) { false },
            reapResults = emptyList(),
        )
        val failures = java.util.concurrent.Semaphore(0)
        val engine = createTestEngine(bridge, PcmRingBuffer(16384), 48000, 2, 24, 3, 300) {
            failures.release()
        }
        repeat(10) { run ->
            try {
                assertTrue(engine.start())
                assertTrue(failures.tryAcquire(2, TimeUnit.SECONDS))
            } finally {
                engine.stop()
            }
            assertEquals(0, bridge.reapCount.get())
            assertEquals(run + 1, bridge.closeCount.get())
            assertFalse(engine.streaming)
        }
    }

    private class FaultInjectingUsbBridge(
        private val submitResults: List<Boolean>,
        private val reapResults: List<Long>,
    ) : UsbNativeBridge {
        val submitCount = AtomicInteger(0)
        val reapCount = AtomicInteger(0)
        val closeCount = AtomicInteger(0)

        override fun disconnectKernelDriver(fd: Int, interfaceNumber: Int) = true
        override fun getUsbSpeed(fd: Int) = 2
        override fun openIsoStream(fd: Int, endpointAddress: Int, maxPacketSize: Int, packetsPerUrb: Int, numUrbs: Int) = 1L
        override fun submitIso(handle: Long, slot: Int, data: ByteArray, packetLengths: IntArray): Boolean {
            val idx = submitCount.getAndIncrement()
            return submitResults.getOrElse(idx) { true }
        }
        override fun reapIsoAny(handle: Long): Long {
            val idx = reapCount.getAndIncrement()
            return reapResults.getOrElse(idx) { UsbNativeBridge.REAP_ERROR_FATAL.toLong() }
        }
        override fun cancelIso(handle: Long) {}
        override fun closeIsoStream(handle: Long) { closeCount.incrementAndGet() }
        override fun submitIsoRead(handle: Long, slot: Int, packetLengths: IntArray) = true
        override fun readIsoSlotData(handle: Long, slot: Int, dst: ByteArray) = -1
        override fun getPacketErrorStats(handle: Long) = longArrayOf(0L, 0L)
    }

    private fun generateDeterministic16BitPcm(frames: Int, channels: Int): ByteArray {
        val buf = ByteBuffer.allocate(frames * channels * 2).order(ByteOrder.LITTLE_ENDIAN)
        for (f in 0 until frames) {
            val s = (sin(f * 0.09) * 28000.0).toInt().toShort()
            for (c in 0 until channels) {
                buf.putShort(if (c % 2 == 0) s else (-s).toShort())
            }
        }
        return buf.array()
    }

    private fun generateDeterministic24BitPackedPcm(frames: Int, channels: Int): ByteArray {
        val out = ByteArray(frames * channels * 3)
        var offset = 0
        for (f in 0 until frames) {
            // 包含非零最低有效字节 (LSB)，用于检验是否发生 16-bit 截断
            val sample24 = ((sin(f * 0.07) * 7_500_000.0).toInt() or 0x00005A) and 0xFFFFFF
            for (c in 0 until channels) {
                val v = if (c % 2 == 0) sample24 else ((sample24 xor 0x00FF33) and 0xFFFFFF)
                out[offset++] = (v and 0xFF).toByte()
                out[offset++] = ((v shr 8) and 0xFF).toByte()
                out[offset++] = ((v shr 16) and 0xFF).toByte()
            }
        }
        return out
    }

    private fun generateDeterministic32BitPcm(frames: Int, channels: Int): ByteArray {
        val buf = ByteBuffer.allocate(frames * channels * 4).order(ByteOrder.LITTLE_ENDIAN)
        for (f in 0 until frames) {
            val sample32 = (sin(f * 0.15) * 1_800_000_000.0).toInt() or 0x0000A55A
            for (c in 0 until channels) {
                // 左右声道同相不同幅，避免双声道相加求均值时发生反相相消
                buf.putInt(if (c % 2 == 0) sample32 else (sample32 / 2))
            }
        }
        return buf.array()
    }

    // --- Raw USB Descriptor Fixture Builders ---

    private fun concatDescriptors(vararg parts: ByteArray): ByteArray {
        val out = ByteArrayOutputStream()
        for (p in parts) out.write(p)
        return out.toByteArray()
    }

    private fun configurationDesc(configValue: Int): ByteArray =
        byteArrayOf(9, 0x02, 0, 0, 0, configValue.toByte(), 0, 0, 0)

    private fun interfaceDesc(number: Int, alt: Int, cls: Int, sub: Int, proto: Int): ByteArray =
        byteArrayOf(9, 0x04, number.toByte(), alt.toByte(), 0, cls.toByte(), sub.toByte(), proto.toByte(), 0)

    private fun endpointDesc(address: Int, attributes: Int, maxPacketSize: Int, bInterval: Int): ByteArray =
        byteArrayOf(
            7,
            0x05,
            address.toByte(),
            attributes.toByte(),
            (maxPacketSize and 0xFF).toByte(),
            ((maxPacketSize shr 8) and 0xFF).toByte(),
            bInterval.toByte(),
        )

    private fun uac1InputTerminal(id: Int, type: Int): ByteArray =
        byteArrayOf(12, 0x24, 0x02, id.toByte(), (type and 0xFF).toByte(), ((type shr 8) and 0xFF).toByte(), 0, 2, 3, 0, 0, 0)

    private fun uac1FeatureUnit(id: Int, sourceId: Int): ByteArray =
        byteArrayOf(10, 0x24, 0x06, id.toByte(), sourceId.toByte(), 1, 0x03, 0x00, 0x00, 0)

    private fun uac1OutputTerminal(id: Int, type: Int, sourceId: Int): ByteArray =
        byteArrayOf(9, 0x24, 0x03, id.toByte(), (type and 0xFF).toByte(), ((type shr 8) and 0xFF).toByte(), 0, sourceId.toByte(), 0)

    private fun uac1AsGeneral(terminalLink: Int): ByteArray =
        byteArrayOf(7, 0x24, 0x01, terminalLink.toByte(), 1, 0x01, 0x00)

    private fun uac1FormatTypeI(channels: Int, subslotSize: Int, bitResolution: Int, rates: List<Int>): ByteArray {
        val len = 8 + rates.size * 3
        val b = ByteArray(len)
        b[0] = len.toByte()
        b[1] = 0x24
        b[2] = 0x02
        b[3] = 0x01 // FORMAT_TYPE_I
        b[4] = channels.toByte()
        b[5] = subslotSize.toByte()
        b[6] = bitResolution.toByte()
        b[7] = rates.size.toByte()
        rates.forEachIndexed { idx, hz ->
            val off = 8 + idx * 3
            b[off] = (hz and 0xFF).toByte()
            b[off + 1] = ((hz shr 8) and 0xFF).toByte()
            b[off + 2] = ((hz shr 16) and 0xFF).toByte()
        }
        return b
    }

    private fun uac2ClockSource(id: Int, bmControls: Int): ByteArray =
        byteArrayOf(8, 0x24, 0x0A, id.toByte(), 0x01, bmControls.toByte(), 0, 0)

    private fun uac2InputTerminal(id: Int, type: Int, clockId: Int, channels: Int): ByteArray =
        byteArrayOf(
            17, 0x24, 0x02, id.toByte(),
            (type and 0xFF).toByte(), ((type shr 8) and 0xFF).toByte(),
            0, clockId.toByte(), channels.toByte(),
            0, 0, 0, 0, 0, 0, 0, 0,
        )

    private fun uac2FeatureUnit(id: Int, sourceId: Int, channels: Int): ByteArray {
        val len = 6 + (channels + 1) * 4
        val b = ByteArray(len)
        b[0] = len.toByte()
        b[1] = 0x24
        b[2] = 0x06
        b[3] = id.toByte()
        b[4] = sourceId.toByte()
        // master bmaControls at offset 5..8: mute + volume read/write
        b[5] = 0x0F
        return b
    }

    private fun uac2OutputTerminal(id: Int, type: Int, sourceId: Int, clockId: Int): ByteArray =
        byteArrayOf(
            12, 0x24, 0x03, id.toByte(),
            (type and 0xFF).toByte(), ((type shr 8) and 0xFF).toByte(),
            0, sourceId.toByte(), clockId.toByte(), 0, 0, 0,
        )

    private fun uac2AsGeneral(terminalLink: Int, channels: Int): ByteArray =
        byteArrayOf(
            16, 0x24, 0x01, terminalLink.toByte(),
            0, 0x01, // format type I
            0x01, 0x00, 0x00, 0x00, // bmFormats = PCM (bit 0)
            channels.toByte(),
            0, 0, 0, 0, 0,
        )

    private fun uac2FormatTypeI(subslotSize: Int, bitResolution: Int): ByteArray =
        byteArrayOf(6, 0x24, 0x02, 0x01, subslotSize.toByte(), bitResolution.toByte())

    private fun uac3ClockSource(id: Int): ByteArray =
        byteArrayOf(4, 0x24, 0x0B, id.toByte())

    private fun uac3PowerDomain(id: Int, d1: Int, d2: Int, entities: List<Int>): ByteArray {
        val len = 9 + entities.size
        val b = ByteArray(len)
        b[0] = len.toByte()
        b[1] = 0x24
        b[2] = 0x10
        b[3] = id.toByte()
        b[4] = (d1 and 0xFF).toByte()
        b[5] = ((d1 shr 8) and 0xFF).toByte()
        b[6] = (d2 and 0xFF).toByte()
        b[7] = ((d2 shr 8) and 0xFF).toByte()
        b[8] = entities.size.toByte()
        entities.forEachIndexed { i, e -> b[9 + i] = e.toByte() }
        return b
    }

    private fun uac3AsGeneral(terminalLink: Int, clusterId: Int, subslotSize: Int, bitResolution: Int): ByteArray {
        val b = ByteArray(20)
        b[0] = 20
        b[1] = 0x24
        b[2] = 0x01
        b[3] = terminalLink.toByte()
        b[8] = (clusterId and 0xFF).toByte()
        b[9] = ((clusterId shr 8) and 0xFF).toByte()
        b[10] = 0x01 // PCM format bit 0
        b[18] = subslotSize.toByte()
        b[19] = bitResolution.toByte()
        return b
    }
}
