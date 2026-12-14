package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.util.Log;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Format;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.Tracks;
import androidx.media3.common.C;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import io.github.huleixin.tingyu.LocalAudioServer;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

/** Real native local playback: private import -> loopback Range -> Media3 -> decoded PCM spectrum. */
@RunWith(AndroidJUnit4.class)
public final class NativeLocalCodecDeviceTest {
    private static final String[] COMMON = {
        "aac-lc-44k1-stereo.m4a","aac-lc-48k-mono.m4a","he-aac-44k1-stereo.m4a","aac-adts-44k1.aac",
        "mp3-44k1.mp3","flac-44k1.flac","wav-48k.wav","vorbis-44k1.ogg","opus-48k.opus"
    };
    private static final String[] ALAC = {
        "alac-16-44k1-stereo.m4a","alac-16-48k-mono.m4a","alac-24-48k-mono.m4a","alac-24-96k-stereo.m4a"
    };

    @Test public void commonContainerCodecsDeliverNonzeroDecodedPcm() throws Exception {
        for (String file : COMMON) assertPcm(file);
    }

    @Test public void alacContainerCodecsDeliverNonzeroDecodedPcm() throws Exception {
        for (String file : ALAC) assertPcm(file);
    }

    @Test public void alacPcmIsBitExactAndRetains24BitLowBytes() throws Exception {
        var ctx=InstrumentationRegistry.getInstrumentation().getContext();
        try(InputStream in=ctx.getAssets().open("local-codecs/alac-precision-golden.json")){
            org.json.JSONArray records=new org.json.JSONArray(new String(in.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8));
            for(int n=0;n<records.length();n++){
                org.json.JSONObject record=records.getJSONObject(n);
                String name=record.getString("name");
                try(java.io.DataInputStream packets=new java.io.DataInputStream(ctx.getAssets().open("local-codecs/"+name+".packets"))){
                    byte[] cookie=new byte[24];packets.readFully(cookie);
                    Format format=new Format.Builder().setSampleMimeType(androidx.media3.common.MimeTypes.AUDIO_ALAC)
                        .setInitializationData(java.util.Collections.singletonList(cookie)).build();
                    AlacDecoder.Config config=AlacDecoder.Config.from(format);
                    assertNotNull(config);
                    AlacDecoder decoder=new AlacDecoder(config);
                    try{
                        java.security.MessageDigest digest=java.security.MessageDigest.getInstance("SHA-256");
                        int count=packets.readInt();assertTrue(count>0&&count<1000);
                        int bytes=0;boolean lowByteNonzero=false;
                        for(int k=0;k<count;k++){
                            int size=packets.readInt();assertTrue(size>0&&size<4*1024*1024);
                            byte[] encoded=new byte[size];packets.readFully(encoded);
                            androidx.media3.decoder.DecoderInputBuffer input=decoder.dequeueInputBuffer();
                            assertNotNull(input);
                            input.ensureSpaceForWrite(size);input.data.put(encoded);input.timeUs=k*1000L;input.flip();
                            decoder.queueInputBuffer(input);
                            androidx.media3.decoder.SimpleDecoderOutputBuffer out=null;
                            for(int wait=0;wait<300&&out==null;wait++){out=decoder.dequeueOutputBuffer();if(out==null)Thread.sleep(2);}
                            assertNotNull(name+" missing PCM packet "+k,out);
                            try{
                                byte[] pcm=new byte[out.data.remaining()];out.data.get(pcm);
                                bytes+=pcm.length;digest.update(pcm);
                                if(config.bytesPerSample==3)for(int x=0;x<pcm.length;x+=3)if(pcm[x]!=0){lowByteNonzero=true;break;}
                            }finally{out.release();}
                        }
                        StringBuilder hex=new StringBuilder();for(byte b:digest.digest())hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
                        assertEquals(record.getInt("bytes"),bytes);
                        assertEquals(name+" exact lossless PCM",record.getString("sha256"),hex.toString());
                        if(config.bits==24)assertTrue(name+" lost 24-bit low samples",lowByteNonzero);
                        Log.i("TingyuCodecQA",name+" exact PCM "+bytes+" bytes sha256="+hex);
                    }finally{decoder.release();}
                }
            }
        }
    }
    @Test public void alacRemainsAudibleThroughExistingEqAndNormalization() throws Exception {
        assertPcm("alac-24-96k-stereo.m4a",true);
    }

    private static void assertPcm(String file) throws Exception { assertPcm(file,false); }

    private static void assertPcm(String file,boolean effects) throws Exception {
        var inst=InstrumentationRegistry.getInstrumentation();
        Context context=inst.getTargetContext();
        String ref="imported-codec-qa-"+file;
        File dir=new File(context.getFilesDir(),"imported-audio");dir.mkdirs();
        File target=new File(dir,ref);
        assertFalse("Fixture must never replace existing data",target.exists());
        try (InputStream in=inst.getContext().getAssets().open("local-codecs/"+file);
             FileOutputStream out=new FileOutputStream(target)) {
            byte[] buffer=new byte[32768]; int n;
            while((n=in.read(buffer))>=0)out.write(buffer,0,n);
        }
        final AtomicReference<NativeAudioDeck> deck=new AtomicReference<>();
        final AtomicReference<PlaybackException> error=new AtomicReference<>();
        AtomicInteger peak=new AtomicInteger();
        AtomicReference<String> format=new AtomicReference<>("");
        CountDownLatch observed=new CountDownLatch(1);
        try {
            String url=LocalAudioServer.shared(context).resolveLocalAudio(ref);
            inst.runOnMainSync(()->{
                NativeAudioDeck d=new NativeAudioDeck(context,false,false,bins->{
                    int max=0;
                    for(int level:bins)max=Math.max(max,level);
                    peak.accumulateAndGet(max,Math::max);
                    if(max>30)observed.countDown();
                });
                deck.set(d);
                d.pcm();
                d.spectrum.setEnabled(true);
                if(effects){
                    org.json.JSONArray bands=new org.json.JSONArray();
                    for(int i=0;i<10;i++)bands.put(i==4?2:0);
                    com.getcapacitor.JSObject eq=new com.getcapacitor.JSObject().put("enabled",true).put("gains",bands);
                    d.processing.configure(eq,0.8);
                }
                d.player.addListener(new Player.Listener(){
                    @Override public void onTracksChanged(Tracks tracks){
                        for (Tracks.Group group:tracks.getGroups()) if(group.getType()==C.TRACK_TYPE_AUDIO)
                            for(int n=0;n<group.length;n++)if(group.isTrackSelected(n))
                                format.set(group.getTrackFormat(n).toString());
                    }
                    @Override public void onPlayerError(PlaybackException failure){error.set(failure);observed.countDown();}
                    @Override public void onPlaybackStateChanged(int state){if(state==Player.STATE_ENDED)observed.countDown();}
                });
                d.player.setMediaItem(MediaItem.fromUri(url));
                d.player.prepare();d.player.play();
            });
            observed.await(12,TimeUnit.SECONDS);
            String result=file+" selected="+format.get()+" peak="+peak.get()+" decoderError="+
                (error.get()==null?"none":error.get().getErrorCodeName());
            Log.i("TingyuCodecQA",result);
            assertTrue(result,peak.get()>30 && error.get()==null);
        } finally {
            inst.runOnMainSync(()->{NativeAudioDeck d=deck.get();if(d!=null)d.close();});
            assertTrue("fixture cleanup",target.delete());
        }
    }
}
