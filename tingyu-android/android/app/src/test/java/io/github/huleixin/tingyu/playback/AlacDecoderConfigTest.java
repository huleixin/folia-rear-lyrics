package io.github.huleixin.tingyu.playback;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MimeTypes;
import java.nio.ByteBuffer;
import java.util.List;
import org.junit.Test;
import static org.junit.Assert.*;

@org.junit.runner.RunWith(org.robolectric.RobolectricTestRunner.class)
@org.robolectric.annotation.Config(manifest=org.robolectric.annotation.Config.NONE,sdk=35)
public class AlacDecoderConfigTest {
    static byte[] cookie(int frames,int bits,int channels,int rate){
        ByteBuffer b=ByteBuffer.allocate(24);
        b.putInt(0,frames);b.put(5,(byte)bits);b.put(9,(byte)channels);b.putInt(20,rate);
        return b.array();
    }
    static Format format(byte[] config){
        return new Format.Builder().setSampleMimeType(MimeTypes.AUDIO_ALAC).setInitializationData(List.of(config)).build();
    }
    @Test public void exactIntegerDepthsAndRates(){
        AlacDecoder.Config stereo=AlacDecoder.Config.from(format(cookie(4096,24,2,96000)));
        assertNotNull(stereo);assertEquals(C.ENCODING_PCM_24BIT,stereo.encoding);assertEquals(24576,stereo.maxPcmBytes());
        assertEquals(96000,stereo.pcmFormat().sampleRate);assertEquals(36,stereo.extra.length);
        assertEquals(24,SourceAudioFormat.fromSelectedTrack(format(cookie(4096,24,2,96000))).optInt("bitsPerSample"));
        AlacDecoder.Config mono=AlacDecoder.Config.from(format(cookie(4096,16,1,48000)));
        assertNotNull(mono);assertEquals(C.ENCODING_PCM_16BIT,mono.encoding);
        assertEquals(8192,mono.maxPcmBytes());
    }
    @Test public void invalidAndContradictoryConfigNeverClaimsSupport(){
        assertNull(AlacDecoder.Config.from(format(new byte[23])));
        assertNull(AlacDecoder.Config.from(format(cookie(-1,24,2,96000))));
        assertNull(AlacDecoder.Config.from(format(cookie(65537,24,2,96000))));
        assertNull(AlacDecoder.Config.from(format(cookie(4096,0,2,96000))));
        assertNull(AlacDecoder.Config.from(format(cookie(4096,24,0,96000))));
        assertNull(AlacDecoder.Config.from(format(cookie(4096,24,2,0))));
        assertNull(AlacDecoder.Config.from(format(cookie(4096,24,2,96000)).buildUpon().setChannelCount(1).build()));
        assertNull(AlacDecoder.Config.from(format(cookie(4096,24,2,96000)).buildUpon().setSampleMimeType(MimeTypes.AUDIO_AAC).build()));
    }
}
