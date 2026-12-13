package io.github.huleixin.tingyu;

import android.content.Intent;
import android.os.Bundle;
import android.os.Parcel;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;
import org.junit.*;
import org.junit.rules.TemporaryFolder;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class OwnedPlaylistExportTest {
    @Rule public TemporaryFolder root = new TemporaryFolder();

    private String stage(OwnedPlaylistExport jobs, String content) throws Exception {
        String id = jobs.begin();
        assertThrows(IOException.class, jobs::begin);
        for (int i = 0; i < content.length(); i += 32768)
            jobs.append(id, i, content.substring(i, Math.min(i + 32768, content.length())));
        jobs.seal(id);
        return id;
    }

    @Test public void smallAndLargeRestoreAfterRecreationAndWriteOnce() throws Exception {
        Intent picker = OwnedPlaylistExport.picker();
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, picker.getAction());
        assertEquals("application/json", picker.getType());
        assertEquals(1, picker.getExtras().size());
        for (int n : new int[]{1, 974500, 3700000}) {
            String content = new JSONObject().put("version", 1).put("cover", "a".repeat(n)).put("name", "歌🎵").toString();
            String id = stage(new OwnedPlaylistExport(root.getRoot()), content);
            String options = new JSONObject().put("jobId", id).toString();
            Bundle state = new Bundle();
            state.putString("_json", options);
            state.putString("ownedExportJob", id);
            Bundle bridge = new Bundle();
            bridge.putString("capacitorLastPluginCallOptions", options);
            bridge.putBundle("capacitorLastPluginCallBundle", state);
            Parcel parcel = Parcel.obtain();
            parcel.writeBundle(bridge);
            assertTrue(parcel.dataSize() < 1024);
            parcel.setDataPosition(0);
            String restored = parcel.readBundle().getBundle("capacitorLastPluginCallBundle").getString("ownedExportJob");
            parcel.recycle();
            OwnedPlaylistExport fresh = new OwnedPlaylistExport(root.getRoot());
            ByteArrayOutputStream dest = new ByteArrayOutputStream();
            fresh.write(restored, () -> dest);
            assertArrayEquals(content.getBytes(StandardCharsets.UTF_8), dest.toByteArray());
            assertThrows(IOException.class, () -> fresh.write(restored, () -> { throw new AssertionError(); }));
        }
    }

    @Test public void cancelPermissionFullAndCloseFailureReleaseJobs() throws Exception {
        OwnedPlaylistExport jobs = new OwnedPlaylistExport(root.getRoot());
        String cancelled = stage(jobs, "[]");
        jobs.discard(cancelled);
        assertThrows(IOException.class, () -> jobs.write(cancelled, () -> { throw new AssertionError(); }));
        assertThrows(SecurityException.class, () -> jobs.write(stage(jobs, "[]"), () -> { throw new SecurityException(); }));
        assertThrows(IOException.class, () -> jobs.write(stage(jobs, "[]"), () -> null));
        for (boolean close : new boolean[]{true, false}) {
            assertThrows(IOException.class, () -> jobs.write(stage(jobs, "[]"), () -> new OutputStream() {
                public void write(int b) throws IOException { if (!close) throw new IOException("full"); }
                public void close() throws IOException { throw new IOException("close"); }
            }));
        }
        assertEquals(0, new File(root.getRoot(), "owned-export").list().length);
    }

    @Test public void rejectsWrongOrderInvalidIdsAndRemovesDeadJobs() throws Exception {
        OwnedPlaylistExport jobs = new OwnedPlaylistExport(root.getRoot());
        String id = jobs.begin();
        assertThrows(IOException.class, () -> jobs.append(id, 1, "x"));
        assertThrows(IOException.class, () -> jobs.append(id, 0, "a".repeat(32769)));
        assertThrows(IOException.class, () -> jobs.seal(id));
        assertThrows(IOException.class, () -> jobs.write("../", () -> null));
        new OwnedPlaylistExport(root.getRoot()).prune(System.currentTimeMillis() + 86401000L);
        assertEquals(0, new File(root.getRoot(), "owned-export").list().length);
    }
}
