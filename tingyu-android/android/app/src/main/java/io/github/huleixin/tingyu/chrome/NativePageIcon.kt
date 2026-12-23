package io.github.huleixin.tingyu.chrome

import android.graphics.Paint
import android.graphics.Path
import android.util.Log
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.core.graphics.PathParser
import io.github.huleixin.tingyu.R
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageIcon.kt
// Geometry is exported from the same bundled Lucide icons used by the original pages.
@Volatile
private var definitions: JSONObject? = null
private val iconPathCache = ConcurrentHashMap<String, List<Path>>()

internal fun warmPageIcons(context: android.content.Context) {
    if (definitions != null) return
    runCatching {
        context.applicationContext.resources.openRawResource(R.raw.native_page_icons)
            .bufferedReader().use { JSONObject(it.readText()) }
            .also { definitions = it }
    }
}
private val arcCommandRegex = Regex("([Aa])([^AaMmLlHhVvCcSsQqTtZz]*)")
private val svgNumberRegex = Regex("^[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?")

internal fun normalizeSvgPathForAndroid(d: String): String {
    if (!d.contains('a', ignoreCase = true)) return d
    return arcCommandRegex.replace(d) { match ->
        val cmd = match.groupValues[1]
        val rawArgs = match.groupValues[2]
        val tokens = ArrayList<String>(14)
        var i = 0
        val n = rawArgs.length
        fun skipSep() {
            while (i < n && (rawArgs[i].isWhitespace() || rawArgs[i] == ',')) i++
        }
        fun readNumber(): String? {
            skipSep()
            if (i >= n) return null
            val m = svgNumberRegex.find(rawArgs.substring(i)) ?: return null
            i += m.value.length
            return m.value
        }
        fun readFlag(): String? {
            skipSep()
            if (i < n && (rawArgs[i] == '0' || rawArgs[i] == '1')) {
                return rawArgs[i++].toString()
            }
            return null
        }
        while (i < n) {
            skipSep()
            if (i >= n) break
            val rx = readNumber() ?: return@replace match.value
            val ry = readNumber() ?: return@replace match.value
            val rot = readNumber() ?: return@replace match.value
            val large = readFlag() ?: return@replace match.value
            val sweep = readFlag() ?: return@replace match.value
            val x = readNumber() ?: return@replace match.value
            val y = readNumber() ?: return@replace match.value
            tokens.add(rx)
            tokens.add(ry)
            tokens.add(rot)
            tokens.add(large)
            tokens.add(sweep)
            tokens.add(x)
            tokens.add(y)
        }
        if (tokens.isEmpty()) match.value else "$cmd${tokens.joinToString(" ")}"
    }
}

private fun safeFallbackPaths(): List<Path> = listOf(
    Path().apply {
        addCircle(12f, 12f, 8f, Path.Direction.CW)
        addCircle(12f, 12f, 2.5f, Path.Direction.CW)
    },
)

/** Shared permitted icon geometry, also used for immersive glass cutouts. */
internal fun pageIconPaths(context: android.content.Context, name: String): List<Path> {
    iconPathCache[name]?.let { return it }
    val resolved = runCatching {
        val root = definitions ?: context.resources.openRawResource(R.raw.native_page_icons)
            .bufferedReader().use { JSONObject(it.readText()) }.also { definitions = it }
        val nodes = root.optJSONArray(name)
        if (nodes == null || nodes.length() == 0) {
            return@runCatching when (name) {
                "chevron-up" -> listOf(Path().apply { moveTo(18f, 15f); lineTo(12f, 9f); lineTo(6f, 15f) })
                "chevron-down" -> listOf(Path().apply { moveTo(6f, 9f); lineTo(12f, 15f); lineTo(18f, 9f) })
                else -> emptyList()
            }
        }
        (0 until nodes.length()).map { index ->
            val node = nodes.getJSONArray(index)
            val a = node.getJSONObject(1)
            fun number(key: String, default: Double = 0.0) = a.optDouble(key, default).toFloat()
            Path().apply {
                when (node.getString(0)) {
                    "path" -> {
                        val normalized = normalizeSvgPathForAndroid(a.getString("d"))
                        PathParser.createPathFromPathData(normalized)?.let { set(it) }
                    }
                    "circle" -> addCircle(number("cx"), number("cy"), number("r"), Path.Direction.CW)
                    "ellipse" -> addOval(
                        number("cx") - number("rx"),
                        number("cy") - number("ry"),
                        number("cx") + number("rx"),
                        number("cy") + number("ry"),
                        Path.Direction.CW,
                    )
                    "rect" -> addRoundRect(
                        number("x"),
                        number("y"),
                        number("x") + number("width"),
                        number("y") + number("height"),
                        number("rx"),
                        number("ry", a.optDouble("rx", 0.0)),
                        Path.Direction.CW,
                    )
                    "line" -> {
                        moveTo(number("x1"), number("y1"))
                        lineTo(number("x2"), number("y2"))
                    }
                    "polyline", "polygon" -> {
                        val points = a.optString("points").trim().split(Regex("[ ,]+")).mapNotNull { it.toFloatOrNull() }
                        points.chunked(2).filter { it.size == 2 }.forEachIndexed { i, p ->
                            if (i == 0) moveTo(p[0], p[1]) else lineTo(p[0], p[1])
                        }
                        if (node.getString(0) == "polygon") close()
                    }
                }
            }
        }
    }.getOrElse { error ->
        Log.w("NativePageIcon", "Failed to parse icon '$name', falling back to safe default", error)
        if (name != "disc-3") {
            runCatching { pageIconPaths(context, "disc-3") }.getOrNull()?.takeIf { it.isNotEmpty() } ?: safeFallbackPaths()
        } else {
            safeFallbackPaths()
        }
    }
    iconPathCache.putIfAbsent(name, resolved)
    return resolved
}

@Composable
internal fun PageIcon(name: String, color: Color, modifier: Modifier, filled: Boolean = false) {
    if (name == "lyric-stage") {
        io.github.huleixin.tingyu.minimal.ui.LyricStageIcon(color, modifier)
        return
    }
    val context = LocalContext.current
    val paths = remember(name) { pageIconPaths(context, name) }
    val paint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2f
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }
    }
    Canvas(modifier) {
        drawIntoCanvas { canvas ->
            paint.color = color.toArgb()
            paint.style = if (filled) Paint.Style.FILL_AND_STROKE else Paint.Style.STROKE
            val native = canvas.nativeCanvas
            native.save()
            native.scale(size.width / 24f, size.height / 24f)
            paths.forEach { native.drawPath(it, paint) }
            native.restore()
        }
    }
}
