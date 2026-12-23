package io.github.huleixin.tingyu.lyrics

import android.content.Context
import android.media.MediaMetadata
import com.getcapacitor.JSObject
import io.github.huleixin.tingyu.minimal.MinimalPlayerRuntime
import io.github.huleixin.tingyu.playback.PlaybackDiagnostics
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.collect

// Feature lifecycle belongs to the existing playback service. Disabled features own no windows/jobs.
class LyricsFeatureHost(private val context: Context, private val sink: CarLyricsSessionSink) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var source: LyricsProjectionSource? = null
    private var desktop: DesktopLyricsController? = null
    private var car: CarLyricsManager? = null
    private var canonical: MediaMetadata? = null
    private val preferences = LyricsPreferences.get(context)

    init {
        active = this
        scope.launch {
            preferences.state.collect { settings ->
                if ((settings.desktop || settings.bluetooth) && source == null) {
                    runCatching { LyricsProjectionSource(MinimalPlayerRuntime.get(context)) }.onSuccess { source = it }.onFailure {
                        PlaybackDiagnostics.note("lyrics-projection-start", JSObject().put("error", it.javaClass.simpleName))
                    }
                    if (source == null) return@collect
                }
                if (settings.desktop && desktop == null) {
                    runCatching { DesktopLyricsController(context, source!!) }.onSuccess { desktop = it }.onFailure {
                        DesktopLyricsController.status.value = "window-error"
                        PlaybackDiagnostics.note("desktop-lyrics-start", desktopLyricsFailure(it))
                    }
                }
                if (!settings.desktop) { desktop?.close(); desktop = null }
                if (settings.bluetooth && car == null) {
                    runCatching {
                        CarLyricsManager(context, source!!, sink, preferences, A2dpLyricsDevices(context))
                    }.onSuccess {
                        car = it
                        canonical?.let(it::canonical)
                    }.onFailure {
                        PlaybackDiagnostics.note("car-lyrics-start", JSObject().put("error", it.javaClass.simpleName))
                        CarLyricsDiagnostics.update(CarLyricsDiagnosticState(
                            enabled = true, reason = CarLyricsReason.INTERNAL_ERROR,
                            detail = it.javaClass.simpleName,
                        ))
                    }
                }
                if (!settings.bluetooth) { car?.close(); car = null }
                if (!settings.desktop && !settings.bluetooth) { source?.close(); source = null }
            }
        }
    }

    fun canonical(value: MediaMetadata) {
        canonical = value
        val manager = car
        if (manager == null) {
            sink.publishMetadata(value, true)
        } else {
            manager.canonical(value)
        }
    }

    fun close() {
        scope.cancel()
        desktop?.close()
        car?.close()
        source?.close()
        if (active === this) active = null
    }

    companion object {
        private var active: LyricsFeatureHost? = null

        @JvmStatic
        fun testBluetooth(wholeOnly: Boolean = false) = active?.car?.test(wholeOnly) == true
    }
}
