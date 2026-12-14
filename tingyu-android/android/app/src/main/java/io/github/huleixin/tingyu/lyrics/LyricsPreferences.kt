package io.github.huleixin.tingyu.lyrics

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject

// Native preferences are authoritative. Visual export omits permissions, enablement and device IDs.
data class DesktopLyricsStyle(
    val doubleLine: Boolean = true, val wordHighlight: Boolean = true,
    val fontSize: Float = 22f, val font: String = "sans",
    val color: String = "#FFFFFF", val highlight: String = "#8FE6C3",
    val opacity: Float = .8f, val outline: Float = 2f, val splitLines: Boolean = false,
) {
    fun json() = JSONObject().put("doubleLine", doubleLine).put("wordHighlight", wordHighlight)
        .put("fontSize", fontSize).put("font", font).put("color", color).put("highlight", highlight)
        .put("opacity", opacity).put("outline", outline).put("splitLines", splitLines)
    companion object {
        fun from(value: JSONObject): DesktopLyricsStyle {
            val fallback = DesktopLyricsStyle()
            fun number(key: String, default: Float, min: Float, max: Float) =
                value.optDouble(key, default.toDouble()).toFloat().let { if (it.isFinite()) it.coerceIn(min, max) else default }
            fun color(key: String, default: String) = value.optString(key, default).takeIf { it.matches(Regex("#[0-9a-fA-F]{6}")) } ?: default
            return DesktopLyricsStyle(value.optBoolean("doubleLine", true), value.optBoolean("wordHighlight", true),
                number("fontSize", 22f, 14f, 40f), value.optString("font", "sans").takeIf { it in setOf("sans", "serif", "mono") } ?: "sans",
                color("color", fallback.color), color("highlight", fallback.highlight), number("opacity", .8f, .2f, 1f), number("outline", 2f, 0f, 5f), value.optBoolean("splitLines", false))
        }
    }
}

/** Per-device car adapter memory. Device ids are opaque hashes; names are only a display hint. */
data class CarDeviceProfile(
    val id: String = "",
    val name: String = "",
    val typeOverride: String = TYPE_AUTO,
    val protocol: String = PROTOCOL_INHERIT,
    val offsetMs: Int? = null,
    val content: String? = null,
) {
    fun json() = JSONObject().put("id", id).put("name", name.take(80)).put("type", typeOverride)
        .put("protocol", protocol).put("offsetMs", offsetMs ?: JSONObject.NULL).put("content", content ?: JSONObject.NULL)

    companion object {
        const val TYPE_AUTO = "auto"
        const val TYPE_CAR = "car"
        const val TYPE_HEADSET = "headset"
        const val TYPE_SPEAKER = "speaker"
        const val TYPE_UNKNOWN = "unknown"
        const val PROTOCOL_INHERIT = "inherit"

        private val types = setOf(TYPE_AUTO, TYPE_CAR, TYPE_HEADSET, TYPE_SPEAKER, TYPE_UNKNOWN)
        private val protocols = setOf(PROTOCOL_INHERIT, "avrcp", "vivo_ucar", CarLyricsProtocol.XIAOMI_CARWITH.key)

        fun from(value: JSONObject): CarDeviceProfile {
            val offset = if (value.has("offsetMs") && !value.isNull("offsetMs")) value.optInt("offsetMs", 0).coerceIn(-3000, 3000) else null
            return CarDeviceProfile(
                id = value.optString("id", "").take(80),
                name = value.optString("name", "").take(80),
                typeOverride = value.optString("type", TYPE_AUTO).takeIf { it in types } ?: TYPE_AUTO,
                protocol = value.optString("protocol", PROTOCOL_INHERIT).takeIf { it in protocols } ?: PROTOCOL_INHERIT,
                offsetMs = offset,
                content = value.optString("content", "").takeIf { it in setOf("original", "translation", "paired") },
            )
        }
    }
}

data class LyricsPreferencesState(
    val desktop: Boolean = false, val locked: Boolean = false, val hideInApp: Boolean = true,
    val x: Float = .5f, val y: Float = .25f, val style: DesktopLyricsStyle = DesktopLyricsStyle(),
    val bluetooth: Boolean = false, val device: String = "",
    val btMode:String="title",val btContent:String="original",val btIntervalMs:Int=1500,val btMaxChars:Int=180,
    val carMode: String = "auto", val carOffsetMs: Int = 0,
    val carProfiles: List<CarDeviceProfile> = emptyList(),
    val colorOsLyrics: Boolean = true,
) {
    /** The historical "bluetooth" key is the single source of truth for the car lyrics switch. */
    val carEnabled: Boolean get() = bluetooth

    fun json() = JSONObject().put("desktop", desktop).put("locked", locked).put("hideInApp", hideInApp)
        .put("x", x).put("y", y).put("style", style.json()).put("bluetooth", bluetooth).put("device", device)
        .put("btMode",btMode).put("btContent",btContent).put("btIntervalMs",btIntervalMs).put("btMaxChars",btMaxChars)
        .put("carMode", carMode).put("carOffsetMs", carOffsetMs)
        .put("carProfiles", org.json.JSONArray().also { array -> carProfiles.take(16).forEach { array.put(it.json()) } })
        .put("colorOsLyrics", colorOsLyrics)
    companion object {
        fun from(value: JSONObject): LyricsPreferencesState {
            fun coordinate(key: String, default: Float) = value.optDouble(key, default.toDouble()).toFloat().let { if (it.isFinite()) it.coerceIn(0f, 1f) else default }
            val profiles = value.optJSONArray("carProfiles")?.let { array ->
                (0 until array.length().coerceAtMost(16)).mapNotNull { index ->
                    array.optJSONObject(index)?.let(CarDeviceProfile::from)?.takeIf { it.id.isNotEmpty() }
                }.distinctBy { it.id }
            } ?: emptyList()
            return LyricsPreferencesState(value.optBoolean("desktop"), value.optBoolean("locked"), value.optBoolean("hideInApp", true),
                coordinate("x", .5f), coordinate("y", .25f), DesktopLyricsStyle.from(value.optJSONObject("style") ?: JSONObject()),
                value.optBoolean("bluetooth"), value.optString("device", "").take(80),
                value.optString("btMode","title").takeIf{it in setOf("title","title_song","artist","album","two_lines")}?:"title",
                value.optString("btContent","original").takeIf{it in setOf("original","translation","paired")}?:"original",
                value.optInt("btIntervalMs",1500).coerceIn(1500,5000),value.optInt("btMaxChars",180).coerceIn(32,180),
                CarLyricsProtocol.from(value.optString("carMode", "auto")).key,
                value.optInt("carOffsetMs", 0).coerceIn(-3000, 3000), profiles,
                value.optBoolean("colorOsLyrics", true))
        }
    }
}

class LyricsPreferences private constructor(context: Context) {
    private val disk = context.applicationContext.getSharedPreferences("lyrics-projection", Context.MODE_PRIVATE)
    private val mutable = MutableStateFlow(LyricsPreferencesState.from(runCatching { JSONObject(disk.getString("settings", "{}")!!) }.getOrDefault(JSONObject())))
    val state = mutable.asStateFlow()
    @Synchronized fun update(change: (LyricsPreferencesState) -> LyricsPreferencesState) {
        val next = LyricsPreferencesState.from(change(mutable.value).json())
        disk.edit().putString("settings", next.json().toString()).apply()
        mutable.value = next
    }
    companion object {
        @Volatile private var instance: LyricsPreferences? = null
        @JvmStatic fun get(context: Context): LyricsPreferences = instance ?: synchronized(this) {
            instance ?: LyricsPreferences(context).also { instance = it }
        }
    }
}
