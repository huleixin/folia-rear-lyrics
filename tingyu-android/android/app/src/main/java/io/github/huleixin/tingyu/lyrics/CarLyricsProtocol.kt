package io.github.huleixin.tingyu.lyrics

import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.app.UiModeManager
import android.media.MediaMetadata
import io.github.huleixin.tingyu.minimal.MinimalPlayerState
import kotlin.math.ceil
import kotlin.math.roundToLong

// CarLyricsProtocol.kt: capability model, public protocol keys and offset-aware timing helpers.

enum class CarLyricsProtocol(val key: String) {
    AUTO("auto"),
    AVRCP("avrcp"),
    VIVO_UCAR("vivo_ucar"),
    XIAOMI_CARWITH("xiaomi_carwith");

    companion object {
        fun from(value: String): CarLyricsProtocol = values().firstOrNull { it.key == value } ?: AUTO
    }
}

internal fun requestedCarProtocol(settings: LyricsPreferencesState, profile: CarDeviceProfile?) =
    CarLyricsProtocol.from(profile?.protocol?.takeUnless { it == CarDeviceProfile.PROTOCOL_INHERIT } ?: settings.carMode)

// A generic car UI, installed package or manufacturer never opts a device into CarWith.
internal fun CarLyricsProtocol.resolve(vivoAvailable: Boolean): CarLyricsProtocol = when (this) {
    CarLyricsProtocol.AUTO, CarLyricsProtocol.VIVO_UCAR ->
        if (vivoAvailable) CarLyricsProtocol.VIVO_UCAR else CarLyricsProtocol.AVRCP
    else -> this
}

internal fun CarLyricsProtocol.blockedByCarUi(carUi: Boolean) = this == CarLyricsProtocol.AVRCP && carUi

enum class CarLyricsContent(val key: String) {
    ORIGINAL("original"),
    TRANSLATION("translation"),
    PAIRED("paired");

    companion object {
        fun from(value: String): CarLyricsContent = values().firstOrNull { it.key == value } ?: ORIGINAL
    }
}

data class CarLyricsCapabilities(
    val titleField: Boolean = false,
    val secondField: Boolean = false,
    val fullTimeline: Boolean = false,
    val translation: Boolean = false,
    val offset: Boolean = true,
    val vehicleConfirmable: Boolean = false,
)

/**
 * Public, independently implemented keys used by vivo Jovi InCar / ucar aware head units.
 *
 * These are not an Android SDK contract: car versions differ in what they read. The adapter
 * therefore writes both documented layers and always gives up to plain AVRCP when the phone
 * is not a vivo-family device or the car stack is absent.
 */
object VivoUcarProtocol {
    const val KEY_LYRICS_WHOLE = "ucar.media.metadata.LYRICS_WHOLE"
    const val KEY_LYRICS_STATUS = "ucar.media.metadata.LYRICS_STATUS"
    const val KEY_SUPPORT_EVENT = "vivomusicmix.media.metadata.support_event"

    const val EXTRA_ACTION_KEY = "vivomusicmix.meida.extra.key.action"
    const val EXTRA_ACTION_LRC_CHANGE = "vivomusicmix.extra.lrc_change"
    // "meidia" is the spelling used by the car bridge; correcting it breaks delivery.
    const val EXTRA_MEDIA_ID_KEY = "vivomusicmix.extra.key.meidia_id"
    const val EXTRA_LYRIC_KEY = "vivomusicmix.extra.key.lyric"

    /** play/pause/previous/next (7) + lyric (8) + progress/time (16). */
    const val SUPPORT_EVENT = 31L

    const val STATUS_READY = 0L

    fun lyricEvent(vivoId: String, lrc: String): Bundle = Bundle().apply {
        putString(EXTRA_ACTION_KEY, EXTRA_ACTION_LRC_CHANGE)
        // vivo keys the cached lyric by "title|artist"; a MediaSession media id is ignored.
        putString(EXTRA_MEDIA_ID_KEY, vivoId.take(160))
        putString(EXTRA_LYRIC_KEY, lrc)
    }

    fun metadataWithLyrics(original: MediaMetadata, lrc: String): MediaMetadata =
        MediaMetadata.Builder(original)
            .putString(KEY_LYRICS_WHOLE, lrc)
            .putLong(KEY_LYRICS_STATUS, STATUS_READY)
            .putLong(KEY_SUPPORT_EVENT, SUPPORT_EVENT)
            .build()

    fun metadataWithCapability(original: MediaMetadata): MediaMetadata =
        MediaMetadata.Builder(original).putLong(KEY_SUPPORT_EVENT, SUPPORT_EVENT).build()
}

/** Environment facts that decide whether a dedicated channel is genuinely available. */
object CarLyricsEnvironment {
    private val vivoPackages = listOf(
        "com.vivo.car.networking",
        "com.vivo.musicwidgetmix",
        "com.vivo.car.vs",
    )

    fun isVivoFamily(): Boolean {
        val maker = (Build.MANUFACTURER + " " + Build.BRAND).lowercase()
        return maker.contains("vivo") || maker.contains("iqoo")
    }

    @Volatile private var vivoStackCache: Boolean? = null

    fun hasVivoCarStack(context: Context): Boolean {
        vivoStackCache?.let { return it }
        val present = vivoPackages.any { pkg ->
            runCatching { context.packageManager.getPackageInfo(pkg, 0) }.isSuccess
        }
        vivoStackCache = present
        return present
    }

    fun vivoAvailable(context: Context): Boolean = isVivoFamily() && hasVivoCarStack(context)

    /** Android Auto / AAOS projection: the official media card has no lyric contract. */
    fun androidAutoUi(context: Context): Boolean {
        val manager = context.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager ?: return false
        return manager.currentModeType == Configuration.UI_MODE_TYPE_CAR
    }

    fun protocolAvailable(context: Context, protocol: CarLyricsProtocol): Boolean = when (protocol) {
        CarLyricsProtocol.AVRCP, CarLyricsProtocol.AUTO, CarLyricsProtocol.XIAOMI_CARWITH -> true
        CarLyricsProtocol.VIVO_UCAR -> vivoAvailable(context)
    }

    fun capabilities(protocol: CarLyricsProtocol): CarLyricsCapabilities = when (protocol) {
        CarLyricsProtocol.AVRCP, CarLyricsProtocol.AUTO -> CarLyricsCapabilities(
            titleField = true, secondField = true, fullTimeline = false,
            translation = true, offset = true,
        )
        CarLyricsProtocol.VIVO_UCAR, CarLyricsProtocol.XIAOMI_CARWITH -> CarLyricsCapabilities(
            titleField = false, secondField = false, fullTimeline = true,
            translation = true, offset = true,
        )
    }
}

/** Offset-aware line lookup on top of the shared projection. No re-parsing, no second clock. */
object CarLyricsTimeline {
    fun offsetSec(offsetMs: Int): Double = offsetMs.coerceIn(-3000, 3000) / 1000.0

    fun indexAt(state: MinimalPlayerState, nowElapsedMs: Long, offsetMs: Int): Int {
        val valid = state.playback.track.present && state.lyrics.songKey == state.playback.track.key &&
            state.lyrics.epoch == state.playback.epoch && state.lyrics.status == io.github.huleixin.tingyu.minimal.MinimalLyricsStatus.READY
        if (!valid) return -1
        return state.lyrics.activeIndex(state.playback.lyricSecAt(nowElapsedMs) + offsetSec(offsetMs))
    }

    /** Milliseconds until the next offset-adjusted boundary; null when there is nothing to wait for. */
    fun nextDelayMs(state: MinimalPlayerState, nowElapsedMs: Long, offsetMs: Int): Long? {
        val playback = state.playback
        if (!playback.playing || playback.buffering || playback.playbackRate <= 0f) return null
        val valid = playback.track.present && state.lyrics.songKey == playback.track.key &&
            state.lyrics.epoch == playback.epoch && state.lyrics.status == io.github.huleixin.tingyu.minimal.MinimalLyricsStatus.READY
        if (!valid) return null
        val cap = playback.maxExtrapolationMs
        val elapsed = (nowElapsedMs - playback.anchorElapsedMs).coerceAtLeast(0)
        if (elapsed >= cap) return null
        val offset = offsetSec(offsetMs)
        val time = playback.lyricSecAt(nowElapsedMs) + offset
        val start = state.lyrics.lines.firstOrNull { it.startSec > time }?.startSec ?: return null
        val delay = ceil((start - time) * 1000 / playback.playbackRate).toLong().coerceAtLeast(1)
        if (delay > cap - elapsed) return null
        val realStartMs = ((start - offset) * 1000).roundToLong()
        if (playback.track.durationMs > 0 && realStartMs > playback.track.durationMs + 1000) return null
        return delay
    }

    fun nextLine(state: MinimalPlayerState, index: Int): io.github.huleixin.tingyu.minimal.MinimalLyricLine? =
        if (index >= 0) state.lyrics.lines.getOrNull(index + 1) else null

    fun isUnsynced(state: MinimalPlayerState): Boolean {
        val lines = state.lyrics.lines
        return lines.size > 1 && lines.all { kotlin.math.abs(it.startSec) < 0.01 }
    }
}
