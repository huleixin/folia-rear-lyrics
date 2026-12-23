package io.github.huleixin.tingyu.cast;

import java.io.ByteArrayOutputStream;
import java.util.Arrays;

/** Single-program MPEG-TS with AVC Annex B and ADTS AAC. PTS and PCR use 90 kHz clock. */
public final class CastTsMuxer {
    private static final int VIDEO=0x100, AUDIO=0x101, PMT=0x1000;
    private final int[] continuity=new int[8192];
    private static int crc(byte[] b) {
        int v=0xffffffff;
        for(byte x:b){v^=(x&255)<<24;for(int j=0;j<8;j++)v=(v<<1)^((v&0x80000000)!=0?0x04c11db7:0);}
        return v;
    }
    private byte[] section(byte[] payload) {
        int v=crc(payload); ByteArrayOutputStream b=new ByteArrayOutputStream(); b.write(0);
        b.write(payload,0,payload.length);for(int shift=24;shift>=0;shift-=8)b.write(v>>>shift);return b.toByteArray();
    }
    private byte[] pat(){return section(new byte[]{0, (byte)0xb0, 13,0,1,(byte)0xc1,0,0,0,1,(byte)(0xe0|PMT>>>8),(byte)PMT});}
    private byte[] pmt(){return section(new byte[]{2,(byte)0xb0,23,0,1,(byte)0xc1,0,0,(byte)(0xe0|VIDEO>>>8),(byte)VIDEO,(byte)0xf0,0,
        0x1b,(byte)(0xe0|VIDEO>>>8),(byte)VIDEO,(byte)0xf0,0,0x0f,(byte)(0xe0|AUDIO>>>8),(byte)AUDIO,(byte)0xf0,0});}
    private void packetize(ByteArrayOutputStream out,int pid,byte[] payload,boolean pcr,boolean random,long ticks){
        int at=0;boolean first=true;
        while(at<payload.length){
            byte[] p=new byte[188];Arrays.fill(p,(byte)0xff);p[0]=0x47;p[1]=(byte)((pid>>>8)&31);if(first)p[1]|=0x40;p[2]=(byte)pid;
            int min=first&&pcr?8:first&&random?2:0;
            int count=Math.min(184-min,payload.length-at);int adapt=184-count;int off=4;
            p[3]=(byte)((adapt==0?0x10:0x30)|(continuity[pid]++&15));
            if(adapt>0){p[off++]=(byte)(adapt-1);if(adapt>1){p[off++]=(byte)((first&&pcr?0x10:0)|(first&&random?0x40:0));if(first&&pcr){
                long clock=ticks&0x1ffffffffL; p[off++]=(byte)(clock>>>25);p[off++]=(byte)(clock>>>17);p[off++]=(byte)(clock>>>9);p[off++]=(byte)(clock>>>1);p[off++]=(byte)((clock&1)<<7|0x7e);p[off++]=0;
            }}off=4+adapt;}
            System.arraycopy(payload,at,p,off,count);out.write(p,0,p.length);at+=count;first=false;
        }
    }
    private static long ticks(long us){return Math.max(0,us)*90/1000;}
    private static byte[] pes(byte[] es, int streamId, long pts){
        int len=es.length+8;if(streamId==0xe0||len>65535)len=0;
        ByteArrayOutputStream b=new ByteArrayOutputStream(es.length+14);b.write(0);b.write(0);b.write(1);b.write(streamId);b.write(len>>>8);b.write(len);b.write(0x80);b.write(0x80);b.write(5);
        long p=pts&0x1ffffffffL;b.write((int)(0x21|((p>>>29)&0x0e)));b.write((int)(p>>>22));b.write((int)(1|((p>>>14)&0xfe)));b.write((int)(p>>>7));b.write((int)(1|((p<<1)&0xfe)));b.write(es,0,es.length);return b.toByteArray();
    }
    public byte[] video(byte[] annexB,long ptsUs,boolean key){
        ByteArrayOutputStream b=new ByteArrayOutputStream(annexB.length+564);
        if(key){packetize(b,0,pat(),false,false,0);packetize(b,PMT,pmt(),false,false,0);}
        long pt=ticks(ptsUs)+9000;packetize(b,VIDEO,pes(annexB,0xe0,pt),true,key,pt-4500);return b.toByteArray();
    }
    public byte[] audio(byte[] raw,long ptsUs){
        int n=raw.length+7;if(n>8191)throw new IllegalArgumentException("AAC ADTS block too large");
        // MPEG-4 AAC-LC (profile 1), 48000 Hz (index 3), channel config 2.
        byte[] adts=new byte[n];adts[0]=(byte)0xff;adts[1]=(byte)0xf1;adts[2]=0x4c;adts[3]=(byte)(0x80|n>>>11);adts[4]=(byte)(n>>>3);adts[5]=(byte)((n&7)<<5|0x1f);adts[6]=(byte)0xfc;
        System.arraycopy(raw,0,adts,7,raw.length);ByteArrayOutputStream b=new ByteArrayOutputStream(n+188);packetize(b,AUDIO,pes(adts,0xc0,ticks(ptsUs)+9000),false,false,0);return b.toByteArray();
    }
    /** Android AVC may return length-prefixed NALs or Annex B. Normalize to Annex B. */
    static byte[] annexB(byte[] raw){
        if(raw.length>=4&&raw[0]==0&&raw[1]==0&&(raw[2]==1||raw[2]==0&&raw[3]==1))return raw;
        ByteArrayOutputStream b=new ByteArrayOutputStream(raw.length+16);int i=0;
        while(i+4<=raw.length){int n=(raw[i]&255)<<24|(raw[i+1]&255)<<16|(raw[i+2]&255)<<8|raw[i+3]&255;i+=4;if(n<=0||n>raw.length-i){i=-1;break;}b.write(0);b.write(0);b.write(0);b.write(1);b.write(raw,i,n);i+=n;}
        if(i==raw.length)return b.toByteArray();
        // Some encoders expose a single raw NAL in codec-specific format.
        byte[] one=new byte[raw.length+4];one[3]=1;System.arraycopy(raw,0,one,4,raw.length);return one;
    }
}