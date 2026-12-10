package io.github.huleixin.tingyu

import android.content.Context
import android.database.MatrixCursor
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Full rear-viewport frames, with a small, independently transferable bitmap for each page. */
internal object StandbyNativePages {
    internal const val PAGE_FRAMES = 4
    internal const val BYTE_LIMIT = 480 * 1024
    private const val MAX_EDGE = 1536
    private const val MAX_PIXELS = 976 * 596
    private val columns = arrayOf("bitmap", "id", "page", "frames", "duration", "loop", "failed", "state")
    private val worker = Executors.newSingleThreadExecutor()
    private var pending: String? = null
    private var failed: String? = null
    @Volatile private var demand: String? = null
    private val uri get() = Uri.parse("content://${ThemeRearRuntime.AUTH}/standby-pages")

    @JvmStatic fun changed(c: Context) = c.contentResolver.notifyChange(uri, null)
    @JvmStatic @Synchronized fun suspend() { demand = null }
    @JvmStatic fun diagnostics(c: Context): String = RearLyricsTrace.read(c).lineSequence()
        .filter { " theme/standby-pages " in it }.toList().takeLast(6).joinToString("\n")

    @JvmStatic @Synchronized
    fun query(c: Context, projection: Array<String>?, bright: Boolean, page: Int, width: Int, height: Int): MatrixCursor {
        val fields = projection ?: columns
        require(fields.isNotEmpty() && fields.size <= columns.size && fields.all { it in columns })
        if (!bright || !ThemeRearRuntime.enabled(c)) {
            suspend()
            return row(c, fields, failed = bright)
        }
        if (page == 0 || width == 0 || height == 0) return row(c, fields, state = "idle")
        val spec = StandbyMedia.current(c)
        if (spec.optString("kind") != "video") return row(c, fields)
        val id = spec.getString("id")
        val plan = plan(width, height, spec.getInt("duration"))
        val key = listOf(id, spec.optString("motionHash", "bundled"), width, height, spec.optDouble("x", .5),
            spec.optDouble("y", .5), spec.optDouble("zoom", 1.0)).joinToString(":")
        val directory = if (id == "default") File(c.noBackupFilesDir, "rear-standby/default")
            else StandbyMedia.draftFile(c, id, "motion").parentFile!!
        val cache = File(directory, "native-pages-v2")
        val storedKey = runCatching { File(cache, "key").readText() }.getOrNull()
        val bitmap = if (storedKey == key && page <= plan.pages) runCatching {
            pageFile(cache, page)?.readBytes()
        }.getOrNull() else null
        demand = key
        if (bitmap == null && page <= plan.pages && pending == null && failed != key) {
            pending = key
            worker.execute { prepare(c, spec, id, key, plan, width, height, cache) }
        }
        val state = when {
            bitmap != null -> "ready"
            failed == key -> "failed"
            page > plan.pages -> "invalid-page"
            else -> "preparing"
        }
        return row(c, fields, bitmap, id, page, plan, spec.optBoolean("loop", true), failed == key, state)
    }

    private fun pageFile(cache: File, page: Int): File? = File(cache, "$page.jpg")
        .takeIf { it.length() in 1L..BYTE_LIMIT.toLong() }

    private fun row(c: Context, fields: Array<String>, bitmap: ByteArray? = null, id: String = "", page: Int = 0,
                    plan: Plan? = null, loop: Boolean = false, failed: Boolean = false, state: String = "idle"): MatrixCursor {
        val values = mapOf("bitmap" to bitmap, "id" to id, "page" to if (bitmap == null) 0 else page,
            "frames" to if (bitmap == null) 0 else plan!!.frames, "duration" to (plan?.duration ?: 0),
            "loop" to if (loop) 1 else 0, "failed" to if (failed) 1 else 0, "state" to state)
        return MatrixCursor(fields).apply {
            addRow(fields.map(values::get))
            setNotificationUri(c.contentResolver, uri)
        }
    }

    private fun prepare(c: Context, spec: JSONObject, id: String, key: String, plan: Plan,
                        viewportWidth: Int, viewportHeight: Int, cache: File) {
        val work = File(cache.parentFile, "native-pages-work")
        val bundled = File(work, "input.mp4")
        fun ensureWanted() {
            if (demand != key) throw CancellationException()
        }
        try {
            ensureWanted()
            RearLyricsTrace.record(c, "theme/standby-pages", "preparing ${plan.width}x${plan.height} frames=${plan.frames}")
            work.deleteRecursively()
            check(work.mkdirs())
            synchronized(this) {
                ensureWanted()
                val marker = File(cache, "key")
                if (runCatching { marker.readText() }.getOrNull() != key) {
                    cache.deleteRecursively()
                    check(cache.mkdirs())
                    marker.writeText(key)
                    File(cache.parentFile, "native-pages-v1").deleteRecursively()
                }
            }
            val source = if (id == "default") {
                c.assets.open(StandbyMedia.DEFAULT_VIDEO).use { input -> bundled.outputStream().use { input.copyTo(it) } }
                bundled
            } else StandbyMedia.draftFile(c, id, "motion")
            val crop = crop(spec, viewportWidth, viewportHeight)
            val grid = Bitmap.createBitmap(plan.width * 2, plan.height * 2, Bitmap.Config.ARGB_8888)
            try {
                grid.setHasAlpha(false)
                val canvas = Canvas(grid)
                val bytes = ByteArrayOutputStream()
                StandbyVideoFrames.decode(source, plan.duration, plan.width, plan.height, plan.frames, crop,
                    object : StandbyVideoFrames.Sink {
                        override fun checkActive() = ensureWanted()
                        override fun draw(index: Int, frame: Bitmap) {
                            val page = index / PAGE_FRAMES + 1
                            if (pageFile(cache, page) != null) return
                            val cell = index % PAGE_FRAMES
                            canvas.drawBitmap(frame, (cell % 2 * plan.width).toFloat(), (cell / 2 * plan.height).toFloat(), null)
                            if (cell == PAGE_FRAMES - 1 || index == plan.frames - 1) {
                                for (quality in intArrayOf(94, 88, 80, 70, 56, 40, 24)) {
                                    ensureWanted()
                                    bytes.reset()
                                    check(grid.compress(Bitmap.CompressFormat.JPEG, quality, bytes))
                                    if (bytes.size() <= BYTE_LIMIT) break
                                }
                                check(bytes.size() <= BYTE_LIMIT)
                                val temporary = File(work, "page.jpg")
                                temporary.outputStream().use(bytes::writeTo)
                                synchronized(this@StandbyNativePages) {
                                    ensureWanted()
                                    check(temporary.renameTo(File(cache, "$page.jpg")))
                                }
                                if (page <= 2) {
                                    RearLyricsTrace.record(c, "theme/standby-pages", "page=$page ${plan.width}x${plan.height} bytes=${bytes.size()}")
                                    changed(c)
                                }
                                grid.eraseColor(android.graphics.Color.BLACK)
                            }
                        }
                    })
            } finally { grid.recycle() }
            RearLyricsTrace.record(c, "theme/standby-pages", "${plan.width}x${plan.height}, ${plan.frames} frames, ${plan.pages} pages")
        } catch (_: CancellationException) {
            // Completed pages stay available when the next bright session starts.
        } catch (e: Exception) {
            synchronized(this) { if (demand == key) failed = key }
            RearLyricsTrace.record(c, "theme/standby-pages", "failed ${e.javaClass.simpleName}")
        } finally {
            work.deleteRecursively()
            synchronized(this) { pending = null }
            if (demand != null) changed(c)
        }
    }

    internal data class Plan(val width: Int, val height: Int, val frames: Int, val duration: Int) {
        val pages get() = (frames + PAGE_FRAMES - 1) / PAGE_FRAMES
    }

    internal fun plan(width: Int, height: Int, duration: Int): Plan {
        require(width > 0 && height > 0 && duration in 1..30_000)
        val scale = minOf(1.0, MAX_EDGE.toDouble() / max(width, height), sqrt(MAX_PIXELS.toDouble() / width / height))
        return Plan(max(1, (width * scale).toInt()), max(1, (height * scale).toInt()),
            ceil(duration * .012).toInt().coerceIn(2, 120), duration)
    }

    internal fun crop(spec: JSONObject, width: Int, height: Int): StandbyVideoFrames.Crop {
        val sourceWidth = spec.getInt("width").toDouble()
        val sourceHeight = spec.getInt("height").toDouble()
        val fill = max(width / sourceWidth, height / sourceHeight) * max(1.0, spec.optDouble("zoom", 1.0))
        val spanX = min(1.0, width / (sourceWidth * fill))
        val spanY = min(1.0, height / (sourceHeight * fill))
        return StandbyVideoFrames.Crop((1 - spanX) * spec.optDouble("x", .5).coerceIn(0.0, 1.0),
            (1 - spanY) * spec.optDouble("y", .5).coerceIn(0.0, 1.0), spanX, spanY)
    }
}
