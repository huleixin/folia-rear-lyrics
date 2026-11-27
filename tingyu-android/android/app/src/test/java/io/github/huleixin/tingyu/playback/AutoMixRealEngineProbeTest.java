package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.media.AudioTrack;
import android.os.Looper;
import android.os.SystemClock;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.test.core.app.ApplicationProvider;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.lang.reflect.Field;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.function.BooleanSupplier;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.LooperMode;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.annotation.RealObject;
import org.robolectric.shadows.ShadowAudioTrack;
import org.robolectric.shadow.api.Shadow;
import static org.robolectric.Shadows.shadowOf;
import static org.junit.Assert.*;

// android/app/src/test/java/io/github/huleixin/tingyu/playback/AutoMixRealEngineProbeTest.java
@RunWith(RobolectricTestRunner.class)
@Config(manifest = Config.NONE, sdk = 35, shadows = AutoMixRealEngineProbeTest.ClockedAudioTrack.class)
@LooperMode(LooperMode.Mode.PAUSED)
public class AutoMixRealEngineProbeTest {
    private ServerSocket server;
    private Thread serverThread;
    private final AtomicBoolean running = new AtomicBoolean(true);
    private NativeAudioEngine engine;

    /** Robolectric normally consumes every written frame immediately, skipping the mix window. */
    @Implements(AudioTrack.class)
    public static class ClockedAudioTrack extends ShadowAudioTrack {
        @RealObject private AudioTrack track;
        private long startedAt;
        private long frames;
        @Implementation protected int getPlaybackHeadPosition() {
            long elapsed = track.getPlayState() == AudioTrack.PLAYSTATE_PLAYING
                ? Math.max(0, SystemClock.elapsedRealtime() - startedAt) : 0;
            return (int) Math.min(super.getPlaybackHeadPosition(), frames + elapsed * track.getSampleRate() / 1000);
        }
        @Implementation protected void play() {
            frames = getPlaybackHeadPosition();
            startedAt = SystemClock.elapsedRealtime();
            super.play();
        }
        @Implementation protected void pause() {
            frames = getPlaybackHeadPosition();
            Shadow.directlyOn(track, AudioTrack.class, "pause");
        }
        @Implementation protected void stop() {
            frames = getPlaybackHeadPosition();
            Shadow.directlyOn(track, AudioTrack.class, "stop");
        }
        @Implementation protected void flush() {
            super.flush();
            frames = 0;
            startedAt = SystemClock.elapsedRealtime();
        }
    }

    private ExoPlayer activePlayer() throws Exception {
        Field field = NativeAudioEngine.class.getDeclaredField("player");
        field.setAccessible(true);
        return (ExoPlayer) field.get(engine);
    }
    private NativeMixController mixer() throws Exception {
        Field field = NativeAudioEngine.class.getDeclaredField("mixer");
        field.setAccessible(true);
        return (NativeMixController) field.get(engine);
    }
    /** Let decoder/network threads run while advancing a bounded, realistic media clock. */
    private void await(String message, BooleanSupplier condition) throws Exception {
        for (int i = 0; i < 800 && !condition.getAsBoolean(); i++) {
            Thread.sleep(10);
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(25));
        }
        assertTrue(message + "; mix=" + mixer().diagnostics(), condition.getAsBoolean());
    }

    private static byte[] buildWav(int seconds) {
        int sampleRate = 44100;
        int channels = 2;
        int bits = 16;
        int dataSize = sampleRate * channels * (bits / 8) * seconds;
        ByteArrayOutputStream out = new ByteArrayOutputStream(44 + dataSize);
        byte[] header = new byte[44];
        header[0] = 'R'; header[1] = 'I'; header[2] = 'F'; header[3] = 'F';
        writeIntLE(header, 4, 36 + dataSize);
        header[8] = 'W'; header[9] = 'A'; header[10] = 'V'; header[11] = 'E';
        header[12] = 'f'; header[13] = 'm'; header[14] = 't'; header[15] = ' ';
        writeIntLE(header, 16, 16);
        writeShortLE(header, 20, 1);
        writeShortLE(header, 22, channels);
        writeIntLE(header, 24, sampleRate);
        writeIntLE(header, 28, sampleRate * channels * (bits / 8));
        writeShortLE(header, 32, channels * (bits / 8));
        writeShortLE(header, 34, bits);
        header[36] = 'd'; header[37] = 'a'; header[38] = 't'; header[39] = 'a';
        writeIntLE(header, 40, dataSize);
        out.write(header, 0, 44);
        byte[] pcm = new byte[dataSize];
        for (int i = 0; i < dataSize; i += 4) {
            short s = (short) (Math.sin((i / 4) * 0.05) * 4000);
            pcm[i] = (byte) (s & 0xFF);
            pcm[i + 1] = (byte) ((s >> 8) & 0xFF);
            pcm[i + 2] = pcm[i];
            pcm[i + 3] = pcm[i + 1];
        }
        out.write(pcm, 0, pcm.length);
        return out.toByteArray();
    }

    private static void writeIntLE(byte[] b, int off, int v) {
        b[off] = (byte) (v & 0xFF);
        b[off + 1] = (byte) ((v >> 8) & 0xFF);
        b[off + 2] = (byte) ((v >> 16) & 0xFF);
        b[off + 3] = (byte) ((v >> 24) & 0xFF);
    }

    private static void writeShortLE(byte[] b, int off, int v) {
        b[off] = (byte) (v & 0xFF);
        b[off + 1] = (byte) ((v >> 8) & 0xFF);
    }

    @Before public void setUp() throws Exception {
        byte[] wav = buildWav(12);
        server = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
        serverThread = new Thread(() -> {
            while (running.get()) {
                try {
                    Socket s = server.accept();
                    Thread requestThread = new Thread(() -> {
                        try (Socket sock = s) {
                            sock.setSoTimeout(2000);
                            byte[] req = new byte[2048];
                            sock.getInputStream().read(req);
                            OutputStream os = sock.getOutputStream();
                            String hdr = "HTTP/1.1 200 OK\r\nContent-Type: audio/wav\r\nContent-Length: " + wav.length + "\r\nConnection: close\r\n\r\n";
                            os.write(hdr.getBytes(StandardCharsets.US_ASCII));
                            os.write(wav);
                            os.flush();
                        } catch (Exception ignored) {}
                    });
                    requestThread.setDaemon(true);
                    requestThread.start();
                } catch (Exception ignored) {}
            }
        });
        serverThread.setDaemon(true);
        serverThread.start();

        NativePlaylist.resetForTest();
        Context context = ApplicationProvider.getApplicationContext();
        engine = NativeAudioEngine.get(context);
    }

    @After public void tearDown() throws Exception {
        running.set(false);
        if (server != null) server.close();
        NativeAudioEngine.releaseIfPresent();
        if (serverThread != null) serverThread.join(2000);
        NativePlaylist.resetForTest();
    }

    @Test public void realDecoderMixAndBridgeAdoptionPreserveIncomingProgress() throws Exception {
        String base = "http://127.0.0.1:" + server.getLocalPort();
        List<JSObject> events = new CopyOnWriteArrayList<>();
        engine.listen(events::add);

        JSObject eq = new JSObject().put("enabled", false);
        JSObject mix = new JSObject().put("enabled", true).put("mode", "automix").put("seconds", 3);
        JSObject prepareCmd = new JSObject()
            .put("action", "prepare")
            .put("id", "src-1")
            .put("sequence", 1)
            .put("songKey", "online:qq:1")
            .put("uri", base + "/1.wav")
            .put("title", "Song 1")
            .put("duration", 12000)
            .put("position", 6000)
            .put("volume", 1.0)
            .put("equalizer", eq)
            .put("mix", mix);
        engine.command(prepareCmd);
        engine.command(new JSObject().put("action", "play").put("id", "src-1").put("sequence", 2));

        JSObject q = new JSObject()
            .put("action", "queue")
            .put("id", "src-1")
            .put("sequence", 3)
            .put("songKey", "online:qq:1")
            .put("continues", true)
            .put("verdict", "continues")
            .put("generation", 1)
            .put("tracks", new JSONArray()
                .put(new JSObject().put("songKey", "online:qq:2").put("uri", base + "/2.wav").put("title", "Song 2").put("duration", 12000))
                .put(new JSObject().put("songKey", "online:qq:3").put("uri", base + "/3.wav").put("title", "Song 3").put("duration", 12000)));
        engine.command(q);

        NativeMixController mixController = mixer();
        await("The real decoders must enter overlap, not just auto-advance at EOF", mixController::overlapping);
        ExoPlayer incoming = activePlayer();
        assertEquals("online:qq:2", NativeAudioEngine.currentKey());
        await("Both decoders must play during the overlap", () ->
            mixController.diagnostics().optBoolean("mixIncomingPlaying")
                && mixController.diagnostics().optBoolean("mixTailPlaying"));
        await("The incoming song must audibly advance before JS adopts it", () -> incoming.getCurrentPosition() >= 1100);
        long beforeAdoption = incoming.getCurrentPosition();
        assertTrue(engine.command(new JSObject().put("action", "prepare").put("adopt", true)
            .put("id", "src-2").put("sequence", 1).put("songKey", "online:qq:2")
            .put("uri", base + "/2.wav").put("position", 0).put("mix", mix)).optBoolean("accepted"));
        assertSame("Adoption must retain the already playing decoder", incoming, activePlayer());
        assertTrue("Adoption must not rewind to the supplied zero position", incoming.getCurrentPosition() >= beforeAdoption);
        assertTrue("Adoption must preserve the outgoing tail", mixController.overlapping());
        await("The overlap must finish", () -> mixController.diagnostics().optInt("mixCompleted") == 1);
        assertEquals("online:qq:2", NativeAudioEngine.currentKey());
        assertEquals(Player.STATE_READY, incoming.getPlaybackState());
        assertEquals(1f, incoming.getVolume(), .001f);
        assertNull(incoming.getPlayerError());
        assertTrue(events.stream().anyMatch(event -> "queue-transition".equals(event.optString("type"))
            && "online:qq:2".equals(event.optString("songKey"))));

        // A sleeping WebView can miss another transition. Adopting its intermediate song
        // must report the authoritative current item, without loading the old song again.
        await("Native playback must continue to the third song", () -> "online:qq:3".equals(NativeAudioEngine.currentKey()));
        ExoPlayer third = activePlayer();
        await("The third song must advance before a stale adoption arrives", () -> third.getCurrentPosition() >= 1100);
        long beforeStaleAdoption = third.getCurrentPosition();
        JSObject reconciled = engine.command(new JSObject().put("action", "prepare").put("adopt", true)
            .put("id", "stale-src-2").put("sequence", 1).put("songKey", "online:qq:2")
            .put("uri", base + "/2.wav").put("position", 0));
        assertTrue(reconciled.optBoolean("accepted"));
        assertEquals("online:qq:3", reconciled.optJSONObject("state").optString("songKey"));
        assertSame(third, activePlayer());
        assertTrue(third.getCurrentPosition() >= beforeStaleAdoption);
        assertNull(third.getPlayerError());
    }
}
