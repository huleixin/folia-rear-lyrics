package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.animation.animateBounds
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.semantics.*
import androidx.compose.ui.state.ToggleableState
import coil.compose.AsyncImage
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.filterNotNull
import org.json.JSONObject
import kotlin.math.max

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRichControls.kt
// Rich form controls share TySettings spacing/palette. Only the existing Folia renderer
// remains a browser island, placed and clipped using native layout evidence.
internal val LocalSettingsPreviewViewport = staticCompositionLocalOf { Rect(0f, 0f, Float.MAX_VALUE, Float.MAX_VALUE) }
internal val LocalSettingsPreviewOrigin = staticCompositionLocalOf<(() -> Offset)?> { null }

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
internal fun SettingsOrder(theme: TyPanelTheme, node: TySettingNode, onAction: PageAction, showTitle: Boolean = true) {
    if (node.inputType == "inline-order") {
        val data = org.json.JSONArray().apply { node.options.forEachIndexed { index, option ->
            put(JSONObject().put("id",option.value).put("label",option.label).put("status",option.subtitle))
        } }
        DiscoverySourceOrder(theme,node.copy(title="",value=data.toString()),onAction)
        return
    }
    var open by remember { mutableStateOf(false) }
    var draft by remember(node.options) { mutableStateOf(node.options) }
    SettingsAction(theme, node.title,
        hint=node.options.take(3).joinToString(" → "){it.label} + if(node.options.size>3)" …"else"",
        detail = "", enabled = !node.disabled) {
        draft = node.options; open = true
    }
    val dialogSheet = if (open) androidx.compose.material3.rememberModalBottomSheetState() else null
    if (dialogSheet != null) androidx.compose.material3.ModalBottomSheet(
        onDismissRequest = { open = false }, containerColor = theme.surface, sheetState = dialogSheet,
        properties = androidx.compose.material3.ModalBottomSheetProperties(shouldDismissOnBackPress = false),
    ) {
        CommittedSheetBack(dialogSheet) { open = false }
        val scroll = androidx.compose.foundation.rememberScrollState()
        var bounds by remember { mutableStateOf(Rect.Zero) }
        Column(Modifier.fillMaxWidth().heightIn(max = 520.dp).onGloballyPositioned { bounds = it.boundsInWindow() }) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(node.title, color = theme.text, fontSize = 18.sp)
                if (node.detail.startsWith("[")) androidx.compose.material3.TextButton(onClick = {
                    runCatching { val defaults = org.json.JSONArray(node.detail)
                        draft = (0 until defaults.length()).mapNotNull { i -> node.options.find { it.value == defaults.optString(i) } }
                    }
                }) { Text("恢复默认", color = theme.accent) }
            }
            if (node.options.all { it.label.startsWith(".") })
                Text(".fia · 固定最高优先级 🔒", color = theme.muted, modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp))
            androidx.compose.runtime.CompositionLocalProvider(
                LocalSettingsScrollState provides scroll,
                LocalSettingsPreviewViewport provides bounds,
                LocalSettingsPreviewOrigin provides null,
            ) {
                Column(Modifier.weight(1f, fill = false).verticalScroll(scroll)) {
                    val data = org.json.JSONArray().apply { draft.forEachIndexed { index, option ->
                        put(JSONObject().put("id", option.value).put("label", option.label).put("status",option.subtitle))
                    } }
                    DiscoverySourceOrder(theme, node.copy(value = data.toString())) { _, text, _ ->
                        runCatching { val order = org.json.JSONArray(text)
                            val next = (0 until order.length()).mapNotNull { i -> draft.find { it.value == order.optString(i) } }
                            if (next.size == draft.size && next.distinctBy { it.value }.size == draft.size) draft = next
                        }
                    }
                }
            }
            Box(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 16.dp, vertical = 8.dp)) {
                SettingsAction(theme, "完成") {
                    onAction(TySettingEvent.action(node.action), org.json.JSONArray(draft.map { it.value }).toString(), 0.0)
                    open = false
                }
            }
        }
    }
}

@Composable
internal fun SettingsCheckbox(theme: TyPanelTheme, node: TySettingNode, onAction: PageAction) {
    val state = when (node.value) { "mixed" -> ToggleableState.Indeterminate; "1" -> ToggleableState.On; else -> ToggleableState.Off }
    Box(Modifier.semantics(mergeDescendants = true) { role = Role.Checkbox; toggleableState = state }) {
        SettingsItem(theme, node.title, node.hint, enabled = !node.disabled,
            onClick = { onAction(TySettingEvent.set(node.action), if (node.value == "1") "0" else "1", 0.0) }, trailing = {
                androidx.compose.material3.TriStateCheckbox(state = state, onClick = null, enabled = !node.disabled,
                    colors = androidx.compose.material3.CheckboxDefaults.colors(checkedColor = theme.accent, uncheckedColor = theme.muted, checkmarkColor = theme.surface))
            })
    }
}

@Composable
internal fun SettingsColor(theme: TyPanelTheme, node: TySettingNode, onAction: PageAction) {
    val hsv = remember(node.value) { FloatArray(3).also { values ->
        try { android.graphics.Color.colorToHSV(android.graphics.Color.parseColor(node.value), values) }
        catch (_: IllegalArgumentException) { android.graphics.Color.colorToHSV(android.graphics.Color.WHITE, values) }
    } }
    fun update(index: Int, value: Float) {
        val next = hsv.copyOf(); next[index] = value
        val hex = String.format("#%06x", android.graphics.Color.HSVToColor(next) and 0xffffff)
        onAction(TySettingEvent.action(node.action), hex, 0.0)
    }
    Column(Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
        SettingsItem(theme, node.title, enabled = !node.disabled, trailing = {
            Box(Modifier.size(28.dp).clip(RoundedCornerShape(8.dp)).background(Color(android.graphics.Color.HSVToColor(hsv))))
        })
        fun label(name: String) = node.options.firstOrNull { it.value == name }?.label ?: name
        SettingsSlider(theme, label("hue"), value = hsv[0], min = 0f, max = 360f, step = 1f, unit = "°", enabled = !node.disabled) { update(0, it) }
        SettingsSlider(theme, label("saturation"), value = hsv[1] * 100, min = 0f, max = 100f, step = 1f, unit = "%", enabled = !node.disabled) { update(1, it / 100) }
        SettingsSlider(theme, label("brightness"), value = hsv[2] * 100, min = 0f, max = 100f, step = 1f, unit = "%", enabled = !node.disabled) { update(2, it / 100) }
        SettingsInput(theme, "HEX", value = node.value, confirmLabel = node.confirmLabel, enabled = !node.disabled) { text ->
            if (Regex("#[0-9a-fA-F]{6}").matches(text)) onAction(TySettingEvent.action(node.action), text, 0.0)
        }
    }
}

@Composable
internal fun SettingsImage(node: TySettingNode) {
    AsyncImage(model = pageImage(node.value), contentDescription = node.title.ifBlank { null },
        modifier = Modifier.fillMaxWidth().heightIn(min = 80.dp, max = 220.dp).padding(vertical = 8.dp).clip(RoundedCornerShape(14.dp)))
}

@Composable
internal fun SettingsPreview(node: TySettingNode, onAction: PageAction) {
    val scale = LocalDensity.current.density
    val liveEnabled = LocalSettingsTraceIdentity.current.liveEnabled
    val baseViewport = LocalSettingsPreviewViewport.current
    val readOrigin = LocalSettingsPreviewOrigin.current
    val cutouts = LocalSettingsPreviewCutouts.current
    val lastPacket = remember(node.id) { arrayOf<String?>(null) }
    val lastVisible = remember(node.id) { arrayOf<Boolean?>(null) }
    val lastGeometry = remember(node.id, scale) { arrayOfNulls<Rect>(2) }
    val pendingPacket = remember(node.id) { mutableStateOf<String?>(null) }
    DisposableEffect(node.id, cutouts) { onDispose { cutouts?.remove(node.id) } }
    val latestAction by rememberUpdatedState(onAction)
    // 滚动时 preview 的 cutout 几何会每个像素变化。桥接包限到 30fps，保留第一帧
    // 的即时反馈；隐藏包仍然即时发送，不能让上一条 live island 留在屏幕上。
    LaunchedEffect(node.id, liveEnabled) {
        if (!liveEnabled) {
            pendingPacket.value = null
            return@LaunchedEffect
        }
        snapshotFlow { pendingPacket.value }
            .filterNotNull()
            .conflate()
            .collect { serialized ->
                if (lastPacket[0] != serialized) {
                    lastPacket[0] = serialized
                    latestAction("preview:${node.id}", serialized, 0.0)
                }
                delay(33)
            }
    }
    val input = if (node.inputType == "preview-drag") {
        Modifier.pointerInput(node.id, scale) {
            fun send(phase: String, delta: Offset = Offset.Zero) {
                latestAction("preview-drag:${node.id}", JSONObject().put("phase", phase)
                    .put("dx", delta.x / scale).put("dy", delta.y / scale).toString(), 0.0)
            }
            detectDragGestures(onDragEnd = { send("end") }, onDragCancel = { send("cancel") }) { change, delta ->
                change.consume()
                send("move", delta)
            }
        }
    } else Modifier.pointerInput(node.id, scale) {
        detectTapGestures { point ->
            latestAction("preview-tap:${node.id}", JSONObject().put("x", point.x / scale).put("y", point.y / scale).toString(), 0.0)
        }
    }
    Canvas(Modifier.fillMaxWidth().height(node.min.coerceIn(132f, 460f).dp)
        .onGloballyPositioned { coordinates ->
            val origin = readOrigin?.invoke() ?: Offset.Zero
            val viewport = baseViewport.translate(origin)
            val p = coordinates.positionInWindow(); val clipped = coordinates.boundsInWindow()
            val height = coordinates.size.height.toFloat()
            val bounds = Rect(p.x, p.y, p.x + coordinates.size.width, p.y + height)
            val visibleBounds = clipped.intersect(viewport)
            val visible = liveEnabled && visibleBounds.width > 0f && visibleBounds.height > 0f
            if (visible) cutouts?.update(node.id, bounds, visibleBounds)
            else cutouts?.remove(node.id)
            // Skip serialization only for the same geometry and visibility.
            // Hide/reveal and density changes still emit the first packet.
            if (lastVisible[0] == visible && (!visible ||
                    lastGeometry[0] == bounds && lastGeometry[1] == visibleBounds)) return@onGloballyPositioned
            lastGeometry[0] = bounds
            lastGeometry[1] = visibleBounds
            lastVisible[0] = visible
            val packet = JSONObject().put("x", p.x / scale).put("y", p.y / scale)
                .put("w", coordinates.size.width / scale).put("h", height / scale)
                .put("top", (max(clipped.top, viewport.top) - p.y).coerceIn(0f, height) / scale)
                .put("bottom", (p.y + height - minOf(clipped.bottom, viewport.bottom)).coerceIn(0f, height) / scale)
            if (!visible) packet.put("top", height / scale).put("bottom", 0)
            val serialized = packet.toString()
            if (!visible) {
                pendingPacket.value = null
                lastPacket[0] = serialized
                latestAction("preview:${node.id}", serialized, 0.0)
            } else {
                pendingPacket.value = serialized
            }
        }.then(input)) {
        // The source background excludes this region; clearing a captured Haze layer can lose frames.
    }
}
