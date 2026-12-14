package io.github.huleixin.tingyu.lyrics

import io.github.huleixin.tingyu.minimal.*
import org.junit.Assert.*
import org.junit.Test

class CarLyricsTimelineTest {
    private fun state(positionMs: Long, playing: Boolean = true, rate: Float = 1f) = MinimalPlayerState(
        playback = MinimalPlayback(
            track = MinimalTrack(key = "tx:1", title = "Song", artist = "Artist", durationMs = 120000),
            playing = playing,
            anchorPositionMs = positionMs,
            anchorElapsedMs = 1000L,
            playbackRate = rate,
            source = MinimalClockSource.ENGINE,
            epoch = "one",
            maxExtrapolationMs = Long.MAX_VALUE,
        ),
        lyrics = MinimalLyrics(
            songKey = "tx:1", epoch = "one", status = MinimalLyricsStatus.READY,
            lines = listOf(
                MinimalLyricLine(0.0, 5.0, "one"),
                MinimalLyricLine(10.0, 20.0, "two"),
                MinimalLyricLine(30.0, 40.0, "three"),
            ),
        ),
    )

    private fun now(@Suppress("UNUSED_PARAMETER") positionMs: Long) = 1000L

    @Test fun indexFollowsOffsetAndReportsBeforeFirstLine() {
        assertEquals(0, CarLyricsTimeline.indexAt(state(5000), now(5000), 0))
        assertEquals(1, CarLyricsTimeline.indexAt(state(9500), now(9500), 1000))
        assertEquals(0, CarLyricsTimeline.indexAt(state(8000), now(8000), 1000))
        val late = state(500).copy(lyrics = state(500).lyrics.copy(lines = listOf(
            MinimalLyricLine(2.0, 5.0, "later"),
        )))
        assertEquals(-1, CarLyricsTimeline.indexAt(late, now(500), 0))
    }

    @Test fun nextDelayUsesOffsetAndPlaybackRate() {
        assertEquals(5000L, CarLyricsTimeline.nextDelayMs(state(5000), now(5000), 0))
        assertEquals(4000L, CarLyricsTimeline.nextDelayMs(state(5000), now(5000), 1000))
        assertEquals(2000L, CarLyricsTimeline.nextDelayMs(state(5000, rate = 2f), now(5000), 1000))
        assertNull(CarLyricsTimeline.nextDelayMs(state(5000, playing = false), now(5000), 0))
        // Last line has no next boundary.
        assertNull(CarLyricsTimeline.nextDelayMs(state(35000), now(35000), 0))
    }

    @Test fun nextLineAndUnsyncedHelpersAreBoundsSafe() {
        val value = state(5000)
        assertEquals("two", CarLyricsTimeline.nextLine(value, 0)?.text)
        assertNull(CarLyricsTimeline.nextLine(value, -1))
        assertNull(CarLyricsTimeline.nextLine(value, 2))
        assertTrue(CarLyricsTimeline.isUnsynced(value.copy(
            lyrics = value.lyrics.copy(lines = listOf(
                MinimalLyricLine(0.0, 1.0, "a"), MinimalLyricLine(0.0, 2.0, "b"),
            )),
        )))
        assertFalse(CarLyricsTimeline.isUnsynced(value))
    }

    @Test fun offsetIsBoundedToThreeSeconds() {
        assertEquals(-3.0, CarLyricsTimeline.offsetSec(-9000), 0.0001)
        assertEquals(3.0, CarLyricsTimeline.offsetSec(9000), 0.0001)
        assertEquals(0.25, CarLyricsTimeline.offsetSec(250), 0.0001)
    }
}
