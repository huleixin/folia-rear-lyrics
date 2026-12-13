package io.github.huleixin.tingyu.resolver;

import java.util.Map;
import org.junit.After;
import org.junit.Test;
import static org.junit.Assert.*;

/** Verifies first-party cookie bootstrap and the precedence of explicit account changes. */
public class ResolverCredentialsTest {
    @After public void clear() { ResolverCredentials.clearAll(); }

    @Test public void bootstrapWorksWithoutJavascriptAndDoesNotRestoreALoggedOutAccount() {
        ResolverCredentials.clearAll();
        ResolverCredentials.configure("qq", Map.of("loginCookie", "test-current-account"));
        ResolverCredentials.configure("kugou", Map.of());
        assertTrue(ResolverCredentials.loadPlatformCookies(url -> switch (url) {
            case "https://y.qq.com/" -> "test-old-account";
            case "https://music.163.com/" -> "test-netease";
            case "https://www.kugou.com/" -> "test-logged-out";
            default -> throw new AssertionError("unexpected origin");
        }));
        assertEquals("test-current-account", ResolverCredentials.value("qq", "loginCookie"));
        assertEquals("test-netease", ResolverCredentials.value("netease", "cookie"));
        assertEquals("", ResolverCredentials.value("kugou", "cookie"));
    }
}
