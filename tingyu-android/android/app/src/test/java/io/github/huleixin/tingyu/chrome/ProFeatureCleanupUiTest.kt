package io.github.huleixin.tingyu.chrome

import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.json.JSONObject
import org.junit.Assert.assertEquals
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

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ProFeatureCleanupUiTest {
    private val ui = createAndroidComposeRule<ComponentActivity>()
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
    }).around(ui)

    @Test fun usbLockedExclusiveRoutesToUnifiedOverviewAndDiagnosticsRemain() {
        val opens = mutableListOf<Pair<String?, String?>>()
        ui.setContent {
            CompositionLocalProvider(
                LocalInterfacePalette provides InterfacePalette(true, "glacier"),
                LocalOpenEntitlements provides { resume, purchase -> opens.add(resume to purchase); Unit },
            ) { UsbAudioSettingsPage(onBack = {}) }
        }
        val list = ui.onNode(hasScrollToIndexAction())
        list.performScrollToIndex(2)
        ui.onNodeWithText("Pro", useUnmergedTree = true).assertIsDisplayed()
        screenshot("usb-locked.png")
        ui.onNodeWithText("USB 独占").performClick()
        ui.runOnIdle { assertEquals(listOf<Pair<String?, String?>>(null to null), opens) }
        repeat(8) { list.performTouchInput { swipeUp() } }
        ui.onNodeWithText("查看设备能力详情").assertIsDisplayed()
        ui.onNodeWithText("查看 USB 专项诊断").assertIsDisplayed()
        ui.onNodeWithText("Hi-Fi Pro").assertDoesNotExist()
        ui.onNodeWithText("权益与兑换").assertDoesNotExist()
        screenshot("usb-diagnostics-retained.png")
    }

    @Test fun rearOnlyShowsProOnRestrictedChoicesAndDispatchesTheirRealActions() {
        val clicks = mutableListOf<String>()
        val unlocked = mutableStateOf(false)
        val light = mutableStateOf(true)
        ui.setContent {
            val page = NativePage.parse(JSONObject(
                """
                {"id":"settings","session":"rear-quality-pro","enabled":true,"width":393,"height":852,"viewportWidth":393,
                "model":{"key":"settings:rear:control","title":"背屏歌词","sections":[{"id":"quality","title":"背屏画质","layout":"chips","items":[
                {"id":"auto","title":"自动","selected":true,"action":"quality:auto"},
                {"id":"max","title":"原画","locked":${!unlocked.value},"action":"quality:max"},
                {"id":"eco","title":"省电","locked":${!unlocked.value},"action":"quality:eco"}]}]}}
                """.trimIndent()
            ))
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(light.value, "glacier")) {
                NativeRearControlPage(page, Modifier.fillMaxSize(), 1f) { id, _, _ -> clicks += id }
            }
        }
        ui.onAllNodesWithText("Pro", useUnmergedTree = true).assertCountEquals(2)
        screenshot("rear-quality-locked.png")
        ui.onNodeWithText("原画").performClick()
        ui.onNodeWithText("省电").performClick()
        ui.runOnIdle {
            assertEquals(listOf("quality:max", "quality:eco"), clicks)
            light.value = false
            unlocked.value = true
        }
        ui.onNodeWithText("Pro", useUnmergedTree = true).assertDoesNotExist()
        screenshot("rear-quality-entitled-dark.png")
    }

    private fun screenshot(name: String) {
        val root = System.getenv("TINGYU_PRO_CLEANUP_SCREENSHOTS") ?: return
        ui.runOnIdle {
            val view = ui.activity.window.decorView
            val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            try {
                view.draw(android.graphics.Canvas(bitmap))
                val path = File(root, name)
                path.parentFile?.mkdirs()
                path.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            } finally { bitmap.recycle() }
        }
    }
}
