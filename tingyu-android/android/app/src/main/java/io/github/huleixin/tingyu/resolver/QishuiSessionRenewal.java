package io.github.huleixin.tingyu.resolver;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.concurrent.TimeUnit;

import android.content.Context;
import org.json.JSONObject;
import okhttp3.FormBody;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import io.github.huleixin.tingyu.FoliaNativePlugin;
import io.github.huleixin.tingyu.playback.PlaybackDiagnostics;

/** Renews the user's existing car authorization with the same endpoints as the Qishui account adapter. */
final class QishuiSessionRenewal {
    static final String SESSION = "qishuiSessionV1";
    private static final long HOUR_MS = 3_600_000L;
    private static final OkHttpClient CLIENT = new OkHttpClient.Builder()
        .callTimeout(5, TimeUnit.SECONDS).retryOnConnectionFailure(false)
        .followRedirects(false).followSslRedirects(false).build();
    private static final String TICKET = "https://open-client.douyin.com/passport/open/get_access_ticket/"
        + "?aid=1128&client_key=aw4bbxfujo741d09&device_platform=android";

    static boolean recover() {
        Context context = PlaybackDiagnostics.contextOrNull();
        String expected = FoliaNativePlugin.readSecureAuthItem(context, SESSION);
        if (expected == null) return false;
        try {
            JSONObject session = new JSONObject(expected);
            if (!complete(session)) return false;
            long now = System.currentTimeMillis();
            String device = session.optString("deviceId");
            if (!device.matches("\\d{19}")) return false;
            if (session.optLong("expiresAt") < now + HOUR_MS) {
                LinkedHashMap<String, String> query = new LinkedHashMap<>(QishuiResolver.commonParams(device));
                query.put("access_code", session.getString("accessCode"));
                String url = "https://open.qishui.com" + QishuiResolver.PREFIX + "/access/code/refresh/?"
                    + QishuiResolver.serializeQuery(query);
                try (Response response = CLIENT.newCall(request(url).get().build()).execute()) {
                    JSONObject outer = successfulJson(response);
                    JSONObject data = outer.optJSONObject("data");
                    JSONObject rotated = data == null ? outer : data;
                    if (rotated.optJSONObject("data") != null) rotated = rotated.getJSONObject("data");
                    String access = rotated.getString("access_code");
                    String openId = rotated.optString("open_id", rotated.optString("open_uid", session.getString("openId")));
                    if (!openId.equals(session.getString("openId")) || access.isEmpty() || access.length() > 16_384) return false;
                    session.put("accessCode", access);
                    session.put("expiresAt", expiry(rotated.optLong("expires_time"), now));
                    session.put("nativeRenewedAt", System.currentTimeMillis());
                }
                // The previous access code may already be invalid. Retain the rotation before the next request.
                String rotated = session.toString();
                if (!FoliaNativePlugin.replaceQishuiSession(context, expected, rotated)) return false;
                expected = rotated;
            }
            FormBody body = new FormBody.Builder()
                .add("access_code", session.getString("accessCode")).add("open_id", session.getString("openId")).build();
            Request ticket = request(TICKET).header("bd-ticket-guard-version", "1")
                .header("bd-ticket-guard-client-cert", session.getString("guardCert")).post(body).build();
            try (Response response = CLIENT.newCall(ticket).execute()) {
                successfulJson(response);
                String header = response.header("bd-ticket-guard-server-data", "");
                if (header.isEmpty() || header.length() > 65_536) return false;
                JSONObject guard = new JSONObject(new String(Base64.getDecoder().decode(header), StandardCharsets.UTF_8));
                String cert = guardField(guard, "client_cert");
                session.put("ticket", guardField(guard, "ticket"));
                session.put("guardTsSign", guardField(guard, "ts_sign"));
                session.put("guardCert", cert.contains("-----BEGIN")
                    ? Base64.getEncoder().encodeToString(cert.getBytes(StandardCharsets.UTF_8)) : cert);
            }
            session.put("nativeRenewedAt", System.currentTimeMillis());
            return FoliaNativePlugin.replaceQishuiSession(context, expected, session.toString());
        } catch (Exception failure) {
            // The resolver still has the original typed login failure. Secrets and upstream bodies stay private.
            return false;
        }
    }

    private static Request.Builder request(String url) {
        return new Request.Builder().url(url).header("User-Agent", QishuiResolver.UA);
    }

    private static boolean complete(JSONObject session) {
        if (session.optInt("version") != 1 || session.optLong("expiresAt") <= 0L) return false;
        for (String field : new String[] {"userId", "accessCode", "openId", "ticket", "guardKey", "guardCert", "guardTsSign"}) {
            String value = session.optString(field);
            if (value.isEmpty() || value.length() > 16_384) return false;
        }
        return true;
    }

    private static JSONObject successfulJson(Response response) throws Exception {
        if (!response.isSuccessful() || response.body() == null) throw new IOException("Authorization rejected");
        String body = response.peekBody(65_537).string();
        if (body.length() > 65_536) throw new IOException("Authorization response too large");
        JSONObject data = new JSONObject(body);
        JSONObject inner = data.optJSONObject("data");
        if (data.optLong("err_no") != 0 || data.optLong("error_code") != 0
                || (inner != null && inner.optLong("error_code") != 0)) {
            throw new IOException("Authorization rejected");
        }
        return data;
    }

    static long expiry(long value, long now) throws IOException {
        long expires = value > 1_000_000_000_000L ? value : value > 1_000_000_000L ? value * 1000
            : value > 0 ? now + value * 1000 : now + 6 * HOUR_MS;
        if (expires <= now) throw new IOException("Authorization expired");
        return expires;
    }

    private static String guardField(JSONObject guard, String key) throws Exception {
        String value = guard.getString(key);
        if (value.isEmpty() || value.length() > 16_384) throw new IOException("Invalid authorization response");
        return value;
    }
    private QishuiSessionRenewal() {}
}
