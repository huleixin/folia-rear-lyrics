package io.github.huleixin.tingyu.lyrics

import android.media.MediaMetadata
import io.github.huleixin.tingyu.minimal.MinimalLyricLine
import io.github.huleixin.tingyu.minimal.MinimalPlayerState

// CarLyricsAvrcpMetadata.kt: AVRCP has no lyric field. These projections change only the
// title/artist/album text that AVRCP already reads; the queue current item must carry the
// exact same TITLE/ARTIST or the AOSP Bluetooth stack drops updates for two seconds.
internal object CarLyricsAvrcpMetadata {
    const val MIN_INTERVAL_MS = 1500L

    fun clean(value: String, max: Int): String {
        val limited = value.replace(Regex("\\s+"), " ").trim().take(max.coerceIn(32, 180))
        return if (limited.isNotEmpty() && Character.isHighSurrogate(limited.last())) limited.dropLast(1) else limited
    }

    fun lineText(line: MinimalLyricLine?, content: CarLyricsContent, maxChars: Int): String {
        if (line == null) return ""
        val translation = line.translation?.takeIf { it.isNotBlank() }
        val text = when (content) {
            CarLyricsContent.ORIGINAL -> line.text
            CarLyricsContent.TRANSLATION -> translation ?: line.text
            CarLyricsContent.PAIRED -> if (translation != null && translation != line.text) "${line.text} / $translation" else line.text
        }
        return clean(text, maxChars)
    }

    fun signature(state: MinimalPlayerState, index: Int, settings: LyricsPreferencesState): String {
        val line = state.lyrics.lines.getOrNull(index)
        val next = if (settings.btMode == "two_lines") state.lyrics.lines.getOrNull(index + 1) else null
        val content = CarLyricsContent.from(settings.btContent)
        return listOf(
            state.playback.track.key,
            state.playback.epoch,
            index.toString(),
            settings.btMode,
            settings.btContent,
            settings.btMaxChars.toString(),
            lineText(line, content, settings.btMaxChars),
            if (next != null) lineText(next, content, settings.btMaxChars) else "",
        ).joinToString("|")
    }

    fun project(
        original: MediaMetadata,
        state: MinimalPlayerState,
        index: Int,
        content: CarLyricsContent,
        mode: String,
        maxChars: Int,
    ): MediaMetadata? {
        val line = state.lyrics.lines.getOrNull(index) ?: return null
        val current = lineText(line, content, maxChars)
        if (current.isBlank()) return null
        val next = state.lyrics.lines.getOrNull(index + 1)
        val nextText = if (next != null) lineText(next, content, maxChars) else ""
        return projectText(original, current, nextText, mode, maxChars)
    }

    fun projectTest(original: MediaMetadata, text: String, maxChars: Int = 180): MediaMetadata =
        projectText(original, clean(text, maxChars), "", "title", maxChars)

    fun matches(original: MediaMetadata?, state: MinimalPlayerState, index: Int): Boolean =
        original != null && index >= 0 &&
            state.playback.track.present &&
            state.lyrics.songKey == state.playback.track.key &&
            state.lyrics.epoch == state.playback.epoch &&
            state.lyrics.status == io.github.huleixin.tingyu.minimal.MinimalLyricsStatus.READY &&
            original.getString(MediaMetadata.METADATA_KEY_MEDIA_ID) == state.playback.track.key &&
            !state.lyrics.lines.getOrNull(index)?.text.isNullOrBlank()

    private fun projectText(
        original: MediaMetadata,
        current: String,
        next: String,
        mode: String,
        max: Int,
    ): MediaMetadata {
        val builder = MediaMetadata.Builder(original)
        fun title(value: String) {
            builder.putString(MediaMetadata.METADATA_KEY_TITLE, value)
                .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE, value)
        }
        fun artist(value: String) {
            builder.putString(MediaMetadata.METADATA_KEY_ARTIST, value)
                .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, value)
        }
        when (mode) {
            "artist" -> artist(current)
            "album" -> builder.putString(MediaMetadata.METADATA_KEY_ALBUM, current)
                .putString(MediaMetadata.METADATA_KEY_DISPLAY_DESCRIPTION, current)
            "title_song" -> {
                title(current)
                val song = listOfNotNull(
                    original.getString(MediaMetadata.METADATA_KEY_TITLE),
                    original.getString(MediaMetadata.METADATA_KEY_ARTIST),
                ).filter { it.isNotBlank() }.joinToString(" · ")
                artist(clean(song, max))
            }
            "two_lines" -> {
                title(current)
                if (next.isNotBlank()) artist(next)
            }
            else -> title(current)
        }
        return builder.build()
    }
}
