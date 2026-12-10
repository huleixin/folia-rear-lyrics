package io.github.huleixin.tingyu

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.os.Build
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.RandomAccessFile
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

/** Cached image rendition for system WebViews that refuse muted video playback. */
internal object StandbyVideoFallback {
    data class Asset(val file: File, val metadata: JSONObject)
    private val worker = Executors.newSingleThreadExecutor()
    private var pending: String? = null
    private var failed: String? = null

    @Synchronized fun request(c: Context, spec: JSONObject, target: File): Asset? {
        val id = spec.getString("id")
        val key = spec.optString("motionHash", "bundled-" + BuildConfig.VERSION_CODE)
        val metadata = File(target.parentFile, "fallback.json")
        val existing = runCatching { JSONObject(metadata.readText()) }.getOrNull()
        if (existing?.optString("source") == key && target.length() in 1L..StandbyMedia.LIMIT.toLong()) {
            return Asset(target, existing)
        }
        check(failed != key) { "Standby video fallback failed" }
        if (pending != null) return null
        pending = key
        worker.execute {
            val temporary = File(target.parentFile, "fallback.work")
            var bundled: File? = null
            try {
                fun wanted() = ThemeRearRuntime.standbyConversionAllowed(c) &&
                    StandbyMedia.current(c).optString("id") == id
                if (!wanted()) throw CancellationException()
                check(target.parentFile!!.isDirectory || target.parentFile!!.mkdirs())
                val input = if (id == "default") {
                    File(target.parentFile, "bundled-input.mp4").also { file ->
                        bundled = file
                        c.assets.open(StandbyMedia.DEFAULT_VIDEO).use { source ->
                            file.outputStream().use { source.copyTo(it) }
                        }
                    }
                } else StandbyMedia.draftFile(c, id, "motion")
                encode(input, spec, temporary, ::wanted)
                if (!wanted()) throw CancellationException()
                val receipt = StandbyMedia.checksum(temporary.readBytes()).put("source", key)
                check(temporary.renameTo(target))
                metadata.writeText(receipt.toString())
            } catch (_: CancellationException) {
                // Restart on a later bright session if the selection is still current.
            } catch (e: Exception) {
                synchronized(this) { failed = key }
                RearLyricsTrace.record(c, "theme/standby-fallback", e.javaClass.simpleName)
            } finally {
                bundled?.delete()
                temporary.delete()
                synchronized(this) { pending = null }
                ThemeRearRuntime.signal()
            }
        }
        return null
    }

    private fun encode(input: File, spec: JSONObject, output: File, wanted: () -> Boolean) {
        val duration = spec.getLong("duration").toInt().also { require(it in 1..30_000) }
        val origW = spec.getInt("width")
        val origH = spec.getInt("height")
        val scale = minOf(1.0, 640.0 / max(origW, origH))
        val width = max(1, (origW * scale).roundToInt())
        val height = max(1, (origH * scale).roundToInt())
        val frameCount = ceil(duration * 0.012).toInt().coerceIn(2, 300)
        val codec = if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
        val inputFrames = MediaMetadataRetriever()
        try {
            inputFrames.setDataSource(input.path)
            RandomAccessFile(output, "rw").use { sink ->
                val writer = StandbyWebpWriter(sink, width, height)
                val buffer = ByteArrayOutputStream()
                for (index in 0 until frameCount) {
                    if (!wanted()) throw CancellationException()
                    val at = duration * index / frameCount
                    val until = duration * (index + 1) / frameCount
                    val timeUs = at * 1000L
                    val decoded = requireNotNull(if (Build.VERSION.SDK_INT >= 27) inputFrames.getScaledFrameAtTime(
                        timeUs, MediaMetadataRetriever.OPTION_CLOSEST, width, height,
                    ) else inputFrames.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST))
                    val bitmap = Bitmap.createScaledBitmap(decoded, width, height, true)
                    try {
                        bitmap.setHasAlpha(false)
                        val frameBudget = (StandbyMedia.LIMIT - sink.filePointer) / (frameCount - index) - 32
                        for (quality in listOf(72, 52, 32, 18)) {
                            buffer.reset()
                            check(bitmap.compress(codec, quality, buffer))
                            if (buffer.size() <= frameBudget) break
                        }
                        require(buffer.size() <= frameBudget)
                        writer.frame(buffer.toByteArray(), max(1, until - at))
                    } finally {
                        if (bitmap !== decoded) bitmap.recycle()
                        decoded.recycle()
                    }
                }
                writer.finish()
            }
        } finally {
            inputFrames.release()
        }
    }
}

/** Wraps Android still-WebP bitstreams in a RIFF animation container. */
internal class StandbyWebpWriter(private val sink: RandomAccessFile, private val width: Int, private val height: Int) {
    init {
        require(width in 1..640 && height in 1..640)
        sink.setLength(0)
        tag("RIFF"); little(0, 4); tag("WEBP")
        chunk("VP8X", 10)
        little(2, 4)
        little(width - 1, 3); little(height - 1, 3)
        chunk("ANIM", 6)
        little(0, 4); little(0, 2)
    }

    fun frame(encoded: ByteArray, durationMs: Int) {
        require(durationMs in 1..30_000 && encoded.size >= 20)
        require(String(encoded, 0, 4, Charsets.US_ASCII) == "RIFF" && String(encoded, 8, 4, Charsets.US_ASCII) == "WEBP")
        val (offset, length) = bitstream(encoded)
        chunk("ANMF", 16 + length)
        little(0, 3); little(0, 3)
        little(width - 1, 3); little(height - 1, 3)
        little(durationMs, 3); little(2, 1)
        sink.write(encoded, offset, length)
    }

    private fun bitstream(encoded: ByteArray): Pair<Int, Int> {
        var offset = 12
        while (offset <= encoded.size - 8) {
            val type = String(encoded, offset, 4, Charsets.US_ASCII)
            val size = (0..3).fold(0) { value, index ->
                value or ((encoded[offset + 4 + index].toInt() and 255) shl (8 * index))
            }
            require(size in 0..encoded.size - offset - 8)
            val length = 8 + size + (size and 1)
            require(offset <= encoded.size - length)
            if (type == "VP8 " || type == "VP8L") return offset to length
            offset += length
        }
        error("Missing WebP bitstream")
    }

    fun finish() {
        val length = sink.length()
        sink.seek(4)
        little((length - 8).toInt(), 4)
    }

    private fun chunk(name: String, size: Int) { tag(name); little(size, 4) }
    private fun tag(value: String) = sink.writeBytes(value)
    private fun little(value: Int, count: Int) {
        repeat(count) { sink.write(value ushr (it * 8) and 255) }
    }
}
