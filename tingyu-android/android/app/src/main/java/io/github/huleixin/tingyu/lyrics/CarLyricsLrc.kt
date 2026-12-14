package io.github.huleixin.tingyu.lyrics

import io.github.huleixin.tingyu.minimal.MinimalLyricLine
import kotlin.math.roundToLong

// CarLyricsLrc.kt: full-timeline LRC for dedicated car channels. Pure, deterministic and testable.
data class CarLyricsLrcBuild(
    val text: String,
    val lineCount: Int,
    val truncated: Boolean,
    val byteLength: Int,
)

internal object CarLyricsLrc {
    const val MAX_BYTES = 48 * 1024

    fun build(
        lines: List<MinimalLyricLine>,
        content: CarLyricsContent,
        offsetMs: Int,
        maxBytes: Int = MAX_BYTES,
    ): CarLyricsLrcBuild? {
        if (lines.isEmpty()) return null
        val offsetSec = offsetMs.coerceIn(-3000, 3000) / 1000.0
        val builder = StringBuilder(lines.size * 24)
        var emitted = 0
        var truncated = false
        var usedBytes = 0
        for (line in lines) {
            val text = textFor(line, content) ?: continue
            val start = (line.startSec - offsetSec).coerceAtLeast(0.0)
            val stamp = timestamp(start)
            val row = "$stamp$text\r\n"
            val rowBytes = utf8Length(row)
            if (usedBytes + rowBytes > maxBytes) {
                truncated = true
                break
            }
            builder.append(row)
            usedBytes += rowBytes
            emitted++
        }
        if (emitted == 0) return null
        val text = builder.toString()
        return CarLyricsLrcBuild(text, emitted, truncated, utf8Length(text))
    }

    fun isUnsynced(lines: List<MinimalLyricLine>): Boolean {
        if (lines.size < 2) return false
        return lines.all { kotlin.math.abs(it.startSec) < 0.01 }
    }

    internal fun textFor(line: MinimalLyricLine, content: CarLyricsContent): String? {
        val original = clean(line.text)
        val translation = line.translation?.let(::clean)?.takeIf { it.isNotEmpty() }
        val text = when (content) {
            CarLyricsContent.ORIGINAL -> original
            CarLyricsContent.TRANSLATION -> translation ?: original
            CarLyricsContent.PAIRED -> when {
                translation.isNullOrEmpty() || translation == original -> original
                else -> "$original / $translation"
            }
        }
        return text.takeIf { it.isNotEmpty() }
    }

    private fun clean(value: String): String {
        var text = value
            .replace("\r", " ")
            .replace("\n", " ")
            .replace("\u2028", " ")
            .replace("\u2029", " ")
            .replace(Regex("<br\\s*/?>", RegexOption.IGNORE_CASE), " ")
            .replace('^', '＾')
            .trim()
        // A stray inline timestamp makes some car parsers treat the rest as a new line.
        text = text.replace(Regex("^\\[\\d{1,2}:\\d{2}(\\.\\d{1,3})?]"), "").trim()
        return text.replace(Regex("\\s+"), " ")
    }

    /** mm:ss.xx, rounded to centiseconds so a 59.999 s line becomes 01:00.00, never 00:60.00. */
    private fun timestamp(seconds: Double): String {
        val totalCs = (seconds.coerceAtLeast(0.0) * 100).roundToLong()
        val minutes = totalCs / 6000
        val secs = (totalCs / 100) % 60
        val cs = totalCs % 100
        // Keep minutes as an integer, including >99 for long tracks/audiobooks. Capping at
        // 99:59.99 would collapse every later line onto one timestamp and break the scroll.
        return String.format(java.util.Locale.US, "[%02d:%02d.%02d]", minutes, secs, cs)
    }

    private fun utf8Length(value: String): Int {
        var bytes = 0
        var index = 0
        while (index < value.length) {
            val code = value[index].code
            bytes += when {
                code <= 0x7F -> 1
                code <= 0x7FF -> 2
                Character.isHighSurrogate(value[index]) && index + 1 < value.length &&
                    Character.isLowSurrogate(value[index + 1]) -> { index++; 4 }
                else -> 3
            }
            index++
        }
        return bytes
    }
}
