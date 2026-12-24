package io.github.huleixin.tingyu.chrome

import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import io.github.huleixin.tingyu.minimal.*
import io.github.huleixin.tingyu.minimal.ui.MinimalEffectsSheet
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.rules.RuleChain
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** Production Compose sheet mounted with offline fixtures, never requests an account or DSP command. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AudioEffectsConsolidatedProTest {
    private val compose = createAndroidComposeRule<ComponentActivity>()

    // The empty Compose activity is registered by ui-test-manifest only for Debug.
    @get:Rule val rules: RuleChain = RuleChain.outerRule(object : ExternalResource() {
        override fun before() {
            val app = RuntimeEnvironment.getApplication()
            Shadows.shadowOf(app.packageManager).addOrUpdateActivity(ActivityInfo().apply {
                name = ComponentActivity::class.java.name
                packageName = app.packageName
                applicationInfo = app.applicationInfo
                exported = true
                enabled = true
            })
        }
    }).around(compose)
    private var entitlement by mutableStateOf(MinimalProEntitlementState())
    private var light by mutableStateOf(true)
    private var compact by mutableStateOf(false)
    private var fontSize by mutableStateOf(1f)
    private var soundMode by mutableStateOf("natural")
    private var savedRecipes by mutableStateOf(listOf(MinimalUserRecipeItem("offline-example", "我的试听配方")))
    private var activeRecipe by mutableStateOf("builtin-flat")
    private val recipeSelections = mutableListOf<Double>()
    private val modeChanges = mutableListOf<Double>()
    private val entitlementEntries = mutableListOf<Boolean>()
    private val bridge = object : MinimalToolActions {
        override val available = true
        override fun send(action: String, value: Double): Boolean {
            if (action == "effectsSelectUserRecipe") recipeSelections += value
            if (action == "effectsStyleMode") {
                modeChanges += value
                soundMode = if (value == 1.0) "vivid" else "natural"
            }
            return true
        }
        override fun sendText(action: String, text: String) = true
    }

    private fun mount() {
        compose.setContent {
            val density = LocalDensity.current.density
            CompositionLocalProvider(
                LocalInterfacePalette provides InterfacePalette(light, "glacier"),
                LocalDensity provides Density(density, fontSize),
            ) {
                Box(Modifier.fillMaxSize().background(Color(0xff9aa6b4)), contentAlignment = Alignment.Center) {
                    Box(if (compact) Modifier.width(315.dp) else Modifier.fillMaxSize()) {
                        MinimalEffectsSheet(
                            MinimalTools(effects = MinimalEffectsState(
                                enabled = true,
                                styleMode = soundMode,
                                pro = entitlement,
                                userRecipes = savedRecipes,
                                activeRecipeId = activeRecipe,
                                officialSoundscapes = listOf(
                                    MinimalSoundscapeCard("official-galaxy", "银河漫游", "Galaxy", "开阔声场 · 空气感", "空间舒展"),
                                    MinimalSoundscapeCard("official-pulse", "深海律动", "Pulse", "紧致低频 · 律动", "节奏分明"),
                                    MinimalSoundscapeCard("official-whisper", "耳畔温柔", "Whisper", "温润人声 · 亲近", "齿音柔和"),
                                    MinimalSoundscapeCard("official-vintage", "黄金年代", "Vintage", "模拟暖色 · 复古", "默认零底噪"),
                                ),
                            )),
                            light, bridge, {},
                            onOpenEntitlements = { entitlementEntries += it },
                        )
                    }
                }
            }
        }
    }

    @Test fun authorizationMatrixUsesExistingEffectCapabilityAndOnlyLocksVivid() {
        val now = System.currentTimeMillis()
        val bundle = ProEntitlementRecord(
            tier = "pro", isPro = true, isLifetime = true,
            hifiProActive = true, hifiIsLifetime = true, hifiSource = "full_pro",
            rearQualitySource = "full_pro", stageProExpiresAtMs = -1,
        )
        val combinations = listOf(
            Triple("not-open", ProEntitlementRecord(), false),
            Triple("permanent", bundle, true),
            Triple("term", bundle.copy(isLifetime = false, proExpiresAtMs = now + 60_000), true),
            Triple("historic-effects", ProEntitlementRecord(tier = "pro", isPro = true, isLifetime = true, entitlementSource = "paid_pro"), true),
            Triple("expired", bundle.copy(isLifetime = false, proExpiresAtMs = now - 60_000), false),
        )
        mount()
        for ((name, record, unlocked) in combinations) {
            compose.runOnIdle {
                entitlement = checkNotNull(MinimalTools.parse(JSONObject()
                    .put("v", 1)
                    .put("quality", JSONObject())
                    .put("lyrics", JSONObject())
                    .put("lx", JSONObject())
                    .put("effects", JSONObject().put("pro", record.toJson(now))),
                )).effects.pro
                soundMode = "natural"
                modeChanges.clear()
                entitlementEntries.clear()
            }
            compose.onNodeWithText("官方声境", substring = false).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("自然").assertIsSelected()
            compose.onNodeWithText("鲜明").assertIsNotSelected()
            compose.onNodeWithText("听屿音效 Pro").assertDoesNotExist()
            compose.onNodeWithText("官方声境鲜明模式已解锁").assertDoesNotExist()
            compose.onNodeWithText("点击展开个人已保存配方").assertDoesNotExist()
            if (unlocked) {
                compose.onNodeWithText("Pro").assertDoesNotExist()
            } else {
                compose.onNodeWithText("Pro", useUnmergedTree = true).assertIsDisplayed()
            }
            screenshot("effects-$name")
            compose.onNodeWithText("鲜明").performClick()
            if (unlocked) {
                compose.onNodeWithText("鲜明").assertIsSelected()
                compose.onNodeWithText("听屿 Pro").assertDoesNotExist()
                assertEquals(listOf(1.0), modeChanges)
                assertEquals(emptyList<Boolean>(), entitlementEntries)
                compose.onNodeWithText("自然").performClick().assertIsSelected()
                assertEquals(listOf(1.0, 0.0), modeChanges)
            } else {
                compose.onNodeWithText("听屿 Pro").assertIsDisplayed()
                compose.onNodeWithText("取消").performClick()
                compose.onNodeWithText("自然").assertIsSelected()
                assertEquals(emptyList<Double>(), modeChanges)
                assertEquals(emptyList<Boolean>(), entitlementEntries)
                compose.onNodeWithText("鲜明").performClick()
                compose.onNodeWithText("权益与兑换").performClick()
                compose.onNodeWithText("自然").assertIsSelected()
                assertEquals(listOf(false), entitlementEntries)
                assertEquals(emptyList<Double>(), modeChanges)
            }
        }
    }

    @Test fun compactPaintedTrackKeepsTheFullTouchAreaAndRealVividAction() {
        mount()
        val density = compose.density.density
        val natural = compose.onNodeWithText("自然").assertIsDisplayed()
        val vivid = compose.onNodeWithText("鲜明").assertIsDisplayed()
        val track = compose.onNodeWithTag("soundscape-style-track", useUnmergedTree = true)
            .assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        assertTrue("Expected a 28–32dp painted capsule: ${track.height / density}",
            track.height / density in 28f..32f)
        for (tab in listOf(natural, vivid)) {
            val bounds = tab.fetchSemanticsNode().boundsInRoot
            assertTrue(bounds.height >= 48 * density && bounds.width >= 48 * density)
            assertTrue(bounds.top < track.top && bounds.bottom > track.bottom)
        }
        screenshot("effects-compact-track-light")
        // Tap above the paint, but inside the accessible segment.
        vivid.performTouchInput { click(Offset(center.x, 2f)) }
        compose.onNodeWithText("听屿 Pro").assertIsDisplayed()
        compose.onNodeWithText("取消").performClick()
        natural.assertIsSelected()
        assertTrue(modeChanges.isEmpty())
        assertTrue(entitlementEntries.isEmpty())
        compose.runOnIdle {
            light = false
            entitlement = MinimalProEntitlementState(tier = "pro", isPro = true, isLifetime = true)
        }
        vivid.performTouchInput { click(Offset(center.x, height - 2f)) }
        vivid.assertIsSelected()
        assertEquals(listOf(1.0), modeChanges)
        compose.onNodeWithText("Pro", useUnmergedTree = true).assertDoesNotExist()
        screenshot("effects-compact-track-dark")
    }

    @Test fun compactLargeDarkModeKeepsVividTagAndCollapsibleSectionsReachable() {
        compact = true
        fontSize = 1.6f
        light = false
        mount()
        compose.onNodeWithText("官方声境").assertIsDisplayed()
        compose.onNodeWithText("鲜明").assertIsDisplayed()
        val visible = compose.onNodeWithText("Pro", useUnmergedTree = true)
        visible.assertIsDisplayed()
        val tag = visible.fetchSemanticsNode().boundsInRoot
        val button = compose.onNodeWithText("鲜明").fetchSemanticsNode().boundsInRoot
        assertTrue("Vivid badge is clipped by segment", tag.left >= button.left && tag.right <= button.right)
        screenshot("effects-small-large-font-dark")
        listOf(
            "适合器乐和现场录音", "保留低频力度，减少轰头",
            "柔化齿音，适合抒情和清唱", "柔化高频，默认无底噪",
        ).forEach { copy ->
            val text = compose.onNodeWithText(copy, useUnmergedTree = true)
            text.performScrollTo().assertIsDisplayed()
            val layouts = mutableListOf<TextLayoutResult>()
            text.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { get ->
                assertTrue(get(layouts))
            }
            assertTrue("No measured description: $copy", layouts.isNotEmpty())
            for (layout in layouts) {
                assertEquals(copy, layout.layoutInput.text.text)
                assertTrue("Ellipsized description: $copy", (0 until layout.lineCount).none(layout::isLineEllipsized))
                assertEquals("Final glyph missing: $copy", copy.length,
                    layout.getLineEnd(layout.lineCount - 1, visibleEnd = true))
                // Compose sizes are rounded to integer pixels, while line and glyph bounds are
                // fractional. Test visibility of the actual text, not overflow of font metrics.
                for (index in copy.indices) {
                    val glyph = layout.getBoundingBox(index)
                    assertTrue("Clipped glyph $index in $copy: $glyph / ${layout.size}",
                        glyph.left >= -1f && glyph.top >= -1f &&
                            glyph.right <= layout.size.width + 1f && glyph.bottom <= layout.size.height + 1f)
                }
            }
        }
        compose.onNodeWithText("我的音效配方（1）").performScrollTo().performClick()
        compose.onNodeWithText("我的试听配方").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("我的音效配方（1）").performScrollTo().performClick()
        compose.onNodeWithText("我的试听配方").assertDoesNotExist()
        compose.onNodeWithText("AI 调音师").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("专业调音").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("6 种预设、十段均衡器与效果链").assertIsDisplayed()
        screenshot("effects-small-large-font-dark-lower")
    }

    @Test fun recipeDisclosureRestoresCompactVisualRowsAndIndependentTouchTargets() {
        savedRecipes = listOf(
            MinimalUserRecipeItem("r1", "氛围感模式"),
            MinimalUserRecipeItem("r2", "演唱会现场"),
            MinimalUserRecipeItem("r3", "清亮人声增强版"),
        )
        activeRecipe = "r3"
        mount()
        compose.onNodeWithText("我的音效配方（3）").performScrollTo().performClick()
        compose.onNodeWithContentDescription("导入配方").assertHasClickAction().assertHeightIsAtLeast(48.dp)
        val title = compose.onNodeWithText("我的音效配方（3）").getUnclippedBoundsInRoot()
        val importBounds = compose.onNodeWithContentDescription("导入配方").getUnclippedBoundsInRoot()
        assertTrue("Import must share the title row", kotlin.math.abs((title.top.value + title.bottom.value) - (importBounds.top.value + importBounds.bottom.value)) < 2f)
        for (id in listOf("r1", "r2", "r3")) {
            compose.onNodeWithTag("recipe-row-$id", useUnmergedTree = true).assertHeightIsEqualTo(40.dp)
            compose.onNodeWithTag("recipe-select-$id").assertHeightIsAtLeast(48.dp)
            compose.onNodeWithTag("recipe-more-$id").assertWidthIsEqualTo(48.dp).assertHeightIsEqualTo(48.dp)
        }
        compose.onNodeWithTag("recipe-select-r3").assertIsSelected()
        val r1 = compose.onNodeWithTag("recipe-row-r1", useUnmergedTree = true).getUnclippedBoundsInRoot()
        val r3 = compose.onNodeWithTag("recipe-row-r3", useUnmergedTree = true).getUnclippedBoundsInRoot()
        assertTrue("Three compact rows must not expand to double height", (r3.bottom - r1.top) <= 136.dp)
        compose.onNodeWithTag("recipe-more-r1").performScrollTo().performClick()
        compose.onNodeWithText("分享配方").assertIsDisplayed()
        compose.onNodeWithText("导出到文件").assertIsDisplayed()
        compose.onNodeWithText("重命名").performClick()
        assertTrue("Opening an action menu must not select a recipe", recipeSelections.isEmpty())
        compose.onNodeWithText("取消").performClick()
        compose.onNodeWithTag("recipe-select-r1").performClick()
        assertEquals(listOf(0.0), recipeSelections)
        compose.onNodeWithText("我的音效配方（3）").performScrollTo().performClick()
        compose.onNodeWithText("氛围感模式").assertDoesNotExist()
        compose.runOnIdle {
            fontSize = 1.45f
            compact = true
            light = false
            savedRecipes = listOf(MinimalUserRecipeItem("long", "这是一条非常长的自定义听屿音效配方名称用于检验窄屏大字体换行显示不会截断"))
            activeRecipe = "long"
        }
        compose.onNodeWithText("我的音效配方（1）").performScrollTo().performClick()
        compose.onNodeWithContentDescription("导入配方").assertHasClickAction().assertHeightIsAtLeast(48.dp)
        compose.onNodeWithTag("recipe-more-long").performScrollTo().assertWidthIsEqualTo(48.dp).assertHeightIsEqualTo(48.dp)
        val longCopy = "这是一条非常长的自定义听屿音效配方名称用于检验窄屏大字体换行显示不会截断"
        val layouts = mutableListOf<TextLayoutResult>()
        compose.onNodeWithText(longCopy, useUnmergedTree = true).performSemanticsAction(SemanticsActions.GetTextLayoutResult) { get -> assertTrue(get(layouts)) }
        assertTrue(layouts.isNotEmpty())
        for (layout in layouts) {
            assertTrue((0 until layout.lineCount).none(layout::isLineEllipsized))
            assertEquals(longCopy.length, layout.getLineEnd(layout.lineCount - 1, visibleEnd = true))
        }
        screenshot("recipes-narrow-large-font-long")
        compose.runOnIdle { savedRecipes = emptyList() }
        compose.onNodeWithText("我的音效配方（0）").assertExists()
        compose.onNodeWithContentDescription("导入配方").assertHasClickAction()
        compose.onNodeWithText("暂无已保存配方", substring = true).assertExists()
        screenshot("recipes-empty-narrow")
    }

    private fun screenshot(name: String) {
        val directory = System.getenv("TINGYU_AUDIO_EFFECTS_SCREENSHOTS")?.let(::File)
            ?: File("build/reports/audio-effects-ui")
        compose.waitForIdle()
        val image = compose.runOnIdle {
            val view = compose.activity.window.decorView
            Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also {view.draw(Canvas(it))}
        }
        directory.mkdirs()
        File(directory, "$name.png").outputStream().use {image.compress(Bitmap.CompressFormat.PNG, 100, it)}
        image.recycle()
    }
}

