package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.os.Looper;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.test.core.app.ApplicationProvider;
import com.getcapacitor.JSObject;
import io.github.huleixin.tingyu.resolver.ResolverRegistry;
import io.github.huleixin.tingyu.resolver.SourceResolution;
import io.github.huleixin.tingyu.resolver.SourceResolver;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;
import org.json.JSONArray;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.LooperMode;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

// android/app/src/test/java/io/github/huleixin/tingyu/playback/QueueAdoptionRecoveryTest.java
@RunWith(RobolectricTestRunner.class)
@Config(manifest=Config.NONE, sdk=35, shadows=AutoMixRealEngineProbeTest.ClockedAudioTrack.class)
@LooperMode(LooperMode.Mode.PAUSED)
public class QueueAdoptionRecoveryTest {
    private static final String A="fixture:A", B="fixture:B", C="fixture:C";
    private final AtomicBoolean serving=new AtomicBoolean(true);
    private final CountDownLatch reply=new CountDownLatch(1);
    private final AtomicInteger resolutions=new AtomicInteger();
    private final List<String> requests=new CopyOnWriteArrayList<>();
    private final List<Integer> transitions=new CopyOnWriteArrayList<>();
    private ServerSocket server;
    private Thread serverThread;
    private volatile Thread resolverThread;
    private volatile boolean failResolution;
    private NativeAudioEngine engine;
    private ExoPlayer player;
    private String host;

    // Real Media3 decodes silence while the server and resolver control failure timing.
    private byte[] silence() {
        int length=44100*2*2*12;
        ByteBuffer wav=ByteBuffer.allocate(44+length).order(ByteOrder.LITTLE_ENDIAN);
        wav.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(36+length);
        wav.put("WAVEfmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16);
        wav.putShort((short)1).putShort((short)2).putInt(44100).putInt(176400);
        wav.putShort((short)4).putShort((short)16);
        wav.put("data".getBytes(StandardCharsets.US_ASCII)).putInt(length);
        return wav.array();
    }
    private void await(String message, BooleanSupplier condition) throws Exception {
        for(int i=0;i<800&&!condition.getAsBoolean();i++){
            Thread.sleep(10);
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(25));
        }
        assertTrue(message+"; requests="+requests,condition.getAsBoolean());
    }
    private void respond(Socket socket,byte[] wav) {
        try(Socket connection=socket){
            connection.setSoTimeout(2000);
            String request=new BufferedReader(new InputStreamReader(connection.getInputStream(),StandardCharsets.US_ASCII)).readLine();
            if(request==null)return;
            String path=request.split(" ")[1];
            requests.add(path);
            boolean missing=path.contains("RS01");
            String header="HTTP/1.1 "+(missing?"404 Not Found":"200 OK")+"\r\nContent-Length: "
                +(missing?0:wav.length)+"\r\nContent-Type: audio/wav\r\nConnection: close\r\n\r\n";
            connection.getOutputStream().write(header.getBytes(StandardCharsets.US_ASCII));
            if(!missing)connection.getOutputStream().write(wav);
        }catch(java.io.IOException ignored){ /* Media3 may cancel a prefetch. */ }
    }
    @Before public void setUp() throws Exception {
        byte[] wav=silence();
        server=new ServerSocket(0,16,InetAddress.getByName("127.0.0.1"));
        host="http://127.0.0.1:"+server.getLocalPort();
        serverThread=new Thread(()->{
            while(serving.get()){
                try{
                    Socket socket=server.accept();
                    Thread request=new Thread(()->respond(socket,wav),"recovery-fixture");
                    request.setDaemon(true);request.start();
                }catch(java.io.IOException ignored){if(serving.get())throw new AssertionError("fixture server failed");}
            }
        },"recovery-fixture-server");
        serverThread.setDaemon(true);serverThread.start();
        NativePlaylist.resetForTest();ResolverRegistry.get().resetForTest();
        Context context=ApplicationProvider.getApplicationContext();
        context.getSharedPreferences("source-relay",0).edit().putBoolean("official",false).commit();
        ResolverRegistry.get().registerForTest(new SourceResolver(){
            public String id(){return "fixture";}
            public boolean supports(String provider){return "fixture".equals(provider);}
            public SourceResolution resolve(NativePlaylist.Track track,String quality){
                if(!B.equals(track.songKey))return SourceResolution.okDirect(host+"/C.wav",quality,1);
                resolverThread=Thread.currentThread();resolutions.incrementAndGet();
                try{if(!reply.await(10,TimeUnit.SECONDS))throw new IllegalStateException("resolver not released");}
                catch(InterruptedException e){Thread.currentThread().interrupt();throw new IllegalStateException(e);}
                assertEquals("lossless",quality);
                return failResolution?SourceResolution.failure("fixture-unavailable"):SourceResolution.okDirect(host+"/F000B.wav",quality,1);
            }
        });
        engine=NativeAudioEngine.get(context);player=ReflectionHelpers.getField(engine,"player");
        player.addListener(new Player.Listener(){
            @Override public void onMediaItemTransition(MediaItem item,int reason){
                if(item!=null&&B.equals(item.mediaId))transitions.add(reason);
            }
        });
    }
    @After public void tearDown() throws Exception {
        reply.countDown();
        if(resolverThread!=null)resolverThread.join(2000);
        NativeAudioEngine.releaseIfPresent();
        serving.set(false);
        if(server!=null)server.close();
        if(serverThread!=null)serverThread.join(2000);
        NativePlaylist.resetForTest();ResolverRegistry.get().resetForTest();
    }
    private void command(String id,int sequence,String action) {
        engine.command(new JSObject().put("action",action).put("id",id).put("sequence",sequence));
    }
    private void prepare(String id,String song,String path) {
        engine.command(new JSObject().put("action","prepare").put("id",id).put("sequence",1)
            .put("songKey",song).put("uri",host+path).put("duration",12000));
    }
    private void autoAdvanceToFailedB() throws Exception {
        engine.command(new JSObject().put("action","prepare").put("id","a").put("sequence",1)
            .put("songKey",A).put("uri",host+"/A.wav").put("position",9000).put("duration",12000));
        command("a",2,"play");
        engine.command(new JSObject().put("action","queue").put("id","a").put("sequence",3)
            .put("songKey",A).put("continues",true).put("generation",1)
            .put("tracks",new JSONArray()
                .put(new JSObject().put("songKey",B).put("uri",host+"/RS01B.wav").put("duration",12000))
                .put(new JSObject().put("songKey",C).put("uri",host+"/C.wav").put("duration",12000))));
        NativePlaylist.get().replace(List.of(A,B,C).stream().map(key->
            new NativePlaylist.Track(key,"fixture",key,"","","",12000L,"","")).toList(),
            NativePlaylist.Mode.SHUFFLE,false,0,"recovery-test");
        await("B automatically advances and starts downgrade",()->resolutions.get()>0);
        assertEquals(B,NativeAudioEngine.currentKey());
        assertEquals(Integer.valueOf(Player.MEDIA_ITEM_TRANSITION_REASON_AUTO),transitions.get(0));
        assertEquals(PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS,player.getPlayerError().errorCode);
        assertEquals(Player.STATE_IDLE,player.getPlaybackState());
        assertTrue(player.getPlayWhenReady());
    }
    private void adopt(String id) {
        MediaItem original=player.getCurrentMediaItem();
        assertTrue(engine.command(new JSObject().put("action","prepare").put("adopt",true)
            .put("id",id).put("sequence",1).put("songKey",B).put("uri",host+"/RS01B.wav")).optBoolean("accepted"));
        assertSame(original,player.getCurrentMediaItem());
    }
    private void finishResolution() throws Exception {
        reply.countDown();resolverThread.join(2000);
        assertFalse(resolverThread.isAlive());
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(250));
    }
    private boolean requestedLowerQuality() {return requests.contains("/F000B.wav");}
    private void assertPlaying(String song) throws Exception {
        await("intended song plays",()->song.equals(NativeAudioEngine.currentKey())&&player.isPlaying()&&player.getCurrentPosition()>200);
    }
    @Test public void recoversWithoutUiAdoption() throws Exception {
        autoAdvanceToFailedB();finishResolution();assertPlaying(B);assertTrue(requestedLowerQuality());
    }
    @Test public void recoversAcrossRepeatedUiAdoptionOfTheSameItem() throws Exception {
        autoAdvanceToFailedB();adopt("b");adopt("b-again");finishResolution();
        assertPlaying(B);assertTrue(requestedLowerQuality());assertEquals(1,resolutions.get());
    }
    @Test public void failedDowngradeStillSkipsAfterUiAdoption() throws Exception {
        failResolution=true;autoAdvanceToFailedB();adopt("b");finishResolution();
        assertPlaying(C);assertFalse(requestedLowerQuality());assertEquals(1,resolutions.get());
    }
    @Test public void pauseCancelsLateRecovery() throws Exception {
        autoAdvanceToFailedB();adopt("b");command("b",2,"pause");finishResolution();
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2));
        assertFalse(player.isPlaying());assertFalse(player.getPlayWhenReady());assertFalse(requestedLowerQuality());
    }
    @Test public void stopCancelsLateRecovery() throws Exception {
        autoAdvanceToFailedB();adopt("b");command("b",2,"stop");finishResolution();
        assertFalse(player.isPlaying());assertFalse(player.getPlayWhenReady());assertFalse(requestedLowerQuality());
    }
    @Test public void manualSongChangeCancelsLateRecovery() throws Exception {
        autoAdvanceToFailedB();adopt("b");prepare("manual",C,"/C.wav");command("manual",2,"play");
        finishResolution();assertPlaying(C);assertFalse(requestedLowerQuality());
    }
    @Test public void manualUrlRefreshCancelsLateRecovery() throws Exception {
        autoAdvanceToFailedB();adopt("b");prepare("manual",B,"/ManualB.wav");command("manual",2,"play");
        finishResolution();assertPlaying(B);assertFalse(requestedLowerQuality());
        assertEquals(host+"/ManualB.wav",player.getCurrentMediaItem().localConfiguration.uri.toString());
    }
    @Test public void returnToSameSongAfterSwitchingDoesNotReviveOldRecovery() throws Exception {
        autoAdvanceToFailedB();adopt("b");prepare("manual-c",C,"/C.wav");
        prepare("manual-b",B,"/ManualB.wav");command("manual-b",2,"play");finishResolution();
        assertPlaying(B);assertFalse(requestedLowerQuality());
    }
    @Test public void releaseCancelsLateRecovery() throws Exception {
        autoAdvanceToFailedB();adopt("b");NativeAudioEngine.releaseIfPresent();
        engine=NativeAudioEngine.get(ApplicationProvider.getApplicationContext());
        player=ReflectionHelpers.getField(engine,"player");
        prepare("new",C,"/C.wav");command("new",2,"play");finishResolution();
        assertPlaying(C);assertFalse(requestedLowerQuality());
    }
}
