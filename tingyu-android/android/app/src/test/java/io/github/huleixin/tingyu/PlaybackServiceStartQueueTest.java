package io.github.huleixin.tingyu;

import org.junit.Test;
import static org.junit.Assert.*;

// android/app/src/test/java/io/github/huleixin/tingyu/PlaybackServiceStartQueueTest.java
public class PlaybackServiceStartQueueTest {
    @Test public void burstUpdatesReplaceThePayloadOfOneColdStart() {
        PlaybackServiceStartQueue<String> queue = new PlaybackServiceStartQueue<>();
        assertFalse(queue.replacePending("first"));
        queue.begin("first");
        assertTrue(queue.replacePending("second"));
        assertTrue(queue.replacePending("latest"));
        assertEquals("latest", queue.take());
        assertFalse(queue.replacePending("foreground update"));
    }

    @Test public void aClearDuringStartupRunsAfterForegroundPromotionUnlessSuperseded() {
        PlaybackServiceStartQueue<String> queue = new PlaybackServiceStartQueue<>();
        queue.begin("first");
        assertTrue(queue.replacePending("clear"));
        assertEquals("clear", queue.take());
        queue.begin("second");
        assertTrue(queue.replacePending("clear"));
        assertTrue(queue.replacePending("new play"));
        assertEquals("new play", queue.take());
        assertNull(queue.take());
    }
}
