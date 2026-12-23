package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.cast.TvCastDeviceUi
import io.github.huleixin.tingyu.cast.TvCastState
import org.junit.Assert.*
import org.junit.Test

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/TvCastUiTest.kt
class TvCastUiTest {
    private val device = TvCastDeviceUi("renderer-1", "Living room TV")
    private fun TyPanel.actionIds() = blocks.filterIsInstance<TyPanelBlock.Actions>()
        .flatMap { it.items }.map { it.id }

    @Test fun discoveryNeverPretendsPlaybackConfirmedAndOldRowsAreUnavailableDuringScan() {
        val searching = tvCastPanel(TvCastState(phase = "searching", searching = true,
            devices = listOf(device)), false)
        assertTrue(searching.subtitle.contains("搜索"))
        assertFalse(searching.subtitle.contains("正在投至"))
        assertFalse(searching.actionIds().any { it.startsWith("device:") })
        assertTrue(searching.headerAction!!.spinning)
        val ready = tvCastPanel(TvCastState(phase = "devices", devices = listOf(device)), false)
        assertEquals(listOf("device:renderer-1"), ready.actionIds())
        assertFalse(ready.subtitle.contains("正在投至"))
        assertFalse(ready.headerAction!!.disabled)
    }

    @Test fun noDeviceAndConnectivityErrorAreDistinct() {
        val empty = tvCastPanel(TvCastState(phase = "devices"), false)
        assertTrue(empty.blocks.filterIsInstance<TyPanelBlock.Note>().any { it.text.contains("没有找到") })
        val error = tvCastPanel(TvCastState(phase = "error", detail = "缺少局域网权限"), false)
        assertTrue(error.blocks.filterIsInstance<TyPanelBlock.Note>().any {
            it.tone == "error" && it.text == "缺少局域网权限"
        })
        assertFalse(error.actionIds().contains("phone"))
    }

    @Test fun receiverTakeoverIsExplicitAndCannotListDevicesDuringConfirmation() {
        val panel = tvCastPanel(TvCastState(phase = "devices", takeover = true,
            name = device.name, devices = listOf(device)), true)
        assertEquals("电视正在播放其他内容", panel.subtitle)
        assertEquals("takeover-confirm", panel.blocks.filterIsInstance<TyPanelBlock.Confirm>().single().id)
        assertTrue(panel.actionIds().isEmpty())
    }

    @Test fun activeSheetCanSwitchWithoutAutomaticSelectionAndStopIsExplicit() {
        val active = TvCastState(phase = "active", active = true, name = device.name, devices = listOf(device))
        val panel = tvCastPanel(active, false)
        assertEquals("正在投至 · Living room TV", panel.subtitle)
        assertEquals(listOf("rescan", "stop"), panel.actionIds())
        assertTrue(tvCastPanel(active, true).actionIds().contains("device:renderer-1"))
        val paused = tvCastPanel(active.copy(phase = "paused"), false)
        assertTrue(paused.subtitle.startsWith("投屏已暂停"))
        assertTrue(tvCastPanel(active.copy(phase = "connecting"), false).actionIds().contains("stop"))
        val connecting = tvCastPanel(active.copy(phase = "connecting", active = false), false)
        assertEquals(listOf("cancel"), connecting.actionIds())
    }

    @Test fun unexpectedDisconnectRequiresExplicitReconnectOrPhoneResume() {
        val failed = tvCastPanel(TvCastState(phase = "error", detail = "电视断开",
            resumeOnPhone = true), false)
        assertEquals(listOf("retry", "phone"), failed.actionIds())
        assertFalse(failed.subtitle.contains("正在投至"))
    }
}
