package io.github.huleixin.tingyu.lyrics

import android.media.MediaMetadata
import io.github.huleixin.tingyu.minimal.MinimalLyrics
import io.github.huleixin.tingyu.minimal.MinimalPlayerState

/** One immutable input per session. The source already caches parsed rows, including native fallback changes. */
internal class CarWithTimeline(val lyrics: MinimalLyrics, val content: CarLyricsContent, val offset: Int) {
    fun matches(next: MinimalLyrics, nextContent: CarLyricsContent, nextOffset: Int): Boolean =
        lyrics.songKey == next.songKey && lyrics.epoch == next.epoch && lyrics.version == next.version &&
            lyrics.lines === next.lines && content == nextContent && offset == nextOffset

    fun build(): CarLyricsLrcBuild? {
        val rows = lyrics.lines
        if (!lyrics.ready || rows.any { !it.startSec.isFinite() || it.startSec < 0 } ||
            rows.none { it.startSec > 0.0 } || CarLyricsLrc.isUnsynced(rows)) return null
        return CarLyricsLrc.build(rows, content, offset)
    }

    fun line(index: Int): String? = lyrics.lines.getOrNull(index)?.let { CarLyricsLrc.textFor(it, content) }
}

/** No Jovi events or capabilities here. Each frame starts from the untouched service metadata. */
internal object CarWithProtocol {
    const val WHOLE = VivoUcarProtocol.KEY_LYRICS_WHOLE
    const val STATUS = VivoUcarProtocol.KEY_LYRICS_STATUS
    const val LINE = "ucar.media.metadata.LYRICS_LINE"

    fun matches(original: MediaMetadata?, state: MinimalPlayerState): Boolean =
        state.playback.track.present && state.lyrics.ready &&
            state.lyrics.songKey == state.playback.track.key && state.lyrics.epoch == state.playback.epoch &&
            original?.getString(MediaMetadata.METADATA_KEY_MEDIA_ID) == state.playback.track.key

    fun metadata(original: MediaMetadata, lrc: CarLyricsLrcBuild, line: String?): MediaMetadata {
        require(lrc.lineCount > 0 && lrc.text.isNotBlank() && lrc.byteLength <= CarLyricsLrc.MAX_BYTES)
        val builder = MediaMetadata.Builder(original)
            .putString(WHOLE, lrc.text)
            .putLong(STATUS, 0L)
        if (!line.isNullOrBlank()) builder.putString(LINE, line)
        return builder.build()
    }
}
