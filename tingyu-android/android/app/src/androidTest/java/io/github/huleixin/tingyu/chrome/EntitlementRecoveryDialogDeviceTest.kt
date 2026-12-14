package io.github.huleixin.tingyu.chrome

import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Requires actual Android window/IME: Robolectric never idled at Dialog + password field mount.
 * Entire fixture uses synthetic UI input and callbacks; it never connects to the entitlement service. */
@RunWith(AndroidJUnit4::class)
class EntitlementRecoveryDialogDeviceTest {
    @get:Rule val ui = createAndroidComposeRule<RearSettingsPreviewActivity>()

    @Test fun passwordVisibilityTrimBusyAndFailureRetry() {
        val busy = mutableStateOf(false)
        val failure = mutableStateOf("")
        val calls = mutableListOf<Pair<String, String>>()
        ui.runOnUiThread { ui.activity.setContent { MaterialTheme {
            EntitlementAccountDialog("recover", false, busy.value, failure.value,
                onDismiss = {}, onChoose = {}, onConfirm = { action, input -> calls.add(action to input); busy.value = true })
        } } }
        ui.onNodeWithText("确认").assertIsNotEnabled()
        ui.onNode(hasSetTextAction()).performTextInput("  TYR-SYNTHETIC-OLD  ")
        ui.onNodeWithText("显示").performClick()
        ui.onNodeWithText("隐藏").assertIsDisplayed().performClick()
        ui.onNodeWithText("确认").performClick()
        ui.onNodeWithText("处理中…").assertIsNotEnabled()
        ui.runOnIdle { assertEquals(listOf("recover" to "TYR-SYNTHETIC-OLD"), calls); failure.value = "恢复未完成，请重试"; busy.value = false }
        ui.onNodeWithText("恢复未完成，请重试").assertIsDisplayed()
        ui.onNodeWithText("确认").assertIsEnabled().performClick()
        ui.runOnIdle { assertEquals(2, calls.size) }
    }

}
