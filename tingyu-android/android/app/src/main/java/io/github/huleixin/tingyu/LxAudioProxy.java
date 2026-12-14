package io.github.huleixin.tingyu;

import java.io.IOException;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.concurrent.TimeUnit;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import io.github.huleixin.tingyu.lx.LxEgress;
import io.github.huleixin.tingyu.lx.LxLimits;

// android/app/src/main/java/io/github/huleixin/tingyu/LxAudioProxy.java
/** User scripts issue public audio URLs outside the built-in platform host list. */
final class LxAudioProxy {
    private static final OkHttpClient CLIENT = new OkHttpClient.Builder()
        .dns(LxEgress.dns)
        .eventListenerFactory(call -> LxEgress.events("audio-resource"))
        .proxy(java.net.Proxy.NO_PROXY)
        .connectTimeout(8, TimeUnit.SECONDS).readTimeout(15, TimeUnit.SECONDS)
        .followRedirects(false).followSslRedirects(false).build();

    static boolean isPublicAddress(InetAddress address) {
        return LxEgress.isPublicAddress(address);
    }

    static HttpUrl validate(String value) throws IOException {
        HttpUrl url;
        try { url = HttpUrl.get(value); } catch (IllegalArgumentException error) { throw new IOException("Invalid custom audio URL", error); }
        String host = url.host();
        if (!url.username().isEmpty() || !url.password().isEmpty() || host.equals("localhost")
            || host.endsWith(".local") || !host.contains(".") && !host.contains(":"))
            throw new IOException("Custom audio requires a public HTTP(S) URL");
        // DNS validation above also applies to every redirected request, including IPv6.
        if (host.matches("[0-9.]+") || host.contains(":")) {
            try { if (!isPublicAddress(InetAddress.getByName(host))) throw new IOException("Private custom audio URL"); }
            catch (UnknownHostException error) { throw new IOException("Invalid custom audio address", error); }
        }
        return url;
    }

    static Response execute(Request initial) throws IOException {
        Request request = initial.newBuilder().url(validateLx(initial.url().toString())).build();
        for (int redirects = 0; redirects <= 5; redirects++) {
            LxLimits.takeAudioRate(request.url().host());
            Response response = CLIENT.newCall(request).execute();
            int status = response.code();
            String location = response.header("Location");
            if (!(status == 301 || status == 302 || status == 303 || status == 307 || status == 308) || location == null) return response;
            HttpUrl next = response.request().url().resolve(location);
            response.close();
            if (next == null) throw new IOException("Invalid custom audio redirect");
            request = request.newBuilder().url(validateLx(next.toString())).removeHeader("Authorization").removeHeader("Cookie").build();
        }
        throw new IOException("Too many custom audio redirects");
    }
    static HttpUrl validateLx(String value) throws IOException {
        try {
            return LxEgress.validate(validate(value));
        } catch (IllegalArgumentException error) {
            throw new IOException(error.getMessage(), error);
        }
    }
    private LxAudioProxy() {}
}
