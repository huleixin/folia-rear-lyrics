package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.os.SystemClock;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.analytics.AnalyticsListener;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DefaultAudioSink;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import okhttp3.OkHttpClient;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/NativeAudioDeck.java
/** Every decoder owns its processors; no PCM state is shared across the two audio threads. */
final class NativeAudioDeck {
    static final String STREAM_USER_AGENT = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
    static final AudioAttributes ATTRIBUTES=new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
        .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build();
    final ExoPlayer player;
    final PlaybackSpectrumProcessor spectrum;
    final PcmEqualizerProcessor processing=new PcmEqualizerProcessor();
    final PlaybackSpectrumProcessor usbSpectrum;
    final PcmEqualizerProcessor usbProcessing=new PcmEqualizerProcessor();
    boolean focusManaged;
    boolean audioTrackInitialized;
    long audioPositionStartedAt;
    int underruns, sinkErrors, codecErrors;
    private volatile boolean usbOwner;
    private Context usbContext;
    void setUsbOwner(boolean owner){
        usbOwner=owner;
        if(owner&&usbContext!=null)io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(usbContext)
            .selectDeckProcessors(new AudioProcessor[]{usbProcessing,usbSpectrum});
    }
    NativeAudioDeck(ExoPlayer player){this.player=player;spectrum=new PlaybackSpectrumProcessor(bins->{});usbSpectrum=new PlaybackSpectrumProcessor(bins->{});spectrum.setMirror(usbSpectrum);processing.setConfigMirror(usbProcessing);}
    NativeAudioDeck(Context context,boolean focus,Consumer<int[]> sink){
        this(context,focus,true,sink);
    }
    NativeAudioDeck(Context context,boolean focus,boolean primaryUsbOwner,Consumer<int[]> sink){
        usbOwner=primaryUsbOwner;usbContext=context;
        spectrum=new PlaybackSpectrumProcessor(sink);
        usbSpectrum=new PlaybackSpectrumProcessor(sink);
        spectrum.setMirror(usbSpectrum);
        processing.setConfigMirror(usbProcessing);
        processing.setBitPerfectBypass(false);
        usbProcessing.setBitPerfectBypass(io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).isBitPerfectBypassRequired());
        DefaultRenderersFactory renderers=new DefaultRenderersFactory(context){
            @Override protected void buildAudioRenderers(Context context,int mode,
                    androidx.media3.exoplayer.mediacodec.MediaCodecSelector selector,boolean enableDecoderFallback,
                    AudioSink audioSink,android.os.Handler handler,
                    androidx.media3.exoplayer.audio.AudioRendererEventListener listener,
                    java.util.ArrayList<androidx.media3.exoplayer.Renderer> out) {
                super.buildAudioRenderers(context,mode,selector,enableDecoderFallback,audioSink,handler,listener,out);
                // Only ALAC is claimed. Prefer the platform decoder when the device handles it.
                if(AlacDecoder.available())out.add(new AlacAudioRenderer(handler,listener,audioSink));
            }
            @Override protected androidx.media3.exoplayer.mediacodec.MediaCodecAdapter.Factory getCodecAdapterFactory() {
                androidx.media3.exoplayer.mediacodec.MediaCodecAdapter.Factory factory = super.getCodecAdapterFactory();
                return config -> {
                    // Android's FLAC codec can truncate packed 24-bit output to 16 significant bits.
                    // Float PCM represents every signed 24-bit source sample exactly.
                    int encoding = config.format.pcmEncoding;
                    if (usbOwner
                            && androidx.media3.common.MimeTypes.AUDIO_FLAC.equals(config.format.sampleMimeType)
                            && (encoding == C.ENCODING_PCM_16BIT || encoding == C.ENCODING_PCM_24BIT)
                            && io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).wantsExclusivePcm()) {
                        config.mediaFormat.setInteger(android.media.MediaFormat.KEY_PCM_ENCODING,
                                encoding == C.ENCODING_PCM_24BIT ? C.ENCODING_PCM_FLOAT : encoding);
                    }
                    return factory.createAdapter(config);
                };
            }
            @Override protected AudioSink buildAudioSink(Context context,boolean floating,boolean params){
                return io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context)
                    .buildDeckAudioSink(context,new AudioProcessor[]{processing,spectrum},new AudioProcessor[]{usbProcessing,usbSpectrum},()->usbOwner);
            }
        };
        OkHttpClient http=new OkHttpClient.Builder().connectTimeout(15,TimeUnit.SECONDS).readTimeout(30,TimeUnit.SECONDS).build();
        player=new ExoPlayer.Builder(context,renderers).setMediaSourceFactory(new DefaultMediaSourceFactory(
            new DefaultDataSource.Factory(context,()->new AudioCacheDataSource(new OkHttpDataSource.Factory(http)
                .setUserAgent(STREAM_USER_AGENT)
                .setDefaultRequestProperties(java.util.Collections.singletonMap("Referer","https://y.qq.com/")).createDataSource(),AudioCacheStore.get(context))))
                .setLoadErrorHandlingPolicy(new androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy(){
                    @Override public long getRetryDelayMsFor(androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy.LoadErrorInfo info){
                        int upstream=NativeAudioEngine.upstreamStatusOf(info.exception);
                        int status=upstream>0?upstream:NativeAudioEngine.httpStatusOf(info.exception);
                        // A permanent missing URL must reach the engine's fresh-link policy immediately.
                        // Reopening the exact same rejected URL four times per tier burns the foreground
                        // acknowledgement budget before the engine can ever reach the last quality.
                        if(LinkRecoveryPlan.matches(PlaybackSkipPolicy.CODE_IO_BAD_HTTP_STATUS,status))return C.TIME_UNSET;
                        return super.getRetryDelayMsFor(info);
                    }
                }))
            .setAudioAttributes(ATTRIBUTES,focus).setHandleAudioBecomingNoisy(focus).setWakeMode(C.WAKE_MODE_LOCAL).build();
        focusManaged = focus;
        player.addAnalyticsListener(new AnalyticsListener() {
            @Override public void onAudioTrackInitialized(EventTime time, AudioSink.AudioTrackConfig config) {
                audioTrackInitialized = true;
                audioPositionStartedAt = 0;
            }
            @Override public void onAudioTrackReleased(EventTime time, AudioSink.AudioTrackConfig config) {
                audioTrackInitialized = false;
                audioPositionStartedAt = 0;
            }
            @Override public void onAudioPositionAdvancing(EventTime time, long playoutStartTimeMs) {
                audioPositionStartedAt = SystemClock.elapsedRealtime();
            }
            @Override public void onAudioUnderrun(EventTime time, int bytes, long bufferMs, long sinceFeedMs) {
                underruns++;
            }
            @Override public void onAudioSinkError(EventTime time, Exception error) { sinkErrors++; }
            @Override public void onAudioCodecError(EventTime time, Exception error) { codecErrors++; }
        });
    }
    void focus(boolean enabled){configureFocus(enabled,enabled);}
    void configureFocus(boolean handleAudioFocus,boolean handleBecomingNoisy){focusManaged=handleAudioFocus;player.setAudioAttributes(ATTRIBUTES,handleAudioFocus);player.setHandleAudioBecomingNoisy(handleBecomingNoisy);}
    void pcm(){player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon().setAudioOffloadPreferences(
        new TrackSelectionParameters.AudioOffloadPreferences.Builder().setAudioOffloadMode(0).build()).build());}
    void close(){player.release();spectrum.close();}
}
