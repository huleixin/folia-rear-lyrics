package io.github.huleixin.tingyu.playback;

import android.content.Context;
import java.io.File;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import io.github.huleixin.tingyu.resolver.ResolverRegistry;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import static org.junit.Assert.*;

/** Exercises real private local files over the app's loopback server with no WebView callbacks. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class AndroidLocalContinuationTest {
    @After public void reset() {
        BackgroundContinuation continuation = BackgroundContinuation.get();
        continuation.cancel();
        continuation.resetBudgets();
        continuation.setInlineForTest(false);
        ResolverRegistry.get().resetForTest();
        NativePlaylist.resetForTest();
    }

    @Test public void twentyImportedTracksLoopFromASinglePreparedItemWithoutJs() throws Exception {
        Context context = RuntimeEnvironment.getApplication();
        PlaybackDiagnostics.initialize(context);
        ResolverRegistry.get().refresh();
        File imported = new File(context.getFilesDir(), "imported-audio");
        Files.createDirectories(imported.toPath());
        List<NativePlaylist.Track> tracks = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            String ref = "imported-test+" + i + ".mp3";
            Files.write(new File(imported, ref).toPath(), new byte[]{(byte)i, 1, 2, 3});
            tracks.add(track(i, ref));
        }
        NativePlaylist.get().replace(tracks, NativePlaylist.Mode.LOOP_ALL, true, 0L, "test");
        BackgroundContinuation continuation = BackgroundContinuation.get();
        continuation.setInlineForTest(true);
        BackgroundContinuationTest.FakeEngine host = new BackgroundContinuationTest.FakeEngine();
        // Keep a one-item simulated decoder so every end must load through the production resolver.
        host.offerInitial("local:19");
        for (int i = 0; i < 20; i++) {
            host.drain();
            continuation.consider(host, "drained");
            assertEquals("local:" + i, host.currentSongKey());
            assertArrayEquals(new byte[]{(byte)i, 1, 2, 3}, download(host.lastUri));
            host.queue.subList(0, host.cursor).clear();
            host.cursor = 0;
        }
        assertFalse(ResolverRegistry.get().resolve(track(99, "imported-missing.mp3"), "high").ok());
        assertFalse(ResolverRegistry.get().canResolveNatively(track(99, "")));
    }

    private static NativePlaylist.Track track(int id, String ref) throws Exception {
        return new NativePlaylist.Track("local:" + id, "local", String.valueOf(id), "", "", "",
            1000L, "", new JSONObject().put("localAudioRef", ref).toString());
    }

    private static byte[] download(String uri) throws Exception {
        HttpURLConnection connection = (HttpURLConnection)new URL(uri).openConnection();
        connection.setConnectTimeout(3000);
        connection.setReadTimeout(3000);
        try (java.io.InputStream stream = connection.getInputStream()) {
            assertEquals(200, connection.getResponseCode());
            return stream.readAllBytes();
        } finally { connection.disconnect(); }
    }
}
