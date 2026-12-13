package io.github.huleixin.tingyu.minimal.immersive

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import io.github.huleixin.tingyu.DevicePerformanceTier
import io.github.huleixin.tingyu.DevicePerformanceTierResolver
import io.github.huleixin.tingyu.chrome.LocalLiquidReduced
import io.github.huleixin.tingyu.diagnostics.DiagnosticLog
import io.github.huleixin.tingyu.minimal.immersive.port.*
import org.json.JSONObject

// Renderer capability policy; no playback state or user content enters diagnostics.
internal object ImmersiveRenderSafety {
    private var preferences: SharedPreferences? = null
    var gpuDisabled by mutableStateOf(false)
        private set

    fun attach(context: Context) {
        if (preferences != null) return
        preferences = context.applicationContext.getSharedPreferences("immersive_renderer", Context.MODE_PRIVATE)
        gpuDisabled = preferences!!.getBoolean("gpu_disabled", false)
    }

    /** Failed drivers remain on the mature CPU path on later launches. */
    fun rejectGpu(error: Exception?) {
        if (gpuDisabled) return
        gpuDisabled = true
        preferences?.edit()?.putBoolean("gpu_disabled", true)?.apply()
        DiagnosticLog.event("player-style", "warn", "renderer-cpu-fallback", JSONObject()
            .put("style", "immersive").put("renderer", "cpu")
            .put("errorType", error?.javaClass?.simpleName ?: "shader-rejected"))
    }
}

@Composable internal fun ApplyImmersiveRenderPolicy(preview: Boolean) {
    val context = LocalContext.current
    val reduced = LocalLiquidReduced.current
    val tier = remember(context) {
        ImmersiveRenderSafety.attach(context)
        DevicePerformanceTierResolver.resolve(context)
    }
    SideEffect {
        if (!preview) {
            MeloXSettingsRuntime.reduceMotion = reduced
            MeloXSettingsRuntime.lyricReduceMotion = reduced
            MeloXSettingsRuntime.lyricRenderingQuality = when {
                tier == DevicePerformanceTier.LOW || ImmersiveRenderSafety.gpuDisabled -> MeloXLyricsRenderingQuality.Low
                tier == DevicePerformanceTier.BALANCED -> MeloXLyricsRenderingQuality.Balanced
                else -> MeloXLyricsRenderingQuality.High
            }
            MeloXSettingsRuntime.lyricBackgroundFrameRate = when (tier) {
                DevicePerformanceTier.LOW -> 15
                DevicePerformanceTier.BALANCED -> 20
                DevicePerformanceTier.HIGH -> 24
            }
        }
    }
}
