package io.github.huleixin.tingyu;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import org.json.JSONObject;

/** The projection worker owns one derivative. No theme data or paths are persisted here. */
final class ThemeBackgroundImage {
    private static final int WIRE_LIMIT = 2 * 1024 * 1024;
    private static final int FILE_LIMIT = 10 * 1024 * 1024;
    private static final int MAX_PIXELS = 8 * 1024 * 1024;
    private String sourceHash = "", resourceKey = "";
    private int target;

    String key() { return resourceKey; }
    void clear() { sourceHash = resourceKey = ""; target = 0; }

    // Both supported panels fit within 976 x 596. Cover consumes the SHORT
    // axis as well. Keep framing in the renderer, never crop the stored photo.
    static int targetWidth(int w, int h, JSONObject background, String mode, String quality) {
        JSONObject monet = background.optJSONObject("monet");
        JSONObject tuning = monet == null ? null : monet.optJSONObject("tuning");
        JSONObject framing = tuning == null ? null : tuning.optJSONObject("customImageFraming");
        JSONObject landscape = framing == null ? null : framing.optJSONObject("landscape");
        boolean framed = "monet".equals(mode) && "monet".equals(background.optString("mode"));
        boolean cover = !framed || landscape != null && "cover".equals(landscape.optString("fit"));
        double zoom = !framed || landscape == null ? 1 : Math.max(1, Math.min(2, landscape.optDouble("zoom", 1)));
        double x = 976d / w, y = 596d / h;
        double ratio = (cover ? Math.max(x, y) : Math.min(x, y)) * zoom;
        if ("eco".equals(quality)) ratio *= .7;
        ratio = Math.max(ratio, 976d / Math.max(w, h));
        ratio = Math.min(ratio, Math.min(4096d / Math.max(w, h), Math.sqrt(MAX_PIXELS / ((double)w * h))));
        return Math.max(1, Math.min(w, (int)Math.ceil(w * ratio)));
    }

    String project(String text, JSONObject background, String mode, String quality) throws Exception {
        if (!text.startsWith("data:image/") || !text.contains(";base64,") ||
                text.length() > ((FILE_LIMIT + 2) / 3) * 4 + 128) return null;
        byte[] input;
        try { input = Base64.decode(text.substring(text.indexOf(',') + 1), Base64.DEFAULT); }
        catch (IllegalArgumentException bad) { return null; }
        if (input.length > FILE_LIMIT) return null;
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(input, 0, input.length, opts);
        int w = opts.outWidth, h = opts.outHeight;
        if (w <= 0 || h <= 0 || w > 32768 || h > 32768) return null;
        int width = targetWidth(w, h, background, mode, quality);
        String hash = ThemeRearData.hash(input);
        if (target == width && hash.equals(sourceHash) && ThemeRearData.resource(resourceKey) != null) return resourceKey;
        opts.inJustDecodeBounds = false;
        opts.inSampleSize = 1;
        while (w / (2 * opts.inSampleSize) >= width ||
                (long)(w / opts.inSampleSize) * (h / opts.inSampleSize) > 2L * MAX_PIXELS) opts.inSampleSize *= 2;
        Bitmap decoded = BitmapFactory.decodeByteArray(input, 0, input.length, opts);
        if (decoded == null) return null;
        Bitmap output = decoded;
        try {
            int outWidth = Math.min(width, decoded.getWidth());
            int outHeight = Math.max(1, Math.round(decoded.getHeight() * (outWidth / (float)decoded.getWidth())));
            output = Bitmap.createScaledBitmap(decoded, outWidth, outHeight, true);
            if (output != decoded) decoded.recycle();
            // Strip metadata. If necessary, retry encoding the same pixels, never
            // resample a compressed copy or replace it by an album thumbnail.
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            for (int q : new int[]{96, 90, 80, 65, 45}) {
                bytes.reset();
                Bitmap.CompressFormat format = output.hasAlpha() ? Bitmap.CompressFormat.WEBP : Bitmap.CompressFormat.JPEG;
                if (output.compress(format, q, bytes) && bytes.size() <= WIRE_LIMIT) {
                    resourceKey = ThemeRearData.store(bytes.toByteArray());
                    sourceHash = hash;
                    target = width;
                    return resourceKey;
                }
            }
            return null;
        } finally {
            output.recycle();
            if (decoded != output && !decoded.isRecycled()) decoded.recycle();
        }
    }
}
