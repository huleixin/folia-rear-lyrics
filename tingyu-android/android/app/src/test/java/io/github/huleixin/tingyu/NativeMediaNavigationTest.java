package io.github.huleixin.tingyu;

import android.os.Looper;
import androidx.media3.common.MediaItem;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.test.core.app.ApplicationProvider;
import io.github.huleixin.tingyu.playback.*;
import io.github.huleixin.tingyu.resolver.*;
import java.lang.reflect.Field;
import java.util.Arrays;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.LooperMode;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(manifest=Config.NONE, sdk=35)
@LooperMode(LooperMode.Mode.PAUSED)
public class NativeMediaNavigationTest {
    private ExoPlayer player;
    private NativeAudioEngine engine;
    private NativePlaylist.Track track(String key) {
        return new NativePlaylist.Track(key, "test-nav", key, "Test", "", "", 10000, "", "");
    }
    private void set(String name, Object value) throws Exception {
        Field f = NativeAudioEngine.class.getDeclaredField(name); f.setAccessible(true); f.set(engine, value);
    }
    @Before public void setup() throws Exception {
        NativePlaylist.resetForTest(); ResolverRegistry.get().resetForTest();
        NativePlaylist.get().replace(Arrays.asList(track("first"), track("second"), track("third")), NativePlaylist.Mode.SEQUENCE, false, 0, "test");
        NativePlaylist.get().observeCurrent("first", true);
        NativePlaylist.get().observeCurrent("second", true);
        NativePlaylist.get().observeCurrent("third", true);
        engine = NativeAudioEngine.get(ApplicationProvider.getApplicationContext());
        Field f = NativeAudioEngine.class.getDeclaredField("player"); f.setAccessible(true); player = (ExoPlayer) f.get(engine);
        // Only the current MediaItem remains. All earlier native window entries were evicted.
        player.setMediaItem(new MediaItem.Builder().setMediaId("third").setUri("https://example.test/third").build());
        set("sourceId", "navigation-test"); set("songKey", "third");
    }
    @After public void cleanup() { NativeAudioEngine.releaseIfPresent(); ResolverRegistry.get().resetForTest(); NativePlaylist.resetForTest(); }
    private void resolver(java.util.function.Function<NativePlaylist.Track,SourceResolution> resolve) {
        ResolverRegistry.get().registerForTest(new SourceResolver() {
            public String id() { return "test-nav"; }
            public boolean supports(String provider) { return provider.equals("test-nav"); }
            public SourceResolution resolve(NativePlaylist.Track t, String quality) { return resolve.apply(t); }
        });
    }
    private void awaitKey(String key) throws Exception {
        for (int i = 0; i < 200; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            if (player.getCurrentMediaItem().mediaId.equals(key)) return;
            Thread.sleep(10);
        }
        assertEquals(key, player.getCurrentMediaItem().mediaId);
    }
    @Test public void resolvesEvictedPreviousWithoutAnyWebCallback() throws Exception {
        resolver(t -> SourceResolution.okDirect("https://example.test/" + t.songKey, "standard", 0L));
        FoliaNativePlugin.emitMediaAction("previous");
        awaitKey("second");
        assertEquals(1, player.getMediaItemCount());
    }
    @Test public void burstCommandsKeepOrderAndDropSupersededResolution() throws Exception {
        CountDownLatch release = new CountDownLatch(1);
        AtomicInteger calls = new AtomicInteger();
        resolver(t -> {
            if (calls.incrementAndGet() == 1) try { release.await(2, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            return SourceResolution.okDirect("https://example.test/" + t.songKey, "standard", 0L);
        });
        try {
            FoliaNativePlugin.emitMediaAction("previous");
            FoliaNativePlugin.emitMediaAction("previous");
            FoliaNativePlugin.emitMediaAction("next");
            release.countDown();
            awaitKey("second");
            assertTrue(calls.get() <= 2);
        } finally { release.countDown(); }
    }
    @Test public void resolutionFailureKeepsCurrentAudioItem() throws Exception {
        CountDownLatch resolved = new CountDownLatch(1);
        resolver(t -> { resolved.countDown(); return SourceResolution.failure("test unavailable"); });
        FoliaNativePlugin.emitMediaAction("previous");
        assertTrue(resolved.await(2, TimeUnit.SECONDS));
        for (int i = 0; i < 20; i++) { Thread.sleep(10); shadowOf(Looper.getMainLooper()).idle(); }
        assertEquals("third", player.getCurrentMediaItem().mediaId);
    }
    @Test public void scopedAccountHooksRetainBrowserOwnership() {
        NativePlaylist.get().replace(Arrays.asList(track("first"), track("second"), track("third")),
            NativePlaylist.Mode.SEQUENCE, false, 0, "test", null, true);
        assertFalse(NativeAudioEngine.mediaAction("previous"));
        assertFalse(NativeAudioEngine.mediaAction("next"));
        assertEquals("third", player.getCurrentMediaItem().mediaId);
    }
}
