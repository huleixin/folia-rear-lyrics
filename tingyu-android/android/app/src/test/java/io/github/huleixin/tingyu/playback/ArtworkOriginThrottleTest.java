package io.github.huleixin.tingyu.playback;

import okhttp3.HttpUrl;
import org.junit.Test;
import static org.junit.Assert.*;

public class ArtworkOriginThrottleTest {
    @Test public void oneOriginCannotBlankOtherProvidersOrPorts() {
        ArtworkOriginThrottle throttle=new ArtworkOriginThrottle(16);
        HttpUrl limited=HttpUrl.get("https://y.gtimg.cn/a");
        long now=100_000L;
        throttle.record(limited,"30",now);
        assertEquals(now+30_000,throttle.retryNotBefore(HttpUrl.get("https://Y.GTIMG.CN:443/b?size=300"),now));
        assertEquals(0,throttle.retryNotBefore(HttpUrl.get("https://p1.music.126.net/a"),now));
        assertEquals(0,throttle.retryNotBefore(HttpUrl.get("https://y.gtimg.cn:8443/a"),now));
        assertEquals(0,throttle.retryNotBefore(HttpUrl.get("http://y.gtimg.cn/a"),now));
        assertEquals(0,throttle.retryNotBefore(limited,now+30_000));
    }
    @Test public void sameOriginRespectsRetryAfterAndDoesNotShortenAnExistingCooldown() {
        ArtworkOriginThrottle throttle=new ArtworkOriginThrottle(16);
        HttpUrl limited=HttpUrl.get("http://127.0.0.1:8765/a");
        long now=100_000L;
        throttle.record(limited,"900",now);
        throttle.record(HttpUrl.get("http://127.0.0.1:8765/new"),"10",now+5000);
        assertEquals(now+900_000,throttle.retryNotBefore(limited,now+5000));
        assertEquals(0,throttle.retryNotBefore(HttpUrl.get("http://127.0.0.1:8766/a"),now));
        throttle.record(limited,null,now+900_000);
        assertEquals(now+1_200_000,throttle.retryNotBefore(limited,now+900_000));
    }
    @Test public void redirectedEntryOriginCanInheritExactTargetDeadlineWithoutTouchingOtherHosts() {
        ArtworkOriginThrottle throttle=new ArtworkOriginThrottle(16);
        HttpUrl target=HttpUrl.get("https://limited.test/cover");
        HttpUrl entry=HttpUrl.get("https://entry.test/cover");
        throttle.record(target,"90",1000);
        throttle.recordUntil(entry,throttle.retryNotBefore(target,2000),2000);
        assertEquals(91_000,throttle.retryNotBefore(entry,2000));
        assertEquals(91_000,throttle.retryNotBefore(target,2000));
        assertEquals(0,throttle.retryNotBefore(HttpUrl.get("https://other.test/pic"),2000));
    }

    @Test public void capacityCannotEvictUnexpiredOriginAndExpiredEntriesAreRemoved() {
        ArtworkOriginThrottle throttle=new ArtworkOriginThrottle(1);
        HttpUrl first=HttpUrl.get("https://first.test/"),second=HttpUrl.get("https://second.test/");
        throttle.record(first,"30",1000);
        throttle.record(second,"60",1000);
        assertEquals(31_000,throttle.retryNotBefore(first,1000));
        assertEquals(61_000,throttle.retryNotBefore(second,1000));
        assertEquals(0,throttle.retryNotBefore(second,61_000));
        throttle.record(second,"1",61_000);
        assertEquals(62_000,throttle.retryNotBefore(second,61_000));
        assertEquals(0,throttle.retryNotBefore(first,61_000));
    }
}
