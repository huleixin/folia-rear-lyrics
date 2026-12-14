package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;

import java.io.File;
import java.io.FileOutputStream;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Locale;

/** Bounded app-private encoded artwork cache for original WebView/embedded cover bytes.
 * The content URI identifies an immutable image, never an arbitrary file or network address.
 * All staging (including validation and disk writes) runs on a bounded worker, not the UI thread.
 */
public final class LocalArtworkStore {
    public static final int MAX_ENCODED_BYTES = 6 * 1024 * 1024;
    private static final long DISK_BUDGET = 64L * 1024 * 1024;
    private static final int MAX_FILES = 256, MAX_DIMENSION = 16384;
    private static final long MAX_PIXELS = 128L * 1024 * 1024;
    private static volatile long generation;

    private LocalArtworkStore() {}

    public static final class StageResult {
        public final Uri uri;
        public final int width, height;
        public final boolean cacheHit;
        StageResult(Uri uri, int width, int height, boolean cacheHit) {
            this.uri = uri; this.width = width; this.height = height; this.cacheHit = cacheHit;
        }
    }

    private static File directory(Context context) {
        return new File(context.getCacheDir(), "native-artwork-original-v1");
    }

    private static String authority(Context context) {
        return context.getPackageName() + ".artwork";
    }

    static String digestFromUri(Context context, Uri uri) {
        if (uri == null || !"content".equals(uri.getScheme()) || !authority(context).equals(uri.getEncodedAuthority())
                || uri.getEncodedQuery() != null || uri.getEncodedFragment() != null) return null;
        String path = uri.getEncodedPath();
        return path != null && path.matches("/local/[0-9a-f]{64}") ? path.substring(7) : null;
    }

    public static boolean isLocalArtworkUri(Context context, String value) {
        if (value == null || !value.startsWith("content:")) return false;
        try { return digestFromUri(context, Uri.parse(value)) != null; }
        catch (RuntimeException invalid) { return false; }
    }

    public static File resolve(Context context, Uri uri) throws FileNotFoundException {
        String digest = digestFromUri(context, uri);
        if (digest == null) throw new FileNotFoundException("Unsupported local artwork");
        File file = new File(directory(context), digest + ".img");
        if (!file.isFile() || file.length() <= 0 || file.length() > MAX_ENCODED_BYTES)
            throw new FileNotFoundException("Local artwork missing");
        // Access order survives app restarts, but this is not authoritative media state.
        file.setLastModified(System.currentTimeMillis());
        return file;
    }

    public static String mimeType(Context context, Uri uri) {
        try { return NativeArtworkRepository.mimeType(resolve(context, uri)); }
        catch (FileNotFoundException missing) { return "application/octet-stream"; }
    }

    public static StageResult stage(Context context, byte[] bytes) throws IOException {
        return stage(context, bytes, DISK_BUDGET, MAX_FILES);
    }

    public static long generation() { return generation; }

    /** A queued bridge job submitted before the user cleared artwork must not repopulate it. */
    public static synchronized StageResult stageIfCurrent(Context context, byte[] bytes, long expected) throws IOException {
        if (generation != expected) throw new IOException("cache-cleared");
        return stage(context, bytes);
    }

    // Package-private budget seam for deterministic cache eviction tests.
    static synchronized StageResult stage(Context context, byte[] bytes, long budget, int maxFiles) throws IOException {
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_ENCODED_BYTES || bytes.length > budget)
            throw new IOException("encoded-size");
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        int width = bounds.outWidth, height = bounds.outHeight;
        if (width < 1 || height < 1 || width > MAX_DIMENSION || height > MAX_DIMENSION
                || (long) width * height > MAX_PIXELS || bounds.outMimeType == null
                || !bounds.outMimeType.startsWith("image/")) throw new IOException("invalid-image");

        String digest = sha256(bytes);
        File dir = directory(context);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("unavailable-cache");
        File target = new File(dir, digest + ".img");
        Uri uri = new Uri.Builder().scheme("content").authority(authority(context))
                .appendPath("local").appendPath(digest).build();
        if (target.isFile() && target.length() == bytes.length && matchesDigest(target, digest)) {
            target.setLastModified(System.currentTimeMillis());
            prune(dir, target, budget, maxFiles);
            return new StageResult(uri, width, height, true);
        }

        // Verify the encoded image really decodes; bounds alone accepts some truncated files.
        // Validation is a tiny sample only. Retained bytes remain the original bitstream.
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = 1;
        while (Math.max(width, height) / options.inSampleSize > 256) options.inSampleSize *= 2;
        Bitmap sample = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        if (sample == null) throw new IOException("decode-failed");
        sample.recycle();

        File temp = File.createTempFile("art-", ".tmp", dir);
        try {
            try (FileOutputStream out = new FileOutputStream(temp)) { out.write(bytes); }
            if (!temp.renameTo(target)) {
                // Android rename replaces atomically; tolerate hosts where replacing an existing
                // corrupt cache entry needs an explicit delete. No valid content is replaced.
                if (!target.isFile() || !target.delete() || !temp.renameTo(target))
                    throw new IOException("cache-write");
            }
            target.setLastModified(System.currentTimeMillis());
        } finally { if (temp.exists()) temp.delete(); }
        prune(dir, target, budget, maxFiles);
        return new StageResult(uri, width, height, false);
    }

    public static long diskBytes(Context context) {
        File[] files = directory(context).listFiles((ignored, name) -> name.matches("[0-9a-f]{64}[.]img"));
        long total = 0;
        if (files != null) for (File file : files) total += file.length();
        return total;
    }

    /** Only our reconstructible native derivative cache, never the user's embedded/OPFS originals. */
    public static synchronized void clear(Context context) {
        generation++;
        File[] files = directory(context).listFiles((ignored, name) -> name.matches("[0-9a-f]{64}[.]img"));
        if (files != null) for (File file : files) file.delete();
    }

    private static void prune(File dir, File keep, long budget, int maxFiles) {
        File[] files = dir.listFiles((ignored, name) -> name.matches("[0-9a-f]{64}[.]img"));
        if (files == null) return;
        Arrays.sort(files, Comparator.comparingLong(File::lastModified));
        long total = 0;
        for (File file : files) total += file.length();
        int count = files.length;
        for (File file : files) {
            if (total <= budget && count <= maxFiles) break;
            if (file.equals(keep)) continue;
            long length = file.length();
            if (file.delete()) { total -= length; count--; }
        }
    }

    private static boolean matchesDigest(File file, String expected) {
        try (FileInputStream in = new FileInputStream(file)) {
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[8192];
            int count;
            while ((count = in.read(buffer)) != -1) hash.update(buffer, 0, count);
            return expected.equals(hex(hash.digest()));
        } catch (Exception error) { return false; }
    }

    private static String hex(byte[] digest) {
        StringBuilder hex = new StringBuilder(64);
        for (byte value : digest) hex.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        return hex.toString();
    }

    private static String sha256(byte[] bytes) throws IOException {
        try {
            return hex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception error) { throw new IOException("digest-unavailable"); }
    }
}
