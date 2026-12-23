package io.github.huleixin.tingyu.chrome

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34], qualifiers="w393dp-h852dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class TingyuProPlansPreviewRenderTest {
    private val ui = createAndroidComposeRule<ComponentActivity>()
    @get:Rule val rules = releaseComposeHost(ui)
    @Test fun realNativePricingPanelUsesBundledConfigAndCannotPay() {
        var selectedExisting = false
        val plans = TingyuProPreviewPlan.read(ui.activity)
        ui.setContent {
            val palette = InterfacePalette(true,"glacier")
            CompositionLocalProvider(LocalInterfacePalette provides palette) {
                MaterialTheme(colorScheme = interfaceMaterialScheme(palette, MaterialTheme.colorScheme)) {
                    TingyuProPlansPreview(plans, settingsFlowTheme()) { selectedExisting = true }
                }
            }
        }
        ui.onNodeWithText("内测预览 · 暂未开售").assertIsDisplayed()
        listOf("¥3.90","¥19.90","¥39.90","30 天","365 天","永久有效").forEach {
            ui.onNodeWithText(it,useUnmergedTree=true).assertIsDisplayed()
        }
        ui.onNodeWithText("立即购买").assertDoesNotExist()
        val path = System.getenv("TINGYU_LAYOUT_SCREENSHOTS")
        if (path != null) ui.runOnIdle {
            val v = ui.activity.window.decorView
            val frame = Bitmap.createBitmap(v.width,v.height,Bitmap.Config.ARGB_8888)
            try {
                v.draw(android.graphics.Canvas(frame))
                File(path,"05-native-pricing-preview.png").outputStream().use {
                    frame.compress(Bitmap.CompressFormat.PNG,100,it)
                }
            } finally { frame.recycle() }
        }
        ui.onNodeWithText("查看原在售商品 ›").performClick()
        ui.runOnIdle { assertTrue(selectedExisting) }
    }
}
