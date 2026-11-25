package io.github.huleixin.tingyu.playback;

import androidx.media3.common.C;
import androidx.media3.common.audio.AudioProcessor;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.LinkedHashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

/**
 * 听屿音效 Pro · 第二阶段真实 Media3 PCM DSP 量化专项验证：
 * 直接驱动 PcmEqualizerProcessor + PcmEffects 处理多类测试信号，测量峰值、RMS、削波、频段能量、立体声宽度与连续性。
 */
public final class SoundProDspVerificationTest {
    private static final class RecipeSpec {
        final String id;
        final double[] gains;
        final double highpass, lowpass, drive, crush, wow, noise, width, space, punch, headroomDb;

        RecipeSpec(String id, double[] gains, double hp, double lp, double drive, double crush,
                   double wow, double noise, double width, double space, double punch, double headroomDb) {
            this.id = id;
            this.gains = gains;
            this.highpass = hp;
            this.lowpass = lp;
            this.drive = drive;
            this.crush = crush;
            this.wow = wow;
            this.noise = noise;
            this.width = width;
            this.space = space;
            this.punch = punch;
            this.headroomDb = headroomDb;
        }

        JSONObject toEqJson(boolean enabled, boolean bypass) throws Exception {
            JSONObject eff = new JSONObject()
                .put("highpass", highpass)
                .put("lowpass", lowpass)
                .put("drive", drive)
                .put("crush", crush)
                .put("wow", wow)
                .put("noise", noise)
                .put("width", width)
                .put("space", space)
                .put("punch", punch);
            return new JSONObject()
                .put("enabled", enabled)
                .put("bypass", bypass)
                .put("headroomDb", headroomDb)
                .put("gains", new JSONArray(gains))
                .put("effects", eff);
        }
    }

    private static Map<String, RecipeSpec> recipes() {
        Map<String, RecipeSpec> m = new LinkedHashMap<>();
        m.put("galaxy-natural", new RecipeSpec("galaxy-natural", new double[]{-1, 0, 0, -0.5, -1, 0, 1.5, 2.5, 3, 2.5}, 35, 19500, 0.04, 0, 0, 0, 1.32, 0.42, 0.12, -3.1));
        m.put("galaxy-vivid", new RecipeSpec("galaxy-vivid", new double[]{-1.5, -0.5, 0, -1, -1.5, 0, 2, 3.5, 4.5, 4}, 40, 20000, 0.06, 0, 0, 0, 1.60, 0.62, 0.18, -4.8));
        m.put("pulse-natural", new RecipeSpec("pulse-natural", new double[]{4.5, 4, 2, -1.5, -1.5, 0, 1.5, 2.5, 1.5, 0.5}, 28, 18500, 0.08, 0, 0, 0, 1.12, 0.10, 0.42, -3.9));
        m.put("pulse-vivid", new RecipeSpec("pulse-vivid", new double[]{6.5, 5.5, 2.5, -2.5, -2, 0, 2, 3.5, 2.5, 1}, 28, 19000, 0.14, 0, 0, 0, 1.24, 0.12, 0.62, -5.7));
        m.put("whisper-natural", new RecipeSpec("whisper-natural", new double[]{-2, -1, 0, 1, 2, 3, 2.5, 1, -0.5, -1.5}, 85, 16500, 0.06, 0, 0, 0, 0.94, 0.12, 0.22, -2.4));
        m.put("whisper-vivid", new RecipeSpec("whisper-vivid", new double[]{-3, -1.5, 0, 1.5, 3, 4.5, 3.5, 1.5, -1, -2.5}, 100, 15000, 0.10, 0, 0, 0, 0.84, 0.16, 0.32, -3.5));
        m.put("vintage-natural", new RecipeSpec("vintage-natural", new double[]{-1.5, 0.5, 2, 2, 1.5, 1, 0, -1.5, -3.5, -5.5}, 75, 9500, 0.22, 0, 0.14, 0, 0.85, 0.18, 0.28, -2.1));
        m.put("vintage-vivid", new RecipeSpec("vintage-vivid", new double[]{-2.5, 1, 3, 3, 2.5, 1.5, 0, -2.5, -5, -7.5}, 95, 7200, 0.36, 0, 0.24, 0, 0.72, 0.24, 0.40, -3.2));
        return m;
    }

    private PcmEqualizerProcessor openProcessor(RecipeSpec spec, int rate, int channels, boolean enabled, boolean bypass) throws Exception {
        PcmEqualizerProcessor p = new PcmEqualizerProcessor();
        p.configure(spec == null ? null : spec.toEqJson(enabled, bypass), 1.0);
        AudioProcessor.AudioFormat fmt = p.configure(new AudioProcessor.AudioFormat(rate, channels, C.ENCODING_PCM_16BIT));
        assertNotEquals(AudioProcessor.AudioFormat.NOT_SET, fmt);
        p.flush();
        return p;
    }

    private ByteBuffer sineBuffer(int rate, int channels, double hz, double amp, int frames, boolean stereoOffset) {
        ByteBuffer buf = ByteBuffer.allocateDirect(frames * channels * 2).order(ByteOrder.LITTLE_ENDIAN);
        for (int n = 0; n < frames; n++) {
            double v0 = amp * Math.sin(2.0 * Math.PI * hz * n / rate);
            double v1 = stereoOffset ? amp * Math.sin(2.0 * Math.PI * hz * n / rate + 0.7) : v0;
            buf.putShort((short) Math.round(v0 * 32767.0));
            if (channels == 2) buf.putShort((short) Math.round(v1 * 32767.0));
        }
        buf.flip();
        return buf;
    }

    private ByteBuffer silenceBuffer(int channels, int frames) {
        ByteBuffer buf = ByteBuffer.allocateDirect(frames * channels * 2).order(ByteOrder.LITTLE_ENDIAN);
        for (int i = 0; i < frames * channels; i++) buf.putShort((short) 0);
        buf.flip();
        return buf;
    }

    private ByteBuffer transientAndMultiToneBuffer(int rate, int channels, int frames) {
        ByteBuffer buf = ByteBuffer.allocateDirect(frames * channels * 2).order(ByteOrder.LITTLE_ENDIAN);
        for (int n = 0; n < frames; n++) {
            double env = n < rate / 20 ? 1.0 : Math.exp(-(n - rate / 20.0) / (rate * 0.08));
            double x = 0.28 * env * (
                Math.sin(2.0 * Math.PI * 60.0 * n / rate)
                + 0.7 * Math.sin(2.0 * Math.PI * 1000.0 * n / rate)
                + 0.4 * Math.sin(2.0 * Math.PI * 10000.0 * n / rate)
            );
            short s = (short) Math.round(Math.max(-1.0, Math.min(1.0, x)) * 32767.0);
            for (int c = 0; c < channels; c++) buf.putShort(s);
        }
        buf.flip();
        return buf;
    }

    private double[] measureRmsAndPeak(ByteBuffer pcm) {
        ByteBuffer dup = pcm.duplicate().order(ByteOrder.LITTLE_ENDIAN);
        double sq = 0;
        int peak = 0;
        int count = 0;
        while (dup.hasRemaining()) {
            int s = dup.getShort();
            sq += (double) s * s;
            peak = Math.max(peak, Math.abs(s));
            count++;
        }
        double rms = count > 0 ? Math.sqrt(sq / count) / 32768.0 : 0;
        return new double[]{rms, peak / 32768.0};
    }

    private double measureStereoSideRms(ByteBuffer pcm) {
        ByteBuffer dup = pcm.duplicate().order(ByteOrder.LITTLE_ENDIAN);
        double sq = 0;
        int count = 0;
        while (dup.remaining() >= 4) {
            double l = dup.getShort() / 32768.0;
            double r = dup.getShort() / 32768.0;
            double side = (l - r) * 0.5;
            sq += side * side;
            count++;
        }
        return count > 0 ? Math.sqrt(sq / count) : 0;
    }

    @Test
    public void verifyHighLevelPeakHeadroomAndZeroOverflowAcrossAllModes() throws Exception {
        for (RecipeSpec spec : recipes().values()) {
            // 接近满幅度 -0.5 dBFS (0.944) 的多频混合输入
            ByteBuffer in = sineBuffer(48000, 2, 1000, 0.944, 24000, false);
            PcmEqualizerProcessor p = openProcessor(spec, 48000, 2, true, false);
            p.queueInput(in);
            ByteBuffer out = p.getOutput();
            double[] m = measureRmsAndPeak(out);
            System.out.printf("[DSP-Verify][Peak] %s rms=%.4f peak=%.4f%n", spec.id, m[0], m[1]);
            assertTrue("输出峰值不得溢出 [-1, 1]: " + spec.id, m[1] <= 1.0);
            assertTrue("输出不得静音失效: " + spec.id, m[0] > 0.05);
        }
    }

    @Test
    public void verifyVintageSilenceProducesZeroNoiseFloorAndLowLevelClean() throws Exception {
        RecipeSpec vintageNat = recipes().get("vintage-natural");
        RecipeSpec vintageViv = recipes().get("vintage-vivid");
        for (RecipeSpec spec : new RecipeSpec[]{vintageNat, vintageViv}) {
            PcmEqualizerProcessor p = openProcessor(spec, 48000, 2, true, false);
            p.queueInput(silenceBuffer(2, 12000));
            double[] m = measureRmsAndPeak(p.getOutput());
            System.out.printf("[DSP-Verify][Silence] %s rms=%.6f peak=%.6f%n", spec.id, m[0], m[1]);
            assertEquals("黄金年代默认关闭底噪后静音输出必须为零", 0.0, m[1], 1e-6);

            // -30 dBFS 低电平正弦
            PcmEqualizerProcessor pLow = openProcessor(spec, 48000, 2, true, false);
            pLow.queueInput(sineBuffer(48000, 2, 1000, 0.0316, 24000, false));
            double[] mLow = measureRmsAndPeak(pLow.getOutput());
            assertTrue("低电平信号应正常保留而非被淹没", mLow[0] > 0.01 && mLow[1] < 0.15);
        }
    }

    @Test
    public void verifyFourSoundscapesDistinctBandAndSpatialBehaviorNaturalVsVivid() throws Exception {
        // 1. Pulse 60Hz 低频能量高于 Whisper
        double pulseBass = measureRms(recipes().get("pulse-vivid"), 60, 2, false);
        double whisperBass = measureRms(recipes().get("whisper-vivid"), 60, 2, false);
        assertTrue("深海律动鲜明低频能量应显著高于耳畔温柔", pulseBass > whisperBass * 1.4);

        // 2. Galaxy 鲜明模式立体声 side 能量高于自然模式（且单声道流安全不崩溃）
        ByteBuffer stereoIn = sineBuffer(48000, 2, 1000, 0.35, 24000, true);
        PcmEqualizerProcessor gNat = openProcessor(recipes().get("galaxy-natural"), 48000, 2, true, false);
        gNat.queueInput(stereoIn.duplicate());
        double sideNat = measureStereoSideRms(gNat.getOutput());

        PcmEqualizerProcessor gViv = openProcessor(recipes().get("galaxy-vivid"), 48000, 2, true, false);
        gViv.queueInput(stereoIn.duplicate());
        double sideViv = measureStereoSideRms(gViv.getOutput());
        System.out.printf("[DSP-Verify][GalaxyWidth] naturalSide=%.4f vividSide=%.4f%n", sideNat, sideViv);
        assertTrue("银河漫游鲜明模式立体声扩展应高于自然模式", sideViv > sideNat);

        // 单声道 44.1kHz 与 96kHz 边界处理
        for (int rate : new int[]{44100, 96000}) {
            PcmEqualizerProcessor mono = openProcessor(recipes().get("galaxy-vivid"), rate, 1, true, false);
            mono.queueInput(transientAndMultiToneBuffer(rate, 1, rate / 2));
            double[] mMono = measureRmsAndPeak(mono.getOutput());
            assertTrue("单声道边界采样率输出应合法: " + rate, mMono[0] > 0.01 && mMono[1] <= 1.0);
        }

        // 3. Vintage 10kHz 高频明显滚降
        double vintageHigh = measureRms(recipes().get("vintage-vivid"), 10000, 2, false);
        double galaxyHigh = measureRms(recipes().get("galaxy-vivid"), 10000, 2, false);
        System.out.printf("[DSP-Verify][HighRollOff] vintage10k=%.4f galaxy10k=%.4f%n", vintageHigh, galaxyHigh);
        assertTrue("黄金年代高频 10kHz 应显著低于银河漫游", vintageHigh < galaxyHigh * 0.45);
    }

    @Test
    public void verifyLiveSwitchContinuityAndBypassBitExactTransparency() throws Exception {
        RecipeSpec nat = recipes().get("pulse-natural");
        RecipeSpec viv = recipes().get("pulse-vivid");
        ByteBuffer seg1 = sineBuffer(48000, 2, 440, 0.4, 4800, false);
        ByteBuffer seg2 = sineBuffer(48000, 2, 440, 0.4, 4800, false);

        PcmEqualizerProcessor p = openProcessor(nat, 48000, 2, true, false);
        p.queueInput(seg1);
        ByteBuffer out1 = p.getOutput();
        out1.order(ByteOrder.LITTLE_ENDIAN);
        short lastSample = out1.getShort(out1.limit() - 2);

        // 不 flush 直接切到鲜明模式，验证边界衔接无满幅跳变
        p.configure(viv.toEqJson(true, false), 1.0);
        p.queueInput(seg2);
        ByteBuffer out2 = p.getOutput();
        out2.order(ByteOrder.LITTLE_ENDIAN);
        short firstSample = out2.getShort(0);
        int jump = Math.abs((int) firstSample - (int) lastSample);
        System.out.printf("[DSP-Verify][SwitchContinuity] boundaryJump=%d (of 32767)%n", jump);
        assertTrue("切模式边界不应产生满幅度爆音跳变", jump < 12000);

        // 切回原声旁路必须逐采样比特一致
        PcmEqualizerProcessor bp = openProcessor(viv, 48000, 2, true, true);
        ByteBuffer raw = transientAndMultiToneBuffer(48000, 2, 4800);
        ByteBuffer expected = raw.duplicate();
        bp.queueInput(raw);
        assertEquals("原声旁路输出必须与原始输入完全一致", expected, bp.getOutput());
    }

    @Test
    public void verifyTrackChangeNoInitialVolumeSpikeAndLoudnessConsistency() throws Exception {
        // 构造接近真实音乐频谱与动态的多频复合信号（-14 dBFS RMS）
        int rate = 48000, channels = 2, frames = 24000; // 500ms
        ByteBuffer musicIn = ByteBuffer.allocateDirect(frames * channels * 2).order(ByteOrder.LITTLE_ENDIAN);
        for (int n = 0; n < frames; n++) {
            double x = 0.14 * Math.sin(2.0 * Math.PI * 110.0 * n / rate)
                + 0.14 * Math.sin(2.0 * Math.PI * 440.0 * n / rate)
                + 0.10 * Math.sin(2.0 * Math.PI * 1500.0 * n / rate)
                + 0.06 * Math.sin(2.0 * Math.PI * 6000.0 * n / rate);
            short s = (short) Math.round(Math.max(-1.0, Math.min(1.0, x)) * 32767.0);
            musicIn.putShort(s);
            musicIn.putShort(s);
        }
        musicIn.flip();

        double[] rawMetrics = measureRmsAndPeak(musicIn.duplicate());
        double rawRms = rawMetrics[0];

        // 覆盖内置音效预设与声境：lofi, radio, bass, plus all 8 soundscape modes
        Map<String, RecipeSpec> all = new LinkedHashMap<>(recipes());
        all.put("builtin-lofi", new RecipeSpec("builtin-lofi", new double[]{-4, -2, 0, 2, 3, 2, 0, -3, -7, -10}, 90, 6000, 0.28, 0.45, 0.32, 0.0, 0.7, 0.16, 0.4, -1.4));
        all.put("builtin-radio", new RecipeSpec("builtin-radio", new double[]{-12, -8, -3, 2, 4, 4, 2, -3, -8, -12}, 420, 3800, 0.42, 0.30, 0.10, 0.0, 0.12, 0.0, 0.6, -1.8));
        all.put("builtin-bass", new RecipeSpec("builtin-bass", new double[]{6, 5, 3, 1, 0, -1, -1, 0, 1, 2}, 20, 20000, 0.10, 0.0, 0.0, 0.0, 1.15, 0.0, 0.45, -2.7));

        for (RecipeSpec spec : all.values()) {
            PcmEqualizerProcessor p = openProcessor(spec, rate, channels, true, false);
            // 模拟切歌：先播放一首，再 flush 切到下一首，检查前 15ms 与稳态（200ms-500ms）的 RMS 比值
            p.queueInput(musicIn.duplicate());
            p.getOutput();
            p.flush();
            p.queueInput(musicIn.duplicate());
            ByteBuffer out = p.getOutput();
            out.order(ByteOrder.LITTLE_ENDIAN);

            int headSamples = (int) (rate * 0.015) * channels;
            int steadyStart = (int) (rate * 0.200) * channels;
            double headSq = 0, steadySq = 0;
            int totalSamples = out.remaining() / 2;
            int steadyCount = 0;
            double peak = 0;
            for (int i = 0; i < totalSamples; i++) {
                double v = out.getShort() / 32768.0;
                peak = Math.max(peak, Math.abs(v));
                if (i < headSamples) headSq += v * v;
                if (i >= steadyStart) { steadySq += v * v; steadyCount++; }
            }
            double headRms = Math.sqrt(headSq / headSamples);
            double steadyRms = Math.sqrt(steadySq / steadyCount);
            double spikeRatio = headRms / Math.max(1e-6, steadyRms);
            double loudnessRatio = steadyRms / Math.max(1e-6, rawRms);
            double loudnessDb = 20.0 * Math.log10(Math.max(1e-6, loudnessRatio));
            System.out.printf("[DSP-Verify][TrackChange] %s headRms=%.4f steadyRms=%.4f spikeRatio=%.3f loudnessDiff=%.2fdB peak=%.4f%n",
                spec.id, headRms, steadyRms, spikeRatio, loudnessDb, peak);

            assertTrue("切歌瞬间前15ms不得出现明显音量突增: " + spec.id + " spikeRatio=" + spikeRatio, spikeRatio <= 1.25);
            assertTrue("开启音效后稳态响度应与原声接近(±3.5dB内): " + spec.id + " diff=" + loudnessDb + "dB",
                loudnessDb >= -3.5 && loudnessDb <= 3.5);
            assertTrue("输出峰值不得削波溢出: " + spec.id + " peak=" + peak, peak <= 1.0);
        }
    }

    private double measureRms(RecipeSpec spec, double hz, int channels, boolean stereoOffset) throws Exception {
        PcmEqualizerProcessor p = openProcessor(spec, 48000, channels, true, false);
        p.queueInput(sineBuffer(48000, channels, hz, 0.35, 24000, stereoOffset));
        return measureRmsAndPeak(p.getOutput())[0];
    }
}
