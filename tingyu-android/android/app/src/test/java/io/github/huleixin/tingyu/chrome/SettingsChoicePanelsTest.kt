package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

// SettingsChoicePanelsTest.kt: exercise native sheets rather than relying on hidden form markup.
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "zh-rCN-w393dp-h852dp-mdpi")
class SettingsChoicePanelsTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()
    private fun node(kind: String, selected: String, options: List<String>): TySettingNode = TySettingsPage.parse(
        JSONObject().put("nodes", JSONArray().put(JSONObject().put("id", "choices").put("title", "Choices")
            .put("kind", kind).put("value", selected).put("options", JSONArray().apply {
                options.forEach { put(JSONObject().put("value", it).put("label", it)) }
            })))
    ).nodes.single()

    @Test fun randomPoolRejectsEmptyInversionAndCommitsOnlyOnDone() {
        var committed = ""
        val choices = node("multiSelect", "[\"one\",\"two\"]", listOf("one", "two"))
        ui.setContent { SettingsMultiSelect(settingsFlowTheme(), choices) { _, text, _ -> committed = text } }
        ui.onNodeWithText("Choices").performClick()
        ui.waitForIdle()
        ui.onNodeWithText("反选").performClick()
        ui.onNodeWithText("至少保留一种样式").assertExists()
        assertEquals("", committed)
        ui.onNodeWithText("完成").performClick()
        ui.waitForIdle()
        assertEquals(listOf("one", "two"), JSONArray(committed).let { listOf(it.getString(0), it.getString(1)) })
    }

    @Test fun formatOrderUsesNativeSheetAndKeepsFiaLocked() {
        var commits = 0
        val choices = node("reorder", "", listOf(".lrc", ".ttml"))
        ui.setContent { SettingsOrder(settingsFlowTheme(), choices, { _, _, _ -> commits++ }) }
        ui.onNodeWithText("Choices").performClick()
        ui.waitForIdle()
        ui.onNodeWithText(".fia · 固定最高优先级 🔒").assertExists()
        assertEquals(0, commits)
        ui.runOnUiThread { ui.activity.onBackPressedDispatcher.onBackPressed() }
        ui.waitForIdle()
        assertEquals(0, commits)
    }

    @Test fun inlineScriptListStaysVisibleAndLongPressDragChangesTheRealOrder() {
        var saved=""
        val choices=node("reorder","",listOf("scriptA","scriptB")).let{it.copy(inputType="inline-order",options=it.options.mapIndexed{index,o->o.copy(subtitle="v1 · "+if(index==0)"首选音源"else"已停用")})}
        ui.setContent { SettingsOrder(settingsFlowTheme(),choices,{_,text,_->saved=text}) }
        ui.onNodeWithText("scriptA").assertExists()
        ui.onNodeWithText("scriptB").assertExists()
        ui.onNodeWithText("v1 · 首选音源").assertExists()
        val handle=ui.onNodeWithContentDescription("拖动排序：scriptA")
        handle.performTouchInput { down(center) }
        ui.mainClock.advanceTimeBy(700)
        handle.performTouchInput { repeat(10) { moveBy(Offset(0f,10f));advanceEventTime(16) };up() }
        ui.waitForIdle()
        assertEquals(listOf("scriptB","scriptA"),JSONArray(saved).let { listOf(it.getString(0),it.getString(1)) })
        ui.onNodeWithText("scriptA").assertExists()
        ui.onNodeWithText("scriptB").assertExists()
    }

    @Test fun standardSingleChoiceUsesTheSheetAndCallsTheActualSelection() {
        var saved=""
        val choices=node("select","one",listOf("one","two"))
        ui.setContent {SettingsSelect(settingsFlowTheme(),choices.title,value="one",options=choices.options,sheet=true){saved=it}}
        ui.onNodeWithText("Choices").performClick();ui.waitForIdle()
        ui.onNodeWithText("two").performClick();ui.waitForIdle()
        assertEquals("two",saved)
    }

    @Test fun inlineOrderLongNameDoesNotSqueezeBadgeOrHandleAndRespectsInsets() {
        val longName = "这是一个非常长的第三方音源脚本名称用于检验长标题换行后绝不会挤压左侧编号或右侧拖动手柄触控热区"
        val choices = node("reorder", "", listOf("long-id", "short-id")).let {
            it.copy(
                inputType = "inline-order",
                options = listOf(
                    it.options[0].copy(label = longName, subtitle = "1.2.3 · 首选音源"),
                    it.options[1].copy(label = "Short", subtitle = "未标版本 · 已启用"),
                ),
            )
        }
        ui.setContent { SettingsOrder(settingsFlowTheme(), choices, { _, _, _ -> }) }
        val rootBounds = ui.onRoot().getUnclippedBoundsInRoot()
        val badgeNode = ui.onNodeWithText("1")
        val nameNode = ui.onNodeWithText(longName)
        val subtitleNode = ui.onNodeWithText("1.2.3 · 首选音源")
        val handleNode = ui.onNodeWithContentDescription("拖动排序：$longName")

        badgeNode.assertIsDisplayed()
        nameNode.assertIsDisplayed()
        subtitleNode.assertIsDisplayed()
        handleNode.assertIsDisplayed()
        handleNode.assertWidthIsAtLeast(48.dp)
        handleNode.assertHeightIsAtLeast(48.dp)

        val badgeBounds = badgeNode.getUnclippedBoundsInRoot()
        val nameBounds = nameNode.getUnclippedBoundsInRoot()
        val subtitleBounds = subtitleNode.getUnclippedBoundsInRoot()
        val handleBounds = handleNode.getUnclippedBoundsInRoot()

        assertTrue(badgeBounds.left >= 16.dp)
        assertTrue(nameBounds.left > badgeBounds.right)
        assertTrue(subtitleBounds.top >= nameBounds.bottom)
        assertTrue(handleBounds.left >= nameBounds.right)
        assertTrue(rootBounds.right - handleBounds.right >= 16.dp)
    }

    @Test fun moduleOrderHandleHasFullTouchTargetAndOrderSheetCommitsOnlyOnDone() {
        val moduleNode = TySettingsPage.parse(
            JSONObject().put(
                "nodes",
                JSONArray().put(
                    JSONObject().put("id", "mods").put("title", "Modules").put("kind", "moduleOrder")
                        .put("value", "[\"a\"]")
                        .put("options", JSONArray().put(JSONObject().put("value", "a").put("label", "精选推荐")))
                ),
            )
        ).nodes.single()
        var committed = ""
        val relayNode = node("reorder", "", listOf("qq", "netease"))
        ui.setContent {
            androidx.compose.foundation.layout.Column {
                DiscoveryModuleOrder(settingsFlowTheme(), moduleNode) { _, _, _ -> }
                SettingsOrder(settingsFlowTheme(), relayNode, { _, text, _ -> committed = text })
            }
        }
        val moduleHandle = ui.onNodeWithContentDescription("拖动排序：精选推荐")
        moduleHandle.assertWidthIsAtLeast(48.dp)
        moduleHandle.assertHeightIsAtLeast(48.dp)

        ui.onNodeWithText("Choices").performClick()
        ui.waitForIdle()
        val sheetHandle = ui.onNodeWithContentDescription("拖动排序：qq")
        sheetHandle.assertWidthIsAtLeast(48.dp)
        sheetHandle.assertHeightIsAtLeast(48.dp)
        ui.runOnUiThread {
            assertTrue(
                sheetHandle.fetchSemanticsNode().config[androidx.compose.ui.semantics.SemanticsActions.CustomActions]
                    .first { it.label == "下移" }.action()
            )
        }
        ui.waitForIdle()
        assertEquals("", committed)
        ui.onNodeWithText("完成").performClick()
        ui.waitForIdle()
        assertEquals(listOf("netease", "qq"), JSONArray(committed).let { listOf(it.getString(0), it.getString(1)) })
    }
}
