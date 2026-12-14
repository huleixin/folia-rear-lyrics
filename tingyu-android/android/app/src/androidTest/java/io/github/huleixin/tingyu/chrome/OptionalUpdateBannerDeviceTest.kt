package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class OptionalUpdateBannerDeviceTest {
    @get:Rule val ui = createComposeRule()

    @Test fun dismissControlDrawsTheCrossAndResponds() {
        var closed = false
        ui.setContent {
            Box(Modifier.background(Color.Gray)) {
                OptionalUpdateBannerRow("1.5.271", onOpen = {}, onClose = { closed = true })
            }
        }
        val control = ui.onNodeWithContentDescription("关闭此版本提醒")
        val bitmap = control.captureToImage().asAndroidBitmap().copy(android.graphics.Bitmap.Config.ARGB_8888, false)
        // The centre fits within the flat button background, away from the row's rounded corners.
        val cx = bitmap.width / 2
        val cy = bitmap.height / 2
        val radius = minOf(cx, cy) / 2
        val background = bitmap.getPixel(cx, cy - radius)
        var ink = 0
        for (x in cx - radius until cx + radius) for (y in cy - radius until cy + radius) {
            if (bitmap.getPixel(x, y) != background) ink++
        }
        assertTrue("Close action has no visible glyph", ink > 4)
        control.performClick()
        ui.runOnIdle { assertTrue(closed) }
    }
}
