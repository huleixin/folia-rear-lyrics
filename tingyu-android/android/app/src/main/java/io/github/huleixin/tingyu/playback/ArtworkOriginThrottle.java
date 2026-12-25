package io.github.huleixin.tingyu.playback;

import java.util.LinkedHashMap;
import java.util.Map;
import okhttp3.HttpUrl;

/** HTTP 429 cooldown belongs to the canonical origin that actually returned it, not every cover CDN. */
final class ArtworkOriginThrottle {
    private final int capacity;
    private final Map<String,Long> deadlines = new LinkedHashMap<>();
    private long overflowUntil;

    ArtworkOriginThrottle(int capacity) { this.capacity=Math.max(1,capacity); }

    private static String origin(HttpUrl url) {
        // OkHttp canonicalizes DNS/IPv6 host spelling and default ports.
        return url.scheme()+"|"+url.host()+"|"+url.port();
    }

    private void prune(long now) {
        deadlines.values().removeIf(deadline -> deadline <= now);
        if(overflowUntil<=now)overflowUntil=0;
    }

    synchronized long retryNotBefore(HttpUrl url,long now) {
        if(url==null)return 0;
        prune(now);
        Long deadline=deadlines.get(origin(url));
        // In the exceptional case of more simultaneously limited origins than the bound,
        // fail conservatively for untracked origins instead of evicting a live server cooldown.
        return deadline==null?overflowUntil:deadline;
    }

    void record(HttpUrl url,String retryAfter,long now) {
        recordUntil(url,ResourceCachePolicy.retryNotBefore(retryAfter,now),now);
    }

    synchronized void recordUntil(HttpUrl url,long deadline,long now) {
        if(url==null||deadline<=now)return;
        prune(now);
        String key=origin(url);
        Long existing=deadlines.get(key);
        if(existing!=null)deadlines.put(key,Math.max(deadline,existing));
        else if(deadlines.size()<capacity)deadlines.put(key,Math.max(deadline,overflowUntil));
        else overflowUntil=Math.max(overflowUntil,deadline);
    }
}
