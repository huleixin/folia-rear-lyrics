package io.github.huleixin.tingyu;

import android.content.Intent;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.regex.Pattern;

// App-private staging for the version-1 JSON backup. Only the random job ID
// crosses Activity recreation. Never accept a caller-provided path or URI.
final class OwnedPlaylistExport {
    private static final Pattern ID = Pattern.compile("[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}");
    private final File dir;
    private String active;
    private int offset;

    OwnedPlaylistExport(File root) { dir = new File(root, "owned-export"); }

    static Intent picker() {
        return new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json").putExtra(Intent.EXTRA_TITLE, "tingyu-my-playlists.json");
    }

    private File file(String id, String suffix) throws IOException {
        if (id == null || !ID.matcher(id).matches()) throw new IOException("Invalid export job");
        return new File(dir, id + suffix);
    }

    synchronized String begin() throws IOException {
        if (active != null) throw new IOException("Export already open");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("No staging directory");
        String id = UUID.randomUUID().toString();
        if (!file(id, ".part").createNewFile()) throw new IOException("Job already exists");
        offset = 0;
        return active = id;
    }

    synchronized void append(String id, int start, String chunk) throws IOException {
        if (id == null || !id.equals(active) || start != offset || chunk == null ||
            chunk.isEmpty() || chunk.length() > 32768) throw new IOException("Invalid export sequence");
        File part = file(id, ".part");
        if (!part.isFile()) throw new IOException("Missing export");
        try (FileOutputStream stream = new FileOutputStream(part, true)) {
            stream.write(chunk.getBytes(StandardCharsets.UTF_8));
        }
        offset += chunk.length();
    }

    synchronized void seal(String id) throws IOException {
        if (id == null || !id.equals(active) || offset == 0 ||
            !file(id, ".part").renameTo(file(id, ".ready"))) throw new IOException("Incomplete export");
    }

    interface Destination { OutputStream open() throws IOException; }

    // Claim exactly once before opening/truncating a provider document. A stale
    // callback or a missing source must never touch the destination.
    void write(String id, Destination destination) throws IOException {
        File source = file(id, ".writing");
        if (!file(id, ".ready").renameTo(source)) throw new IOException("Missing export");
        try (InputStream in = new FileInputStream(source); OutputStream out = destination.open()) {
            if (out == null) throw new IOException("Cannot write document");
            byte[] bytes = new byte[32768];
            int n;
            while ((n = in.read(bytes)) != -1) out.write(bytes, 0, n);
            out.flush();
        } finally {
            source.delete();
            discard(id);
        }
    }

    synchronized void discard(String id) {
        if (id == null || !ID.matcher(id).matches()) return;
        new File(dir, id + ".part").delete();
        new File(dir, id + ".ready").delete();
        if (id.equals(active)) active = null;
    }

    // A process killed while staging cannot send a final discard.
    synchronized void prune(long now) {
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            String name = f.getName();
            int dot = name.indexOf('.');
            if (dot != 36 || !ID.matcher(name.substring(0, dot)).matches() ||
                    name.substring(0, dot).equals(active)) continue;
            if (now - f.lastModified() > 86400000L) f.delete();
        }
    }
}
