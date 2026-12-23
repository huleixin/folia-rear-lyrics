package io.github.huleixin.tingyu.playback;

import org.junit.Test;

import static org.junit.Assert.*;

public class PlaybackArtworkBindingTest {
    @Test public void autoAdvanceInvalidatesArtworkEvenWhenTheUriIsShared() {
        PlaybackArtworkBinding owner = new PlaybackArtworkBinding();
        PlaybackArtworkBinding.Track a = owner.bind("A", "https://example.org/shared");
        assertSame(a, owner.bind("A", "https://example.org/shared"));
        PlaybackArtworkBinding.Track b = owner.bind("B", "https://example.org/shared");
        assertFalse(owner.owns(a));
        assertTrue(owner.owns(b));
        assertEquals("A", a.cacheKey());
        assertEquals("B", b.cacheKey());
    }

    @Test public void anEarlierVisitOrAnEarlierCoverCannotRepaintTheLatestSelection() {
        PlaybackArtworkBinding owner = new PlaybackArtworkBinding();
        PlaybackArtworkBinding.Track a = owner.bind("A", "cover1");
        owner.bind("B", "cover2");
        PlaybackArtworkBinding.Track latest = owner.bind("A", "cover1");
        assertFalse(owner.owns(a));
        assertTrue(owner.owns(latest));
        owner.bind("A", "updated");
        assertFalse(owner.owns(latest));
        assertFalse(owner.current().acceptsNativeResult("A", "cover1"));
        assertTrue(owner.current().acceptsNativeResult("A", "updated"));
    }

    @Test public void anUncoveredRestoredTrackAcceptsOnlyItsOwnResult() {
        PlaybackArtworkBinding owner = new PlaybackArtworkBinding();
        owner.bind("old", "oldCover");
        PlaybackArtworkBinding.Track restored = owner.bind("restored", "");
        assertEquals("", restored.url);
        assertFalse(restored.acceptsNativeResult("old", "oldCover"));
        assertFalse(restored.acceptsNativeResult("restored", ""));
        assertTrue(restored.acceptsNativeResult("restored", "newCover"));
    }
}
