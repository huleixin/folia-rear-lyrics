package io.github.huleixin.tingyu.playback;

import android.os.SystemClock;
import androidx.media3.common.audio.BaseAudioProcessor;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.function.Consumer;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/PlaybackSpectrumProcessor.java
/**
 * Read-only FFT spectrum analyzer tapping 16-bit, 24-bit, 32-bit, and float PCM streams.
 * Inspects a duplicate ByteBuffer on a daemon worker thread and copies the original input buffer
 * byte-for-byte to output, preserving Bit-Perfect sample integrity.
 */
public final class PlaybackSpectrumProcessor extends BaseAudioProcessor {
    volatile boolean enabled;
    // TV tap exists only on the normal PCM deck; never mirror to USB/direct bit-perfect output.
    private static final class CastTap {
        final io.github.huleixin.tingyu.cast.CastAvEncoder encoder;
        volatile boolean mute;
        volatile boolean waitingForFlush;
        CastTap(io.github.huleixin.tingyu.cast.CastAvEncoder encoder,boolean mute,boolean waiting){this.encoder=encoder;this.mute=mute;waitingForFlush=waiting;}
    }
    private volatile CastTap castTap;
    void setCastTap(io.github.huleixin.tingyu.cast.CastAvEncoder encoder,boolean muted){
        CastTap old=castTap;if(old!=null&&old.encoder==encoder&&(encoder!=null||muted)){old.mute=muted;return;}castTap=encoder==null&&!muted?null:new CastTap(encoder,muted,false);
    }
    void armCastTap(io.github.huleixin.tingyu.cast.CastAvEncoder encoder,boolean muted){castTap=new CastTap(encoder,muted,true);}
    private final float[] samples=new float[PcmSpectrum.SIZE];
    private final PcmSpectrum fft=new PcmSpectrum();
    private int cursor;
    private long lastEmission;
    private final Consumer<int[]> sink;
    private final ExecutorService worker=Executors.newSingleThreadExecutor(r->{Thread thread=new Thread(r,"Tingyu-Spectrum");thread.setDaemon(true);return thread;});
    private final AtomicBoolean pending=new AtomicBoolean();
    private volatile long generation;
    private final java.util.function.LongSupplier clock;
    private volatile PlaybackSpectrumProcessor enabledMirror;
    private volatile long emissionIntervalMs = 50;

    // Stage observation is separate from, and intentionally never mirrored to, the USB processor.
    interface StageDelivery<T> { void accept(T value, long generation); }
    interface TimedStagePulse { void accept(StagePcmFeatures.Pulse pulse, long generation, long observedAtMs); }
    private record StageObserver(StageDelivery<StagePcmFeatures.Result> profile, TimedStagePulse pulse) {}
    private record MeasuredProfile(StageObserver observer, long token, StagePcmFeatures capture) {}
    private record MeasuredPulse(StageObserver observer, long token, StagePcmFeatures.Pulse value, long observedAtMs) {}
    private volatile StageObserver stageObserver;
    private StageObserver capturedObserver;
    private StagePcmFeatures stageCapture;
    private boolean stageComplete;
    private long lastStagePulse;
    private final AtomicBoolean stagePending = new AtomicBoolean();
    private final java.util.concurrent.atomic.AtomicReference<MeasuredProfile> latestProfile =
        new java.util.concurrent.atomic.AtomicReference<>();
    private final java.util.concurrent.atomic.AtomicReference<MeasuredPulse> latestPulse =
        new java.util.concurrent.atomic.AtomicReference<>();

    void setStageFeaturesListener(Consumer<StagePcmFeatures.Result> listener) {
        setStageFeaturesObserver(listener == null ? null : (value, token) -> listener.accept(value), null);
    }

    void setStageFeaturesObserver(StageDelivery<StagePcmFeatures.Result> profile, StageDelivery<StagePcmFeatures.Pulse> pulse) {
        setTimedStageFeaturesObserver(profile,pulse == null ? null : (value,token,time) -> pulse.accept(value,token));
    }

    void setTimedStageFeaturesObserver(StageDelivery<StagePcmFeatures.Result> profile, TimedStagePulse pulse) {
        stageObserver = profile == null && pulse == null ? null : new StageObserver(profile, pulse);
    }

    long stageAnalysisGeneration() { return generation; }

    private void captureStageFeatures(ByteBuffer input) {
        StageObserver observer = stageObserver;
        if (capturedObserver != observer) {
            capturedObserver = observer; stageCapture = null; stageComplete = false; lastStagePulse = 0;
        }
        if (observer == null || (stageComplete && observer.pulse() == null)) return;
        if (stageCapture == null) stageCapture = new StagePcmFeatures(inputAudioFormat.sampleRate);
        long token = generation;
        ByteBuffer pcm = input.duplicate().order(ByteOrder.LITTLE_ENDIAN);
        boolean completed = stageCapture.read(pcm, inputAudioFormat.channelCount, inputAudioFormat.encoding,
            !stageComplete && observer.profile() != null, observer.pulse() != null);
        if (completed) {
            stageComplete = true;
            latestProfile.set(new MeasuredProfile(observer, token, stageCapture));
            scheduleStageWork();
        }
        StagePcmFeatures.Pulse pulse = stageCapture.takePulse();
        if (pulse != null) {
            // Decoders can briefly run ahead. Keep no queue of old musical accents.
            long now = clock.getAsLong();
            if (lastStagePulse == 0 || now - lastStagePulse >= 78) {
                lastStagePulse = Math.max(1, now);
                latestPulse.set(new MeasuredPulse(observer, token, pulse, now));
                scheduleStageWork();
            }
        }
    }

    private void scheduleStageWork() {
        if (!stagePending.compareAndSet(false, true)) return;
        try {
            worker.execute(() -> {
                try {
                    MeasuredProfile profile = latestProfile.getAndSet(null);
                    if (profile != null && stageObserver == profile.observer() && generation == profile.token()) {
                        StagePcmFeatures.Result result = profile.capture().finish();
                        if (stageObserver == profile.observer() && generation == profile.token())
                            profile.observer().profile().accept(result, profile.token());
                    }
                    MeasuredPulse pulse = latestPulse.getAndSet(null);
                    if (pulse != null && stageObserver == pulse.observer() && generation == pulse.token())
                        pulse.observer().pulse().accept(pulse.value(), pulse.token(), pulse.observedAtMs());
                } finally {
                    stagePending.set(false);
                    if (latestProfile.get() != null || latestPulse.get() != null) scheduleStageWork();
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) { stagePending.set(false); }
    }
    public PlaybackSpectrumProcessor(Consumer<int[]> sink){this(sink,SystemClock::elapsedRealtime);}
    public PlaybackSpectrumProcessor(Consumer<int[]> sink,java.util.function.LongSupplier clock){this.sink=sink;this.clock=clock;}
    public void setMirror(PlaybackSpectrumProcessor mirror){
        this.enabledMirror=mirror;
        if(mirror!=null){mirror.setEmissionIntervalMs(emissionIntervalMs);mirror.setEnabled(enabled);}
    }
    public void setEnabled(boolean enabled){
        this.enabled=enabled;
        PlaybackSpectrumProcessor mirror=this.enabledMirror;
        if(mirror!=null)mirror.setEnabled(enabled);
    }

    void setEmissionIntervalMs(long milliseconds){
        emissionIntervalMs=Math.max(50,milliseconds);
        PlaybackSpectrumProcessor mirror=enabledMirror;
        if(mirror!=null)mirror.setEmissionIntervalMs(emissionIntervalMs);
    }

    @Override protected AudioFormat onConfigure(AudioFormat format){
        return PcmEqualizerProcessor.isSupportedPcmEncoding(format.encoding)&&format.sampleRate>0&&format.channelCount>0
            ? format : AudioFormat.NOT_SET;
    }

    @Override public void queueInput(ByteBuffer input){
        // Media3 polls active processors with its shared EMPTY_BUFFER. Do not replace
        // pending output or attempt EMPTY_BUFFER.put(EMPTY_BUFFER) on these polls.
        if(!input.hasRemaining())return;
        if(stageObserver!=null||capturedObserver!=null)captureStageFeatures(input);
        if(enabled){
            ByteBuffer pcm=input.duplicate().order(ByteOrder.LITTLE_ENDIAN);
            int channels=Math.max(1,inputAudioFormat.channelCount);
            int encoding=inputAudioFormat.encoding;
            int frameBytes=channels*PcmEqualizerProcessor.bytesPerSample(encoding);
            while(pcm.remaining()>=frameBytes){
                float value=0f;
                for(int channel=0;channel<channels;channel++){
                    value+=(float)PcmEqualizerProcessor.readNormalizedSample(pcm,encoding);
                }
                samples[cursor]=value/channels;
                cursor=(cursor+1)%samples.length;
            }
            long now=clock.getAsLong();
            if(now-lastEmission>=emissionIntervalMs&&pending.compareAndSet(false,true)){
                lastEmission=now;float[] frame=samples.clone();int offset=cursor,rate=inputAudioFormat.sampleRate;long token=generation;
                // Visualization must never hold the audio-output thread behind an FFT,
                // particularly while the stage's GPU resources are being mounted/disposed.
                try{worker.execute(()->{try{if(enabled&&generation==token){int[] result=fft.bins(frame,offset,rate);if(enabled&&generation==token)sink.accept(result);}}finally{pending.set(false);}});}
                catch(java.util.concurrent.RejectedExecutionException ignored){pending.set(false);}
            }
        }
        CastTap tap=castTap;
        if(tap!=null&&tap.encoder!=null&&!tap.waitingForFlush)tap.encoder.offerPcm(input,inputAudioFormat.sampleRate,inputAudioFormat.channelCount,inputAudioFormat.encoding);
        ByteBuffer output=replaceOutputBuffer(input.remaining());
        if(tap!=null&&tap.mute){
            // Keep the AudioTrack clock advancing, never turn down/modify the copied television PCM.
            if(tap.encoder!=null)tap.encoder.noteMutedPcmBytes(input.remaining());
            byte silence=inputAudioFormat.encoding==androidx.media3.common.C.ENCODING_PCM_8BIT?(byte)0x80:0;
            while(input.hasRemaining()){input.get();output.put(silence);}output.flip();
        }else output.put(input).flip();
    }

    @Override protected void onFlush(){CastTap tap=castTap;if(tap!=null)tap.waitingForFlush=false;generation++;cursor=0;lastEmission=0;stageCapture=null;stageComplete=false;lastStagePulse=0;latestProfile.set(null);latestPulse.set(null);java.util.Arrays.fill(samples,0);}
    void close(){
        castTap=null;enabled=false;stageObserver=null;generation++;latestProfile.set(null);latestPulse.set(null);worker.shutdownNow();
        PlaybackSpectrumProcessor mirror=this.enabledMirror;
        if(mirror!=null)mirror.close();
    }
}
