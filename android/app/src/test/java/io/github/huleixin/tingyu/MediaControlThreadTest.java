package io.github.huleixin.tingyu;

import android.os.Looper;
import androidx.media3.common.MediaItem;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.test.core.app.ApplicationProvider;
import io.github.huleixin.tingyu.playback.NativeAudioEngine;
import java.lang.reflect.Field;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.LooperMode;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

// android/app/src/test/java/io/github/huleixin/tingyu/MediaControlThreadTest.java
@RunWith(RobolectricTestRunner.class)
@Config(manifest=Config.NONE, sdk=35)
@LooperMode(LooperMode.Mode.PAUSED)
public class MediaControlThreadTest {
    @Test public void rearWorkerNextAdvancesPreparedNativeQueueWithoutAWebPlugin() throws Exception {
        NativeAudioEngine engine=NativeAudioEngine.get(ApplicationProvider.getApplicationContext());
        try {
            Field field=NativeAudioEngine.class.getDeclaredField("player");field.setAccessible(true);
            ExoPlayer player=(ExoPlayer)field.get(engine);
            player.setMediaItems(Arrays.asList(
                new MediaItem.Builder().setMediaId("first").setUri("https://example.test/a").build(),
                new MediaItem.Builder().setMediaId("second").setUri("https://example.test/b").build()));
            field=NativeAudioEngine.class.getDeclaredField("sourceId");field.setAccessible(true);field.set(engine,"test-control");
            Thread worker=new Thread(()->FoliaNativePlugin.emitMediaAction("next"));
            worker.start();worker.join();
            assertEquals(0,player.getCurrentMediaItemIndex());
            shadowOf(Looper.getMainLooper()).idle();
            assertEquals(1,player.getCurrentMediaItemIndex());
        } finally { NativeAudioEngine.releaseIfPresent(); }
    }

    @Test public void previousUsesPreparedWindowWithoutPluginOrBrowser() throws Exception {
        io.github.huleixin.tingyu.playback.NativePlaylist.resetForTest();
        NativeAudioEngine engine = NativeAudioEngine.get(ApplicationProvider.getApplicationContext());
        try {
            Field f = NativeAudioEngine.class.getDeclaredField("player"); f.setAccessible(true);
            ExoPlayer player = (ExoPlayer) f.get(engine);
            player.setMediaItems(Arrays.asList(
                new MediaItem.Builder().setMediaId("first").setUri("https://example.test/a").build(),
                new MediaItem.Builder().setMediaId("second").setUri("https://example.test/b").build()), 1, 5000);
            f = NativeAudioEngine.class.getDeclaredField("sourceId"); f.setAccessible(true); f.set(engine, "test-control");
            Thread worker = new Thread(() -> FoliaNativePlugin.emitMediaAction("previous"));
            worker.start(); worker.join(); shadowOf(Looper.getMainLooper()).idle();
            assertEquals(0, player.getCurrentMediaItemIndex()); assertEquals(0, player.getCurrentPosition());
            FoliaNativePlugin.emitMediaAction("next"); assertEquals(1, player.getCurrentMediaItemIndex());
        } finally { NativeAudioEngine.releaseIfPresent(); }
    }

    @Test public void systemControlsWalkSevenTaggedItemsAndPreserveTheNativeHandoff() throws Exception {
        io.github.huleixin.tingyu.playback.NativePlaylist.resetForTest();
        NativeAudioEngine engine=NativeAudioEngine.get(ApplicationProvider.getApplicationContext());
        try {
            Field field=NativeAudioEngine.class.getDeclaredField("player"); field.setAccessible(true);
            ExoPlayer player=(ExoPlayer)field.get(engine);
            field=NativeAudioEngine.class.getDeclaredField("sourceId"); field.setAccessible(true); field.set(engine,"qa-session");
            java.util.List<MediaItem> items=new java.util.ArrayList<>();
            java.util.List<io.github.huleixin.tingyu.playback.NativePlaylist.Track> tracks=new java.util.ArrayList<>();
            for (int i=0;i<7;i++) {
                String key="local:qa-"+i;
                tracks.add(new io.github.huleixin.tingyu.playback.NativePlaylist.Track(key,"local","","QA "+i,"QA","",10000,"",""));
                com.getcapacitor.JSObject tag=new com.getcapacitor.JSObject();
                tag.put("songKey",key).put("title","QA "+i).put("duration",10000);
                items.add(new MediaItem.Builder().setMediaId(key).setUri("file:///qa-only/"+i+".wav").setTag(tag).build());
            }
            io.github.huleixin.tingyu.playback.NativePlaylist.get().replace(tracks,
                io.github.huleixin.tingyu.playback.NativePlaylist.Mode.SEQUENCE,false,0,"test");
            player.setMediaItems(items,0,0);
            for(int i=1;i<=6;i++) {
                FoliaNativePlugin.emitMediaAction("next");
                assertEquals("local:qa-"+i,player.getCurrentMediaItem().mediaId);
                assertEquals("local:qa-"+i,engine.snapshot("snapshot",false).optString("songKey"));
            }
            for(int i=5;i>=0;i--) {
                FoliaNativePlugin.emitMediaAction("previous");
                assertEquals("local:qa-"+i,player.getCurrentMediaItem().mediaId);
            }
            for(int i=0;i<4;i++) {
                FoliaNativePlugin.emitMediaAction("next");
                FoliaNativePlugin.emitMediaAction("previous");
                assertEquals("local:qa-0",player.getCurrentMediaItem().mediaId);
            }
            assertEquals(7,player.getMediaItemCount());
        } finally { NativeAudioEngine.releaseIfPresent(); io.github.huleixin.tingyu.playback.NativePlaylist.resetForTest(); }
    }

    @Test public void twoCommandsWithSameClockIdNeverLetTheOlderResolverCommit() throws Exception {
        var ledger=io.github.huleixin.tingyu.playback.NativePlaylist.get();
        io.github.huleixin.tingyu.playback.NativePlaylist.resetForTest();
        var registry=io.github.huleixin.tingyu.resolver.ResolverRegistry.get(); registry.resetForTest();
        var first=new java.util.concurrent.CountDownLatch(1); var releaseFirst=new java.util.concurrent.CountDownLatch(1);
        var second=new java.util.concurrent.CountDownLatch(1); var releaseSecond=new java.util.concurrent.CountDownLatch(1);
        NativeAudioEngine engine=NativeAudioEngine.get(ApplicationProvider.getApplicationContext());
        try {
            registry.registerForTest(new io.github.huleixin.tingyu.resolver.SourceResolver(){
                public String id(){return "qa";}
                public boolean supports(String provider){return "qa".equals(provider);}
                public io.github.huleixin.tingyu.resolver.SourceResolution resolve(
                        io.github.huleixin.tingyu.playback.NativePlaylist.Track t,String quality){
                    boolean firstTrack=t.songKey.equals("qa-1");
                    (firstTrack ? first : second).countDown();
                    try { (firstTrack ? releaseFirst : releaseSecond).await(8,java.util.concurrent.TimeUnit.SECONDS); }
                    catch(InterruptedException e){Thread.currentThread().interrupt();}
                    return io.github.huleixin.tingyu.resolver.SourceResolution.okDirect(
                        "file:///qa-only/"+t.songKey+".wav","",1);
                }
            });
            Field f=NativeAudioEngine.class.getDeclaredField("player");f.setAccessible(true);
            ExoPlayer player=(ExoPlayer)f.get(engine);
            player.setMediaItem(new MediaItem.Builder().setMediaId("qa-0").setUri("file:///qa-only/0.wav").build());
            f=NativeAudioEngine.class.getDeclaredField("sourceId");f.setAccessible(true);f.set(engine,"qa-session");
            f=NativeAudioEngine.class.getDeclaredField("songKey");f.setAccessible(true);f.set(engine,"qa-0");
            java.util.List<io.github.huleixin.tingyu.playback.NativePlaylist.Track> tracks=new java.util.ArrayList<>();
            for(int i=0;i<7;i++)tracks.add(new io.github.huleixin.tingyu.playback.NativePlaylist.Track("qa-"+i,"qa","m"+i,"QA","QA","",10000,"",""));
            ledger.replace(tracks,io.github.huleixin.tingyu.playback.NativePlaylist.Mode.SEQUENCE,false,0,"test");
            ledger.observeCurrent("qa-0");
            assertTrue(NativeAudioEngine.mediaAction("next","system",99));
            assertTrue(first.await(5,java.util.concurrent.TimeUnit.SECONDS));
            assertTrue(NativeAudioEngine.mediaAction("next","system",99));
            releaseFirst.countDown();
            for(int n=0;n<300 && second.getCount()!=0;n++){shadowOf(Looper.getMainLooper()).idle();Thread.sleep(10);}
            assertEquals(0,second.getCount());
            assertEquals("stale resolver must not perform a transition","qa-0",player.getCurrentMediaItem().mediaId);
            releaseSecond.countDown();
            for(int n=0;n<300 && !player.getCurrentMediaItem().mediaId.equals("qa-2");n++){shadowOf(Looper.getMainLooper()).idle();Thread.sleep(10);}
            assertEquals("qa-2",player.getCurrentMediaItem().mediaId);
        } finally {
            releaseFirst.countDown(); releaseSecond.countDown(); NativeAudioEngine.releaseIfPresent();
            registry.resetForTest(); io.github.huleixin.tingyu.playback.NativePlaylist.resetForTest();
        }
    }
}
