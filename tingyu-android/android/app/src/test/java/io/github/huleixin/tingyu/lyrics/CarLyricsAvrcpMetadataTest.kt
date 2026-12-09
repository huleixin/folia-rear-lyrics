package io.github.huleixin.tingyu.lyrics

import android.media.MediaMetadata
import io.github.huleixin.tingyu.minimal.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

// Verifies the AVRCP projection object only. Robolectric cannot emulate the car's AVRCP renderer.
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CarLyricsAvrcpMetadataTest {
    private fun original() = MediaMetadata.Builder()
        .putString(MediaMetadata.METADATA_KEY_MEDIA_ID, "tx:1")
        .putString(MediaMetadata.METADATA_KEY_TITLE, "Song")
        .putString(MediaMetadata.METADATA_KEY_ARTIST, "Artist")
        .putString(MediaMetadata.METADATA_KEY_ALBUM, "Album")
        .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE, "Song")
        .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, "Artist")
        .putString(MediaMetadata.METADATA_KEY_ART_URI, "content://cover/1")
        .putString("vendor.lyrics", "original lyric data")
        .putLong(MediaMetadata.METADATA_KEY_DURATION, 180000)
        .build()

    private fun state(lines: List<MinimalLyricLine> = listOf(
        MinimalLyricLine(0.0, 10.0, "Line", "Translation"),
        MinimalLyricLine(10.0, 20.0, "Next"),
    )) = MinimalPlayerState(
        playback = MinimalPlayback(
            track = MinimalTrack(key = "tx:1", title = "Song", artist = "Artist", album = "Album"),
            epoch = "one",
        ),
        lyrics = MinimalLyrics(
            songKey = "tx:1", epoch = "one", status = MinimalLyricsStatus.READY, lines = lines,
        ),
    )

    @Test fun projectionChangesOnlyTheAvrcpVisibleFieldsAndLeavesCanonicalUntouched() {
        val original = original()
        val shown = CarLyricsAvrcpMetadata.project(
            original, state(), 0, CarLyricsContent.ORIGINAL, "title", 180,
        )!!
        assertEquals("Line", shown.getString(MediaMetadata.METADATA_KEY_TITLE))
        assertEquals("Line", shown.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE))
        assertEquals("Artist", shown.getString(MediaMetadata.METADATA_KEY_ARTIST))
        assertEquals("tx:1", shown.getString(MediaMetadata.METADATA_KEY_MEDIA_ID))
        assertEquals(180000L, shown.getLong(MediaMetadata.METADATA_KEY_DURATION))
        assertEquals("content://cover/1", shown.getString(MediaMetadata.METADATA_KEY_ART_URI))
        assertEquals("original lyric data", shown.getString("vendor.lyrics"))
        assertEquals("Song", original.getString(MediaMetadata.METADATA_KEY_TITLE))
        assertEquals("Artist", original.getString(MediaMetadata.METADATA_KEY_ARTIST))
    }

    @Test fun layoutsAndTranslationDoNotMutateTheCanonicalCopy() {
        val original = original()
        fun shown(mode: String, content: CarLyricsContent = CarLyricsContent.ORIGINAL) =
            CarLyricsAvrcpMetadata.project(original, state(), 0, content, mode, 180)!!

        val artist = shown("artist")
        assertEquals("Song", artist.getString(MediaMetadata.METADATA_KEY_TITLE))
        assertEquals("Line", artist.getString(MediaMetadata.METADATA_KEY_ARTIST))
        assertEquals("Line", artist.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE))

        val album = shown("album")
        assertEquals("Song", album.getString(MediaMetadata.METADATA_KEY_TITLE))
        assertEquals("Line", album.getString(MediaMetadata.METADATA_KEY_ALBUM))
        assertEquals("Line", album.getString(MediaMetadata.METADATA_KEY_DISPLAY_DESCRIPTION))

        val titleSong = shown("title_song")
        assertEquals("Line", titleSong.getString(MediaMetadata.METADATA_KEY_TITLE))
        assertEquals("Song · Artist", titleSong.getString(MediaMetadata.METADATA_KEY_ARTIST))

        val twoLines = shown("two_lines")
        assertEquals("Line", twoLines.getString(MediaMetadata.METADATA_KEY_TITLE))
        assertEquals("Next", twoLines.getString(MediaMetadata.METADATA_KEY_ARTIST))

        val translated = shown("title", CarLyricsContent.TRANSLATION)
        assertEquals("Translation", translated.getString(MediaMetadata.METADATA_KEY_TITLE))
        val paired = shown("title", CarLyricsContent.PAIRED)
        assertEquals("Line / Translation", paired.getString(MediaMetadata.METADATA_KEY_TITLE))

        assertEquals("Artist", original.getString(MediaMetadata.METADATA_KEY_ARTIST))
        assertEquals("Album", original.getString(MediaMetadata.METADATA_KEY_ALBUM))
    }

    @Test fun missingTranslationFallsBackAndTextLimitNeverSplitsSurrogatePair() {
        val text = "a".repeat(31) + "\uD83C\uDFB5"
        val shown = CarLyricsAvrcpMetadata.project(
            original(), state(listOf(MinimalLyricLine(0.0, 10.0, text))), 0,
            CarLyricsContent.TRANSLATION, "title", 32,
        )!!
        assertEquals("a".repeat(31), shown.getString(MediaMetadata.METADATA_KEY_TITLE))
    }

    @Test fun testProjectionUsesOnlyTheTitleField() {
        val shown = CarLyricsAvrcpMetadata.projectTest(original(), "听屿 · 车载歌词测试")
        assertEquals("听屿 · 车载歌词测试", shown.getString(MediaMetadata.METADATA_KEY_TITLE))
        assertEquals("Artist", shown.getString(MediaMetadata.METADATA_KEY_ARTIST))
        assertEquals(180000L, shown.getLong(MediaMetadata.METADATA_KEY_DURATION))
    }

    @Test fun matchesRejectsWrongSongEpochMissingLineAndEmptyText() {
        val original = original()
        val base = state()
        assertTrue(CarLyricsAvrcpMetadata.matches(original, base, 0))
        assertFalse(CarLyricsAvrcpMetadata.matches(original, base, -1))
        assertFalse(CarLyricsAvrcpMetadata.matches(original, base, 5))
        assertFalse(CarLyricsAvrcpMetadata.matches(original, base.copy(
            playback = base.playback.copy(track = MinimalTrack("tx:2"), epoch = "two"),
            lyrics = MinimalLyrics("tx:2", "two", status = MinimalLyricsStatus.READY,
                lines = listOf(MinimalLyricLine(0.0, 10.0, "Other"))),
        ), 0))
        assertFalse(CarLyricsAvrcpMetadata.matches(original, base.copy(
            lyrics = base.lyrics.copy(epoch = "two"),
        ), 0))
        assertFalse(CarLyricsAvrcpMetadata.matches(original, state(listOf(
            MinimalLyricLine(0.0, 10.0, ""),
        )), 0))
    }

    @Test fun cleanKeepsLimitAndCollapsesWhitespace() {
        assertEquals("a b", CarLyricsAvrcpMetadata.clean("  a\n b  ", 180))
        assertEquals("", CarLyricsAvrcpMetadata.clean("   ", 180))
        assertEquals(32, CarLyricsAvrcpMetadata.clean("x".repeat(80), 32).length)
    }
}
