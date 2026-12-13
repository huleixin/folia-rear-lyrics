package io.github.huleixin.tingyu.resolver;

import static org.junit.Assert.*;

import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28)
public class PlaybackSessionRecoveryTest {
    @After public void clear() { ResolverCredentials.clearAll(); }

    @Test public void boundsRecoveryAndAllowsNewCredentialGeneration() {
        PlaybackSessionRecovery recovery = new PlaybackSessionRecovery();
        AtomicInteger calls = new AtomicInteger();
        long revision = ResolverCredentials.revision();
        assertTrue(recovery.recover("qishui", revision, () -> calls.incrementAndGet() == 1));
        assertFalse(recovery.recover("qishui", revision, () -> calls.incrementAndGet() > 0));
        assertEquals(1, calls.get());
        ResolverCredentials.configure("qishui", Map.of("session", "synthetic"));
        assertFalse(recovery.recover("qq", revision, () -> calls.incrementAndGet() > 0));
        assertTrue(recovery.recover("qishui", ResolverCredentials.revision(), () -> calls.incrementAndGet() > 0));
        assertEquals(2, calls.get());
    }

    @Test public void concurrentRecoveryDoesNotStartAnotherProviderRequest() throws Exception {
        PlaybackSessionRecovery recovery = new PlaybackSessionRecovery();
        CountDownLatch began = new CountDownLatch(1);
        CountDownLatch finish = new CountDownLatch(1);
        AtomicInteger calls = new AtomicInteger();
        long revision = ResolverCredentials.revision();
        var workers = Executors.newFixedThreadPool(2);
        try {
            var owner = workers.submit(() -> recovery.recover("qishui", revision, () -> {
                calls.incrementAndGet();
                began.countDown();
                try { return finish.await(2, TimeUnit.SECONDS); }
                catch (InterruptedException expected) { Thread.currentThread().interrupt(); return false; }
            }));
            assertTrue(began.await(2, TimeUnit.SECONDS));
            var other = workers.submit(() -> recovery.recover("qishui", revision, () -> {
                calls.incrementAndGet();
                return true;
            }));
            finish.countDown();
            assertTrue(owner.get(2, TimeUnit.SECONDS));
            other.get(2, TimeUnit.SECONDS);
            assertEquals(1, calls.get());
        } finally {
            workers.shutdownNow();
        }
    }

    @Test public void expirySupportsRelativeAndEpochValues() throws Exception {
        long now = 1_795_732_000_000L;
        assertEquals(now + 3_600_000L, QishuiSessionRenewal.expiry(3600, now));
        assertEquals(now + 3_600_000L, QishuiSessionRenewal.expiry((now + 3_600_000L) / 1000, now));
        assertThrows(java.io.IOException.class, () -> QishuiSessionRenewal.expiry(now - 1, now));
    }
}
