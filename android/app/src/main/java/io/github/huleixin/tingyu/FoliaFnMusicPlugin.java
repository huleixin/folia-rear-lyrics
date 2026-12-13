package io.github.huleixin.tingyu;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Iterator;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * 飞牛音乐（fnOS 官方音乐服务器）的安卓桥 —— electron/fnmusic/fnmusicApiBridge.cjs 的安卓版。
 *
 * 为什么需要原生桥：飞牛音乐靠 {@code Cookie: music-token=} 认证，浏览器 fetch 不允许设置
 * Cookie 头，跨域还被 CORS 拦；NAS 多半是私网自签名 HTTPS。
 *
 * 与上游相比的安全适配：
 * 服务器地址与凭据使用 Android Keystore AES-256-GCM 加密存放在应用私有 SharedPreferences 中，
 * 若检测到旧明文键则自动迁移并清除明文；公网与 FN Connect 中继域名严格校验 TLS 证书，
 * 仅局域网私网地址允许自签名证书；播放与封面通过 127.0.0.1 随机 token 路径回环代理透传 Cookie 与 Range。
 */
@CapacitorPlugin(name = "FoliaFnMusic")
public class FoliaFnMusicPlugin extends Plugin {
    private static final String TAG = "FnMusic";
    private static final String LEGACY_PREFS = "folia-fnmusic";
    private static final String SECURE_PREFS = "tingyu-fnmusic-secure";
    private static final String SECURE_KEY_ALIAS = "tingyu_fnmusic_auth_v1";
    private static final int GCM_IV_BYTES = 12;
    private static final int GCM_TAG_BITS = 128;

    private static final String KEY_BASE = "base";
    private static final String KEY_USERNAME = "username";
    private static final String KEY_TOKEN = "token";
    private static final String KEY_USER_ID = "userId";
    private static final String KEY_NICKNAME = "nickname";
    private static final String KEY_DEVICE = "deviceId";
    private static final String[] ALL_KEYS = {
        KEY_BASE, KEY_USERNAME, KEY_TOKEN, KEY_USER_ID, KEY_NICKNAME, KEY_DEVICE
    };

    private static final long TIMEOUT_MS = 12_000L;
    private static final MediaType JSON = MediaType.parse("application/json; charset=utf-8");
    /** FN Connect 中继：登录框整段只填一个 FN ID 时解析成 https://<fnid>.<域名>。 */
    private static final String[] RELAY_DOMAINS = { "5ddd.com", "fnos.net" };
    private static final String RELAY_COOKIE_DOMAIN = "fnos.net";
    private static final String RELAY_COOKIE = "mode=relay";
    private static final java.util.regex.Pattern FN_ID = java.util.regex.Pattern.compile(
        "^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$",
        java.util.regex.Pattern.CASE_INSENSITIVE
    );

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final SecureRandom random = new SecureRandom();
    private final Object storageLock = new Object();
    private OkHttpClient strictClient;
    private OkHttpClient privateClient;
    private FnMusicProxy proxy;
    private volatile boolean legacyMigrated = false;

    private static SecretKey getOrCreateSecretKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        Key existing = keyStore.getKey(SECURE_KEY_ALIAS, null);
        if (existing instanceof SecretKey) {
            return (SecretKey) existing;
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(
            SECURE_KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }

    private SharedPreferences securePrefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(SECURE_PREFS, Context.MODE_PRIVATE);
    }

    private SharedPreferences legacyPrefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE);
    }

    private void ensureLegacyMigrated(Context context) {
        if (legacyMigrated || context == null) return;
        synchronized (storageLock) {
            if (legacyMigrated) return;
            SharedPreferences legacy = legacyPrefs(context);
            SharedPreferences.Editor clear = legacy.edit();
            boolean hadAny = false;
            for (String key : ALL_KEYS) {
                String value = legacy.getString(key, null);
                if (value != null && !value.isEmpty() && readSecureRaw(context, key) == null) {
                    writeSecureInternal(context, key, value);
                }
                if (legacy.contains(key)) {
                    clear.remove(key);
                    hadAny = true;
                }
            }
            if (hadAny) clear.commit();
            legacyMigrated = true;
        }
    }

    private String readSecureRaw(Context context, String key) {
        if (context == null || key == null) return null;
        try {
            String encoded = securePrefs(context).getString(key, null);
            if (encoded == null || encoded.isEmpty()) return null;
            byte[] payload = Base64.decode(encoded, Base64.NO_WRAP);
            if (payload.length <= GCM_IV_BYTES) return null;
            byte[] iv = Arrays.copyOfRange(payload, 0, GCM_IV_BYTES);
            byte[] cipherText = Arrays.copyOfRange(payload, GCM_IV_BYTES, payload.length);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), new GCMParameterSpec(GCM_TAG_BITS, iv));
            return new String(cipher.doFinal(cipherText), StandardCharsets.UTF_8);
        } catch (Exception error) {
            return null;
        }
    }

    private boolean writeSecureInternal(Context context, String key, String value) {
        if (context == null || key == null) return false;
        if (value == null) {
            return securePrefs(context).edit().remove(key).commit();
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey());
            byte[] iv = cipher.getIV();
            byte[] cipherText = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            byte[] payload = new byte[iv.length + cipherText.length];
            System.arraycopy(iv, 0, payload, 0, iv.length);
            System.arraycopy(cipherText, 0, payload, iv.length, cipherText.length);
            String encoded = Base64.encodeToString(payload, Base64.NO_WRAP);
            return securePrefs(context).edit().putString(key, encoded).commit();
        } catch (Exception error) {
            Log.w(TAG, "Failed to encrypt credential field: " + key, error);
            return false;
        }
    }

    private String getSecure(String key) {
        Context context = getContext();
        if (context == null) return null;
        ensureLegacyMigrated(context);
        synchronized (storageLock) {
            return readSecureRaw(context, key);
        }
    }

    private boolean hasSecure(String key) {
        String value = getSecure(key);
        return value != null && !value.isEmpty();
    }

    private void putSecureBatch(String base, String username, String token, String userId, String nickname) {
        Context context = getContext();
        if (context == null) return;
        ensureLegacyMigrated(context);
        synchronized (storageLock) {
            writeSecureInternal(context, KEY_BASE, base);
            writeSecureInternal(context, KEY_USERNAME, username);
            writeSecureInternal(context, KEY_TOKEN, token);
            writeSecureInternal(context, KEY_USER_ID, userId);
            writeSecureInternal(context, KEY_NICKNAME, nickname);
        }
    }

    private void clearSessionCredentials() {
        Context context = getContext();
        if (context == null) return;
        synchronized (storageLock) {
            securePrefs(context).edit()
                .remove(KEY_BASE)
                .remove(KEY_USERNAME)
                .remove(KEY_TOKEN)
                .remove(KEY_USER_ID)
                .remove(KEY_NICKNAME)
                .commit();
            legacyPrefs(context).edit()
                .remove(KEY_BASE)
                .remove(KEY_USERNAME)
                .remove(KEY_TOKEN)
                .remove(KEY_USER_ID)
                .remove(KEY_NICKNAME)
                .commit();
        }
    }

    private static OkHttpClient build(boolean trustAnyCertificate) {
        OkHttpClient.Builder builder = new OkHttpClient.Builder()
            .followRedirects(true)
            .followSslRedirects(true)
            .connectTimeout(TIMEOUT_MS, java.util.concurrent.TimeUnit.MILLISECONDS)
            .readTimeout(TIMEOUT_MS, java.util.concurrent.TimeUnit.MILLISECONDS)
            .writeTimeout(TIMEOUT_MS, java.util.concurrent.TimeUnit.MILLISECONDS);
        if (trustAnyCertificate) {
            try {
                TrustManager[] trustAll = new TrustManager[] { new X509TrustManager() {
                    @Override public void checkClientTrusted(java.security.cert.X509Certificate[] chain, String authType) { }
                    @Override public void checkServerTrusted(java.security.cert.X509Certificate[] chain, String authType) { }
                    @Override public java.security.cert.X509Certificate[] getAcceptedIssuers() { return new java.security.cert.X509Certificate[0]; }
                } };
                SSLContext context = SSLContext.getInstance("TLS");
                context.init(null, trustAll, new SecureRandom());
                builder.sslSocketFactory(context.getSocketFactory(), (X509TrustManager) trustAll[0]);
                builder.hostnameVerifier((hostname, session) -> true);
            } catch (Throwable error) {
                Log.w(TAG, "无法为私网地址放宽证书校验", error);
            }
        }
        return builder.build();
    }

    /** 只有私网地址（局域网自签名 NAS）放宽证书；公网必须严格校验，防止中间人拿到 token。 */
    static boolean isPrivateHost(String hostname) {
        String host = hostname == null ? "" : hostname.toLowerCase(Locale.ROOT).replaceAll("^\\[|\\]$", "");
        if (host.equals("localhost") || host.endsWith(".local")) return true;
        String[] parts = host.split("\\.");
        if (parts.length != 4) return false;
        int[] octets = new int[4];
        for (int i = 0; i < 4; i++) {
            try { octets[i] = Integer.parseInt(parts[i]); } catch (NumberFormatException error) { return false; }
            if (octets[i] < 0 || octets[i] > 255) return false;
        }
        if (octets[0] == 127 || octets[0] == 10) return true;
        if (octets[0] == 192 && octets[1] == 168) return true;
        if (octets[0] == 172 && octets[1] >= 16 && octets[1] <= 31) return true;
        if (octets[0] == 169 && octets[1] == 254) return true;
        if (octets[0] == 100 && octets[1] >= 64 && octets[1] <= 127) return true;
        return false;
    }

    private OkHttpClient clientFor(String base) {
        if (strictClient == null) strictClient = build(false);
        if (privateClient == null) privateClient = build(true);
        try {
            return isPrivateHost(new URL(base).getHost()) ? privateClient : strictClient;
        } catch (Throwable error) {
            return strictClient;
        }
    }

    private static java.util.List<String> resolveServerCandidates(String input) {
        String raw = input == null ? "" : input.trim();
        java.util.List<String> candidates = new java.util.ArrayList<>();
        if (FN_ID.matcher(raw).matches() && !raw.equalsIgnoreCase("localhost")) {
            for (String domain : RELAY_DOMAINS) {
                candidates.add("https://" + raw.toLowerCase(Locale.ROOT) + "." + domain);
            }
            return candidates;
        }
        candidates.add(raw);
        return candidates;
    }

    private static boolean needsRelayCookie(String base) {
        try {
            String host = new URL(base).getHost();
            return host != null && host.toLowerCase(Locale.ROOT).endsWith("." + RELAY_COOKIE_DOMAIN);
        } catch (Throwable error) {
            return false;
        }
    }

    private static String authCookie(String base, String token) {
        StringBuilder cookie = new StringBuilder();
        if (token != null && !token.isEmpty()) cookie.append("music-token=").append(token);
        if (needsRelayCookie(base)) {
            if (cookie.length() > 0) cookie.append("; ");
            cookie.append(RELAY_COOKIE);
        }
        return cookie.toString();
    }

    static String normalizeBase(String value) {
        String raw = value == null ? "" : value.trim();
        if (raw.isEmpty()) return null;
        String withScheme = raw.matches("^[a-zA-Z][a-zA-Z0-9+.-]*://.*") ? raw : "http://" + raw;
        try {
            URL url = new URL(withScheme);
            String protocol = url.getProtocol();
            if (!protocol.equals("http") && !protocol.equals("https")) return null;
            if (url.getHost() == null || url.getHost().isEmpty()) return null;
            String origin = protocol + "://" + url.getHost() + (url.getPort() > 0 ? ":" + url.getPort() : "");
            String path = url.getPath() == null ? "" : url.getPath().replaceAll("/+$", "");
            return origin + path;
        } catch (Throwable error) {
            return null;
        }
    }

    private static String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(bytes.length * 2);
            for (byte b : bytes) hex.append(String.format("%02x", b));
            return hex.toString();
        } catch (Throwable error) {
            return value;
        }
    }

    private String deviceId() {
        Context context = getContext();
        String stored = getSecure(KEY_DEVICE);
        if (stored != null && !stored.isEmpty()) return stored;
        byte[] bytes = new byte[16];
        random.nextBytes(bytes);
        StringBuilder hex = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) hex.append(String.format("%02x", b));
        String created = hex.toString();
        if (context != null) {
            synchronized (storageLock) {
                writeSecureInternal(context, KEY_DEVICE, created);
            }
        }
        return created;
    }

    private static String query(Iterator<String> keys, JSONObject params) {
        StringBuilder out = new StringBuilder();
        while (keys.hasNext()) {
            String key = keys.next();
            Object raw = params.opt(key);
            if (raw == null || raw == JSONObject.NULL) continue;
            if (out.length() > 0) out.append('&');
            try {
                out.append(java.net.URLEncoder.encode(key, "UTF-8")).append('=')
                    .append(java.net.URLEncoder.encode(String.valueOf(raw), "UTF-8"));
            } catch (Throwable ignored) { }
        }
        return out.toString();
    }

    private JSObject perform(String base, String method, String path, JSONObject params, JSONObject body, String token) {
        JSObject result = new JSObject();
        String pathname = path.startsWith("/") ? path : "/" + path;
        String encoded = params == null ? "" : query(params.keys(), params);
        String url = base.replaceAll("/+$", "") + pathname + (encoded.isEmpty() ? "" : "?" + encoded);
        Request.Builder builder = new Request.Builder().url(url).header("Accept", "application/json");
        String cookie = authCookie(base, token);
        if (!cookie.isEmpty()) builder.header("Cookie", cookie);
        if ("POST".equalsIgnoreCase(method)) {
            String payload = body == null ? "{}" : body.toString();
            builder.post(RequestBody.create(payload, JSON));
        } else {
            builder.get();
        }
        int status = 0;
        String raw = "";
        try (Response response = clientFor(base).newCall(builder.build()).execute()) {
            status = response.code();
            raw = response.body() == null ? "" : response.body().string();
        } catch (Throwable error) {
            Log.w(TAG, "FAIL " + method + " " + pathname, error);
            result.put("ok", false);
            result.put("status", 0);
            JSObject failure = new JSObject();
            failure.put("code", "network");
            failure.put("message", String.valueOf(error.getMessage()));
            result.put("error", failure);
            return result;
        }
        JSONObject envelope = null;
        try { envelope = raw.isEmpty() ? null : new JSONObject(raw); } catch (Throwable ignored) { }
        int code = envelope == null ? -1 : envelope.optInt("code", -1);
        if (envelope != null && code != -1 && code != 0 && code != 200) {
            Log.w(TAG, "BIZ-ERR " + method + " " + pathname + " status=" + status + " code=" + code);
            result.put("ok", false);
            result.put("status", status);
            JSObject failure = new JSObject();
            failure.put("code", code);
            failure.put("message", envelope.optString("msg", "业务错误 code=" + code));
            result.put("error", failure);
            return result;
        }
        if (envelope == null) {
            Log.w(TAG, "BAD-RESP " + method + " " + pathname + " status=" + status
                + " relay=" + needsRelayCookie(base));
            result.put("ok", false);
            result.put("status", status);
            JSObject failure = new JSObject();
            failure.put("code", "invalid-response");
            failure.put("message", raw.length() > 200 ? raw.substring(0, 200) : (raw.isEmpty() ? "空响应" : raw));
            result.put("error", failure);
            return result;
        }
        Log.i(TAG, "OK " + method + " " + pathname + " status=" + status);
        result.put("ok", true);
        result.put("status", status);
        result.put("data", envelope.opt("data"));
        return result;
    }

    private JSObject status() {
        String base = getSecure(KEY_BASE);
        boolean configured = base != null && !base.isEmpty();
        boolean authenticated = configured && hasSecure(KEY_TOKEN);
        JSObject out = new JSObject();
        out.put("available", true);
        out.put("configured", configured);
        out.put("authenticated", authenticated);
        out.put("base", base);
        out.put("username", getSecure(KEY_USERNAME));
        out.put("userId", getSecure(KEY_USER_ID));
        out.put("nickname", getSecure(KEY_NICKNAME));
        if (configured) ensureProxy();
        out.put("proxyBase", proxyBase());
        return out;
    }

    private String proxyBase() {
        if (proxy == null) return null;
        return "http://127.0.0.1:" + proxy.port() + "/" + proxy.token();
    }

    private void fail(PluginCall call, String code, String message) {
        JSObject out = new JSObject();
        out.put("ok", false);
        out.put("status", 0);
        JSObject failure = new JSObject();
        failure.put("code", code);
        failure.put("message", message);
        out.put("error", failure);
        call.resolve(out);
    }

    @PluginMethod
    public void api(PluginCall call) {
        JSObject incoming = call.getObject("params");
        final JSObject params = incoming == null ? new JSObject() : incoming;
        final String requested = call.getString("operation", "") == null ? "" : call.getString("operation", "");
        executor.execute(() -> {
            String operation = requested;
            try {
                switch (operation) {
                    case "getStatus": {
                        JSObject out = new JSObject();
                        out.put("ok", true);
                        out.put("status", 200);
                        out.put("data", status());
                        call.resolve(out);
                        return;
                    }
                    case "login": {
                        String rawBase = params.getString("base", "");
                        String username = params.getString("username", "");
                        String password = params.getString("password", "");
                        if (rawBase.isEmpty() || username.isEmpty() || password.isEmpty()) {
                            fail(call, "invalid-params", "登录缺少服务器地址 / 账号 / 密码");
                            return;
                        }
                        JSONObject body = new JSONObject();
                        body.put("username", username);
                        body.put("password", sha256Hex(password));
                        body.put("deviceId", deviceId());
                        JSObject result = null;
                        String base = null;
                        for (String candidate : resolveServerCandidates(rawBase)) {
                            String normalized = normalizeBase(candidate);
                            if (normalized == null) continue;
                            base = normalized;
                            result = perform(normalized, "POST", "/music/api/v1/user/password-login", null, body, null);
                            if (Boolean.TRUE.equals(result.getBool("ok"))) break;
                            Object failure = result.opt("error");
                            String code = failure instanceof JSObject ? ((JSObject) failure).optString("code", "") : "";
                            boolean answered = !code.isEmpty() && !"network".equals(code) && !"invalid-response".equals(code);
                            if (answered) break;
                        }
                        if (result == null || base == null) {
                            fail(call, "invalid-base", "服务器地址无效");
                            return;
                        }
                        if (!Boolean.TRUE.equals(result.getBool("ok"))) {
                            call.resolve(result);
                            return;
                        }
                        Object rawData = result.opt("data");
                        JSONObject data = rawData instanceof JSONObject ? (JSONObject) rawData : null;
                        String token = data == null ? "" : data.optString("userToken", "");
                        JSONObject user = data == null ? null : data.optJSONObject("user");
                        if (token.isEmpty() || user == null) {
                            fail(call, "invalid-response", "登录响应缺少 userToken 或 user");
                            return;
                        }
                        String userId = user.optString("guid", user.optString("id", user.optString("uid", "")));
                        String nickname = user.optString("name", user.optString("nickname", user.optString("username", "")));
                        putSecureBatch(base, username, token, userId, nickname);
                        ensureProxy();
                        Log.i(TAG, "login ok base=" + base + " user=" + (userId.isEmpty() ? "(none)" : "present"));
                        JSObject answer = new JSObject();
                        answer.put("ok", true);
                        answer.put("status", 200);
                        JSObject payload = new JSObject();
                        payload.put("user", user);
                        payload.put("proxyBase", proxyBase());
                        answer.put("data", payload);
                        call.resolve(answer);
                        return;
                    }
                    case "logout": {
                        String base = getSecure(KEY_BASE);
                        String token = getSecure(KEY_TOKEN);
                        if (base != null && token != null) {
                            perform(base, "POST", "/music/api/v1/user/logout", null, new JSONObject(), token);
                        }
                        clearSessionCredentials();
                        JSObject answer = new JSObject();
                        answer.put("ok", true);
                        answer.put("status", 200);
                        call.resolve(answer);
                        return;
                    }
                    case "request": {
                        String base = getSecure(KEY_BASE);
                        if (base == null || base.isEmpty()) {
                            fail(call, "unconfigured", "飞牛尚未配置服务器");
                            return;
                        }
                        String path = params.getString("path", "");
                        String method = params.getString("method", "GET");
                        JSONObject query = params.optJSONObject("params");
                        JSONObject body = params.optJSONObject("body");
                        call.resolve(perform(base, method == null ? "GET" : method, path, query, body, getSecure(KEY_TOKEN)));
                        return;
                    }
                    case "stream": {
                        String base = getSecure(KEY_BASE);
                        if (base == null || base.isEmpty()) {
                            fail(call, "unconfigured", "飞牛尚未配置服务器");
                            return;
                        }
                        ensureProxy();
                        String guid = params.getString("trackId", "");
                        JSObject out = new JSObject();
                        out.put("ok", true);
                        out.put("status", 200);
                        JSObject payload = new JSObject();
                        payload.put("url", proxyBase() + "/stream?guid=" + java.net.URLEncoder.encode(guid, "UTF-8"));
                        out.put("data", payload);
                        call.resolve(out);
                        return;
                    }
                    case "cover": {
                        String base = getSecure(KEY_BASE);
                        if (base == null || base.isEmpty()) {
                            fail(call, "unconfigured", "飞牛尚未配置服务器");
                            return;
                        }
                        ensureProxy();
                        JSObject out = new JSObject();
                        out.put("ok", true);
                        out.put("status", 200);
                        JSObject payload = new JSObject();
                        payload.put("url", proxyBase() + "/cover?coverId="
                            + java.net.URLEncoder.encode(params.getString("coverId", ""), "UTF-8")
                            + "&size=" + java.net.URLEncoder.encode(params.getString("size", "600"), "UTF-8"));
                        out.put("data", payload);
                        call.resolve(out);
                        return;
                    }
                    default:
                        fail(call, "invalid-params", "未知操作 " + operation);
                }
            } catch (Throwable error) {
                Log.w(TAG, "operation failed " + operation, error);
                JSObject out = new JSObject();
                out.put("ok", false);
                out.put("status", 0);
                JSObject failure = new JSObject();
                failure.put("code", "network");
                failure.put("message", String.valueOf(error.getMessage()));
                out.put("error", failure);
                call.resolve(out);
            }
        });
    }

    private synchronized void ensureProxy() {
        if (proxy != null) return;
        FnMusicProxy created = new FnMusicProxy(this);
        if (created.start()) proxy = created;
    }

    String upstreamBase() { return getSecure(KEY_BASE); }

    String upstreamToken() { return getSecure(KEY_TOKEN); }

    OkHttpClient upstreamClient(String base) { return clientFor(base); }

    @Override
    protected void handleOnDestroy() {
        if (proxy != null) {
            proxy.stop();
            proxy = null;
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    /** 回环代理：把播放与封面请求带上 Cookie 转发给 NAS，Range 原样透传。 */
    static final class FnMusicProxy {
        private final FoliaFnMusicPlugin plugin;
        private final String token;
        private final ExecutorService workers = Executors.newCachedThreadPool();
        private ServerSocket socket;

        FnMusicProxy(FoliaFnMusicPlugin plugin) {
            this.plugin = plugin;
            byte[] bytes = new byte[12];
            new SecureRandom().nextBytes(bytes);
            StringBuilder hex = new StringBuilder();
            for (byte b : bytes) hex.append(String.format("%02x", b));
            this.token = hex.toString();
        }

        String token() { return token; }

        int port() { return socket == null ? 0 : socket.getLocalPort(); }

        boolean start() {
            try {
                socket = new ServerSocket(0, 40, InetAddress.getByName("127.0.0.1"));
                Thread thread = new Thread(() -> {
                    while (socket != null && !socket.isClosed()) {
                        try {
                            Socket client = socket.accept();
                            workers.execute(() -> serve(client));
                        } catch (Throwable error) {
                            if (socket == null || socket.isClosed()) return;
                        }
                    }
                }, "fnmusic-proxy");
                thread.setDaemon(true);
                thread.start();
                Log.i(TAG, "proxy listening on " + port());
                return true;
            } catch (Throwable error) {
                Log.w(TAG, "proxy failed to start", error);
                return false;
            }
        }

        void stop() {
            try { if (socket != null) socket.close(); } catch (Throwable ignored) { }
            socket = null;
            workers.shutdownNow();
        }

        private void serve(Socket client) {
            try (Socket socket = client) {
                InputStream input = new BufferedInputStream(socket.getInputStream());
                StringBuilder head = new StringBuilder();
                while (true) {
                    int b = input.read();
                    if (b < 0) return;
                    head.append((char) b);
                    if (head.length() >= 4 && head.substring(head.length() - 4).equals("\r\n\r\n")) break;
                    if (head.length() > 8192) return;
                }
                String requestLine = head.substring(0, head.indexOf("\r\n"));
                String[] parts = requestLine.split(" ");
                if (parts.length < 2) return;
                String target = parts[1];
                String range = null;
                for (String line : head.toString().split("\r\n")) {
                    int colon = line.indexOf(':');
                    if (colon <= 0) continue;
                    if (line.substring(0, colon).trim().equalsIgnoreCase("Range")) range = line.substring(colon + 1).trim();
                }
                String base = plugin.upstreamBase();
                String authToken = plugin.upstreamToken();
                if (base == null || !target.startsWith("/" + token + "/")) {
                    write(socket.getOutputStream(), 403, "text/plain", "forbidden".getBytes(StandardCharsets.UTF_8));
                    return;
                }
                String rest = target.substring(token.length() + 2);
                String path;
                if (rest.startsWith("stream?")) path = "/music/api/v1/track/stream?" + rest.substring("stream?".length());
                else if (rest.startsWith("cover?")) path = "/music/api/v1/static/cover?" + rest.substring("cover?".length());
                else {
                    write(socket.getOutputStream(), 404, "text/plain", new byte[0]);
                    return;
                }
                Request.Builder request = new Request.Builder().url(base.replaceAll("/+$", "") + path).header("Accept", "*/*");
                String cookie = authCookie(base, authToken);
                if (!cookie.isEmpty()) request.header("Cookie", cookie);
                if (range != null) request.header("Range", range);
                try (Response response = plugin.upstreamClient(base).newCall(request.build()).execute()) {
                    String contentType = response.header("Content-Type", "application/octet-stream");
                    String contentRange = response.header("Content-Range");
                    String acceptRanges = response.header("Accept-Ranges");
                    OutputStream output = new BufferedOutputStream(socket.getOutputStream());
                    StringBuilder header = new StringBuilder();
                    header.append("HTTP/1.1 ").append(response.code()).append(" ").append(response.isSuccessful() ? "OK" : "ERR").append("\r\n");
                    header.append("Content-Type: ").append(contentType).append("\r\n");
                    header.append("Access-Control-Allow-Origin: *\r\n");
                    if (contentRange != null) header.append("Content-Range: ").append(contentRange).append("\r\n");
                    if (acceptRanges != null) header.append("Accept-Ranges: ").append(acceptRanges).append("\r\n");
                    long length = response.body() == null ? 0 : response.body().contentLength();
                    if (length >= 0 && contentRange == null) header.append("Content-Length: ").append(length).append("\r\n");
                    header.append("Connection: close\r\n\r\n");
                    output.write(header.toString().getBytes(StandardCharsets.UTF_8));
                    if (response.body() != null) {
                        InputStream upstream = response.body().byteStream();
                        byte[] buffer = new byte[64 * 1024];
                        int read;
                        while ((read = upstream.read(buffer)) > 0) {
                            output.write(buffer, 0, read);
                        }
                    }
                    output.flush();
                }
            } catch (Throwable error) {
                Log.w(TAG, "proxy request failed", error);
            }
        }

        private static void write(OutputStream output, int status, String type, byte[] body) throws Exception {
            StringBuilder header = new StringBuilder();
            header.append("HTTP/1.1 ").append(status).append(" ERROR\r\n");
            header.append("Content-Type: ").append(type).append("\r\n");
            header.append("Access-Control-Allow-Origin: *\r\n");
            header.append("Content-Length: ").append(body.length).append("\r\n");
            header.append("Connection: close\r\n\r\n");
            output.write(header.toString().getBytes(StandardCharsets.UTF_8));
            output.write(body);
            output.flush();
        }
    }
}
