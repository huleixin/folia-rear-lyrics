package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.Spatializer;
import android.os.Build;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Android 原生杜比音频（AC-3 / E-AC-3 / E-AC-3 JOC / AC-4）兼容能力检测器。
 *
 * 严格区分三件事：
 * 1. 解码器支持（MediaCodecList 存在对应 MIME 解码器）；
 * 2. 普通兼容播放（设备可解码 E-AC-3 / JOC 并下混为立体声 PCM 输出，但不具备 Atmos 渲染路径）；
 * 3. Atmos 空间渲染（外接设备支持 E-AC-3 JOC / AC-4 Direct Bitstream 直通，或 Android 13+ Spatializer 已启用且可空间化）。
 *
 * 绝不把普通 E-AC-3 解码成功误判为完整 Atmos 渲染。
 */
final class DolbyAudioCapabilities {

    static final String MIME_AC3 = "audio/ac3";
    static final String MIME_EAC3 = "audio/eac3";
    static final String MIME_EAC3_JOC = "audio/eac3-joc";
    static final String MIME_AC4 = "audio/ac4";

    static final class CodecSupport {
        final boolean supported;
        final boolean hardware;
        final boolean software;
        final List<String> decoderNames;

        CodecSupport(boolean supported, boolean hardware, boolean software, List<String> decoderNames) {
            this.supported = supported;
            this.hardware = hardware;
            this.software = software;
            this.decoderNames = decoderNames;
        }

        JSObject toJson() {
            JSObject obj = new JSObject();
            obj.put("supported", supported);
            obj.put("hardware", hardware);
            obj.put("software", software);
            org.json.JSONArray names = new org.json.JSONArray();
            for (String name : decoderNames) names.put(name);
            obj.put("decoders", names);
            return obj;
        }
    }

    static final class Report {
        final CodecSupport ac3;
        final CodecSupport eac3;
        final CodecSupport eac3Joc;
        final CodecSupport ac4;
        final String outputRoute;
        final boolean deviceAdvertisesEac3;
        final boolean deviceAdvertisesEac3Joc;
        final boolean deviceAdvertisesAc4;
        final boolean directEac3Supported;
        final boolean directJocSupported;
        final boolean directAc4Supported;
        final boolean spatializerAvailable;
        final boolean spatializerEnabled;
        final boolean spatializerCanSpatializeMultichannel;
        /** "atmos-spatial" | "compatible-stereo" | "unsupported" */
        final String renderMode;
        final boolean canPlayDolby;
        final boolean atmosRendering;
        final String summary;

        Report(
            CodecSupport ac3,
            CodecSupport eac3,
            CodecSupport eac3Joc,
            CodecSupport ac4,
            String outputRoute,
            boolean deviceAdvertisesEac3,
            boolean deviceAdvertisesEac3Joc,
            boolean deviceAdvertisesAc4,
            boolean directEac3Supported,
            boolean directJocSupported,
            boolean directAc4Supported,
            boolean spatializerAvailable,
            boolean spatializerEnabled,
            boolean spatializerCanSpatializeMultichannel
        ) {
            this.ac3 = ac3;
            this.eac3 = eac3;
            this.eac3Joc = eac3Joc;
            this.ac4 = ac4;
            this.outputRoute = outputRoute;
            this.deviceAdvertisesEac3 = deviceAdvertisesEac3;
            this.deviceAdvertisesEac3Joc = deviceAdvertisesEac3Joc;
            this.deviceAdvertisesAc4 = deviceAdvertisesAc4;
            this.directEac3Supported = directEac3Supported;
            this.directJocSupported = directJocSupported;
            this.directAc4Supported = directAc4Supported;
            this.spatializerAvailable = spatializerAvailable;
            this.spatializerEnabled = spatializerEnabled;
            this.spatializerCanSpatializeMultichannel = spatializerCanSpatializeMultichannel;

            boolean anyDecoder = eac3Joc.supported || eac3.supported || ac4.supported || ac3.supported;
            boolean hasAtmosDecoderOrBitstream = eac3Joc.supported || ac4.supported || directJocSupported || directAc4Supported || deviceAdvertisesEac3Joc || deviceAdvertisesAc4;
            boolean hasAtmosPath = directJocSupported
                || directAc4Supported
                || deviceAdvertisesEac3Joc
                || deviceAdvertisesAc4
                || (spatializerAvailable && spatializerEnabled && spatializerCanSpatializeMultichannel);

            if (hasAtmosDecoderOrBitstream && hasAtmosPath) {
                this.renderMode = "atmos-spatial";
                this.canPlayDolby = true;
                this.atmosRendering = true;
                this.summary = directJocSupported || directAc4Supported
                    ? "支持杜比全景声直通渲染（" + outputRoute + "）"
                    : "支持杜比全景声空间化渲染（" + outputRoute + "）";
            } else if (anyDecoder) {
                this.renderMode = "compatible-stereo";
                this.canPlayDolby = true;
                this.atmosRendering = false;
                this.summary = "设备可解码 E-AC-3/杜比音轨并兼容播放，当前输出路径仅立体声下混（非完整 Atmos 渲染）";
            } else {
                this.renderMode = "unsupported";
                this.canPlayDolby = false;
                this.atmosRendering = false;
                this.summary = "设备缺少 E-AC-3 / E-AC-3 JOC / AC-4 解码器";
            }
        }

        JSObject toJson() {
            JSObject codecs = new JSObject();
            codecs.put("ac3", ac3.toJson());
            codecs.put("eac3", eac3.toJson());
            codecs.put("eac3Joc", eac3Joc.toJson());
            codecs.put("ac4", ac4.toJson());

            JSObject out = new JSObject();
            out.put("renderMode", renderMode);
            out.put("canPlayDolby", canPlayDolby);
            out.put("atmosRendering", atmosRendering);
            out.put("summary", summary);
            out.put("outputRoute", outputRoute);
            out.put("deviceAdvertisesEac3", deviceAdvertisesEac3);
            out.put("deviceAdvertisesEac3Joc", deviceAdvertisesEac3Joc);
            out.put("deviceAdvertisesAc4", deviceAdvertisesAc4);
            out.put("directEac3Supported", directEac3Supported);
            out.put("directJocSupported", directJocSupported);
            out.put("directAc4Supported", directAc4Supported);
            out.put("spatializerAvailable", spatializerAvailable);
            out.put("spatializerEnabled", spatializerEnabled);
            out.put("spatializerCanSpatializeMultichannel", spatializerCanSpatializeMultichannel);
            out.put("codecs", codecs);
            out.put("checkedAtMs", System.currentTimeMillis());
            return out;
        }
    }

    private DolbyAudioCapabilities() {}

    static Report inspect(Context context) {
        MediaCodecInfo[] infos;
        try {
            infos = new MediaCodecList(MediaCodecList.ALL_CODECS).getCodecInfos();
        } catch (Throwable ignored) {
            infos = new MediaCodecInfo[0];
        }
        CodecSupport ac3 = inspectCodec(infos, MIME_AC3);
        CodecSupport eac3 = inspectCodec(infos, MIME_EAC3);
        CodecSupport eac3Joc = inspectCodec(infos, MIME_EAC3_JOC);
        CodecSupport ac4 = inspectCodec(infos, MIME_AC4);

        AudioManager audioManager = context != null
            ? (AudioManager) context.getApplicationContext().getSystemService(Context.AUDIO_SERVICE)
            : null;

        String outputRoute = "内置扬声器";
        boolean advEac3 = false;
        boolean advJoc = false;
        boolean advAc4 = false;

        if (audioManager != null) {
            AudioDeviceInfo[] outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
            outputRoute = describePrimaryOutputRoute(outputs);
            for (AudioDeviceInfo dev : outputs) {
                if (!dev.isSink()) continue;
                int[] encodings = dev.getEncodings();
                for (int enc : encodings) {
                    if (enc == AudioFormat.ENCODING_E_AC3) advEac3 = true;
                    if (enc == AudioFormat.ENCODING_E_AC3_JOC) advJoc = true;
                    if (enc == AudioFormat.ENCODING_AC4) advAc4 = true;
                }
            }
        }

        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build();

        boolean directEac3 = checkDirectSupport(audioManager, attrs, AudioFormat.ENCODING_E_AC3, AudioFormat.CHANNEL_OUT_5POINT1);
        boolean directJoc = checkDirectSupport(audioManager, attrs, AudioFormat.ENCODING_E_AC3_JOC, AudioFormat.CHANNEL_OUT_5POINT1);
        boolean directAc4 = checkDirectSupport(audioManager, attrs, AudioFormat.ENCODING_AC4, AudioFormat.CHANNEL_OUT_5POINT1);

        boolean spatAvail = false;
        boolean spatEnabled = false;
        boolean spatCan = false;
        if (audioManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                Spatializer spatializer = audioManager.getSpatializer();
                if (spatializer != null) {
                    spatAvail = spatializer.isAvailable()
                        && spatializer.getImmersiveAudioLevel() != Spatializer.SPATIALIZER_IMMERSIVE_LEVEL_NONE;
                    spatEnabled = spatializer.isEnabled();
                    AudioFormat multiPcm = new AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(48000)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_5POINT1)
                        .build();
                    spatCan = spatializer.canBeSpatialized(attrs, multiPcm);
                }
            } catch (Throwable ignored) {
                // Keep defaults when device OEM restricts Spatializer query.
            }
        }

        return new Report(
            ac3, eac3, eac3Joc, ac4,
            outputRoute,
            advEac3, advJoc, advAc4,
            directEac3, directJoc, directAc4,
            spatAvail, spatEnabled, spatCan
        );
    }

    static CodecSupport inspectCodec(MediaCodecInfo[] infos, String targetMime) {
        if (infos == null || targetMime == null) {
            return new CodecSupport(false, false, false, List.of());
        }
        boolean hardware = false;
        boolean software = false;
        Set<String> names = new LinkedHashSet<>();
        for (MediaCodecInfo info : infos) {
            if (info == null || info.isEncoder()) continue;
            for (String type : info.getSupportedTypes()) {
                if (!targetMime.equalsIgnoreCase(type)) continue;
                String name = info.getName();
                names.add(name);
                if (isSoftwareDecoder(info)) software = true;
                else hardware = true;
            }
        }
        return new CodecSupport(!names.isEmpty(), hardware, software, new ArrayList<>(names));
    }

    private static boolean isSoftwareDecoder(MediaCodecInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return info.isSoftwareOnly();
        }
        String lower = info.getName().toLowerCase(Locale.ROOT);
        return lower.startsWith("omx.google.") || lower.startsWith("c2.android.");
    }

    private static boolean checkDirectSupport(
        AudioManager audioManager,
        AudioAttributes attrs,
        int encoding,
        int channelMask
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false;
        try {
            AudioFormat format = new AudioFormat.Builder()
                .setEncoding(encoding)
                .setSampleRate(48000)
                .setChannelMask(channelMask)
                .build();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && audioManager != null) {
                int support = AudioManager.getDirectPlaybackSupport(format, attrs);
                return support != AudioManager.DIRECT_PLAYBACK_NOT_SUPPORTED;
            }
            return AudioTrack.isDirectPlaybackSupported(format, attrs);
        } catch (Throwable ignored) {
            return false;
        }
    }

    static String describePrimaryOutputRoute(AudioDeviceInfo[] devices) {
        if (devices == null || devices.length == 0) return "内置扬声器";
        boolean hasHdmi = false;
        boolean hasUsb = false;
        boolean hasBluetooth = false;
        boolean hasWired = false;
        for (AudioDeviceInfo dev : devices) {
            if (dev == null || !dev.isSink()) continue;
            int type = dev.getType();
            if (type == AudioDeviceInfo.TYPE_HDMI || type == AudioDeviceInfo.TYPE_HDMI_ARC || type == AudioDeviceInfo.TYPE_HDMI_EARC) {
                hasHdmi = true;
            } else if (type == AudioDeviceInfo.TYPE_USB_DEVICE || type == AudioDeviceInfo.TYPE_USB_HEADSET || type == AudioDeviceInfo.TYPE_USB_ACCESSORY) {
                hasUsb = true;
            } else if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || type == AudioDeviceInfo.TYPE_BLE_HEADSET || type == AudioDeviceInfo.TYPE_BLE_SPEAKER) {
                hasBluetooth = true;
            } else if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES) {
                hasWired = true;
            }
        }
        if (hasHdmi) return "HDMI / ARC 外接设备";
        if (hasUsb) return "USB 音频设备";
        if (hasWired) return "有线耳机";
        if (hasBluetooth) return "蓝牙音频设备";
        return "内置扬声器";
    }
}
