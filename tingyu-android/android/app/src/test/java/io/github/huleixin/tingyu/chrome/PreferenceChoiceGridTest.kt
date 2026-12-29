package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PreferenceChoiceGridTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
    private val radio = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton)
    private fun bounds(label: String) = compose.onNodeWithText(label).getUnclippedBoundsInRoot()

    @Test fun directCardsStayCenteredAndSendOnlyThePendingChoice() {
        val engine = TySettingsPage.parse(JSONObject("""{"nodes":[
            {"id":"engine","kind":"select","inputType":"cards","value":"native","options":[
                {"value":"native","label":"系统原生"},{"value":"compat","label":"兼容通道"}]}
        ]}""")).nodes.single()
        val events = mutableListOf<String>()
        var value by mutableStateOf(engine.value)
        compose.setContent {
            Column(Modifier.width(321.dp)) {
                PreferenceCards(settingsFlowTheme(), engine.copy(value = value)) { event, next, _ ->
                    events.add("$event/$next")
                    value = next
                }
            }
        }
        val before = bounds("系统原生")
        assertEquals(44.dp, before.bottom - before.top)
        assertEquals(156.dp, before.right - before.left)
        assertEquals(9.dp, bounds("兼容通道").left - before.right)
        val text = compose.onNodeWithText("系统原生", useUnmergedTree = true).getUnclippedBoundsInRoot()
        assertEquals((before.top + before.bottom).value, (text.top + text.bottom).value, 1f)
        assertEquals((before.left + before.right).value, (text.left + text.right).value, 1f)
        compose.onNodeWithText("系统原生").assert(radio).assertIsSelected().performClick()
        compose.onNodeWithText("兼容通道").performClick().assertIsSelected()
        assertEquals(before, bounds("系统原生"))
        assertEquals(listOf("set:engine/compat"), events)
    }

    @Test fun declaredGridKeepsImmediateActionsAndLabelPositionsInBothThemes() {
        val labels = listOf("关闭", "单曲", "专辑")
        val actions = TySettingsPage.parse(JSONObject("""{"nodes":[
            {"id":"off","kind":"action","title":"关闭"},
            {"id":"track","kind":"action","title":"单曲"},
            {"id":"album","kind":"action","title":"专辑"}
        ]}""")).nodes
        val group = SettingsLayoutNode.parse(JSONObject("""{"id":"gain","kind":"grid","style":{"columns":3,"tone":"choice"},
            "children":[${actions.joinToString(",") { """{"kind":"control","id":"${it.id}","ref":"${it.id}","style":{"font":14},
                "children":[{"kind":"row","children":[{"kind":"wrap","children":[{"kind":"text","text":"${it.title}"}]}]}]}""" }}]}"""))
        var selected by mutableStateOf("off")
        var light by mutableStateOf(true)
        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(light, "glacier")) {
                SettingsLayoutView(group, actions.associate { it.id to it.copy(detail = if (selected == it.id) "✓" else "") },
                    settingsFlowTheme(), { id, _, _ -> selected = id.removePrefix("act:") }, Modifier.width(320.dp))
            }
        }
        for (day in listOf(true, false)) {
            compose.runOnIdle { light = day }
            val cells = labels.map(::bounds)
            assertTrue(cells.toString(), cells.all { it.bottom - it.top == 44.dp && it.right - it.left == 100.dp })
            labels.forEach { label ->
                compose.onNodeWithText(label).assert(radio).performClick().assertIsSelected()
                assertEquals(cells, labels.map(::bounds))
                val text = compose.onNodeWithText(label, useUnmergedTree = true).getUnclippedBoundsInRoot()
                val cell = bounds(label)
                assertEquals((cell.left + cell.right).value, (text.left + text.right).value, 1f)
            }
        }
    }

    @Test fun streamingQualityGridUsesOutlinedRadioCardsAcrossThemesAndFontScale() {
        val labels = listOf("Follow default", "Standard", "QQ high resolution FLAC", "Premium surround 5.1")
        val actions = TySettingsPage.parse(JSONObject("""{"nodes":[${labels.mapIndexed { i,label -> """{"id":"quality-$i","kind":"action","title":"$label"}""" }.joinToString(",")}]}""")).nodes
        var selected by mutableStateOf("quality-0")
        var light by mutableStateOf(true)
        val events = mutableListOf<String>()
        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(light, "glacier"), LocalDensity provides Density(1f, 1.4f)) {
                val group = SettingsLayoutNode.parse(JSONObject("""{"id":"streaming-quality","kind":"grid","style":{"columns":2,"tone":"stage-grid","gap":9},
                    "children":[${actions.joinToString(",") { item -> """{"kind":"control","id":"layout-${item.id}","ref":"${item.id}","style":{"tone":"stage-grid-choice","font":13,"border":true,"fill":true,"minHeight":48,"center":true},
                    "children":[{"kind":"row","children":[{"kind":"text","text":"${item.title}"}]}]}""" }}]}"""))
                SettingsLayoutView(group, actions.associate { it.id to it.copy(detail = if (selected == it.id) "?" else "") }, settingsFlowTheme(),
                    { id, _, _ -> events.add(id); selected = id.removePrefix("act:") }, Modifier.width(320.dp))
            }
        }
        for (day in listOf(true,false)) {
            compose.runOnIdle { light = day }
            val cells = labels.map(::bounds)
            assertTrue(cells.toString(), cells.all { it.bottom - it.top >= 48.dp && it.right - it.left == 155.dp })
            assertEquals(cells.map { it.bottom - it.top }.distinct().size,1)
            labels.forEach { label ->
                compose.onNodeWithText(label).assert(radio).assertIsDisplayed().performClick().assertIsSelected()
                assertEquals(cells,labels.map(::bounds))
                val child = compose.onNodeWithText(label,useUnmergedTree=true).getUnclippedBoundsInRoot()
                val cell = bounds(label)
                assertTrue(child.left >= cell.left && child.right <= cell.right && child.top >= cell.top && child.bottom <= cell.bottom)
            }
        }
        assertEquals(8,events.size)
    }

    @Test fun existingHelpAndDisabledOptionsGrowTogetherAtLargeFontScale() {
        val node = TySettingsPage.parse(JSONObject("""{"nodes":[
            {"id":"strategy","kind":"select","inputType":"cards","value":"a","options":[
              {"value":"a","label":"第一项"},{"value":"b","label":"另一项","subtitle":"已有说明允许在窄屏上自动换行","disabled":true},
              {"value":"c","label":"第三项"}]}
        ]}""")).nodes.single()
        compose.setContent {
            CompositionLocalProvider(LocalDensity provides Density(1f, 1.6f)) {
                Column(Modifier.width(280.dp)) {
                    PreferenceCards(settingsFlowTheme(), node) { _, _, _ -> fail("disabled") }
                }
            }
        }
        compose.onNodeWithText("另一项").assertIsNotEnabled().assert(radio)
        val first = bounds("第一项")
        val second = bounds("另一项")
        val last = bounds("第三项")
        assertTrue("$first $second $last", first.bottom - first.top > 44.dp)
        assertEquals(first.bottom, second.bottom)
        assertEquals(first.bottom - first.top, last.bottom - last.top)
        assertEquals(first.right, last.right)
        val help = compose.onNodeWithText("已有说明允许在窄屏上自动换行", useUnmergedTree = true).getUnclippedBoundsInRoot()
        assertTrue(help.bottom < second.bottom && help.right <= second.right)
    }
}
