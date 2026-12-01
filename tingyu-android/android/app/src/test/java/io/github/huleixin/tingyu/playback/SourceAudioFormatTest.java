package io.github.huleixin.tingyu.playback;

import androidx.media3.common.C;
import androidx.media3.common.Format;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class SourceAudioFormatTest {
    private static byte[] streamInfo(int rate, int bits) {
        byte[] data = new byte[34];
        data[10] = (byte) (rate >> 12);
        data[11] = (byte) (rate >> 4);
        data[12] = (byte) (((rate & 15) << 4) | 2 | ((bits - 1) >> 4));
        data[13] = (byte) ((bits - 1) << 4);
        return data;
    }

    @Test public void verifiesFlacBitDepthAgainstSelectedSampleRate() {
        byte[] data = streamInfo(96000, 24);
        byte[] prefixed = new byte[42];
        byte[] prefix = {'f', 'L', 'a', 'C', (byte) 128, 0, 0, 34};
        System.arraycopy(prefix, 0, prefixed, 0, prefix.length);
        System.arraycopy(data, 0, prefixed, 8, data.length);
        assertEquals(24, SourceAudioFormat.flacDepth(prefixed, 96000));
        assertEquals(0, SourceAudioFormat.flacDepth(prefixed, 44100));
        assertEquals(16, SourceAudioFormat.flacDepth(streamInfo(44100, 16), 44100));
        assertEquals(0, SourceAudioFormat.flacDepth(new byte[10], 96000));
        Format format = new Format.Builder().setSampleMimeType("audio/flac").setSampleRate(96000)
                .setChannelCount(2).setInitializationData(List.of(data)).build();
        assertEquals(24, SourceAudioFormat.fromSelectedTrack(format).optInt("bitsPerSample"));
        assertEquals(2, SourceAudioFormat.fromSelectedTrack(format).optInt("channels"));
    }

    @Test public void excludesPeakBitrateAndDecoderPcmDepth() {
        Format format = new Format.Builder().setSampleMimeType("audio/raw").setSampleRate(96000)
                .setPcmEncoding(C.ENCODING_PCM_24BIT).setPeakBitrate(1536000).build();
        assertFalse(SourceAudioFormat.fromSelectedTrack(format).has("bitsPerSample"));
        assertFalse(SourceAudioFormat.fromSelectedTrack(format).has("bitrate"));
        assertNull(SourceAudioFormat.fromSelectedTrack(new Format.Builder().setSampleMimeType("video/mp4").build()));
    }
}
