package io.github.huleixin.tingyu.playback;

import androidx.media3.common.C;
import androidx.media3.common.audio.BaseAudioProcessor;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import org.json.JSONArray;
import org.json.JSONObject;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/PcmEqualizerProcessor.java
/** Ten RBJ filters and per-track ReplayGain on decoded PCM, including while the UI is asleep. */
final class PcmEqualizerProcessor extends BaseAudioProcessor {
    private static final double[] HZ={31,62,125,250,500,1000,2000,4000,8000,16000};
    private volatile Settings requested=new Settings(false,false,new double[10],1,1);
    private Settings applied;
    private Filter[][] filters=new Filter[0][];
    private double gain=1,headroomGain=1;
    private final PcmEffects effects=new PcmEffects();
    private double[] frame=new double[0];
    private volatile boolean supportedFormat=true;
    private volatile int lastSampleRate=0,lastChannelCount=0,lastEncoding=C.ENCODING_PCM_16BIT;
    static final class Settings {
        final boolean enabled,bypassed;final double[] gains;final double replay,headroom;JSONObject effects;
        Settings(boolean enabled,boolean bypassed,double[] gains,double replay,double headroom){
            this.enabled=enabled;this.bypassed=bypassed;this.gains=gains.clone();this.replay=replay;this.headroom=headroom;
        }
    }
    void configure(JSONObject value,double replay){
        JSONArray bands=value==null?null:value.optJSONArray("gains");double[] gains=new double[10];
        for(int i=0;i<10;i++)gains[i]=clamp(bands==null?0:bands.optDouble(i,0),-12,12);
        double safeReplay=(!Double.isFinite(replay)||replay<=0)?1.0:clamp(replay,0.05,16);
        boolean bypassed=value!=null&&value.optBoolean("bypass",false);
        boolean enabled=value!=null&&value.optBoolean("enabled")&&!bypassed;
        double headroomDb=value==null?0:clamp(value.optDouble("headroomDb",0),-18,0);
        double safeHeadroom=enabled&&headroomDb<0?Math.pow(10,headroomDb/20.0):1.0;
        Settings next=new Settings(enabled,bypassed,gains,safeReplay,safeHeadroom);
        next.effects=enabled&&value!=null?value.optJSONObject("effects"):null;requested=next;
    }
    boolean needed(){
        Settings s=requested;
        if(s.replay!=1)return true;
        if(s.bypassed||!s.enabled)return false;
        if(s.headroom!=1||PcmEffects.needed(s.effects))return true;
        for(double db:s.gains)if(db!=0)return true;
        return false;
    }
    JSONObject statusSnapshot(){
        Settings s=requested;
        JSONObject out=new JSONObject();
        try{
            out.put("supported",supportedFormat);
            out.put("active",supportedFormat&&needed());
            out.put("bypassed",s.bypassed||!s.enabled||!supportedFormat);
            out.put("bypassReason",!supportedFormat?"unsupported_format":s.bypassed?"bit_perfect_or_user_bypass":!s.enabled?"disabled":"none");
            out.put("sampleRate",lastSampleRate);
            out.put("channels",lastChannelCount);
            out.put("encoding",lastEncoding);
        }catch(Exception ignored){}
        return out;
    }
    private static double clamp(double v,double lo,double hi){return Double.isFinite(v)?Math.max(lo,Math.min(hi,v)):lo;}
    private static double softClip(double x){
        double a=Math.abs(x);
        if(a<=0.92)return x;
        double excess=(a-0.92)/0.08;
        double shaped=0.92+0.079*Math.tanh(excess);
        return x<0?-shaped:shaped;
    }
    @Override protected AudioFormat onConfigure(AudioFormat format){
        lastSampleRate=format.sampleRate;lastChannelCount=format.channelCount;lastEncoding=format.encoding;
        supportedFormat=format.encoding==C.ENCODING_PCM_16BIT&&format.sampleRate>0&&format.channelCount>0;
        return supportedFormat?format:AudioFormat.NOT_SET;
    }
    @Override protected void onFlush(){applied=null;filters=new Filter[0][];gain=requested.replay;headroomGain=requested.headroom;effects.reset();}
    @Override public void queueInput(ByteBuffer input){
        if(!input.hasRemaining())return;
        Settings settings=requested;int channels=inputAudioFormat.channelCount;
        if(settings!=applied){
            if(filters.length!=channels){filters=new Filter[channels][10];for(int c=0;c<channels;c++)for(int b=0;b<10;b++)filters[c][b]=new Filter();}
            for(Filter[] channel:filters)for(int b=0;b<10;b++)channel[b].coefficients(inputAudioFormat.sampleRate,HZ[b],settings.enabled?settings.gains[b]:0,b);
            applied=settings;
            frame=new double[channels];effects.configure(settings.effects,settings.enabled,inputAudioFormat.sampleRate,channels);
        }
        ByteBuffer output=replaceOutputBuffer(input.remaining()).order(ByteOrder.LITTLE_ENDIAN);
        input.order(ByteOrder.LITTLE_ENDIAN);
        if((settings.bypassed||!settings.enabled)&&Math.abs(settings.replay-1)<1e-6&&Math.abs(gain-1)<1e-6){
            output.put(input);output.flip();return;
        }
        // A short slew keeps live ReplayGain and headroom changes from discontinuously stepping the waveform.
        double slew=Math.min(1,1.0/(inputAudioFormat.sampleRate*.015));
        while(input.remaining()>=channels*2){
            gain+=(settings.replay-gain)*slew;
            headroomGain+=(settings.headroom-headroomGain)*slew;
            for(int c=0;c<channels;c++){
                double sample=input.getShort()/32768.0;
                for(int b=0;b<10;b++)sample=filters[c][b].apply(sample);
                frame[c]=sample*gain*headroomGain;
            }
            effects.apply(frame);
            for(int c=0;c<channels;c++)output.putShort((short)Math.round(clamp(softClip(frame[c]),-1,32767.0/32768)*32768));
        }
        while(input.hasRemaining())output.put(input.get());output.flip();
    }
    private static final class Filter {
        double b0=1,b1,b2,a1,a2,z1,z2;
        double apply(double x){double y=b0*x+z1;z1=b1*x-a1*y+z2;z2=b2*x-a2*y;return y;}
        void coefficients(double rate,double hz,double db,int band){
            if(db==0){b0=1;b1=b2=a1=a2=0;z1=z2=0;return;}
            double a=Math.pow(10,db/40),w=2*Math.PI*Math.min(hz,rate*.475)/rate,c=Math.cos(w),s=Math.sin(w),alpha=s/(2*1.4);
            double a0;
            if(band==0||band==9){
                double beta=2*Math.sqrt(a)*alpha;
                if(band==0){b0=a*((a+1)-(a-1)*c+beta);b1=2*a*((a-1)-(a+1)*c);b2=a*((a+1)-(a-1)*c-beta);a0=(a+1)+(a-1)*c+beta;a1=-2*((a-1)+(a+1)*c);a2=(a+1)+(a-1)*c-beta;}
                else{b0=a*((a+1)+(a-1)*c+beta);b1=-2*a*((a-1)+(a+1)*c);b2=a*((a+1)+(a-1)*c-beta);a0=(a+1)-(a-1)*c+beta;a1=2*((a-1)-(a+1)*c);a2=(a+1)-(a-1)*c-beta;}
            }else{b0=1+alpha*a;b1=-2*c;b2=1-alpha*a;a0=1+alpha/a;a1=-2*c;a2=1-alpha/a;}
            b0/=a0;b1/=a0;b2/=a0;a1/=a0;a2/=a0;
        }
    }
}
