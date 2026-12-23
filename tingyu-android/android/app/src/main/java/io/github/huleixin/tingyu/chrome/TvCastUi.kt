package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.huleixin.tingyu.cast.TvCastController
import io.github.huleixin.tingyu.cast.TvCastState

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/TvCastUi.kt
// 原生播放器和舞台共用同一个投屏入口、会话状态与宿主级操作面板。无预览/无搜索假数据。
internal val LocalTvCastOpen = staticCompositionLocalOf<(() -> Unit)?> { null }

@Composable
internal fun TvCastHeaderAction(
    ink: Color,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    size: Dp = 44.dp,
    activeInk: Color = LocalInterfacePalette.current.ordinary.link,
    pressScale: Float = .94f,
) {
    val open = LocalTvCastOpen.current ?: return
    val context = LocalContext.current
    if (!remember(context) { TvCastController.isAvailable(context) }) return
    val state by TvCastController.state.collectAsState()
    val label = when {
        state.phase == "active" -> "正在投至 · " + state.name.orEmpty()
        state.phase == "paused" -> "投屏已暂停 · " + state.name.orEmpty()
        state.phase == "connecting" -> "正在连接电视"
        else -> "电视投屏"
    }
    ChromeButton(label, modifier, enabled, size, pressScale = pressScale, onClick = open) {
        PageIcon("cast", if (state.active) activeInk else ink, Modifier.size(22.dp))
    }
}

/** Pure projection; a renderer is never advertised as active just because discovery succeeded. */
internal fun tvCastPanel(state: TvCastState, showDevices: Boolean): TyPanel {
    fun note(id: String, text: String, tone: String = "muted") = TyPanelBlock.Note(id, text, tone)
    fun action(id: String, title: String, icon: String, hint: String = "", danger: Boolean = false) =
        TyPanelAction(id, title, hint, icon, if (danger) "danger" else "default",
            disabled = false, selected = false, badge = "")
    fun actions(id: String, items: List<TyPanelAction>) = TyPanelBlock.Actions(id, "", items, separated = true)
    val blocks = mutableListOf<TyPanelBlock>()
    val name = state.name.orEmpty()
    val subtitle = when {
        state.takeover -> "电视正在播放其他内容"
        state.phase == "connecting" && state.active -> if (name.isBlank()) "正在同步电视…" else "正在同步电视 · $name"
        state.phase == "connecting" -> if (name.isBlank()) "正在连接…" else "正在连接 · $name"
        state.active && state.phase == "paused" -> "投屏已暂停 · $name"
        state.active -> "正在投至 · $name"
        state.phase == "searching" || state.searching -> "正在搜索附近的电视…"
        state.phase == "error" -> "暂未连接"
        else -> "选择同一局域网中的 DLNA 电视"
    }
    var headerAction: TyPanelHeaderAction? = null
    when {
        state.takeover -> {
            blocks += note("takeover", if (name.isBlank()) "该电视正在播放，请确认是否接管。“确认”会替换电视当前内容。"
                else "「$name」正在播放，请确认是否接管。确认后将替换当前内容。")
            blocks += TyPanelBlock.Confirm("takeover-confirm", "接管电视", "请先确认电视上的内容可以停止。",
                "确认接管", "取消", danger = false)
        }
        state.phase == "connecting" -> {
            blocks += note("connecting", if (state.active) "正在更新电视连接与播放状态。"
                else "正在协商视频格式并等待电视实际拉流，尚未确认投屏成功。")
            if (!state.detail.isNullOrBlank()) blocks += note("progress", state.detail.orEmpty())
            blocks += actions("connection", listOf(if (state.active) action("stop", "停止投屏", "square", danger = true)
                else action("cancel", "取消连接", "x")))
        }
        state.active -> {
            blocks += note("active", "电视接收歌词舞台与声音。你可以返回歌词页、切歌或锁屏；无需保持此面板打开。", "accent")
            if (!state.detail.isNullOrBlank()) blocks += note("detail", state.detail.orEmpty())
            blocks += actions("current", listOf(
                action("rescan", "切换设备", "refresh-cw"),
                action("stop", "停止投屏", "square", danger = true),
            ))
            if (showDevices || state.searching) {
                headerAction = TyPanelHeaderAction("rescan", if (state.searching) "搜索中" else "重新搜索", "refresh-cw", state.searching, state.searching)
            }
        }
        state.phase == "error" -> {
            blocks += note("failure", state.detail?.takeIf { it.isNotBlank() } ?: "无法连接电视，请重试。", "error")
            if (state.resumeOnPhone) {
                blocks += actions("recover", listOf(
                    action("retry", "重新连接", "refresh-cw"),
                    action("phone", "在手机继续", "smartphone", hint = "确认后恢复手机原输出"),
                ))
            } else {
                blocks += actions("recover", listOf(action("retry", "重试", "refresh-cw")))
            }
        }
        else -> {
            val busy = state.searching || state.phase == "searching"
            headerAction = TyPanelHeaderAction("rescan", if (busy) "搜索中" else "重新搜索", "refresh-cw", busy, busy)
            blocks += note("intro", "仅会发现当前局域网中可用于视频投屏的设备。")
            if (busy) blocks += note("search", "正在查找支持 DLNA 视频播放的电视…")
            else if (state.devices.isEmpty()) {
                blocks += note("empty", state.detail?.takeIf { it.isNotBlank() }
                    ?: "没有找到可用电视。请确认手机和电视连接同一 Wi-Fi、电视已开启 DLNA 投屏及手机拥有所需局域网权限。")
            }
        }
    }
    val canList = !state.takeover && !state.searching && state.phase != "searching"
        && state.phase != "connecting" && state.phase != "error" && (!state.active || showDevices)
    if (canList && state.devices.isNotEmpty()) {
        blocks += TyPanelBlock.Actions("devices", "可用设备", state.devices.take(48).map {
            action("device:" + it.id, it.name.take(96).ifBlank { "DLNA 设备" }, "cast", "视频接收设备")
        }, separated = true)
    }
    if (state.active && showDevices && !state.searching && state.devices.isEmpty()) {
        blocks += note("switch-empty", "未发现其他可用设备。当前投屏保持不变。")
    }
    return TyPanel("tv-cast-picker", "tv-cast", 0L, true, "sheet",
        "电视投屏", subtitle, busy = false, error = "", heightFraction = .78f,
        anchor = TyPanelAnchor.Zero, blocks = blocks, headerAction = headerAction, dragHandle = true)
}

@Composable
internal fun TvCastPickerOverlay(
    visible: Boolean,
    light: Boolean,
    modifier: Modifier,
    onClose: () -> Unit,
) {
    val state by TvCastController.state.collectAsState()
    var showDevices by remember(state.active, visible) { mutableStateOf(false) }
    var retained by remember { mutableStateOf(tvCastPanel(state, false)) }
    val panel = if (visible) tvCastPanel(state, showDevices) else retained
    SideEffect { if (visible) retained = panel }
    TyPanelOverlay(visible = visible, light = light, modifier = modifier,
        onClose = { if (visible) onClose() }) {
        TyPanelHostView(panel, light, onAction = { event, _, _ ->
            if (visible) when {
                event.startsWith("act:device:") ->
                    TvCastController.connect(event.removePrefix("act:device:"))
                event == TyPanelEvent.action("rescan") -> {
                    showDevices = true
                    TvCastController.rescan()
                }
                event == TyPanelEvent.confirm("takeover-confirm") -> TvCastController.confirmTakeover()
                event == TyPanelEvent.action("stop") -> TvCastController.stop()
                event == TyPanelEvent.action("retry") -> TvCastController.retry()
                event == TyPanelEvent.action("phone") -> {
                    TvCastController.continueOnPhone()
                    onClose()
                }
                event == TyPanelEvent.action("cancel") || event == TyPanelEvent.DISMISS -> onClose()
                else -> Unit
            }
        }, onClose = { if (visible) onClose() })
    }
}
