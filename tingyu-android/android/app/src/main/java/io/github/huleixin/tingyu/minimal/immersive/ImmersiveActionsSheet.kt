package io.github.huleixin.tingyu.minimal.immersive

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.chrome.*
import io.github.huleixin.tingyu.minimal.MinimalPlayerCommands
import io.github.huleixin.tingyu.minimal.ui.PlayerOverlayItem
import io.github.huleixin.tingyu.minimal.ui.PlayerOverlayRows

@Composable
internal fun ImmersiveActionsSheet(
    visible: Boolean, light: Boolean, onClose: () -> Unit, onOpenStyle: () -> Unit,
    onSleep: () -> Unit, onTools: (String) -> Unit, commands: MinimalPlayerCommands,
    effectsOn: Boolean, sleepStatus: String, trackKey: String,
) {
    TyPanelOverlay(visible, light, onClose = onClose) {
        val theme = playerPanelTheme()
        TySheetFrame(theme, "播放器设置", "", .86f, onClose, dragToDismiss = true) {
            if (trackKey.isNotBlank()) PlayerOverlayRows(theme, listOf(
                PlayerOverlayItem(0, "歌曲操作", "music2"),
            ), disclosure = true) { onClose(); commands.songOperations(trackKey) }
            Text("外观与歌词", Modifier.fillMaxWidth().padding(start = 10.dp, top = 4.dp), color = theme.muted, fontSize = 12.sp)
            PlayerOverlayRows(theme, listOf(
                PlayerOverlayItem(0, "播放器风格", "panels-top-left", "沉浸极简"),
                PlayerOverlayItem(1, "歌词设置", "captions"),
            ), disclosure = true) { onClose(); if (it == 0) onOpenStyle() else onTools("lyrics") }
            Text("声音与播放", Modifier.fillMaxWidth().padding(start = 10.dp, top = 9.dp), color = theme.muted, fontSize = 12.sp)
            PlayerOverlayRows(theme, listOf(
                PlayerOverlayItem(0, "音质与音频信息", "audio-lines"),
                PlayerOverlayItem(1, "听屿音效", "sliders-horizontal", if (effectsOn) "已开启" else "已关闭"),
                PlayerOverlayItem(2, "播放设置", "settings-2"),
                PlayerOverlayItem(3, "睡眠定时", "timer", sleepStatus),
            ), disclosure = true) {
                onClose()
                when (it) { 0 -> onTools("quality"); 1 -> onTools("effects"); 2 -> commands.openPlaybackSettings(); 3 -> onSleep() }
            }
        }
    }
}
