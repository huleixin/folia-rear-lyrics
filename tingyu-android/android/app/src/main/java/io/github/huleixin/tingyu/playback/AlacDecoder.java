package io.github.huleixin.tingyu.playback;

import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MimeTypes;
import androidx.media3.decoder.DecoderException;
import androidx.media3.decoder.DecoderInputBuffer;
import androidx.media3.decoder.SimpleDecoder;
import androidx.media3.decoder.SimpleDecoderOutputBuffer;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Software ALAC fallback. Media3 still demuxes, clocks and routes the lossless PCM. */
final class AlacDecoder extends SimpleDecoder<DecoderInputBuffer, SimpleDecoderOutputBuffer, DecoderException> {
    private static final int MAX_PACKET_BYTES = 4 * 1024 * 1024;
    private static final boolean AVAILABLE;
    static {
        boolean loaded=false;
        try { System.loadLibrary("tingyu_alac"); loaded=true; } catch (LinkageError ignored) {}
        AVAILABLE=loaded;
    }

    static final class Config {
        final int frames,bits,channels,rate,encoding,bytesPerSample;
        final byte[] extra;
        private Config(int frames,int bits,int channels,int rate,byte[] cookie) {
            this.frames=frames;this.bits=bits;this.channels=channels;this.rate=rate;
            bytesPerSample=bits<=16?2:bits<=24?3:4;
            encoding=bytesPerSample==2?C.ENCODING_PCM_16BIT:bytesPerSample==3?C.ENCODING_PCM_24BIT:C.ENCODING_PCM_32BIT;
            // FFmpeg expects a complete alac atom; Media3 extracts its 24-byte magic cookie.
            ByteBuffer atom=ByteBuffer.allocate(36).order(ByteOrder.BIG_ENDIAN);
            atom.putInt(36).putInt(0x616c6163).putInt(0).put(cookie);
            extra=atom.array();
        }
        static Config from(Format format) {
            if(!MimeTypes.AUDIO_ALAC.equals(format.sampleMimeType)||format.initializationData.size()!=1)return null;
            byte[] cookie=format.initializationData.get(0);
            if(cookie.length!=24)return null;
            ByteBuffer data=ByteBuffer.wrap(cookie).order(ByteOrder.BIG_ENDIAN);
            int frames=data.getInt(0), version=cookie[4]&255, bits=cookie[5]&255, channels=cookie[9]&255, rate=data.getInt(20);
            if(version!=0||frames<=0||frames>65536||channels<1||channels>8||rate<8000||rate>384000
                    ||(bits!=16&&bits!=20&&bits!=24&&bits!=32))return null;
            // Refuse contradictory metadata rather than send mismatched samples to the sink.
            if((format.channelCount>0&&format.channelCount!=channels)||(format.sampleRate>0&&format.sampleRate!=rate))return null;
            return new Config(frames,bits,channels,rate,cookie);
        }
        int maxPcmBytes(){return frames*channels*bytesPerSample;}
        Format pcmFormat(){return new Format.Builder().setSampleMimeType(MimeTypes.AUDIO_RAW)
            .setChannelCount(channels).setSampleRate(rate).setPcmEncoding(encoding).build();}
    }

    private final Config config;
    private long handle;
    static boolean available(){return AVAILABLE;}
    AlacDecoder(Config config) throws DecoderException {
        super(new DecoderInputBuffer[8],new SimpleDecoderOutputBuffer[8]);
        this.config=config;
        setInitialInputBufferSize(65536);
        handle=initialize(config.extra,config.frames,config.channels,config.rate,config.bytesPerSample);
        if(handle==0){super.release();throw new DecoderException("ALAC decoder initialization failed");}
    }

    Format outputFormat(){return config.pcmFormat();}
    @Override public String getName(){return "Tingyu-ALAC";}
    @Override protected DecoderInputBuffer createInputBuffer(){return new DecoderInputBuffer(DecoderInputBuffer.BUFFER_REPLACEMENT_MODE_DIRECT);}
    @Override protected SimpleDecoderOutputBuffer createOutputBuffer(){return new SimpleDecoderOutputBuffer(this::releaseOutputBuffer);}
    @Override protected DecoderException createUnexpectedDecodeException(Throwable error){return new DecoderException("ALAC decode failure",error);}
    @Override protected DecoderException decode(DecoderInputBuffer input,SimpleDecoderOutputBuffer output,boolean reset) {
        if(reset)flushCodec(handle);
        ByteBuffer bytes=input.data;
        if(bytes==null||!bytes.isDirect()||bytes.remaining()==0||bytes.remaining()>MAX_PACKET_BYTES)
            return new DecoderException("Invalid ALAC packet");
        int capacity=config.maxPcmBytes();
        ByteBuffer pcm=output.init(input.timeUs,capacity);
        int result=decodePacket(handle,bytes,bytes.position(),bytes.remaining(),pcm,capacity);
        if(result<=0||result>capacity||result%(config.channels*config.bytesPerSample)!=0)
            return new DecoderException("ALAC packet produced invalid PCM");
        pcm.position(0);pcm.limit(result);
        return null;
    }
    @Override public void release(){super.release();if(handle!=0){closeCodec(handle);handle=0;}}

    private static native long initialize(byte[] extra,int frames,int channels,int rate,int sampleBytes);
    private static native int decodePacket(long handle,ByteBuffer input,int offset,int count,ByteBuffer output,int capacity);
    private static native void flushCodec(long handle);
    private static native void closeCodec(long handle);
}
