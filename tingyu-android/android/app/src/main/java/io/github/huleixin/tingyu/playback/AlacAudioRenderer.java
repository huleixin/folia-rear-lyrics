package io.github.huleixin.tingyu.playback;

import android.os.Handler;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MimeTypes;
import androidx.media3.decoder.CryptoConfig;
import androidx.media3.decoder.DecoderException;
import androidx.media3.exoplayer.audio.AudioRendererEventListener;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DecoderAudioRenderer;

/** Only claims ALAC when the pinned software decoder and existing sink support its integer PCM. */
final class AlacAudioRenderer extends DecoderAudioRenderer<AlacDecoder> {
    AlacAudioRenderer(Handler handler,AudioRendererEventListener listener,AudioSink sink){super(handler,listener,sink);}
    @Override public String getName(){return "TingyuAlacAudioRenderer";}
    @Override protected int supportsFormatInternal(Format format) {
        if(!MimeTypes.AUDIO_ALAC.equals(format.sampleMimeType)||!AlacDecoder.available())return C.FORMAT_UNSUPPORTED_TYPE;
        if(format.cryptoType!=C.CRYPTO_TYPE_NONE)return C.FORMAT_UNSUPPORTED_DRM;
        AlacDecoder.Config config=AlacDecoder.Config.from(format);
        return config!=null&&sinkSupportsFormat(config.pcmFormat())?C.FORMAT_HANDLED:C.FORMAT_UNSUPPORTED_SUBTYPE;
    }
    @Override public int supportsMixedMimeTypeAdaptation(){return ADAPTIVE_NOT_SEAMLESS;}
    @Override protected AlacDecoder createDecoder(Format format,CryptoConfig cryptoConfig)throws DecoderException {
        AlacDecoder.Config config=AlacDecoder.Config.from(format);
        if(config==null||cryptoConfig!=null)throw new DecoderException("Unsupported ALAC configuration");
        return new AlacDecoder(config);
    }
    @Override protected Format getOutputFormat(AlacDecoder decoder){return decoder.outputFormat();}
}
