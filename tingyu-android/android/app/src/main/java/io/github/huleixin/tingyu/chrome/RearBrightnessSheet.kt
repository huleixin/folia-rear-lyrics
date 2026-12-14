package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.ShizukuRearDisplaySettings
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// Sheet-local edits only reach the window after an explicit save.
internal class RearBrightnessEdit(idle: Boolean, config: ShizukuRearDisplaySettings.Config) {
    val idle = idle
    var custom by mutableStateOf(config.brightness() >= 0)
    var brightness by mutableFloatStateOf(if (custom) config.brightness().toFloat() else 60f)
    var idleEnabled by mutableStateOf(config.idleEnabled())
    var delay by mutableIntStateOf(config.idleDelaySeconds())
    var dimBrightness by mutableFloatStateOf(config.dimBrightness().toFloat())
    var saving by mutableStateOf(false)
    var error by mutableStateOf("")
}

@Composable internal fun RearBrightnessSheet(edit: RearBrightnessEdit, interactive: Boolean, onClose: () -> Unit, onSaved: () -> Unit) {
    val palette = LocalInterfacePalette.current
    val theme = remember(palette) { TyPanelTheme.from(palette) }
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    val active = interactive && !edit.saving
    val min = ShizukuRearDisplaySettings.MIN_PERCENT.toFloat()
    val maxBrightness = ShizukuRearDisplaySettings.MAX_BRIGHTNESS.toFloat()
    val maxDimBrightness = ShizukuRearDisplaySettings.MAX_DIM_BRIGHTNESS.toFloat()
    TySheetFrame(theme, if (edit.idle) "闲置护屏" else "背屏亮度", "仅应用于 Shizuku 背屏", .66f,
        onClose = onClose, dragToDismiss = true, footer = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (edit.error.isNotBlank()) Text(edit.error, color = theme.danger, fontSize = 12.sp, lineHeight = 17.sp)
                TyPrimaryButton(theme, if (edit.saving) "正在保存…" else "保存并应用", active) {
                    val idleEnabled = edit.idleEnabled
                    val delay = edit.delay
                    val dimBrightness = edit.dimBrightness.roundToInt()
                    val brightness = if (edit.custom) edit.brightness.roundToInt() else -1
                    edit.saving = true
                    edit.error = ""
                    scope.launch {
                        val error = withContext(Dispatchers.IO) {
                            if (edit.idle) ShizukuRearDisplaySettings.saveIdle(context, idleEnabled, delay, dimBrightness)
                            else ShizukuRearDisplaySettings.saveBrightness(context, brightness)
                        }
                        if (error == null) onSaved() else {
                            edit.error = error
                            edit.saving = false
                        }
                    }
                }
            }
        }) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.alpha(if (active) 1f else .6f)) {
            if (edit.idle) {
                Row(Modifier.fillMaxWidth().heightIn(min = 52.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("自动降亮", color = theme.text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text("闲置后降低背屏亮度", color = theme.muted, fontSize = 12.sp)
                    }
                    RearSwitch("自动降亮", edit.idleEnabled, active) { edit.idleEnabled = it }
                }
                if (edit.idleEnabled) {
                    Text("降亮时间", color = theme.muted, fontSize = 12.sp)
                    RearSegments(listOf(10, 30, 60).map { seconds ->
                        brightnessSegment(seconds.toString(), "$seconds 秒", edit.delay == seconds, active)
                    }, { id, _, _ -> edit.delay = id.toInt() })
                    SettingsSlider(theme, "降亮目标", hint = "可设为 1%–50%", value = edit.dimBrightness,
                        min = min, max = maxDimBrightness, step = 1f, unit = "%", enabled = active) { edit.dimBrightness = it }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        PageIcon("sun", theme.muted, Modifier.size(18.dp))
                        Text("触摸背屏后自动恢复正常亮度", color = theme.muted, fontSize = 12.sp)
                    }
                }
            } else {
                RearSegments(listOf(
                    brightnessSegment("system", "跟随系统", !edit.custom, active),
                    brightnessSegment("custom", "自定义", edit.custom, active),
                ), { id, _, _ -> edit.custom = id == "custom" })
                if (edit.custom) {
                    var displayed by remember { mutableIntStateOf(edit.brightness.roundToInt()) }
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
                        Text("$displayed%", color = theme.accent, fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.width(8.dp))
                        Text("背屏亮度", color = theme.muted, fontSize = 12.sp, modifier = Modifier.padding(bottom = 5.dp))
                    }
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        PageIcon("sun", theme.muted, Modifier.size(18.dp))
                        Box(Modifier.weight(1f)) {
                            SettingsSlider(theme, "背屏亮度", value = edit.brightness, min = min, max = maxBrightness,
                                enabled = active, showLabel = false,
                                onPreview = { displayed = it.roundToInt() }) { edit.brightness = it }
                        }
                        PageIcon("sun", theme.accent, Modifier.size(22.dp))
                    }
                    Text("可设为 1%–100%", color = theme.muted, fontSize = 12.sp)
                }
            }
        }
    }
}

private fun brightnessSegment(id: String, title: String, selected: Boolean, enabled: Boolean) =
    NativePageItem(id = id, title = title, subtitle = "", image = "", action = id,
        secondary = "", secondaryLabel = "", disabled = !enabled, selected = selected)
