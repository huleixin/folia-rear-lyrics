package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray

// SettingsMultiSelect.kt: bounded static registry choices, no stage renderer or preview instances.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SettingsMultiSelect(theme: TyPanelTheme, node: TySettingNode, action: PageAction) {
    val palette = LocalInterfacePalette.current
    fun selected(): Set<String> = runCatching {
        val data = JSONArray(node.value)
        (0 until data.length()).map { data.optString(it) }.filter { id -> node.options.any { it.value == id } }.toSet()
    }.getOrDefault(emptySet())
    var open by remember { mutableStateOf(false) }
    var draft by remember(node.value) { mutableStateOf(selected()) }
    var notice by remember { mutableStateOf("") }
    SettingsAction(theme, node.title, detail = "已选择 ${selected().size}/${node.options.size}") {
        draft = selected(); notice = ""; open = true
    }
    val dialogSheet = if (open) androidx.compose.material3.rememberModalBottomSheetState() else null
    if (dialogSheet != null) androidx.compose.material3.ModalBottomSheet(
        onDismissRequest = { open = false }, containerColor = theme.surface, sheetState = dialogSheet,
        properties = androidx.compose.material3.ModalBottomSheetProperties(shouldDismissOnBackPress = false),
    ) {
        CommittedSheetBack(dialogSheet) { open = false }
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
            Text(node.title, color = theme.text, fontSize = 18.sp)
            Text("已选择 ${draft.size}/${node.options.size}", color = theme.muted)
            Row {
                TextButton(onClick = { draft = node.options.map { it.value }.toSet() }) { Text("全选", color = theme.accent) }
                TextButton(onClick = {
                    val next = node.options.map { it.value }.toSet() - draft
                    if (next.isEmpty()) notice = "至少保留一种样式" else { draft = next; notice = "" }
                }) { Text("反选", color = theme.accent) }
            }
            BoxWithConstraints {
                val columns = if (maxWidth < 330.dp || LocalDensity.current.fontScale > 1.3f) 2 else 3
                LazyVerticalGrid(GridCells.Fixed(columns), Modifier.heightIn(max = 360.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(node.options, key = { it.value }) { option ->
                        val checked = option.value in draft
                        val shape = RoundedCornerShape(12.dp)
                        Box(Modifier.fillMaxWidth().heightIn(min = 56.dp)
                            .background(if (checked) palette.choiceSurface else palette.subtle, shape)
                            .chromeClickable {
                                if (checked && draft.size == 1) notice = "至少保留一种样式"
                                else { draft = if (checked) draft - option.value else draft + option.value; notice = "" }
                            }.padding(10.dp)) {
                            Text((if (checked) "✓ " else "") + option.label, color = if (checked) palette.choiceInk else theme.text, fontSize = 12.sp)
                        }
                    }
                }
            }
            Text(notice.ifBlank { "至少保留一种样式；选择多种时不会连续重复。" }, color = theme.muted, fontSize = 12.sp)
            SettingsAction(theme, "完成", enabled = draft.isNotEmpty()) {
                action(TySettingEvent.action(node.action), JSONArray(node.options.filter { it.value in draft }.map { it.value }).toString(), 0.0)
                open = false
            }
        }
    }
}
