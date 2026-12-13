package io.github.huleixin.tingyu.chrome

import android.content.Context
import androidx.compose.ui.graphics.Color
import org.json.JSONObject
import java.util.Locale
import kotlin.math.pow
import kotlin.math.roundToInt

// CustomInterfaceTheme.kt: the native engine publishes the same resolved roles consumed by WebView.
internal data class ThemeSeed(val primary: String, val secondary: String = "", val accent: String = "") {
    fun json() = JSONObject().put("primary", primary).put("secondary", secondary).put("accent", accent)

    companion object {
        val Default = ThemeSeed("#9575BC")
        private val hex = Regex("#?[0-9a-fA-F]{6}")
        fun parse(raw: JSONObject?): ThemeSeed? {
            if (raw == null) return null
            val primary = normalize(raw.optString("primary")) ?: return null
            val secondary = raw.optString("secondary").takeIf(String::isNotBlank)?.let { normalize(it) ?: return null }.orEmpty()
            val accent = raw.optString("accent").takeIf(String::isNotBlank)?.let { normalize(it) ?: return null }.orEmpty()
            return ThemeSeed(primary, secondary, accent)
        }
        fun normalize(raw: String): String? = raw.trim().takeIf(hex::matches)
            ?.let { "#" + it.removePrefix("#").uppercase(Locale.ROOT) }
    }
}

internal data class CustomInterfaceTheme(val seed: ThemeSeed) {
    val light = themeRoles(seed, true)
    val dark = themeRoles(seed, false)
    fun palette(lightMode: Boolean): InterfacePalette {
        val roles = (if (lightMode) light else dark).mapValues { Color(it.value.toLong() or 0xff000000L) }
        val tokens = InterfaceThemes.customColors(roles, lightMode)
        val background = listOf(roles.getValue("background"), roles.getValue("backgroundEnd"))
        return InterfacePalette(lightMode, "custom", tokens::get, { background })
    }
    fun json(): JSONObject = JSONObject().put("seed", seed.json())
        .put("light", JSONObject(light.mapValues { themeHex(it.value) }))
        .put("dark", JSONObject(dark.mapValues { themeHex(it.value) }))
}

/** Store only user choices. The same engine restores both modes before either renderer starts. */
internal object CustomThemeStore {
    private const val FILE = "tingyu_custom_interface_theme_v1"
    private var cached: CustomInterfaceTheme? = null
    @Synchronized fun read(context: Context): CustomInterfaceTheme = cached ?: run {
        val value = context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString("seed", null)
        val seed = runCatching { ThemeSeed.parse(value?.let(::JSONObject)) }.getOrNull() ?: ThemeSeed.Default
        CustomInterfaceTheme(seed).also { cached = it }
    }
    @Synchronized fun save(context: Context, seed: ThemeSeed): CustomInterfaceTheme =
        CustomInterfaceTheme(seed).also {
            context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString("seed", seed.json().toString()).apply()
            cached = it
        }
    @JvmStatic fun snapshot(context: Context): JSONObject = read(context).json()
    @JvmStatic fun launchColor(context: Context, light: Boolean): Int =
        (if (light) read(context).light else read(context).dark).getValue("background") or 0xff000000.toInt()
}

internal fun themeHex(color: Int): String = String.format(Locale.ROOT, "#%06X", color and 0xffffff)
internal fun themeRgb(hex: String): Int = hex.removePrefix("#").toInt(16)

private fun mix(a: Int, b: Int, fraction: Double): Int = listOf(16, 8, 0).fold(0) { rgb, shift ->
    val x = (a shr shift) and 255
    val y = (b shr shift) and 255
    rgb or ((x + (y - x) * fraction).roundToInt() shl shift)
}

private val linearRgb = DoubleArray(256) {
    val channel = it / 255.0
    if (channel <= .04045) channel / 12.92 else ((channel + .055) / 1.055).pow(2.4)
}
internal fun themeContrast(a: Int, b: Int): Double {
    fun luminance(c: Int) = .2126 * linearRgb[(c shr 16) and 255] +
        .7152 * linearRgb[(c shr 8) and 255] + .0722 * linearRgb[c and 255]
    val x = luminance(a)
    val y = luminance(b)
    return (maxOf(x, y) + .05) / (minOf(x, y) + .05)
}

private fun legible(color: Int, backgrounds: List<Int>, light: Boolean, ratio: Double): Int {
    if (backgrounds.all { themeContrast(color, it) >= ratio }) return color
    val end = if (light) 0x101013 else 0xFFFFFF
    var low = 0.0
    var high = 1.0
    repeat(10) {
        val middle = (low + high) / 2
        if (backgrounds.all { themeContrast(mix(color, end, middle), it) >= ratio }) high = middle else low = middle
    }
    return mix(color, end, high)
}

internal fun themeRoles(seed: ThemeSeed, light: Boolean): Map<String, Int> {
    val primary = themeRgb(seed.primary)
    val secondary = seed.secondary.ifEmpty { seed.primary }.let(::themeRgb)
    val accent = seed.accent.ifEmpty { seed.primary }.let(::themeRgb)
    val background = mix(if (light) 0xffffff else 0x111116, primary, if (light) .07 else .095)
    val backgroundEnd = mix(if (light) 0xf8f8fa else 0x13131a, secondary, .12)
    val surface = mix(if (light) 0xffffff else 0x211f28, secondary, if (light) .085 else .14)
    val sheet = mix(if (light) 0xffffff else 0x292730, secondary, if (light) .065 else .13)
    val backgrounds = listOf(background, backgroundEnd, surface, sheet)
    val button = legible(mix(primary, accent, .24), backgrounds, light, 4.65)
    val onAccent = if (themeContrast(0xffffff, button) >= themeContrast(0, button)) 0xffffff else 0
    return mapOf(
        "background" to background, "backgroundEnd" to backgroundEnd, "surface" to surface, "sheet" to sheet,
        "ink" to legible(mix(if (light) 0x17161b else 0xffffff, primary, .10), backgrounds, light, 7.0),
        "muted" to legible(mix(if (light) 0x56525e else 0xc3bdcc, secondary, .21), backgrounds, light, 4.65),
        "accent" to legible(mix(primary, accent, .38), backgrounds, light, 4.65),
        "border" to mix(if (light) 0x51495d else 0xb3a9bd, secondary, .23),
        "button" to button, "onAccent" to onAccent,
        "danger" to legible(if (light) 0xac303e else 0xff9aa6, backgrounds, light, 4.65),
        "glass" to mix(sheet, primary, .16), "reflection" to mix(0xffffff, primary, .10),
        "shadow" to mix(0x101013, secondary, .18),
        "disabled" to mix(if (light) 0x77737c else 0x8b8493, secondary, .17),
        "success" to legible(if (light) 0x32704e else 0x88d8a8, backgrounds, light, 4.65),
        "warning" to legible(if (light) 0x955816 else 0xefc487, backgrounds, light, 4.65),
    )
}
