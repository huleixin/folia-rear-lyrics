package io.github.huleixin.tingyu.resolver;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 原生解析所需的凭据，**只放在内存里**。
 *
 * 为什么不用 SharedPreferences 落盘：这里装的是用户在设置里填的后端地址与后端下发的会话串。
 * 落盘等于把凭据复制到一个生命周期更长、更容易被别的东西读走的地方。而后台续播所需要的
 * 只是"本次进程内解析下一首"——进程一旦被杀，Media3 也一起没了，落盘没有任何收益。
 *
 * 由原生读取已有平台 Cookie，前台交接的完整登录状态有优先权。进程结束后清除内存副本。
 */
public final class ResolverCredentials {

    private static final Map<String, Map<String, String>> BY_PROVIDER =
        Collections.synchronizedMap(new HashMap<>());

    /** 每次配置的时刻：后台长时间播放时，会话可能早就过期了，必须能说出"配了多久"。 */
    private static final Map<String, Long> STAMPED_AT =
        Collections.synchronizedMap(new HashMap<>());

    /** 账号切换/登出单调版本号，用于作废在飞的音频地址刷新任务。 */
    private static final AtomicLong REVISION = new AtomicLong(0L);
    private static final java.util.Set<String> BRIDGE_HANDOFFS = new java.util.HashSet<>();
    private static boolean platformCookiesStarted;

    private ResolverCredentials() { throw new AssertionError(); }

    public static long revision() {
        return REVISION.get();
    }

    public static void noteSecureSessionChanged() {
        REVISION.incrementAndGet();
    }

    /** Read the existing first-party cookie jar once off the playback thread, without a renderer. */
    public static synchronized void bootstrapPlatformCookies(Runnable onChanged) {
        if (platformCookiesStarted) return;
        platformCookiesStarted = true;
        new Thread(() -> {
            if (loadPlatformCookies(url -> android.webkit.CookieManager.getInstance().getCookie(url))) {
                ResolverRegistry.get().refresh();
                onChanged.run();
            }
        }, "tingyu-resolver-auth").start();
    }

    static boolean loadPlatformCookies(java.util.function.Function<String, String> read) {
        boolean changed = false;
        changed |= loadCookie("qq", "loginCookie", "https://y.qq.com/", read);
        changed |= loadCookie("netease", "cookie", "https://music.163.com/", read);
        changed |= loadCookie("kugou", "cookie", "https://www.kugou.com/", read);
        return changed;
    }

    private static boolean loadCookie(String provider, String key, String url,
                                      java.util.function.Function<String, String> read) {
        String cookie;
        try { cookie = read.apply(url); } catch (RuntimeException unavailable) { return false; }
        if (cookie == null || cookie.isEmpty()) return false;
        synchronized (ResolverCredentials.class) {
            // An explicit handoff or logout is authoritative over the browser jar.
            if (BRIDGE_HANDOFFS.contains(provider) || BY_PROVIDER.containsKey(provider)) return false;
            BY_PROVIDER.put(provider, Collections.singletonMap(key, cookie));
            STAMPED_AT.put(provider, System.currentTimeMillis());
            REVISION.incrementAndGet();
            return true;
        }
    }

    /** Re-read a rotated first-party cookie only if it still identifies the current account. */
    static boolean refreshMatchingPlatformCookie(String provider) {
        final String key;
        final String url;
        switch (provider) {
            case "qq": key = "loginCookie"; url = "https://y.qq.com/"; break;
            case "netease": key = "cookie"; url = "https://music.163.com/"; break;
            case "kugou": key = "cookie"; url = "https://www.kugou.com/"; break;
            default: return false;
        }
        Map<String, String> before = BY_PROVIDER.get(provider);
        if (before == null) return false;
        String old = before.getOrDefault(key, "");
        String identity = cookieIdentity(provider, old);
        if (identity.isEmpty()) return false;
        String fresh;
        try {
            fresh = android.webkit.CookieManager.getInstance().getCookie(url);
        } catch (RuntimeException unavailable) {
            return false;
        }
        if (fresh == null || old.equals(fresh) || !identity.equals(cookieIdentity(provider, fresh))) return false;
        synchronized (ResolverCredentials.class) {
            if (BY_PROVIDER.get(provider) != before) return false;
            Map<String, String> updated = new HashMap<>(before);
            updated.put(key, fresh);
            // Same verified account, so this does not invalidate the pending song.
            BY_PROVIDER.put(provider, Collections.unmodifiableMap(updated));
            STAMPED_AT.put(provider, System.currentTimeMillis());
            return true;
        }
    }

    static String cookieIdentity(String provider, String cookie) {
        if ("qq".equals(provider)) return QqResolver.uinFromCookie(cookie);
        if ("netease".equals(provider)) return QqResolver.cookieValue(cookie, "__remember_me_user_id");
        if ("kugou".equals(provider)) {
            String id = QqResolver.cookieValue(cookie, "userid");
            return id.isEmpty() ? QqResolver.cookieValue(cookie, "KugooID") : id;
        }
        return "";
    }

    public static synchronized void configure(String providerId, Map<String, String> values) {
        if (providerId == null || providerId.isEmpty()) return;
        BRIDGE_HANDOFFS.add(providerId);
        if (values == null || values.isEmpty()) {
            if (BY_PROVIDER.remove(providerId) != null) REVISION.incrementAndGet();
            STAMPED_AT.remove(providerId);
            return;
        }
        Map<String, String> next = Collections.unmodifiableMap(new HashMap<>(values));
        Map<String, String> prev = BY_PROVIDER.put(providerId, next);
        if (!Objects.equals(prev, next)) REVISION.incrementAndGet();
        STAMPED_AT.put(providerId, System.currentTimeMillis());
    }

    public static synchronized void clear(String providerId) {
        if (providerId != null) BRIDGE_HANDOFFS.add(providerId);
        if (providerId != null && BY_PROVIDER.remove(providerId) != null) REVISION.incrementAndGet();
        if (providerId != null) STAMPED_AT.remove(providerId);
    }

    public static synchronized void clearAll() {
        if (!BY_PROVIDER.isEmpty()) REVISION.incrementAndGet();
        BY_PROVIDER.clear();
        STAMPED_AT.clear();
        BRIDGE_HANDOFFS.clear();
    }

    /** 这次凭据配了多久；没配返回 -1。后台会话失效排查要用，但永远不写值。 */
    public static long ageMs(String providerId) {
        Long at = providerId == null ? null : STAMPED_AT.get(providerId);
        return at == null ? -1L : Math.max(0L, System.currentTimeMillis() - at);
    }

    public static String value(String providerId, String key) {
        Map<String, String> values = providerId == null ? null : BY_PROVIDER.get(providerId);
        String value = values == null ? null : values.get(key);
        return value == null ? "" : value;
    }

    public static boolean configured(String providerId) {
        Map<String, String> values = providerId == null ? null : BY_PROVIDER.get(providerId);
        return values != null && !values.isEmpty();
    }

    /** 诊断用：只暴露"配了没有"和配了哪些键，绝不暴露值。 */
    public static synchronized String describe() {
        if (BY_PROVIDER.isEmpty()) return "none";
        StringBuilder text = new StringBuilder();
        for (Map.Entry<String, Map<String, String>> entry : BY_PROVIDER.entrySet()) {
            if (text.length() > 0) text.append(',');
            text.append(entry.getKey()).append('[').append(String.join("|", entry.getValue().keySet())).append(']');
        }
        return text.toString();
    }
}
