package io.github.huleixin.tingyu;

import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;

// android/app/src/main/java/io/github/huleixin/tingyu/LocalAudioIdentity.java
// Source evidence survives private copying; content hashes cover legacy opaque locators.
final class LocalAudioIdentity {
    private LocalAudioIdentity() {}

    static String sourcePath(Context context, Uri uri) {
        try {
            if ("file".equals(uri.getScheme())) return uri.getPath();
            if (DocumentsContract.isDocumentUri(context, uri)) {
                String id = DocumentsContract.getDocumentId(uri);
                if ("com.android.externalstorage.documents".equals(uri.getAuthority())) return id;
                if (id.startsWith("raw:/")) return id.substring(4);
                if ("com.android.providers.media.documents".equals(uri.getAuthority()) && id.startsWith("audio:")) {
                    return LocalAudioAccess.absolutePath(context, id.substring(6));
                }
            }
            try (Cursor cursor = context.getContentResolver().query(uri,
                    new String[]{MediaStore.MediaColumns.DATA}, null, null, null)) {
                if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) return cursor.getString(0);
            }
        } catch (Exception ignored) { /* Exact provider URI remains available. */ }
        return null;
    }

    static String hashAndCopy(InputStream source, OutputStream sink) throws Exception {
        if (source == null) throw new java.io.IOException("Audio document cannot be opened");
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] buffer = new byte[128 * 1024];
        int read;
        while ((read = source.read(buffer)) != -1) {
            digest.update(buffer, 0, read);
            if (sink != null) sink.write(buffer, 0, read);
        }
        return hex(digest.digest());
    }

    static String uriStamp(String source) {
        try { return hex(MessageDigest.getInstance("SHA-256").digest(source.getBytes(java.nio.charset.StandardCharsets.UTF_8))).substring(0, 24); }
        catch (Exception error) { throw new IllegalStateException(error); }
    }

    private static String hex(byte[] bytes) {
        StringBuilder result = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) result.append(String.format(java.util.Locale.ROOT, "%02x", value & 0xff));
        return result.toString();
    }
}
