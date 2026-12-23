package io.github.huleixin.tingyu.cast;

import androidx.media3.common.C;
import org.junit.Test;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;
import static org.junit.Assert.*;

public class CastAvMediaTest {
    private static int pid(byte[] b,int packet){int i=packet*188;return ((b[i+1]&31)<<8)|(b[i+2]&255);}
    private static int payload(byte[] b,int packet){int i=packet*188;return i+4+(((b[i+3]&0x20)!=0)?1+(b[i+4]&255):0);}
    private static long pts(byte[] b,int p){return ((long)(b[p]&14)<<29)|((long)(b[p+1]&255)<<22)|((long)(b[p+2]&254)<<14)|((long)(b[p+3]&255)<<7)|((b[p+4]&254)>>>1);}
    private static int crc(byte[] bytes,int start,int len){int v=0xffffffff;for(int i=start;i<start+len;i++){v^=(bytes[i]&255)<<24;for(int j=0;j<8;j++)v=(v<<1)^((v&0x80000000)!=0?0x04c11db7:0);}return v;}
    @Test public void idrContainsValidProgramTablesPcrAndPts(){
        CastTsMuxer m=new CastTsMuxer();byte[] v=m.video(new byte[400],1234000,true);
        assertEquals(0,v.length%188);for(int i=0;i<v.length;i+=188)assertEquals(0x47,v[i]);
        assertEquals(0,pid(v,0));assertEquals(0x1000,pid(v,1));assertEquals(0x100,pid(v,2));
        for(int i=0;i<2;i++){int p=payload(v,i)+1;int n=((v[p+1]&15)<<8)|(v[p+2]&255);assertEquals(0,crc(v,p,n+3));}
        assertEquals(0x50,v[2*188+5]&0x50); // PCR and random_access_indicator
        int p=payload(v,2);assertArrayEquals(new byte[]{0,0,1,(byte)0xe0},Arrays.copyOfRange(v,p,p+4));assertEquals(120060L,pts(v,p+9));
        for(int i=3;i<v.length/188;i++)assertEquals(0x100,pid(v,i));
        byte[] next=m.video(new byte[100],1250000,false);assertEquals(0x100,pid(next,0));
        assertEquals((v[(v.length/188-1)*188+3]+1)&15,next[3]&15);
    }
    @Test public void audioAdtsIncludesFrameSizeAndTimestamp(){
        CastTsMuxer m=new CastTsMuxer();byte[] a=m.audio(new byte[268],100000);
        assertEquals(0x101,pid(a,0));int p=payload(a,0);assertArrayEquals(new byte[]{0,0,1,(byte)0xc0},Arrays.copyOfRange(a,p,p+4));assertEquals(18000L,pts(a,p+9));p+=14;
        assertEquals(0xff,a[p]&255);assertEquals(0xf1,a[p+1]&255);assertEquals(0x4c,a[p+2]&255);assertEquals(275,((a[p+3]&3)<<11)|((a[p+4]&255)<<3)|((a[p+5]&255)>>>5));
    }
    @Test public void avcNalLengthPrefixConvertsWithoutPayloadLoss(){
        assertArrayEquals(new byte[]{0,0,0,1,0x67,0,0,0,1,0x68},CastTsMuxer.annexB(new byte[]{0,0,0,1,0x67,0,0,0,1,0x68}));
        assertArrayEquals(new byte[]{0,0,0,1,0x67,1,0,0,0,1,0x68,2},CastTsMuxer.annexB(new byte[]{0,0,0,2,0x67,1,0,0,0,2,0x68,2}));
    }
    @Test public void resample44100MonoPreservesContinuityAndStereo(){
        ByteBuffer input=ByteBuffer.allocate(88200).order(ByteOrder.LITTLE_ENDIAN);for(int i=0;i<44100;i++)input.putShort((short)(Math.sin(i*Math.PI/50)*12000));
        byte[] b=input.array();CastAvEncoder.PcmResampler split=new CastAvEncoder.PcmResampler(44100,1,C.ENCODING_PCM_16BIT),whole=new CastAvEncoder.PcmResampler(44100,1,C.ENCODING_PCM_16BIT);
        byte[] a=split.convert(Arrays.copyOfRange(b,0,23000)),c=split.convert(Arrays.copyOfRange(b,23000,b.length));byte[] j=new byte[a.length+c.length];System.arraycopy(a,0,j,0,a.length);System.arraycopy(c,0,j,a.length,c.length);
        assertArrayEquals(whole.convert(b),j);assertTrue(Math.abs(j.length/4-48000)<=2);assertTrue(split.nonZeroSamples()>90000);
        ByteBuffer data=ByteBuffer.wrap(j).order(ByteOrder.LITTLE_ENDIAN);while(data.remaining()>=4)assertEquals(data.getShort(),data.getShort());
    }
}