package io.github.huleixin.tingyu.playback;

import org.junit.Test;
import static org.junit.Assert.*;

/** Exercises reconnect events with a monotonic test clock and no running renderer. */
public class PlaybackNetworkWaitTest {
    @Test public void reconnectAfterShortOutageCanResumeOnce() {
        PlaybackNetworkWait wait = new PlaybackNetworkWait();
        assertTrue(wait.begin(1000));
        assertEquals(PlaybackNetworkWait.Result.IGNORE, wait.onSignal(25_000, false, true));
        assertEquals(PlaybackNetworkWait.Result.RESUME, wait.onSignal(35_000, true, true));
        assertEquals(PlaybackNetworkWait.Result.IGNORE, wait.onSignal(36_000, true, true));
        assertFalse(wait.begin(40_000));
    }

    @Test public void lateReconnectCannotUndoTimeoutOrNewPause() {
        PlaybackNetworkWait wait = new PlaybackNetworkWait();
        assertTrue(wait.begin(0));
        assertEquals(PlaybackNetworkWait.Result.EXPIRE, wait.onSignal(120_000, true, true));
        assertEquals(PlaybackNetworkWait.Result.IGNORE, wait.onSignal(125_000, true, true));
        wait.reset();
        assertTrue(wait.begin(126_000));
        assertEquals(PlaybackNetworkWait.Result.IGNORE, wait.onSignal(128_000, true, false));
        assertFalse(wait.waiting());
        assertEquals(PlaybackNetworkWait.Result.IGNORE, wait.onSignal(129_000, true, true));
    }

    @Test public void boundedThrottleDoesNotRetryBeforeServerDeadline() {
        assertEquals(5_000L, NativeRetryPolicy.rateLimitDelay(0L, false));
        assertEquals(45_000L, NativeRetryPolicy.rateLimitDelay(45_000L, false));
        assertEquals(-1L, NativeRetryPolicy.rateLimitDelay(121_000L, false));
        assertEquals(-1L, NativeRetryPolicy.rateLimitDelay(10_000L, true));
        assertEquals(9_000L, NativeRetryPolicy.retryAfterMs("9", 0L));
        assertEquals(30_000L, NativeRetryPolicy.retryAfterMs("Thu, 01 Jan 1970 00:00:30 GMT", 0L));
    }
}
