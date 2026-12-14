package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.Uri;

import androidx.test.core.app.ApplicationProvider;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.file.Files;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class LocalArtworkStoreTest {
    private Context context;
    @Before public void setup() {
        context = ApplicationProvider.getApplicationContext();
        File dir = new File(context.getCacheDir(), "native-artwork-original-v1");
        File[] files = dir.listFiles();
        if (files != null) for (File file : files) file.delete();
    }

    private static byte[] cover(int width, int height, int color, Bitmap.CompressFormat format) {
        Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        bitmap.eraseColor(color);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertTrue(bitmap.compress(format, 100, out));
        bitmap.recycle();
        return out.toByteArray();
    }

    @Test public void embeddedOriginalBytesAndFullResolutionNeverRecompressed() throws Exception {
        byte[] original = cover(2048, 1536, Color.argb(255, 120, 70, 99), Bitmap.CompressFormat.PNG);
        LocalArtworkStore.StageResult first = LocalArtworkStore.stage(context, original);
        assertEquals(2048, first.width);
        assertEquals(1536, first.height);
        assertFalse(first.cacheHit);
        assertTrue(LocalArtworkStore.isLocalArtworkUri(context, first.uri.toString()));
        File file = LocalArtworkStore.resolve(context, first.uri);
        assertArrayEquals(original, Files.readAllBytes(file.toPath()));
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
        assertEquals(2048, bounds.outWidth);
        assertEquals(1536, bounds.outHeight);
        assertEquals("image/png", bounds.outMimeType);
        LocalArtworkStore.StageResult second = LocalArtworkStore.stage(context, original);
        assertEquals(first.uri, second.uri);
        assertTrue(second.cacheHit);
    }

    @Test public void differentSourceDoesNotReuseOldThumbnailIdentityAndCorruptionIsRepaired() throws Exception {
        byte[] small = cover(320, 320, Color.BLUE, Bitmap.CompressFormat.JPEG);
        byte[] large = cover(1600, 1600, Color.BLUE, Bitmap.CompressFormat.PNG);
        LocalArtworkStore.StageResult a = LocalArtworkStore.stage(context, small);
        LocalArtworkStore.StageResult b = LocalArtworkStore.stage(context, large);
        assertNotEquals(a.uri, b.uri);
        File largeFile = LocalArtworkStore.resolve(context, b.uri);
        try (FileOutputStream out = new FileOutputStream(largeFile)) { out.write(new byte[large.length]); }
        LocalArtworkStore.StageResult repaired = LocalArtworkStore.stage(context, large);
        assertFalse(repaired.cacheHit);
        assertEquals(b.uri, repaired.uri);
        assertArrayEquals(large, Files.readAllBytes(largeFile.toPath()));
    }

    @Test public void onlyOwnDigestUrisResolveAndBudgetProtectsNewest() throws Exception {
        byte[] aBytes = cover(64, 64, Color.CYAN, Bitmap.CompressFormat.PNG);
        byte[] bBytes = cover(64, 64, Color.MAGENTA, Bitmap.CompressFormat.PNG);
        LocalArtworkStore.StageResult a = LocalArtworkStore.stage(context, aBytes, 1024 * 1024, 1);
        LocalArtworkStore.StageResult b = LocalArtworkStore.stage(context, bBytes, 1024 * 1024, 1);
        assertArrayEquals(bBytes, Files.readAllBytes(LocalArtworkStore.resolve(context, b.uri).toPath()));
        assertEquals(bBytes.length, LocalArtworkStore.diskBytes(context));
        try { LocalArtworkStore.resolve(context, a.uri); fail("old file not evicted"); }
        catch (FileNotFoundException expected) {}
        String authority = b.uri.getAuthority();
        for (String bad : new String[] {
            "file:///etc/passwd", "content://unrelated.artwork" + b.uri.getPath(),
            "content://" + authority + "/local/../test", "content://" + authority + "/local/%2e%2e",
            b.uri + "?other=1", b.uri + "#fragment", "content://" + authority + "/cover"
        }) {
            assertFalse(LocalArtworkStore.isLocalArtworkUri(context, bad));
            try { LocalArtworkStore.resolve(context, Uri.parse(bad)); fail("unexpected resolution"); }
            catch (FileNotFoundException expected) {}
        }
    }

    @Test public void explicitCacheClearRemovesOnlyReconstructiblePrivateCopies() throws Exception {
        LocalArtworkStore.StageResult staged = LocalArtworkStore.stage(context,
            cover(128, 128, Color.GREEN, Bitmap.CompressFormat.PNG));
        assertTrue(LocalArtworkStore.diskBytes(context) > 0);
        long beforeClear = LocalArtworkStore.generation();
        LocalArtworkStore.clear(context);
        assertEquals(0L, LocalArtworkStore.diskBytes(context));
        try {
            LocalArtworkStore.stageIfCurrent(context, cover(64, 64, Color.RED, Bitmap.CompressFormat.PNG), beforeClear);
            fail("old queued generation repopulated cache");
        } catch (IOException expected) {}
        try { LocalArtworkStore.resolve(context, staged.uri); fail("cleared image remains"); }
        catch (FileNotFoundException expected) {}
    }

    @Test public void rejectsInvalidOrOverBudgetBytes() throws Exception {
        for (byte[] bytes : new byte[][] {new byte[0], new byte[LocalArtworkStore.MAX_ENCODED_BYTES + 1], new byte[]{1,2,3}}) {
            try { LocalArtworkStore.stage(context, bytes); fail("invalid image accepted"); }
            catch (IOException expected) {}
        }
    }
}
