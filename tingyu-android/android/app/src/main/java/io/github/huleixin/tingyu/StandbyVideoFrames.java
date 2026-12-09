package io.github.huleixin.tingyu;

import android.graphics.Bitmap;
import android.graphics.Rect;
import android.media.Image;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.os.SystemClock;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;

/** Sequential silent decode for the native standby bitmap. No surface or playback session is needed. */
final class StandbyVideoFrames {
    interface Sink {
        void checkActive();
        void draw(int index, Bitmap frame);
    }

    static final class Crop {
        final double left, top, width, height;

        Crop(double left, double top, double width, double height) {
            this.left = left;
            this.top = top;
            this.width = width;
            this.height = height;
        }
    }

    static void decode(File input, int duration, int width, int height, int count, Sink sink) throws IOException {
        decode(input, duration, width, height, count, new Crop(0, 0, 1, 1), sink);
    }

    static void decode(File input, int duration, int width, int height, int count, Crop crop, Sink sink) throws IOException {
        MediaExtractor source = new MediaExtractor();
        MediaCodec codec = null;
        try {
            source.setDataSource(input.getPath());
            int track = findVideo(source);
            MediaFormat format = source.getTrackFormat(track);
            source.selectTrack(track);
            int rotation = field(format, MediaFormat.KEY_ROTATION, 0);
            format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible);
            codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME));
            codec.configure(format, null, null, 0);
            codec.start();
            sendFrames(source, codec, duration, width, height, count, rotation, crop, sink);
        } finally {
            if (codec != null) codec.release();
            source.release();
        }
    }

    private static int findVideo(MediaExtractor source) {
        for (int track = 0; track < source.getTrackCount(); track++) {
            String mime = source.getTrackFormat(track).getString(MediaFormat.KEY_MIME);
            if (mime != null && mime.startsWith("video/")) return track;
        }
        throw new IllegalArgumentException("Missing video track");
    }

    private static void sendFrames(MediaExtractor source, MediaCodec codec, int duration, int width, int height,
                                   int count, int rotation, Crop crop, Sink sink) {
        Bitmap frame = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        int[] pixels = new int[width * height];
        int[] horizontal = new int[width], vertical = new int[height];
        MediaCodec.BufferInfo output = new MediaCodec.BufferInfo();
        MediaFormat outputFormat = null;
        int next = 0;
        boolean inputDone = false, decoded = false;
        long lastOutput = SystemClock.elapsedRealtime();
        try {
            while (next < count) {
                sink.checkActive();
                if (!inputDone) inputDone = enqueue(source, codec);
                int index = codec.dequeueOutputBuffer(output, 10_000);
                if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) outputFormat = codec.getOutputFormat();
                if (index < 0) {
                    if (SystemClock.elapsedRealtime() - lastOutput > 8000) {
                        throw new IllegalStateException("No decoded standby video frames");
                    }
                    continue;
                }
                lastOutput = SystemClock.elapsedRealtime();
                boolean ended = (output.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                try {
                    boolean draw = output.size > 0 && (!decoded || output.presentationTimeUs >= stamp(duration, next, count));
                    if (draw) {
                        try (Image image = codec.getOutputImage(index)) {
                            if (image == null || image.getPlanes().length != 3) {
                                throw new IllegalStateException("Decoder does not expose a YUV frame");
                            }
                            copyImage(image, outputFormat, rotation, crop, horizontal, vertical, pixels);
                        }
                        frame.setPixels(pixels, 0, width, 0, 0, width, height);
                        decoded = true;
                        do { sink.draw(next++, frame); }
                        while (next < count && output.presentationTimeUs >= stamp(duration, next, count));
                    }
                } finally { codec.releaseOutputBuffer(index, false); }
                if (ended) {
                    if (!decoded) throw new IllegalStateException("Empty standby video");
                    while (next < count) sink.draw(next++, frame);
                    return;
                }
            }
        } finally { frame.recycle(); }
    }

    private static long stamp(int duration, int index, int count) {
        return duration * 1000L * index / count;
    }

    private static boolean enqueue(MediaExtractor source, MediaCodec codec) {
        int index = codec.dequeueInputBuffer(0);
        if (index < 0) return false;
        ByteBuffer buffer = codec.getInputBuffer(index);
        if (buffer == null) throw new IllegalStateException("Missing decoder buffer");
        buffer.clear();
        int size = source.readSampleData(buffer, 0);
        if (size < 0) {
            codec.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
            return true;
        }
        codec.queueInputBuffer(index, 0, size, source.getSampleTime(), 0);
        source.advance();
        return false;
    }

    private static int field(MediaFormat format, String field, int fallback) {
        return format != null && format.containsKey(field) ? format.getInteger(field) : fallback;
    }

    private static void sampleAxis(int[] positions, double start, double span, int sourceSize, boolean reverse) {
        int end = sourceSize - 1;
        for (int i = 0; i < positions.length; i++) {
            int index = Math.min(end, (int) ((start + (i + 0.5) * span / positions.length) * sourceSize));
            positions[i] = reverse ? end - index : index;
        }
    }

    private static void copyImage(Image image, MediaFormat format, int rotation, Crop framing,
                                  int[] horizontal, int[] vertical, int[] pixels) {
        Rect crop = image.getCropRect();
        Image.Plane[] planes = image.getPlanes();
        ByteBuffer luma = planes[0].getBuffer(), chromaU = planes[1].getBuffer(), chromaV = planes[2].getBuffer();
        int lumaStart = luma.position(), uStart = chromaU.position(), vStart = chromaV.position();
        int lumaRow = planes[0].getRowStride(), uRow = planes[1].getRowStride(), vRow = planes[2].getRowStride();
        int lumaStep = planes[0].getPixelStride(), uStep = planes[1].getPixelStride(), vStep = planes[2].getPixelStride();
        int standard = field(format, MediaFormat.KEY_COLOR_STANDARD, MediaFormat.COLOR_STANDARD_BT709);
        boolean full = field(format, MediaFormat.KEY_COLOR_RANGE, MediaFormat.COLOR_RANGE_LIMITED) == MediaFormat.COLOR_RANGE_FULL;
        boolean bt709 = standard == MediaFormat.COLOR_STANDARD_BT709;
        int redV = full ? (bt709 ? 403 : 359) : (bt709 ? 459 : 409);
        int greenU = full ? (bt709 ? 48 : 88) : (bt709 ? 55 : 100);
        int greenV = full ? (bt709 ? 120 : 183) : (bt709 ? 136 : 208);
        int blueU = full ? (bt709 ? 475 : 454) : (bt709 ? 541 : 516);
        boolean swapped = rotation == 90 || rotation == 270;
        sampleAxis(horizontal, framing.left, framing.width, swapped ? crop.height() : crop.width(),
                rotation == 90 || rotation == 180);
        sampleAxis(vertical, framing.top, framing.height, swapped ? crop.width() : crop.height(),
                rotation == 180 || rotation == 270);
        int width = horizontal.length, height = vertical.length;
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                int sx = crop.left + (swapped ? vertical[y] : horizontal[x]);
                int sy = crop.top + (swapped ? horizontal[x] : vertical[y]);
                int yy = luma.get(lumaStart + sy * lumaRow + sx * lumaStep) & 255;
                int u = (chromaU.get(uStart + sy / 2 * uRow + sx / 2 * uStep) & 255) - 128;
                int v = (chromaV.get(vStart + sy / 2 * vRow + sx / 2 * vStep) & 255) - 128;
                int y256 = full ? yy * 256 : (yy - 16) * 298;
                pixels[y * width + x] = 0xff000000
                    | clamp(y256 + redV * v) << 16
                    | clamp(y256 - greenU * u - greenV * v) << 8
                    | clamp(y256 + blueU * u);
            }
        }
    }

    private static int clamp(int value) {
        return Math.max(0, Math.min(255, (value + 128) >> 8));
    }
}
