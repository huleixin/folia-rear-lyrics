package io.github.huleixin.tingyu.playback;

import androidx.media3.common.C;
import androidx.media3.common.audio.BaseAudioProcessor;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import org.json.JSONArray;
import org.json.JSONObject;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/PcmEqualizerProcessor.java
/**
 * Ten RBJ filters, Tingyu post-EQ effects, and per-track ReplayGain on decoded PCM,
 * supporting 16-bit, 24-bit (LE/BE), 32-bit (LE/BE), and 32-bit float PCM without truncation,
 * plus zero-copy Bit-Perfect bypass when raw passthrough is active.
 */
public final class PcmEqualizerProcessor extends BaseAudioProcessor {
    private static final double[] HZ={31,62,125,250,500,1000,2000,4000,8000,16000};
    private static final double[] BAND_WEIGHTS={0.04,0.06,0.10,0.14,0.16,0.18,0.14,0.10,0.05,0.03};
    private static final double LIMITER_THRESHOLD=0.90;
    private volatile Settings requested=new Settings(false,false,new double[10],1,1);
    private volatile boolean bitPerfectBypass=false;
    private volatile PcmEqualizerProcessor configMirror;
    private Settings applied;
    private Filter[][] filters=new Filter[0][];
    private double gain=1,preampGain=1,limiterGain=1;
    private final PcmEffects effects=new PcmEffects();
    private double[] frame=new double[0];
    private volatile boolean supportedFormat=true;
    private volatile int lastSampleRate=0,lastChannelCount=0,lastEncoding=C.ENCODING_PCM_16BIT;

    static final class Settings {
        final boolean enabled,bypassed;final double[] gains;final double replay,preamp;JSONObject effects;
        Settings(boolean enabled,boolean bypassed,double[] gains,double replay,double preamp){
            this.enabled=enabled;this.bypassed=bypassed;this.gains=gains.clone();this.replay=replay;this.preamp=preamp;
        }
    }

    public void setBitPerfectBypass(boolean bypass){
        if(this.bitPerfectBypass!=bypass){
            this.bitPerfectBypass=bypass;
            if(bypass){
                gain=1.0;
                preampGain=1.0;
                limiterGain=1.0;
            }
        }
    }

    public void setConfigMirror(PcmEqualizerProcessor mirror){
        this.configMirror=mirror;
        if(mirror!=null){
            Settings s=requested;
            Settings copy=new Settings(s.enabled,s.bypassed,s.gains,s.replay,s.preamp);
            copy.effects=s.effects;
            mirror.requested=copy;
        }
    }

    public boolean isBitPerfectBypass(){
        return bitPerfectBypass;
    }

    public void configure(JSONObject value,double replay){
        JSONArray bands=value==null?null:value.optJSONArray("gains");double[] gains=new double[10];
        for(int i=0;i<10;i++)gains[i]=clamp(bands==null?0:bands.optDouble(i,0),-12,12);
        double safeReplay=(!Double.isFinite(replay)||replay<=0)?1.0:clamp(replay,0.05,16);
        boolean bypassed=value!=null&&value.optBoolean("bypass",false);
        boolean enabled=value!=null&&value.optBoolean("enabled")&&!bypassed;
        double headroomDb=value==null?0:clamp(value.optDouble("headroomDb",0),-18,0);
        JSONObject fx=enabled&&value!=null?value.optJSONObject("effects"):null;
        double preamp=1.0;
        if(enabled){
            double eqShiftDb=0;
            for(int i=0;i<10;i++)eqShiftDb+=gains[i]*BAND_WEIGHTS[i];
            double hp=fx==null?20:clamp(fx.optDouble("highpass",20),20,2000);
            double lp=fx==null?20000:clamp(fx.optDouble("lowpass",20000),500,20000);
            double hpLoss=hp>20?Math.min(3.5,Math.max(0.0,(Math.log(hp/20.0)/Math.log(2.0))*0.45)):0.0;
            double lpLoss=lp<20000?Math.min(2.5,Math.max(0.0,(Math.log(20000.0/lp)/Math.log(2.0))*0.45)):0.0;
            double compDb=clamp(-headroomDb*0.80-eqShiftDb*0.70+(hpLoss+lpLoss)*0.75,0.0,6.0);
            double totalDb=headroomDb+compDb;
            preamp=Math.abs(totalDb)<1e-4?1.0:Math.pow(10,totalDb/20.0);
        }
        Settings next=new Settings(enabled,bypassed,gains,safeReplay,preamp);
        next.effects=fx;requested=next;
        PcmEqualizerProcessor mirror=this.configMirror;
        if(mirror!=null){
            Settings mirrorSettings=new Settings(enabled,bypassed,gains,safeReplay,preamp);
            mirrorSettings.effects=fx;
            mirror.requested=mirrorSettings;
        }
    }

    public boolean hasUserDspConfigured(){
        Settings s=requested;
        if(s.bypassed||!s.enabled)return false;
        if(Math.abs(s.preamp-1)>1e-6||PcmEffects.needed(s.effects))return true;
        for(double db:s.gains)if(db!=0)return true;
        return false;
    }

    public boolean needed(){
        if(bitPerfectBypass)return false;
        Settings s=requested;
        if(s.replay!=1)return true;
        if(s.bypassed||!s.enabled)return false;
        if(Math.abs(s.preamp-1)>1e-6||PcmEffects.needed(s.effects))return true;
        for(double db:s.gains)if(db!=0)return true;
        return false;
    }

    public JSONObject statusSnapshot(){
        Settings s=requested;
        JSONObject out=new JSONObject();
        try{
            boolean replayActive=!bitPerfectBypass&&Math.abs(s.replay-1.0)>1e-6;
            boolean eqBypassed=bitPerfectBypass||s.bypassed||!s.enabled;
            boolean effectiveBypass=!supportedFormat||bitPerfectBypass||(eqBypassed&&!replayActive);
            out.put("supported",supportedFormat);
            out.put("active",supportedFormat&&needed());
            out.put("replayGainActive",supportedFormat&&replayActive);
            out.put("eqBypassed",eqBypassed);
            out.put("bitPerfectBypass",bitPerfectBypass);
            out.put("userDspConfigured",hasUserDspConfigured());
            out.put("replayGain",bitPerfectBypass?1.0:s.replay);
            out.put("bypassed",effectiveBypass);
            out.put("bypassReason",
                !supportedFormat?"unsupported_format":
                bitPerfectBypass?"bit_perfect":
                !effectiveBypass?"none":
                s.bypassed?"user_bypass":"disabled");
            out.put("sampleRate",lastSampleRate);
            out.put("channels",lastChannelCount);
            out.put("encoding",lastEncoding);
            out.put("bitDepth",bitDepthOf(lastEncoding));
        }catch(Exception ignored){}
        return out;
    }

    public static int bitDepthOf(int encoding){
        return switch(encoding){
            case C.ENCODING_PCM_8BIT -> 8;
            case C.ENCODING_PCM_16BIT, C.ENCODING_PCM_16BIT_BIG_ENDIAN -> 16;
            case C.ENCODING_PCM_24BIT, C.ENCODING_PCM_24BIT_BIG_ENDIAN -> 24;
            case C.ENCODING_PCM_32BIT, C.ENCODING_PCM_32BIT_BIG_ENDIAN, C.ENCODING_PCM_FLOAT -> 32;
            default -> 16;
        };
    }

    public static boolean isSupportedPcmEncoding(int encoding){
        return encoding==C.ENCODING_PCM_16BIT
            || encoding==C.ENCODING_PCM_24BIT
            || encoding==C.ENCODING_PCM_24BIT_BIG_ENDIAN
            || encoding==C.ENCODING_PCM_32BIT
            || encoding==C.ENCODING_PCM_32BIT_BIG_ENDIAN
            || encoding==C.ENCODING_PCM_FLOAT;
    }

    public static int bytesPerSample(int encoding){
        return switch(encoding){
            case C.ENCODING_PCM_16BIT, C.ENCODING_PCM_16BIT_BIG_ENDIAN -> 2;
            case C.ENCODING_PCM_24BIT, C.ENCODING_PCM_24BIT_BIG_ENDIAN -> 3;
            case C.ENCODING_PCM_32BIT, C.ENCODING_PCM_32BIT_BIG_ENDIAN, C.ENCODING_PCM_FLOAT -> 4;
            default -> 2;
        };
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
        supportedFormat=isSupportedPcmEncoding(format.encoding)&&format.sampleRate>0&&format.channelCount>0;
        return supportedFormat?format:AudioFormat.NOT_SET;
    }

    @Override protected void onFlush(){
        applied=null;
        filters=new Filter[0][];
        Settings s=requested;
        gain=bitPerfectBypass?1.0:s.replay;
        preampGain=bitPerfectBypass?1.0:s.preamp;
        limiterGain=1.0;
        effects.reset();
    }

    @Override public void queueInput(ByteBuffer input){
        if(!input.hasRemaining())return;
        Settings settings=requested;
        int channels=inputAudioFormat.channelCount;
        int encoding=inputAudioFormat.encoding;
        int sampleBytes=bytesPerSample(encoding);
        if(settings!=applied){
            boolean firstAfterFlush=(applied==null);
            if(filters.length!=channels){
                filters=new Filter[channels][10];
                for(int c=0;c<channels;c++)for(int b=0;b<10;b++)filters[c][b]=new Filter();
            }
            for(Filter[] channel:filters)for(int b=0;b<10;b++)channel[b].coefficients(inputAudioFormat.sampleRate,HZ[b],settings.enabled?settings.gains[b]:0,b);
            applied=settings;
            frame=new double[channels];
            effects.configure(settings.effects,settings.enabled,inputAudioFormat.sampleRate,channels);
            if(firstAfterFlush&&!bitPerfectBypass){
                gain=settings.replay;
                preampGain=settings.preamp;
                limiterGain=1.0;
            }
        }
        ByteBuffer output=replaceOutputBuffer(input.remaining()).order(ByteOrder.LITTLE_ENDIAN);
        input.order(ByteOrder.LITTLE_ENDIAN);
        // Bit-Perfect raw passthrough or neutral settings: copy every byte untouched!
        if(bitPerfectBypass||((settings.bypassed||!settings.enabled)&&Math.abs(settings.replay-1)<1e-6&&Math.abs(gain-1)<1e-6)){
            output.put(input);
            output.flip();
            return;
        }
        // A short slew keeps live ReplayGain and preamp changes from discontinuously stepping the waveform.
        double slew=Math.min(1,1.0/(inputAudioFormat.sampleRate*.015));
        double limAttack=Math.exp(-1.0/(inputAudioFormat.sampleRate*0.0005));
        double limRelease=Math.exp(-1.0/(inputAudioFormat.sampleRate*0.080));
        int frameBytes=channels*sampleBytes;
        while(input.remaining()>=frameBytes){
            gain+=(settings.replay-gain)*slew;
            preampGain+=(settings.preamp-preampGain)*slew;
            for(int c=0;c<channels;c++){
                double sample=readNormalizedSample(input,encoding);
                for(int b=0;b<10;b++)sample=filters[c][b].apply(sample);
                frame[c]=sample*gain*preampGain;
            }
            effects.apply(frame);
            double framePeak=0;
            for(int c=0;c<channels;c++)framePeak=Math.max(framePeak,Math.abs(frame[c]));
            double targetLim=framePeak>LIMITER_THRESHOLD?LIMITER_THRESHOLD/framePeak:1.0;
            double limCoeff=targetLim<limiterGain?limAttack:limRelease;
            limiterGain=limCoeff*limiterGain+(1.0-limCoeff)*targetLim;
            for(int c=0;c<channels;c++){
                writeNormalizedSample(output,encoding,softClip(frame[c]*limiterGain));
            }
        }
        while(input.hasRemaining())output.put(input.get());
        output.flip();
    }

    static double readNormalizedSample(ByteBuffer buf,int encoding){
        return switch(encoding){
            case C.ENCODING_PCM_16BIT -> buf.getShort()/32768.0;
            case C.ENCODING_PCM_24BIT -> {
                int b0=buf.get()&0xFF;
                int b1=buf.get()&0xFF;
                int b2=buf.get(); // sign-extended MSB
                int s=(b2<<16)|(b1<<8)|b0;
                yield s/8388608.0;
            }
            case C.ENCODING_PCM_24BIT_BIG_ENDIAN -> {
                int b2=buf.get(); // sign-extended MSB
                int b1=buf.get()&0xFF;
                int b0=buf.get()&0xFF;
                int s=(b2<<16)|(b1<<8)|b0;
                yield s/8388608.0;
            }
            case C.ENCODING_PCM_32BIT -> buf.getInt()/2147483648.0;
            case C.ENCODING_PCM_32BIT_BIG_ENDIAN -> Integer.reverseBytes(buf.getInt())/2147483648.0;
            case C.ENCODING_PCM_FLOAT -> {
                float f=buf.getFloat();
                yield Float.isFinite(f)?(double)f:0.0;
            }
            default -> buf.getShort()/32768.0;
        };
    }

    static void writeNormalizedSample(ByteBuffer out,int encoding,double normalized){
        switch(encoding){
            case C.ENCODING_PCM_16BIT -> {
                short s=(short)Math.round(clamp(normalized,-1.0,32767.0/32768.0)*32768.0);
                out.putShort(s);
            }
            case C.ENCODING_PCM_24BIT -> {
                int s=(int)Math.round(clamp(normalized,-1.0,8388607.0/8388608.0)*8388608.0);
                out.put((byte)(s&0xFF));
                out.put((byte)((s>>>8)&0xFF));
                out.put((byte)((s>>>16)&0xFF));
            }
            case C.ENCODING_PCM_24BIT_BIG_ENDIAN -> {
                int s=(int)Math.round(clamp(normalized,-1.0,8388607.0/8388608.0)*8388608.0);
                out.put((byte)((s>>>16)&0xFF));
                out.put((byte)((s>>>8)&0xFF));
                out.put((byte)(s&0xFF));
            }
            case C.ENCODING_PCM_32BIT -> {
                long s=Math.round(clamp(normalized,-1.0,2147483647.0/2147483648.0)*2147483648.0);
                out.putInt((int)Math.max(Integer.MIN_VALUE,Math.min(Integer.MAX_VALUE,s)));
            }
            case C.ENCODING_PCM_32BIT_BIG_ENDIAN -> {
                long s=Math.round(clamp(normalized,-1.0,2147483647.0/2147483648.0)*2147483648.0);
                int clamped=(int)Math.max(Integer.MIN_VALUE,Math.min(Integer.MAX_VALUE,s));
                out.putInt(Integer.reverseBytes(clamped));
            }
            case C.ENCODING_PCM_FLOAT -> {
                out.putFloat((float)clamp(normalized,-1.0,1.0));
            }
            default -> {
                short s=(short)Math.round(clamp(normalized,-1.0,32767.0/32768.0)*32768.0);
                out.putShort(s);
            }
        }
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
