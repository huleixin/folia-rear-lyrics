package io.github.huleixin.tingyu

import android.content.Context
import android.database.MatrixCursor
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sqrt

/** One bounded native bitmap supplies frames without a WebView decode or per-frame provider calls. */
internal object StandbyNativeFrames {
    private const val BYTE_LIMIT = 480 * 1024
    private const val PIXEL_LIMIT = 5_000_000
    private const val TEXTURE_LIMIT = 3072
    private val columns = arrayOf("bitmap", "id", "frames", "stride", "width", "height", "duration", "loop", "failed")
    private val worker = Executors.newSingleThreadExecutor()
    private var pending: String? = null
    private var failed: String? = null
    private var demand: String? = null
    private val uri get() = Uri.parse("content://" + ThemeRearRuntime.AUTH + "/standby-atlas")

    @JvmStatic fun changed(c: Context) = c.contentResolver.notifyChange(uri, null)

    @JvmStatic @Synchronized fun suspend() { demand = null }

    @JvmStatic @Synchronized fun query(c: Context, projection: Array<String>?, bright: Boolean): MatrixCursor {
        val fields = projection ?: columns
        require(fields.isNotEmpty() && fields.size <= columns.size && fields.all { it in columns })
        val enabled = bright && ThemeRearRuntime.enabled(c)
        val spec = if (enabled) StandbyMedia.current(c) else null
        val id = spec?.optString("id") ?: ""
        val key = spec?.takeIf { it.optString("kind") == "video" }
            ?.optString("motionHash", "bundled-" + BuildConfig.VERSION_CODE)
        demand = key
        var atlas: ByteArray? = null
        var info: JSONObject? = null
        if (key != null) {
            val directory = if (id == "default") File(c.noBackupFilesDir, "rear-standby/default")
                else StandbyMedia.draftFile(c, id, "motion").parentFile!!
            val image = File(directory, "native-atlas.jpg")
            val descriptor = File(directory, "native-atlas.json")
            info = runCatching { JSONObject(descriptor.readText()) }.getOrNull()
            if (info?.optString("key") == key && image.length() in 1L..BYTE_LIMIT.toLong()) {
                atlas = runCatching { image.readBytes() }.getOrNull()
            }
            if (atlas != null && info != null) {
                RearLyricsTrace.record(c, "theme/standby-atlas", "hit ${key.take(12)} cell=${info.optInt("width")}x${info.optInt("height")} q=${info.optInt("quality",-1)} bytes=${atlas.size}")
            }
            if (atlas == null && pending == null && failed != key) {
                pending = key
                worker.execute { prepare(c, requireNotNull(spec), id, key, image, descriptor) }
            }
        }
        val result = mapOf(
            "bitmap" to atlas, "id" to id, "frames" to (if (atlas == null) 0 else info!!.getInt("frames")),
            "stride" to (info?.optInt("stride") ?: 1), "width" to (info?.optInt("width") ?: 1),
            "height" to (info?.optInt("height") ?: 1), "duration" to (spec?.optLong("duration") ?: 0),
            "loop" to if (spec?.optBoolean("loop", true) == true) 1 else 0,
            "failed" to if (bright && !enabled || key != null && failed == key) 1 else 0,
        )
        return MatrixCursor(fields).apply {
            addRow(fields.map(result::get))
            setNotificationUri(c.contentResolver, uri)
        }
    }

    private fun prepare(c: Context, spec: JSONObject, id: String, key: String, image: File, descriptor: File) {
        val folder = image.parentFile!!
        val clip = File(folder, "native-input.mp4")
        val imageTemp = File(folder, "native-atlas.tmp")
        val infoTemp = File(folder, "native-atlas-info.tmp")
        try {
            fun ensureWanted() {
                if (synchronized(this) { demand != key } || StandbyMedia.current(c).optString("id") != id) {
                    throw CancellationException()
                }
            }
            ensureWanted()
            check(folder.isDirectory || folder.mkdirs())
            val source = if (id == "default") {
                c.assets.open(StandbyMedia.DEFAULT_VIDEO).use { stream -> clip.outputStream().use { stream.copyTo(it) } }
                clip
            } else StandbyMedia.draftFile(c, id, "motion")
            val plan = plan(spec.getInt("width"), spec.getInt("height"), spec.getInt("duration"))
            val frameSheet = Bitmap.createBitmap(plan.width * plan.stride, plan.height * plan.rows, Bitmap.Config.RGB_565)
            try {
                val canvas = Canvas(frameSheet)
                val paint = Paint(Paint.FILTER_BITMAP_FLAG)
                val rect = Rect()
                RearLyricsTrace.record(c, "theme/standby-atlas", "decode " + plan.frames + " frames, " + plan.duration + "ms")
                StandbyVideoFrames.decode(source, plan.duration, plan.width, plan.height, plan.frames,
                    object : StandbyVideoFrames.Sink {
                        override fun checkActive() = ensureWanted()
                        override fun draw(index: Int, frame: Bitmap) {
                            val x = (index % plan.stride) * plan.width
                            val y = (index / plan.stride) * plan.height
                            rect.set(x, y, x + plan.width, y + plan.height)
                            canvas.drawBitmap(frame, null, rect, paint)
                        }
                    },
                )
                val bytes = ByteArrayOutputStream()
                var encodedQuality = 0
                for (quality in listOf(78, 66, 52, 40, 28, 16, 8)) {
                    ensureWanted()
                    bytes.reset()
                    check(frameSheet.compress(Bitmap.CompressFormat.JPEG, quality, bytes))
                    if (bytes.size() <= BYTE_LIMIT) {
                        encodedQuality = quality
                        break
                    }
                }
                require(bytes.size() <= BYTE_LIMIT)
                imageTemp.writeBytes(bytes.toByteArray())
                infoTemp.writeText(JSONObject().put("key", key).put("frames", plan.frames).put("stride", plan.stride)
                    .put("width", plan.width).put("height", plan.height).put("quality", encodedQuality).toString())
                ensureWanted()
                synchronized(this) {
                    check(imageTemp.renameTo(image))
                    check(infoTemp.renameTo(descriptor))
                }
                RearLyricsTrace.record(c, "theme/standby-atlas", "ready ${plan.frames} cells=${plan.width}x${plan.height} q=$encodedQuality bytes=${image.length()}")
            } finally { frameSheet.recycle() }
        } catch (_: CancellationException) {
            // Pause generation if standby becomes hidden. A later bright request may retry.
        } catch (e: Exception) {
            synchronized(this) { failed = key }
            RearLyricsTrace.record(c, "theme/standby-atlas", "failed " + e.javaClass.simpleName)
        } finally {
            imageTemp.delete()
            infoTemp.delete()
            if (id == "default") clip.delete()
            synchronized(this) { pending = null }
            if (synchronized(this) { demand != null }) changed(c)
        }
    }

    internal data class Plan(val width: Int, val height: Int, val stride: Int, val rows: Int, val frames: Int, val duration: Int)

    internal fun plan(width: Int, height: Int, duration: Int): Plan {
        require(width > 0 && height > 0 && duration in 1..30_000)
        val frames = ceil(duration * 0.012).toInt().coerceIn(2, 120)
        val stride = sqrt(frames.toDouble() * height / width).roundToInt().coerceIn(1, frames)
        val rows = (frames + stride - 1) / stride
        val scale = minOf(1.0, 420.0 / max(width, height), TEXTURE_LIMIT.toDouble() / stride / width,
            TEXTURE_LIMIT.toDouble() / rows / height, sqrt(PIXEL_LIMIT.toDouble() / stride / rows / width / height))
        return Plan(max(1, (width * scale).toInt()), max(1, (height * scale).toInt()), stride, rows, frames, duration)
    }
}
