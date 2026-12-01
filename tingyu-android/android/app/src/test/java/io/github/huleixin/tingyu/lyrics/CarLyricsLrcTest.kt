package io.github.huleixin.tingyu.lyrics

import io.github.huleixin.tingyu.minimal.*
import org.junit.Assert.*
import org.junit.Test

// Pure timing/LRC/protocol tests: no Android session or car renderer is involved.
class CarLyricsLrcTest {
    private fun lines() = listOf(
        MinimalLyricLine(0.0, 10.0, "第一句", "First"),
        MinimalLyricLine(1.25, 5.0, "第二句"),
        MinimalLyricLine(60.0, 70.0, "一分钟"),
    )

    @Test fun buildsCrLfTimelineWithCentisecondStamps() {
        val built = CarLyricsLrc.build(lines(), CarLyricsContent.ORIGINAL, 0)!!
        assertTrue(built.text.startsWith("[00:00.00]第一句\r\n"))
        assertTrue(built.text.contains("[00:01.25]第二句\r\n"))
        assertTrue(built.text.contains("[01:00.00]一分钟\r\n"))
        assertEquals(3, built.lineCount)
        assertFalse(built.truncated)
        assertEquals(built.text.toByteArray(Charsets.UTF_8).size, built.byteLength)
    }

    @Test fun positiveOffsetShowsEarlierWithoutNegativeTimestamps() {
        val built = CarLyricsLrc.build(lines(), CarLyricsContent.ORIGINAL, 1000)!!
        assertTrue(built.text.startsWith("[00:00.00]第一句\r\n"))
        assertTrue(built.text.contains("[00:00.25]第二句\r\n"))
        assertTrue(built.text.contains("[00:59.00]一分钟\r\n"))
    }

    @Test fun translationAndPairedContentAreDeterministic() {
        val translated = CarLyricsLrc.build(lines(), CarLyricsContent.TRANSLATION, 0)!!
        assertTrue(translated.text.contains("First"))
        assertTrue(translated.text.contains("第二句"))
        val paired = CarLyricsLrc.build(lines(), CarLyricsContent.PAIRED, 0)!!
        assertTrue(paired.text.contains("第一句 / First"))
    }

    @Test fun longTracksKeepRealMinutesInsteadOfCollapsingAt99() {
        val built = CarLyricsLrc.build(
            listOf(MinimalLyricLine(6000.0, 6100.0, "长音频")), CarLyricsContent.ORIGINAL, 0,
        )!!
        assertTrue(built.text.contains("[100:00.00]长音频"))
    }

    @Test fun byteBudgetTruncatesInsteadOfSplittingAUtf8CodePoint() {
        val built = CarLyricsLrc.build(lines(), CarLyricsContent.ORIGINAL, 0, maxBytes = 40)!!
        assertEquals(1, built.lineCount)
        assertTrue(built.truncated)
        assertTrue(built.byteLength <= 40)
        // The emitted row is still a valid UTF-8 string; Kotlin's length is not the byte count.
        assertTrue(built.text.endsWith("\r\n"))
    }

    @Test fun cleansInlineMarkupAndMarksUnsyncedLyrics() {
        val built = CarLyricsLrc.build(
            listOf(MinimalLyricLine(0.0, 10.0, "[00:12.00]Hello<br>World^")),
            CarLyricsContent.ORIGINAL, 0,
        )!!
        assertTrue(built.text.contains("Hello World＾"))
        assertFalse(built.text.contains("[00:12.00"))
        assertTrue(CarLyricsLrc.isUnsynced(listOf(
            MinimalLyricLine(0.0, 1.0, "a"), MinimalLyricLine(0.0, 2.0, "b"),
        )))
        assertFalse(CarLyricsLrc.isUnsynced(listOf(
            MinimalLyricLine(0.0, 1.0, "a"), MinimalLyricLine(1.0, 2.0, "b"),
        )))
    }

    @Test fun emptyLyricsReturnNull() {
        assertNull(CarLyricsLrc.build(emptyList(), CarLyricsContent.ORIGINAL, 0))
        assertNull(CarLyricsLrc.build(listOf(MinimalLyricLine(0.0, 1.0, " ")), CarLyricsContent.ORIGINAL, 0))
    }
}
