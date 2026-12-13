package io.github.huleixin.tingyu.playback;

import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class DolbyAudioCapabilitiesTest {

    private static DolbyAudioCapabilities.CodecSupport supported(boolean hw) {
        return new DolbyAudioCapabilities.CodecSupport(true, hw, !hw, List.of("c2.test.dolby.decoder"));
    }

    private static DolbyAudioCapabilities.CodecSupport unsupported() {
        return new DolbyAudioCapabilities.CodecSupport(false, false, false, List.of());
    }

    @Test
    public void reportsUnsupportedWhenNoDolbyDecodersExist() {
        DolbyAudioCapabilities.Report report = new DolbyAudioCapabilities.Report(
            unsupported(), unsupported(), unsupported(), unsupported(),
            "内置扬声器", false, false, false, false, false, false, false, false, false
        );
        assertEquals("unsupported", report.renderMode);
        assertFalse(report.canPlayDolby);
        assertFalse(report.atmosRendering);
    }

    @Test
    public void neverMisclassifiesPlainEac3DecodingAsAtmosRendering() {
        DolbyAudioCapabilities.Report report = new DolbyAudioCapabilities.Report(
            supported(false), supported(true), unsupported(), unsupported(),
            "有线耳机", false, false, false, true, false, false, true, true, true
        );
        assertEquals("compatible-stereo", report.renderMode);
        assertTrue(report.canPlayDolby);
        assertFalse(report.atmosRendering);
    }

    @Test
    public void reportsCompatibleStereoWhenJocHasNoSpatialOrDirectPath() {
        DolbyAudioCapabilities.Report report = new DolbyAudioCapabilities.Report(
            supported(true), supported(true), supported(true), unsupported(),
            "内置扬声器", false, false, false, false, false, false, false, false, false
        );
        assertEquals("compatible-stereo", report.renderMode);
        assertTrue(report.canPlayDolby);
        assertFalse(report.atmosRendering);
    }

    @Test
    public void reportsAtmosSpatialWhenJocAndSpatializerAreReady() {
        DolbyAudioCapabilities.Report report = new DolbyAudioCapabilities.Report(
            supported(true), supported(true), supported(true), unsupported(),
            "蓝牙音频设备", false, false, false, false, false, false, true, true, true
        );
        assertEquals("atmos-spatial", report.renderMode);
        assertTrue(report.canPlayDolby);
        assertTrue(report.atmosRendering);
    }

    @Test
    public void reportsAtmosSpatialWhenDirectJocBitstreamIsSupported() {
        DolbyAudioCapabilities.Report report = new DolbyAudioCapabilities.Report(
            supported(true), supported(true), supported(true), unsupported(),
            "HDMI / ARC 外接设备", true, true, false, true, true, false, false, false, false
        );
        assertEquals("atmos-spatial", report.renderMode);
        assertTrue(report.canPlayDolby);
        assertTrue(report.atmosRendering);
    }
}
