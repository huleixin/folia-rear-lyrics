package io.github.huleixin.tingyu.playback;

import android.media.MediaFormat;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import com.getcapacitor.JSObject;
import java.nio.ByteBuffer;
import org.json.JSONObject;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/SourceAudioFormat.java
final class SourceAudioFormat {
    private SourceAudioFormat() {}

    static JSObject fromSelectedTrack(Format format) {
        if (format == null || format.sampleMimeType == null || !format.sampleMimeType.startsWith("audio/")) return null;
        JSObject result = new JSObject().put("mime", format.sampleMimeType);
        if (format.codecs != null) result.put("codecs", format.codecs);
        if (format.containerMimeType != null) result.put("container", format.containerMimeType);
        if (format.sampleRate > 0) result.put("sampleRate", format.sampleRate);
        if (format.channelCount > 0) result.put("channels", format.channelCount);
        if (format.averageBitrate > 0) result.put("bitrate", format.averageBitrate);
        if ("audio/flac".equals(format.sampleMimeType) && !format.initializationData.isEmpty()) {
            int bits = flacDepth(format.initializationData.get(0), format.sampleRate);
            if (bits > 0) result.put("bitsPerSample", bits);
        } else if ("audio/alac".equals(format.sampleMimeType)) {
            AlacDecoder.Config config=AlacDecoder.Config.from(format);
            if(config!=null)result.put("bitsPerSample",config.bits);
        } else if ("audio/raw".equals(format.sampleMimeType) && isWavContainer(format.containerMimeType)) {
            int bits = pcmBitDepth(format.pcmEncoding);
            if (bits > 0) result.put("bitsPerSample", bits);
        }
        return result;
    }

    private static boolean isWavContainer(String containerMimeType) {
        if (containerMimeType == null) return false;
        String lower = containerMimeType.toLowerCase(java.util.Locale.ROOT);
        return lower.contains("wav") || lower.contains("wave");
    }

    static int pcmBitDepth(int pcmEncoding) {
        switch (pcmEncoding) {
            case C.ENCODING_PCM_8BIT: return 8;
            case C.ENCODING_PCM_16BIT: return 16;
            case C.ENCODING_PCM_24BIT:
            case C.ENCODING_PCM_24BIT_BIG_ENDIAN: return 24;
            case C.ENCODING_PCM_32BIT:
            case C.ENCODING_PCM_32BIT_BIG_ENDIAN:
            case C.ENCODING_PCM_FLOAT: return 32;
            default: return 0;
        }
    }

    static JSONObject fromExtractor(MediaFormat format) throws org.json.JSONException {
        String mime = format.getString(MediaFormat.KEY_MIME);
        JSONObject result = new JSONObject().put("mime", mime);
        int rate = positive(format, MediaFormat.KEY_SAMPLE_RATE);
        int channels = positive(format, MediaFormat.KEY_CHANNEL_COUNT);
        int bitrate = positive(format, MediaFormat.KEY_BIT_RATE);
        if (rate > 0) result.put("sampleRate", rate);
        if (channels > 0) result.put("channels", channels);
        if (bitrate > 0) result.put("bitrate", bitrate);
        if ("audio/flac".equals(mime) && format.containsKey("csd-0")) {
            ByteBuffer data = format.getByteBuffer("csd-0");
            if (data != null && data.remaining() <= 128) {
                byte[] header = new byte[data.remaining()];
                data.duplicate().get(header);
                int bits = flacDepth(header, rate);
                if (bits > 0) result.put("bitsPerSample", bits);
            }
        }
        return result;
    }

    private static int positive(MediaFormat format, String key) {
        return format.containsKey(key) ? Math.max(0, format.getInteger(key)) : 0;
    }

    static JSONObject clean(JSONObject legacy) throws org.json.JSONException {
        JSONObject safe = new JSONObject();
        for (String field : new String[]{"mime","container","codecs"}) {
            String value = legacy.optString(field);
            if (value.matches("[a-zA-Z0-9_.+/-]{1,80}")) safe.put(field,value);
        }
        for (String field : new String[]{"sampleRate","channels","bitrate","bitsPerSample"}) {
            int value = legacy.optInt(field);
            if (value > 0) safe.put(field,value);
        }
        return safe;
    }

    /** STREAMINFO may have a native FLAC marker and metadata-block header or be bare codec data. */
    static int flacDepth(byte[] data, int expectedRate) {
        int offset;
        if (data.length == 34) offset = 0;
        else if (data.length >= 42 && data[0] == 'f' && data[1] == 'L' && data[2] == 'a' && data[3] == 'C'
                && (data[4] & 127) == 0 && data[5] == 0 && data[6] == 0 && data[7] == 34) offset = 8;
        else return 0;
        int rate = ((data[offset + 10] & 255) << 12) | ((data[offset + 11] & 255) << 4) | ((data[offset + 12] & 255) >> 4);
        if (expectedRate <= 0 || rate != expectedRate) return 0;
        int bits = (((data[offset + 12] & 1) << 4) | ((data[offset + 13] & 255) >> 4)) + 1;
        return bits >= 4 ? bits : 0;
    }
}
