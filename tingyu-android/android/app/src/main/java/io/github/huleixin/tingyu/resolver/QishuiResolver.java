package io.github.huleixin.tingyu.resolver;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import io.github.huleixin.tingyu.playback.NativePlaylist;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

// android/app/src/main/java/io/github/huleixin/tingyu/resolver/QishuiResolver.java
/**
 * 汽水音乐的原生解析器 —— 从 {@code src/nativeBridge/api/qishui.js} 逐字段移植。
 *
 * <p><b>缺口同网易云</b>：取址链跑在 WebView（resolveAudio），冻结后只能 FALLBACK_TO_JS。
 *
 * <p><b>这是字节系车机开放协议（LunaOpenSDK），没有 X-Argus/X-Khronos 之类的设备风控签名</b>：
 * 全部签名要素是标准 ECDSA P-256（SHA256withECDSA，Java 平台原生支持）。
 * 移植的两条取址路径（qishui.js:429-476 platform + 890-951 resolveAudio）：
 * <ol>
 *   <li><b>匿名</b>：GET {@code open.qishui.com/api/luna/v1/platform/client/token/get/} 拿
 *       client_token → POST {@code open.douyin.com/api/luna/v1/platform/media/mget/}
 *       （access-token 头），免费曲目可取；</li>
 *   <li><b>登录</b>：会话 {ticket, guardKey(P-256 PKCS#8 PEM), guardCert, guardTsSign, userId,
 *       deviceId} 由 JS 从 localStorage qishuiSessionV1/qishuiDeviceId 同步进内存。请求头
 *       bd-ticket-guard-client-data = base64(JSON{ts_sign, req_content, req_sign, timestamp})，
 *       其中 req_sign = base64(SHA256withECDSA(私钥, "ticket=…&path=…&timestamp=…")) 的 DER 签名
 *       （qishui.js:197-218 qishuiGuardHeaders 的镜像 —— WebCrypto 出 raw r||s 需转 DER，
 *       Java 直接输出 DER，反而少一步）。</li>
 * </ol>
 *
 * <p><b>响应解析</b>（qishui.js:890-951）：track_entity.player_info 的 full → preview 两个变体；
 * video_model（JSON 字符串）→ video_list[]，跳过加密轨道，main_url 必须命中 19 个白名单 host，
 * 音质按 rank(full≤请求档) 取最高、码率其次；preview 不伪装成全曲，如实报 failure。
 * 加密轨道-only → 如实报 unsupported（解密被禁用，与前台一致）。
 */
public final class QishuiResolver implements SourceResolver {

    public static final String UA = "LunaOpenSDK/1.0.10";
    public static final String PREFIX = "/api/luna/v1/platform";

    static final String[] QISHUI_COMMON_KEYS = {
        "aid", "app_id", "app_name", "version_code", "version_name", "channel", "sdk_aid",
        "caller_name", "sdk_version_code", "sdk_version_name", "sdk_channel", "vehicle_type",
        "device_brand", "device_type", "device_platform", "resolution", "os_version", "ac",
    };
    static final String[] QISHUI_COMMON_VALUES = {
        "765213", "765213", "byte_autoservice_lite", "100010", "1.0.10", "bydSong", "753999",
        "luna_open_sdk", "100000100", "0.0.1", "Test", "BYD",
        "BYD", "BYD", "android", "1920x1080", "13", "wifi",
    };

    static final String[] MEDIA_HOSTS = {
        "365yg.com", "douyinvod.com", "douyinscdn.com", "bytefcdn.com", "bytecdn.cn", "byteicdn.com",
        "ibytedtos.com", "pstatp.com", "snssdk.com", "bytedance.com", "bytetos.com", "volcvideo.com",
        "volccdn.com", "volces.com", "volcengineapi.com", "douyin.com", "qishui.com", "zijieapi.com", "zjcdn.com",
    };

    private static final String[] AUTH_UPSTREAM_CODES = { "28001003", "28001007", "28001008", "10007" };

    private static final OkHttpClient CLIENT = new OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build();

    /** qishui.js:886 LEVELS + rank 的镜像。 */
    static final String[] LEVEL_ORDER = { "standard", "high", "lossless", "hires" };

    private final String sessionJson;

    public QishuiResolver(String sessionJson) {
        this.sessionJson = sessionJson == null ? "" : sessionJson.trim();
    }

    public static QishuiResolver fromCredentials() {
        return new QishuiResolver(ResolverCredentials.value("qishui", "session"));
    }

    static QishuiResolver fromPlaybackSession() {
        android.content.Context context = io.github.huleixin.tingyu.playback.PlaybackDiagnostics.contextOrNull();
        String session = io.github.huleixin.tingyu.FoliaNativePlugin.readSecureAuthItem(context, "qishuiSessionV1");
        String device = io.github.huleixin.tingyu.FoliaNativePlugin.readSecureAuthItem(context, "qishuiDeviceId");
        return new QishuiResolver(playbackSession(session, device,
            ResolverCredentials.value("qishui", "session"), System.currentTimeMillis()));
    }

    static String playbackSession(String stored, String device, String legacy, long now) {
        try {
            String raw = stored == null ? legacy : stored;
            if ((raw == null || raw.isEmpty()) && (device == null || device.isEmpty())) return "";
            org.json.JSONObject session = raw == null || raw.isEmpty()
                ? new org.json.JSONObject() : new org.json.JSONObject(raw);
            if (session.has("expiresAt") && session.optLong("expiresAt", 0) <= now)
                session = new org.json.JSONObject();
            if (device != null && !device.isEmpty()) session.put("deviceId", device);
            return session.toString();
        } catch (org.json.JSONException ignored) {
            return "";
        }
    }

    /** 匿名 client-token 通道恒可尝试（免费曲目）。 */
    public boolean canAttempt() {
        return true;
    }

    @Override public String id() {
        return "qishui";
    }

    @Override public boolean supports(String providerId) {
        return "qishui".equals(providerId);
    }

    private boolean loggedIn() {
        return !BodianResolver.jsonField(sessionJson, "ticket").isEmpty()
            && !BodianResolver.jsonField(sessionJson, "guardKey").isEmpty();
    }

    // ---------------------------------------------------------------- 公共 query 参数（qishui.js:255-266 镜像，纯函数）

    /** 进程级 19 位数字设备 id（qishui.js:248-253 createQishuiDeviceId；会话自带时优先）。 */
    private static final String DEVICE_ID = randomDeviceId();

    static String randomDeviceId() {
        java.util.Random random = new java.util.Random();
        StringBuilder out = new StringBuilder(19);
        out.append((char) ('1' + random.nextInt(9)));
        for (int i = 1; i < 19; i++) out.append((char) ('0' + random.nextInt(10)));
        return out.toString();
    }

    public static Map<String, String> commonParams(String deviceId) {
        Map<String, String> params = new LinkedHashMap<>();
        for (int i = 0; i < QISHUI_COMMON_KEYS.length; i++) params.put(QISHUI_COMMON_KEYS[i], QISHUI_COMMON_VALUES[i]);
        params.put("device_id", deviceId);
        params.put("did", deviceId);
        params.put("iid", deviceId);
        params.put("vehicle_id", "qishui-" + deviceId);
        params.put("_timestamp", String.valueOf(System.currentTimeMillis() / 1000L));
        params.put("_nonce", String.valueOf(new java.util.Random().nextInt(65536)));
        return params;
    }

    static String serializeQuery(Map<String, String> params) {
        StringBuilder out = new StringBuilder();
        for (Map.Entry<String, String> entry : params.entrySet()) {
            if (out.length() > 0) out.append('&');
            try {
                out.append(URLEncoder.encode(entry.getKey(), StandardCharsets.UTF_8.name()))
                    .append('=').append(URLEncoder.encode(entry.getValue(), StandardCharsets.UTF_8.name()));
            } catch (Exception error) {
                return "";
            }
        }
        return out.toString();
    }

    // ---------------------------------------------------------------- ticket-guard 签名（qishui.js:197-218 镜像，纯函数可测）

    /** ECDSA P-256 签名内容：qishui.js:205 的 content 格式。 */
    public static String guardContent(String ticket, String path, long timestampSeconds) {
        return "ticket=" + ticket + "&path=" + PREFIX + path + "&timestamp=" + timestampSeconds;
    }

    /** bd-ticket-guard-client-data 的 JSON（ts_sign/req_content/req_sign/timestamp）。 */
    public static String guardClientData(String tsSign, String reqSignBase64, long timestampSeconds) {
        try {
            return new org.json.JSONObject()
                .put("ts_sign", tsSign)
                .put("req_content", "ticket,path,timestamp")
                .put("req_sign", reqSignBase64)
                .put("timestamp", timestampSeconds)
                .toString();
        } catch (Exception error) {
            return "";
        }
    }

    /** PKCS#8 PEM → 私钥；签名 SHA256withECDSA（Java 直接输出 DER，正合 bd-ticket-guard 要求）。 */
    static byte[] signWithGuardKey(String pem, byte[] content) {
        try {
            String body = pem.replace("-----BEGIN PRIVATE KEY-----", "")
                .replace("-----END PRIVATE KEY-----", "")
                .replaceAll("\\s", "");
            byte[] der = Base64.getDecoder().decode(body);
            PrivateKey key = KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(der));
            Signature signature = Signature.getInstance("SHA256withECDSA");
            signature.initSign(key);
            signature.update(content);
            return signature.sign();
        } catch (Exception error) {
            return null;
        }
    }

    // ---------------------------------------------------------------- 响应解析（qishui.js:886-951 镜像，纯函数）

    /** 一个候选明文轨道。 */
    static final class Candidate {
        final String url;
        final String quality;
        final long bitrate;
        final boolean preview;

        Candidate(String url, String quality, long bitrate, boolean preview) {
            this.url = url;
            this.quality = quality;
            this.bitrate = bitrate;
            this.preview = preview;
        }
    }

    static int rankOf(String quality) {
        for (int i = 0; i < LEVEL_ORDER.length; i++) if (LEVEL_ORDER[i].equals(quality)) return i;
        return 0;
    }

    static String levelFor(String raw) {
        if ("medium".equals(raw)) return "standard";
        if ("higher".equals(raw) || "highest".equals(raw)) return "high";
        if ("lossless".equals(raw)) return "lossless";
        if ("hi_res".equals(raw)) return "hires";
        return "standard";
    }

    static boolean encrypted(org.json.JSONObject item) {
        org.json.JSONObject encryptInfo = item.optJSONObject("encrypt_info");
        if (encryptInfo != null
            && (encryptInfo.optBoolean("encrypt", false) || !encryptInfo.optString("spade_a", "").isEmpty())) {
            return true;
        }
        return item.has("PlayAuth") || item.optInt("Encrypt", 0) != 0;
    }

    /** mediaUrl 白名单校验（qishui.js:374-382）：必须 https 且命中 19 个可信 host。 */
    static boolean trustedMediaHost(String raw) {
        if (raw == null) return false;
        String url = raw.trim();
        if (!url.startsWith("https://")) return false;
        int schemeEnd = 8;
        int pathStart = url.indexOf('/', schemeEnd);
        String authority = pathStart < 0 ? url.substring(schemeEnd) : url.substring(schemeEnd, pathStart);
        int port = authority.indexOf(':');
        if (port >= 0) {
            String portText = authority.substring(port + 1);
            if (!portText.equals("443")) return false;
            authority = authority.substring(0, port);
        }
        if (authority.isEmpty()) return false;
        for (String host : MEDIA_HOSTS) {
            if (authority.equals(host) || authority.endsWith("." + host)) return true;
        }
        return false;
    }

    /** mget 响应里的 track_entity.player_info。 */
    static org.json.JSONObject playerInfoOf(String mgetBody) {
        if (mgetBody == null || mgetBody.isEmpty()) return null;
        try {
            org.json.JSONObject root = new org.json.JSONObject(mgetBody);
            org.json.JSONObject data = root.optJSONObject("data");
            org.json.JSONArray mediaList = data == null ? null : data.optJSONArray("media_list");
            org.json.JSONObject media = mediaList == null ? null : mediaList.optJSONObject(0);
            org.json.JSONObject track = media == null ? null : media.optJSONObject("track_entity");
            return track == null ? null : track.optJSONObject("player_info");
        } catch (Exception error) {
            return null;
        }
    }

    /**
     * video_model 的明文候选（qishui.js:910-918）。加密轨道跳过；白名单外 URL 丢弃；
     * preview 变体的候选带 preview 标记（不伪装成全曲）。
     */
    static java.util.List<Candidate> candidatesFromVideoModel(org.json.JSONObject player, String variant) {
        java.util.List<Candidate> out = new java.util.ArrayList<>();
        org.json.JSONObject variantInfo = player == null ? null : player.optJSONObject(variant);
        org.json.JSONObject modelInfo = variantInfo == null ? null : variantInfo.optJSONObject("video_model_info");
        if (modelInfo == null) return out;
        org.json.JSONArray videoList = videoListOf(modelInfo);
        if (videoList == null) return out;
        for (int i = 0; i < videoList.length(); i++) {
            org.json.JSONObject item = videoList.optJSONObject(i);
            if (item == null || encrypted(item)) continue;
            String url = item.optString("main_url", "");
            if (!trustedMediaHost(url)) continue;
            org.json.JSONObject meta = item.optJSONObject("video_meta");
            out.add(new Candidate(url, levelFor(meta == null ? "" : meta.optString("quality", "")),
                meta == null ? 0L : meta.optLong("bitrate", 0L), "preview".equals(variant)));
        }
        return out;
    }

    /** video_model 既可能是对象也可能是 JSON 字符串（qishui.js:910-913）。 */
    private static org.json.JSONArray videoListOf(org.json.JSONObject modelInfo) {
        Object model = modelInfo.opt("video_model");
        if (model instanceof org.json.JSONArray) return (org.json.JSONArray) model;
        if (model instanceof org.json.JSONObject) return ((org.json.JSONObject) model).optJSONArray("video_list");
        String text = modelInfo.optString("video_model", "");
        if (!text.isEmpty()) {
            try {
                org.json.JSONObject parsed = new org.json.JSONObject(text);
                return parsed.optJSONArray("video_list");
            } catch (Exception ignored) { }
        }
        return null;
    }

    static boolean protectedFullAudio(org.json.JSONObject player) {
        org.json.JSONObject model = player.optJSONObject("full").optJSONObject("video_model_info");
        org.json.JSONArray items = model == null ? null : videoListOf(model);
        if (items == null) return false;
        for (int i = 0; i < items.length(); i++) {
            org.json.JSONObject item = items.optJSONObject(i);
            if (item != null && encrypted(item)) return true;
        }
        return false;
    }

    /** url_player_info（AWS 签名 GetPlayInfo 的明文兜底，qishui.js:919-920）。 */
    static String urlPlayerInfoUrl(org.json.JSONObject player, String variant) {
        org.json.JSONObject variantInfo = player == null ? null : player.optJSONObject(variant);
        org.json.JSONObject modelInfo = variantInfo == null ? null : variantInfo.optJSONObject("video_model_info");
        String url = modelInfo == null ? "" : modelInfo.optString("url_player_info", "");
        return url.startsWith("https://") ? url : "";
    }

    /** GetPlayInfo 响应 → 候选（qishui.js:923-928：MainPlayUrl/Quality/Bitrate，Q 大写开头）。 */
    static java.util.List<Candidate> candidatesFromPlayInfoList(String body) {
        java.util.List<Candidate> out = new java.util.ArrayList<>();
        if (body == null || body.isEmpty()) return out;
        try {
            org.json.JSONObject root = new org.json.JSONObject(body);
            org.json.JSONArray list = null;
            org.json.JSONObject result = root.optJSONObject("Result");
            org.json.JSONObject resultData = result == null ? null : result.optJSONObject("Data");
            if (resultData != null) list = resultData.optJSONArray("PlayInfoList");
            if (list == null) {
                org.json.JSONObject data = root.optJSONObject("data");
                if (data != null) list = data.optJSONArray("PlayInfoList");
            }
            if (list == null) list = root.optJSONArray("PlayInfoList");
            if (list == null) return out;
            for (int i = 0; i < list.length(); i++) {
                org.json.JSONObject item = list.optJSONObject(i);
                if (item == null || encrypted(item)) continue;
                String url = item.optString("MainPlayUrl", "");
                if (!trustedMediaHost(url)) continue;
                out.add(new Candidate(url, levelFor(item.optString("Quality", "")),
                    item.optLong("Bitrate", 0L), false));
            }
        } catch (Exception ignored) { }
        return out;
    }

    /** 音质选取（qishui.js:936-937）：≤请求档里最高，其次码率；没有合规则的取全部最高。 */
    static Candidate pickCandidate(java.util.List<Candidate> candidates, String requestedQuality) {
        if (candidates == null || candidates.isEmpty()) return null;
        int requestedRank = rankOf(requestedQuality);
        Candidate best = null;
        int bestRank = -1;
        long bestBitrate = -1;
        for (Candidate candidate : candidates) {
            int candidateRank = rankOf(candidate.quality);
            if (candidateRank > requestedRank) candidateRank = requestedRank;
            if (best == null || candidateRank > bestRank
                || (candidateRank == bestRank && candidate.bitrate > bestBitrate)) {
                best = candidate;
                bestRank = candidateRank;
                bestBitrate = candidate.bitrate;
            }
        }
        return best;
    }

    // ---------------------------------------------------------------- resolve

    @Override
    public SourceResolution resolve(NativePlaylist.Track track, String quality) {
        if (!supports(track.providerId)) {
            return SourceResolution.unsupported("not a qishui track");
        }
        String mediaId = track.mediaId == null ? "" : track.mediaId.trim();
        if (mediaId.isEmpty() || mediaId.length() > 30 || !mediaId.matches("\\d+")) {
            return SourceResolution.failure("qishui track carries no valid media id");
        }
        String requested = quality == null ? "" : quality.trim().toLowerCase(java.util.Locale.US);
        if (!requested.matches("standard|high|lossless|hires")) requested = "high";
        try {
            String body = viaMget(mediaId);
            if (body == null) return SourceResolution.failure("qishui media/mget request failed");
            org.json.JSONObject player = playerInfoOf(body);
            if (player == null) {
                player = viaSearchPlayerInfo(track, mediaId);
            }
            if (player == null) {
                return SourceResolution.failure("qishui media/mget returned no player_info");
            }
            if (player.optJSONObject("full") == null)
                return SourceResolution.failure("qishui preview-only or full playback unavailable");
            java.util.List<Candidate> candidates = candidatesFromVideoModel(player, "full");
            // Even when video_model only exposes encrypted streams, url_player_info may still carry a plaintext tier.
            if (candidates.isEmpty()) {
                String playInfoUrl = urlPlayerInfoUrl(player, "full");
                if (!playInfoUrl.isEmpty()) {
                    Request request = new Request.Builder().url(playInfoUrl).header("user-agent", UA).get().build();
                    try (Response response = CLIENT.newCall(request).execute()) {
                        if (response.isSuccessful() && response.body() != null) {
                            candidates.addAll(candidatesFromPlayInfoList(response.body().string()));
                        }
                    }
                }
                if (candidates.isEmpty() && protectedFullAudio(player)) {
                    return SourceResolution.failure("qishui full audio is protected");
                }
            }
            Candidate best = pickCandidate(candidates, requested);
            if (best == null) {
                return SourceResolution.failure(
                    "qishui returned no playable plaintext audio (protected or preview-only track)");
            }
            if (best.preview) {
                return SourceResolution.failure("qishui preview-only (free audition refused)");
            }
            return SourceResolution.ok(best.url, best.quality, System.currentTimeMillis());
        } catch (AuthRequired error) {
            return SourceResolution.authRequired("qishui sign-in required (upstream " + error.upstream + ")");
        } catch (IOException error) {
            return SourceResolution.failure("qishui unreachable: " + error.getClass().getSimpleName());
        } catch (Exception error) {
            return SourceResolution.failure("qishui request failed: " + error.getClass().getSimpleName());
        }
    }

    private static final class AuthRequired extends RuntimeException {
        final String upstream;
        AuthRequired(String upstream) { super("auth"); this.upstream = upstream; }
    }

    /** Public/catalog requests use client_token (+ common_params.user_id); ticket-guard is only for /me/* & writes. */
    private String postPlatformPublic(String path, org.json.JSONObject body) throws IOException {
        String deviceId = BodianResolver.jsonField(sessionJson, "deviceId");
        if (deviceId.isEmpty() || !deviceId.matches("\\d{19}")) deviceId = DEVICE_ID;
        String userId = BodianResolver.jsonField(sessionJson, "userId");
        try {
            org.json.JSONObject common = body.optJSONObject("common_params");
            if (common == null) {
                common = new org.json.JSONObject();
                body.put("common_params", common);
            }
            if (!userId.isEmpty()) common.put("user_id", userId);
        } catch (Exception error) {
            throw new IOException("qishui body build failed");
        }
        for (int attempt = 0; attempt < 2; attempt++) {
            String url = "https://open.douyin.com" + PREFIX + path + "?" + serializeQuery(commonParams(deviceId));
            Request request = new Request.Builder().url(url)
                .header("user-agent", UA)
                .header("Content-Type", "application/json")
                .header("access-token", clientToken(deviceId))
                .post(RequestBody.create(body.toString(), MediaType.parse("application/json")))
                .build();
            try (Response response = CLIENT.newCall(request).execute()) {
                int status = response.code();
                if (status == 429) throw new IOException("qishui rate limited (HTTP 429)");
                if (status == 401 || status == 403) {
                    if (attempt == 0) {
                        invalidateClientToken();
                        continue;
                    }
                    throw new IOException("qishui HTTP " + status);
                }
                if (status < 200 || status >= 300) throw new IOException("qishui HTTP " + status);
                String text = response.body() == null ? "" : response.body().string();
                String err = upstreamErrorCode(text);
                if (!err.isEmpty()) {
                    if (("28001008".equals(err) || "28001003".equals(err)) && attempt == 0) {
                        invalidateClientToken();
                        continue;
                    }
                    throw new IllegalStateException("qishui gateway rejected client-token request (code " + err + ")");
                }
                return text;
            }
        }
        throw new IOException("qishui gateway retry exhausted");
    }

    /** mget 请求：固定走 client_token 通道（镜像 qishui-music-api@0.2.2），避免 ticket-guard 触发 28001003。 */
    private String viaMget(String mediaId) throws IOException {
        org.json.JSONObject body = new org.json.JSONObject();
        try {
            org.json.JSONArray mediaList = new org.json.JSONArray()
                .put(new org.json.JSONObject().put("id", mediaId).put("type", "track"));
            body.put("media_list", mediaList);
            body.put("card_context", new org.json.JSONObject());
        } catch (Exception error) {
            throw new IOException("qishui body build failed");
        }
        return postPlatformPublic("/media/mget/", body);
    }

    private org.json.JSONObject viaSearchPlayerInfo(NativePlaylist.Track track, String mediaId) {
        if (track == null) return null;
        String title = track.title == null ? "" : track.title.trim();
        String artist = track.artist == null ? "" : track.artist.trim();
        String queryText = (title + " " + artist).trim();
        if (queryText.isEmpty()) return null;
        try {
            String sid = java.util.UUID.randomUUID().toString();
            org.json.JSONObject body = new org.json.JSONObject()
                .put("q", queryText)
                .put("cursor", "0")
                .put("search_id", sid)
                .put("from_search_id", sid)
                .put("search_method", "input")
                .put("search_type", "track")
                .put("search_scene", "normal")
                .put("scene_name", "search")
                .put("ab_param", "")
                .put("last_viewed_media", new org.json.JSONObject());
            String searchBody = postPlatformPublic("/search/", body);
            return searchPlayerInfoOf(searchBody, mediaId);
        } catch (Exception ignored) {
            return null;
        }
    }

    static org.json.JSONObject searchPlayerInfoOf(String searchBody, String mediaId) {
        if (searchBody == null || searchBody.isEmpty() || mediaId == null || mediaId.isEmpty()) return null;
        try {
            org.json.JSONObject root = new org.json.JSONObject(searchBody);
            org.json.JSONObject data = root.optJSONObject("data");
            org.json.JSONArray groups = data == null ? null : data.optJSONArray("result_groups");
            if (groups == null || groups.length() == 0) return null;
            for (int g = 0; g < groups.length(); g++) {
                org.json.JSONObject group = groups.optJSONObject(g);
                org.json.JSONArray rows = group == null ? null : group.optJSONArray("data");
                if (rows == null) continue;
                for (int i = 0; i < rows.length(); i++) {
                    org.json.JSONObject row = rows.optJSONObject(i);
                    org.json.JSONObject entity = row == null ? null : row.optJSONObject("entity");
                    org.json.JSONObject item = entity == null ? null : entity.optJSONObject("track");
                    if (item == null && entity != null) item = entity.optJSONObject("track_entity");
                    if (item == null) continue;
                    org.json.JSONObject base = item.optJSONObject("base_info");
                    String id = base != null ? base.optString("id", item.optString("id", "")) : item.optString("id", "");
                    if (mediaId.equals(id)) {
                        org.json.JSONObject player = item.optJSONObject("player_info");
                        if (player != null) return player;
                    }
                }
            }
        } catch (Exception ignored) { }
        return null;
    }

    private static String upstreamErrorCode(String body) {
        if (body == null || body.isEmpty()) throw new IllegalStateException("empty body");
        try {
            org.json.JSONObject root = new org.json.JSONObject(body);
            long code = root.optLong("err_no", 0L);
            if (code == 0L) {
                org.json.JSONObject data = root.optJSONObject("data");
                if (data != null) code = data.optLong("error_code", 0L);
            }
            return code == 0L ? "" : String.valueOf(code);
        } catch (Exception error) {
            throw new IllegalStateException("qishui response is not JSON");
        }
    }

    private static void invalidateClientToken() {
        cachedClientToken = "";
        clientTokenAt = 0L;
    }

    /** 匿名 client token（qishui.js:429-444）；进程内缓存，28001008 时由调用方感知失败。 */
    private static volatile String cachedClientToken = "";
    private static volatile long clientTokenAt = 0L;

    private static String clientToken(String deviceId) throws IOException {
        if (!cachedClientToken.isEmpty() && System.currentTimeMillis() - clientTokenAt < 30L * 60_000L) {
            return cachedClientToken;
        }
        String url = "https://open.qishui.com" + PREFIX + "/client/token/get/?"
            + serializeQuery(commonParams(deviceId)) + "&trigger_type=cold_start";
        Request request = new Request.Builder().url(url).header("user-agent", UA).get().build();
        try (Response response = CLIENT.newCall(request).execute()) {
            if (response.code() == 401 || response.code() == 403) throw new AuthRequired("HTTP " + response.code());
            if (!response.isSuccessful()) throw new IOException("qishui client token HTTP " + response.code());
            String body = response.body() == null ? "" : response.body().string();
            org.json.JSONObject root = new org.json.JSONObject(body);
            String token = root.optString("client_token", "");
            if (token.isEmpty() && root.optJSONObject("data") != null) {
                token = root.optJSONObject("data").optString("client_token", "");
            }
            if (token.isEmpty()) throw new IOException("qishui client token missing");
            cachedClientToken = token;
            clientTokenAt = System.currentTimeMillis();
            return token;
        } catch (AuthRequired error) {
            throw error;
        } catch (IOException error) {
            throw error;
        } catch (Exception error) {
            throw new IOException("qishui client token failed: " + error.getClass().getSimpleName());
        }
    }

    /** 诊断用：只说通道形态。 */
    public String describe() {
        return "qishui{" + (loggedIn() ? "signed-in-client-token" : "client-token") + "}";
    }

    /** 原生后台获取汽水音乐原曲歌词（复用 viaMget 与 display_info.lyric_info）。 */
    public static PlatformLyricResult fetchLyric(String mediaId) {
        String id = mediaId == null ? "" : mediaId.trim();
        if (id.isEmpty()) return PlatformLyricResult.incomplete("qishui");
        try {
            QishuiResolver resolver = fromPlaybackSession();
            String raw = resolver.viaMget(id);
            org.json.JSONObject root = new org.json.JSONObject(raw);
            org.json.JSONArray media = root.optJSONArray("media");
            if (media == null || media.length() == 0) {
                org.json.JSONObject data = root.optJSONObject("data");
                if (data != null) media = data.optJSONArray("media");
            }
            if (media == null || media.length() == 0) return PlatformLyricResult.miss("qishui", 200);
            org.json.JSONObject first = media.optJSONObject(0);
            org.json.JSONObject track = first != null && first.optJSONObject("track") != null ? first.optJSONObject("track") : first;
            org.json.JSONObject displayInfo = track == null ? null : track.optJSONObject("display_info");
            org.json.JSONObject lyricInfo = displayInfo == null ? null : displayInfo.optJSONObject("lyric_info");
            if (lyricInfo == null) return PlatformLyricResult.miss("qishui", 200);
            String lrc = lyricInfo.optString("content", lyricInfo.optString("lyric", lyricInfo.optString("lrc", ""))).trim();
            if (lrc.isEmpty()) {
                org.json.JSONArray sentences = lyricInfo.optJSONArray("sentences");
                if (sentences != null && sentences.length() > 0) {
                    StringBuilder sb = new StringBuilder();
                    for (int i = 0; i < sentences.length(); i++) {
                        org.json.JSONObject s = sentences.optJSONObject(i);
                        if (s == null) continue;
                        long startMs = Math.max(0L, s.optLong("start_ms", s.optLong("startMs", 0L)));
                        String text = s.optString("text", "").trim();
                        if (text.isEmpty()) continue;
                        long totalSec = startMs / 1000L;
                        long min = totalSec / 60L;
                        long sec = totalSec % 60L;
                        long ms = startMs % 1000L;
                        sb.append(String.format(java.util.Locale.US, "[%02d:%02d.%03d]%s\n", min, sec, ms, text));
                    }
                    lrc = sb.toString().trim();
                }
            }
            if (lrc.isEmpty()) return PlatformLyricResult.miss("qishui", 200);
            return PlatformLyricResult.ok(lrc, "", "", "qishui", 200);
        } catch (AuthRequired error) {
            return PlatformLyricResult.networkError("qishui", 401);
        } catch (IOException error) {
            String msg = error.getMessage() == null ? "" : error.getMessage();
            if (msg.contains("429")) return PlatformLyricResult.rateLimited("qishui", 429);
            return PlatformLyricResult.networkError("qishui", -1);
        } catch (Exception error) {
            return PlatformLyricResult.networkError("qishui", -1);
        }
    }
}
