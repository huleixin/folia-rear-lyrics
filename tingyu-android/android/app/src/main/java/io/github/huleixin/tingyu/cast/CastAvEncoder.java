package io.github.huleixin.tingyu.cast;

import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaFormat;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Surface;
import androidx.media3.common.C;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/** One local TV session. No network, recording permissions or local file writes. */
public final class CastAvEncoder implements AutoCloseable {
    public static final int WIDTH=1280, HEIGHT=720, VIDEO_FPS=24, AUDIO_RATE=48000;
    private final Consumer<byte[]> packets; private final Consumer<String> fatal;
    private final int width,height,fps;
    private final AtomicBoolean failed=new AtomicBoolean();
    private final ArrayBlockingQueue<Pcm> pcm=new ArrayBlockingQueue<>(96);
    private final CastTsMuxer mux=new CastTsMuxer();
    private volatile boolean running; private MediaCodec video,audio; private Surface surface; private Thread worker;
    private volatile long anchorMediaPositionMs,firstPcmNs,submittedFrames,lastAudioUs,lastVideoUs,videoFrames,audioFrames,nonZeroSamples;
    private volatile long rawVideoOutputs,rawAudioOutputs,postPcmVideoOutputs,postPcmNonKeyOutputs;
    private boolean secondSyncRequested;
    private volatile long mutedPcmBytes;
    private long firstVideoRaw=-1,videoOffsetUs; private boolean videoStarted,requestedSync;
    private volatile String videoCodec="",audioCodec="";
    private byte[] spsPps=new byte[0];
    private PcmResampler resampler;
    private ByteBuffer currentAudio; private long lastPcmWall;
    private record Pcm(byte[] bytes,int rate,int channels,int encoding){}
    public CastAvEncoder(Consumer<byte[]> packets,Consumer<String> fatal){this(WIDTH,HEIGHT,VIDEO_FPS,packets,fatal);}
    public CastAvEncoder(int width,int height,int fps,Consumer<byte[]> packets,Consumer<String> fatal){
        if(width<320||height<180||width>WIDTH||height>HEIGHT||fps<10||fps>VIDEO_FPS||(width&1)!=0||(height&1)!=0)
            throw new IllegalArgumentException("cast video profile");
        this.width=width;this.height=height;this.fps=fps;this.packets=packets;this.fatal=fatal;
    }
    public int width(){return width;} public int height(){return height;} public int targetFps(){return fps;}
    /** Hardware capability is based on actual AVC Surface format support, not device model. */
    public static boolean supportsHardware720p(){
        if(android.os.Build.VERSION.SDK_INT<29){
            try{
                String name=new MediaCodecList(MediaCodecList.REGULAR_CODECS).findEncoderForFormat(videoFormat(WIDTH,HEIGHT,VIDEO_FPS));
                return name!=null&&!name.toLowerCase(java.util.Locale.ROOT).startsWith("omx.google.")
                    &&!name.toLowerCase(java.util.Locale.ROOT).startsWith("c2.android.");
            }catch(RuntimeException ignored){return false;}
        }
        try{
            MediaFormat f=videoFormat(WIDTH,HEIGHT,VIDEO_FPS);
            for(MediaCodecInfo info:new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()){
                if(!info.isEncoder()||!info.isHardwareAccelerated())continue;
                try{if(info.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).isFormatSupported(f))return true;}
                catch(RuntimeException ignored){}
            }
        }catch(RuntimeException ignored){}
        return false;
    }
    private static MediaFormat videoFormat(int width,int height,int fps){
        MediaFormat f=MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC,width,height);
        f.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        f.setInteger(MediaFormat.KEY_BIT_RATE,width>=1280?3_000_000:1_100_000);
        f.setInteger(MediaFormat.KEY_FRAME_RATE,fps);
        f.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,1);
        f.setInteger(MediaFormat.KEY_PROFILE,MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline);
        return f;
    }
    public synchronized void start() throws Exception {
        if(running||video!=null)throw new IllegalStateException("already started");
        MediaFormat vf=videoFormat(width,height,fps);
        // Encode the independent application surface, with no future-frame reorder.
        // Static lyric frames still need PCR/continuous video; count distinct scene changes separately.
        vf.setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER,1_000_000L/fps);
        if(android.os.Build.VERSION.SDK_INT>=29){
            vf.setInteger(MediaFormat.KEY_MAX_B_FRAMES,0);
            vf.setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER,(float)fps);
        }
        MediaFormat af=MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC,AUDIO_RATE,2);
        af.setInteger(MediaFormat.KEY_AAC_PROFILE,MediaCodecInfo.CodecProfileLevel.AACObjectLC);af.setInteger(MediaFormat.KEY_BIT_RATE,192000);af.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE,16384);
        try{
            video=selectEncoder(vf);videoCodec=video.getName();video.configure(vf,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);surface=video.createInputSurface();
            audio=selectEncoder(af);audioCodec=audio.getName();audio.configure(af,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);
            video.start();audio.start();running=true;worker=new Thread(this::run,"Tingyu-TV-encode");worker.setDaemon(true);worker.start();
        }catch(Exception e){releaseCodecs();throw e;}
    }
    private static MediaCodec selectEncoder(MediaFormat fmt)throws Exception{
        String mime=fmt.getString(MediaFormat.KEY_MIME);
        if(android.os.Build.VERSION.SDK_INT>=29){for(MediaCodecInfo info:new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()){
            if(!info.isEncoder()||!info.isHardwareAccelerated())continue;
            try{if(info.getCapabilitiesForType(mime).isFormatSupported(fmt))return MediaCodec.createByCodecName(info.getName());}catch(IllegalArgumentException ignored){}
        }}
        return MediaCodec.createEncoderByType(mime);
    }
    public Surface videoSurface(){if(surface==null)throw new IllegalStateException("encoder not started");return surface;}
    /** PCM timestamp relative to the first actual decoder sample accepted. */
    public void setAnchorMediaPositionMs(long position){anchorMediaPositionMs=Math.max(0,position);}
    public long anchorMediaPositionMs(){return anchorMediaPositionMs;}
    public long audioPositionUs(){return submittedFrames*1_000_000L/AUDIO_RATE;}
    /** Shared relative A/V clock; decoder look-ahead cannot advance the visible timeline. */
    public long renderPositionUs(){
        long first=firstPcmNs;
        if(first==0)return 0;
        return Math.min(audioPositionUs(),Math.max(0,(System.nanoTime()-first)/1000));
    }
    public long lastAudioPtsUs(){return lastAudioUs;} public long lastVideoPtsUs(){return lastVideoUs;}
    public void noteMutedPcmBytes(int count){if(running&&count>0)mutedPcmBytes+=count;}
    public long mutedPcmBytes(){return mutedPcmBytes;}
    public long videoFrames(){return videoFrames;} public long audioFrames(){return audioFrames;} public long nonZeroSamples(){return nonZeroSamples;}
    public String startupCounts(){return "rawVideo="+rawVideoOutputs+" rawAudio="+rawAudioOutputs+" postPcmVideo="+postPcmVideoOutputs+" postPcmNonKey="+postPcmNonKeyOutputs+" video="+videoFrames+" audio="+audioFrames+" nonzero="+nonZeroSamples+" inputFrames="+submittedFrames+" firstPts="+lastVideoUs;}
    public String videoCodec(){return videoCodec;} public String audioCodec(){return audioCodec;}
    public boolean running(){return running;} public boolean hasAv(){return videoFrames>0&&audioFrames>0&&!failed.get();}
    /** Called only from the normal deck. Never retains Media3 buffer or blocks the playback thread. */
    public void offerPcm(ByteBuffer input,int rate,int channels,int encoding){
        if(!running||failed.get()||!input.hasRemaining())return;
        int stride=PcmResampler.bytesPerSample(encoding)*channels;
        if((channels!=1&&channels!=2)||rate<8000||rate>96000||stride<=0||input.remaining()%stride!=0||input.remaining()>262144){fail("unsupported_pcm_format");return;}
        if(firstPcmNs==0)firstPcmNs=System.nanoTime();
        byte[] copy=new byte[input.remaining()];input.duplicate().get(copy);
        if(!pcm.offer(new Pcm(copy,rate,channels,encoding)))fail("pcm_backpressure");
    }
    public void fail(String reason){if(failed.compareAndSet(false,true)){running=false;fatal.accept(reason);}}
    private void run(){
        lastPcmWall=SystemClock.elapsedRealtime();
        try{while(running){
            boolean work=feedAudio();work|=drain(video,true);work|=drain(audio,false);
            if(firstPcmNs!=0&&!requestedSync){requestedSync=true;Bundle sync=new Bundle();sync.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME,0);video.setParameters(sync);}
            if(!work)Thread.sleep(3);
        }}catch(InterruptedException e){Thread.currentThread().interrupt();}catch(Exception e){fail("encode_"+e.getClass().getSimpleName());}
        finally{pcm.clear();releaseCodecs();}
    }
    private boolean feedAudio(){
        if(currentAudio==null||!currentAudio.hasRemaining()){
            Pcm p=pcm.poll();if(p==null)return false;
            if(resampler==null)resampler=new PcmResampler(p.rate,p.channels,p.encoding);
            if(!resampler.matches(p.rate,p.channels,p.encoding)){fail("pcm_format_changed");return false;}
            currentAudio=ByteBuffer.wrap(resampler.convert(p.bytes)).order(ByteOrder.LITTLE_ENDIAN);
            nonZeroSamples=resampler.nonZeroSamples();
        }
        if(!currentAudio.hasRemaining())return true;
        int i=audio.dequeueInputBuffer(0);if(i<0)return false;
        ByteBuffer target=audio.getInputBuffer(i);target.clear();int count=Math.min(currentAudio.remaining(),target.remaining())&~3;
        if(count==0)throw new IllegalStateException("AAC input capacity");
        ByteBuffer slice=currentAudio.duplicate();slice.limit(slice.position()+count);target.put(slice);currentAudio.position(currentAudio.position()+count);
        long pts=submittedFrames*1_000_000L/AUDIO_RATE;audio.queueInputBuffer(i,0,count,pts,0);submittedFrames+=count/4;lastPcmWall=SystemClock.elapsedRealtime();return true;
    }
    private static byte[] bytes(ByteBuffer b){ByteBuffer copy=b.duplicate();byte[] result=new byte[copy.remaining()];copy.get(result);return result;}
    private static byte[] join(byte[] x,byte[] y){byte[] b=new byte[x.length+y.length];System.arraycopy(x,0,b,0,x.length);System.arraycopy(y,0,b,x.length,y.length);return b;}
    private boolean drain(MediaCodec codec,boolean picture){
        MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();boolean work=false;
        for(int attempt=0;attempt<12&&running;attempt++){
            int i=codec.dequeueOutputBuffer(info,0);if(i==MediaCodec.INFO_TRY_AGAIN_LATER)break;work=true;
            if(i==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){if(picture){MediaFormat f=codec.getOutputFormat();ByteArrayOutputStream b=new ByteArrayOutputStream();for(int n=0;n<2;n++){ByteBuffer csd=f.getByteBuffer("csd-"+n);if(csd!=null){byte[] value=CastTsMuxer.annexB(bytes(csd));b.write(value,0,value.length);}}spsPps=b.toByteArray();}continue;}
            if(i<0)continue;
            try{
                if(info.size<=0)continue;ByteBuffer buffer=codec.getOutputBuffer(i);if(buffer==null)continue;buffer.position(info.offset);buffer.limit(info.offset+info.size);byte[] data=bytes(buffer);
                if((info.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)!=0){if(picture&&spsPps.length==0)spsPps=CastTsMuxer.annexB(data);continue;}
                if(picture)rawVideoOutputs++;else rawAudioOutputs++;
                if(firstPcmNs==0)continue;
                if(picture){
                    postPcmVideoOutputs++;
                    boolean key=(info.flags&MediaCodec.BUFFER_FLAG_KEY_FRAME)!=0;
                    if(!videoStarted&&!key){
                        postPcmNonKeyOutputs++;
                        // A sync-frame request issued while the Surface is idle can precede
                        // its next actual input. Reassert it once upon real non-key output.
                        // Never create duplicate/synthetic input or extend the readiness gate.
                        if(requestedSync&&!secondSyncRequested){
                            secondSyncRequested=true;
                            Bundle sync=new Bundle();sync.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME,0);
                            video.setParameters(sync);
                        }
                        continue;
                    }
                    if(firstVideoRaw<0){firstVideoRaw=info.presentationTimeUs;
                        long rawNs=info.presentationTimeUs*1000L,now=System.nanoTime();
                        // EGL/VirtualDisplay uses monotonic timestamp; fallback only for codec-relative timeline.
                        videoOffsetUs=Math.max(0,Math.abs(now-rawNs)<5_000_000_000L?(rawNs-firstPcmNs)/1000:(now-firstPcmNs)/1000);
                    }
                    long pts=Math.max(0,info.presentationTimeUs-firstVideoRaw+videoOffsetUs);
                    if(videoFrames>0&&pts<=lastVideoUs)continue;
                    if(key&&spsPps.length==0){fail("avc_missing_parameter_sets");return true;}
                    videoStarted=true;byte[] es=CastTsMuxer.annexB(data);if(key)es=join(spsPps,es);
                    packets.accept(mux.video(es,pts,key));lastVideoUs=pts;videoFrames++;
                }else if(videoStarted){
                    long pts=Math.max(0,info.presentationTimeUs);if(audioFrames>0&&pts<=lastAudioUs)continue;
                    packets.accept(mux.audio(data,pts));lastAudioUs=pts;audioFrames++;
                }
            }finally{codec.releaseOutputBuffer(i,false);}
        }
        return work;
    }
    private synchronized void releaseCodecs(){
        if(surface!=null){surface.release();surface=null;}
        MediaCodec[] codecs={video,audio};video=null;audio=null;for(MediaCodec c:codecs)if(c!=null){try{c.stop();}catch(RuntimeException ignored){}try{c.release();}catch(RuntimeException ignored){}}
    }
    @Override public void close(){running=false;Thread w=worker;if(w!=null&&w!=Thread.currentThread()){w.interrupt();try{w.join(1200);}catch(InterruptedException e){Thread.currentThread().interrupt();}}else if(w==null)releaseCodecs();pcm.clear();}
    /** Streaming fractional conversion. Linear interpolation retains sample continuity across decoder buffers. */
    static final class PcmResampler{
        private final int rate,channels,encoding,stride;private long inputFrames,outputFrames,nonZero;private float prevL,prevR;
        PcmResampler(int rate,int channels,int encoding){this.rate=rate;this.channels=channels;this.encoding=encoding;this.stride=bytesPerSample(encoding)*channels;}
        boolean matches(int r,int c,int e){return rate==r&&channels==c&&encoding==e;}
        long nonZeroSamples(){return nonZero;}
        static int bytesPerSample(int e){return switch(e){case C.ENCODING_PCM_16BIT->2;case C.ENCODING_PCM_24BIT->3;case C.ENCODING_PCM_32BIT, C.ENCODING_PCM_FLOAT->4;case C.ENCODING_PCM_8BIT->1;default->0;};}
        private float get(ByteBuffer b){return switch(encoding){case C.ENCODING_PCM_16BIT->b.getShort()/32768f;case C.ENCODING_PCM_24BIT->{int x=(b.get()&255)|(b.get()&255)<<8|b.get()<<16;yield x/8388608f;}case C.ENCODING_PCM_32BIT->b.getInt()/2147483648f;case C.ENCODING_PCM_FLOAT->{float v=b.getFloat();yield Float.isFinite(v)?v:0;}case C.ENCODING_PCM_8BIT->((b.get()&255)-128)/128f;default->0;};}
        private void put(ByteArrayOutputStream b,float f){int s=Math.max(-32768,Math.min(32767,Math.round(f*32768)));if(s!=0)nonZero++;b.write(s);b.write(s>>>8);}
        byte[] convert(byte[] data){
            ByteArrayOutputStream out=new ByteArrayOutputStream((int)Math.min(2_000_000L,4L*(data.length/stride+2)*AUDIO_RATE/rate));ByteBuffer b=ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN);
            while(b.remaining()>=stride){float l=get(b),r=channels==2?get(b):l;long index=inputFrames++;
                while(outputFrames*rate<=index*(long)AUDIO_RATE){double at=(outputFrames*(double)rate/AUDIO_RATE)-(index-1);float t=(float)Math.max(0,Math.min(1,at));if(index==0)t=1;put(out,prevL+(l-prevL)*t);put(out,prevR+(r-prevR)*t);outputFrames++;}prevL=l;prevR=r;
            }return out.toByteArray();
        }
    }
}