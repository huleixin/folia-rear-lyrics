package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-420dpi")
class EntitlementRecoveryDialogTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    @Test fun passwordVisibilityTrimBusyAndFailureRetry() {
        val busy = mutableStateOf(false)
        val failure = mutableStateOf("")
        val calls = mutableListOf<Pair<String, String>>()
        ui.setContent { MaterialTheme {
            EntitlementAccountDialog("recover", false, busy.value, failure.value,
                onDismiss = {}, onChoose = {}, onConfirm = { action, input -> calls.add(action to input); busy.value = true })
        } }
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

    @Test fun unbindRequiresAcknowledgedSavedCode() {
        var copied = 0
        var unbound = 0
        ui.setContent { MaterialTheme {
            EntitlementAccountDialog("unbind", true, knownRecovery = true,
                onCopyRecovery = { copied++ }, onDismiss = {}, onChoose = {}, onConfirm = { _, _ -> unbound++ })
        } }
        ui.onNodeWithText("确认").assertIsNotEnabled()
        ui.onNodeWithText("复制本设备最近保存的恢复码").performClick()
        ui.onNodeWithText("确认").assertIsNotEnabled()
        ui.onNode(hasClickAction() and isToggleable()).performClick()
        ui.onNodeWithText("确认").assertIsEnabled().performClick()
        ui.runOnIdle { assertEquals(1, copied); assertEquals(1, unbound) }
    }
}
