package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject

// CustomThemeEditor.kt — all preview state is scoped to this native settings destination.
private val themePresets = listOf(
    "暮紫" to "#9575BC", "海蓝" to "#5889B8", "松绿" to "#639478",
    "奶杏" to "#B88B5F", "浅樱" to "#C47790", "曜石" to "#85858C",
)
private enum class ThemeSheet { COLOR, AI }

@Composable
internal fun CustomThemeEditor(onClose: () -> Unit, onApply: (ThemeSeed) -> Unit, resumeJson: String?) {
    val context = LocalContext.current
    val palette = LocalInterfacePalette.current
    val installed = remember { CustomThemeStore.read(context).seed }
    val resume = remember(resumeJson) { resumeJson?.let { runCatching { JSONObject(it) }.getOrNull() } }
    var draft by remember { mutableStateOf(ThemeSeed.parse(resume?.optJSONObject("draft")) ?: installed) }
    val dragPreview = remember { mutableStateOf<String?>(null) }
    var previewLight by remember { mutableStateOf(resume?.optBoolean("previewLight", palette.light) ?: palette.light) }
    var sheet by remember { mutableStateOf(if (resume != null) ThemeSheet.AI else null) }
    val openEntitlements = LocalOpenEntitlements.current
    var applied by remember { mutableStateOf(false) }
    val insets = LocalSettingsSafeInsets.current
    val canInteract = !LocalWebOverlayActive.current && !applied
    val closeSheet = { sheet = null; dragPreview.value = null }
    SettingsBackHandler(enabled = canInteract && sheet == null, onBack = onClose)
    MaterialTheme(colorScheme = interfaceMaterialScheme(palette, MaterialTheme.colorScheme)) {
        BoxWithConstraints(Modifier.fillMaxSize().background(palette.surface)) {
            val split = maxWidth >= 660.dp && maxHeight >= 330.dp
            val previewHeight = when {
                maxHeight < 620.dp -> 168.dp
                maxHeight > 850.dp -> 224.dp
                else -> 200.dp
            }
            Column(Modifier.fillMaxSize().padding(start = 16.dp, end = 16.dp, top = (insets?.top ?: 0f).dp)) {
                Row(Modifier.fillMaxWidth().height(56.dp), verticalAlignment = Alignment.CenterVertically) {
                    ThemeIconButton("返回", "chevron-left", enabled = canInteract, onClick = onClose)
                    Text("自定义主题", Modifier.weight(1f).padding(start = 8.dp), color = palette.ink, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    TextButton(enabled = canInteract, onClick = { draft = ThemeSeed.Default }) { Text("重置") }
                }
                val preview: @Composable () -> Unit = {
                    CustomThemePreview(draft, dragPreview, previewLight, previewHeight) { previewLight = it }
                }
                val controls: @Composable () -> Unit = {
                    Text("预设颜色", color = palette.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        themePresets.forEach { (label, hex) ->
                            val selectedColor = draft == ThemeSeed(hex)
                            Box(Modifier.size(48.dp).semantics { contentDescription = label; selected = selectedColor }
                                .chromeClickable(enabled = canInteract, role = Role.RadioButton) { draft = ThemeSeed(hex) },
                                contentAlignment = Alignment.Center) {
                                Box(Modifier.size(34.dp).clip(CircleShape).background(themeColor(hex))
                                    .border(if (selectedColor) 2.dp else 1.dp, if (selectedColor) palette.ink else palette.border, CircleShape))
                            }
                        }
                    }
                    ThemeEditorEntry("自由取色", "palette", canInteract) { sheet = ThemeSheet.COLOR }
                    ThemeEditorEntry("AI 灵感配色", "sparkles", canInteract) { sheet = ThemeSheet.AI }
                }
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
                    if (split) {
                        Row(Modifier.widthIn(max = 960.dp).fillMaxWidth().verticalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                            Box(Modifier.weight(1f)) { preview() }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) { controls() }
                        }
                    } else {
                        Column(Modifier.widthIn(max = 560.dp).fillMaxWidth().verticalScroll(rememberScrollState()),
                            verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            preview()
                            controls()
                        }
                    }
                }
                Button(
                    enabled = canInteract,
                    onClick = { applied = true; onApply(draft); onClose() },
                    modifier = Modifier.widthIn(max = 500.dp).fillMaxWidth().height(48.dp).align(Alignment.CenterHorizontally),
                ) { Text("保存并应用") }
                Spacer(Modifier.height(((insets?.bottom ?: 0f) + 8f).dp))
            }
            TyPanelOverlay(sheet != null, palette.light, onClose = closeSheet) {
                when (sheet) {
                    ThemeSheet.COLOR -> CustomThemeColorSheet(draft.primary, closeSheet,
                        onPreview = { dragPreview.value = it },
                        onConfirm = { draft = ThemeSeed(it); closeSheet() })
                    ThemeSheet.AI -> CustomThemeAiSheet(closeSheet, onOpenEntitlements = {
                        closeSheet()
                        openEntitlements(JSONObject().put("draft",draft.json()).put("previewLight",previewLight).toString(), "ai-5")
                    }) { draft = it; closeSheet() }
                    null -> Unit
                }
            }
        }
    }
}

internal fun themeColor(hex: String) = Color(themeRgb(hex).toLong() or 0xff000000L)

@Composable
private fun ThemeIconButton(
    label: String, icon: String, enabled: Boolean = true, tint: Color = LocalInterfacePalette.current.ink, onClick: () -> Unit,
) {
    Box(Modifier.size(48.dp).clip(CircleShape).semantics { contentDescription = label }
        .chromeClickable(enabled = enabled, role = Role.Button, onClick = onClick), contentAlignment = Alignment.Center) {
        PageIcon(icon, tint, Modifier.size(20.dp))
    }
}

@Composable
private fun ThemeEditorEntry(label: String, icon: String, enabled: Boolean, onClick: () -> Unit) {
    val palette = LocalInterfacePalette.current
    Row(Modifier.fillMaxWidth().height(50.dp).clip(RoundedCornerShape(14.dp)).background(palette.card)
        .chromeClickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PageIcon(icon, palette.accent, Modifier.size(19.dp))
        Text(label, Modifier.weight(1f), color = palette.ink, fontSize = 15.sp)
        PageIcon("chevron-right", palette.muted, Modifier.size(16.dp))
    }
}

/** Fixed demo artwork. No route, player, image loader, remote request, or animation is mounted here. */
@Composable
private fun CustomThemePreview(seed: ThemeSeed, drag: State<String?>, light: Boolean, height: androidx.compose.ui.unit.Dp, onMode: (Boolean) -> Unit) {
    val current = drag.value?.let(::ThemeSeed) ?: seed
    val roles = remember(current, light) { themeRoles(current, light).mapValues { themeColor(themeHex(it.value)) } }
    val ink = roles.getValue("ink")
    val muted = roles.getValue("muted")
    val accent = roles.getValue("accent")
    val card = roles.getValue("surface")
    Column(Modifier.fillMaxWidth().height(height).clip(RoundedCornerShape(16.dp))
        .background(roles.getValue("background")).padding(horizontal = 10.dp, vertical = 5.dp)) {
        Row(Modifier.fillMaxWidth().height(48.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("推荐", Modifier.weight(1f), color = ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            ThemeIconButton("浅色预览", "sun", tint = if (light) accent else muted) { onMode(true) }
            ThemeIconButton("深色预览", "moon", tint = if (light) muted else accent) { onMode(false) }
        }
        Row(Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(card).padding(horizontal = 9.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f)) {
                Text("听屿漫游", color = ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                Text("为此刻挑选的音乐", color = muted, fontSize = 10.sp, maxLines = 1)
            }
            Text("立即漫游", color = roles.getValue("onAccent"), fontSize = 11.sp, modifier = Modifier
                .clip(RoundedCornerShape(9.dp)).background(roles.getValue("button")).padding(horizontal = 9.dp, vertical = 5.dp))
        }
        Spacer(Modifier.height(4.dp))
        Row(Modifier.fillMaxWidth().height(32.dp).clip(RoundedCornerShape(9.dp)).background(roles.getValue("sheet")).padding(horizontal = 7.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.size(22.dp).background(card, RoundedCornerShape(5.dp)), contentAlignment = Alignment.Center) {
                PageIcon("music", accent, Modifier.size(14.dp))
            }
            Text("海风来信", Modifier.weight(1f), color = ink, fontSize = 11.sp)
            PageIcon("play", accent, Modifier.size(17.dp))
        }
        Row(Modifier.fillMaxWidth().height(30.dp), horizontalArrangement = Arrangement.SpaceAround, verticalAlignment = Alignment.CenterVertically) {
            listOf("推荐", "资料库", "搜索", "设置").forEachIndexed { index, label ->
                Text(label, color = if (index == 0) accent else muted, fontSize = 10.sp)
            }
        }
    }
}

@Composable
private fun CustomThemeColorSheet(initial: String, onClose: () -> Unit, onPreview: (String) -> Unit, onConfirm: (String) -> Unit) {
    var field by remember { mutableStateOf(initial) }
    var color by remember { mutableStateOf(initial) }
    val theme = settingsFlowTheme()
    val node = remember(color) {
        TySettingNode("custom-theme-color-pad", "color", "", "", color, "", false, "visible-hue",
            0f, 1f, 0f, "", "", "", false, emptyList(), "custom-theme-color-pad")
    }
    TySheetFrame(theme, "自由取色", "拖动色盘或输入 HEX 色值", .88f, onClose, footer = {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            TextButton(onClick = onClose) { Text("取消") }
            Button(enabled = ThemeSeed.normalize(field) != null, onClick = { ThemeSeed.normalize(field)?.let(onConfirm) }) { Text("确认") }
        }
    }) {
        SettingsColorPad(node, Modifier) { _, value, _ ->
            val next = ThemeSeed.normalize(value) ?: return@SettingsColorPad
            color = next
            field = next
            onPreview(next)
        }
        OutlinedTextField(field, { new ->
            field = new.take(7)
            ThemeSeed.normalize(field)?.let { color = it; onPreview(it) }
        }, Modifier.fillMaxWidth().padding(vertical = 8.dp), label = { Text("HEX") }, singleLine = true,
            trailingIcon = { Box(Modifier.size(24.dp).background(themeColor(color), CircleShape)) })
    }
}
