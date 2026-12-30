package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.material3.MaterialTheme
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
/** The real unbind dialog works under Robolectric. Recover input/IME interactions live in
 * EntitlementRecoveryDialogDeviceTest because this harness cannot idle its password dialog mount. */
class EntitlementRecoveryDialogTest {
    private val ui = createAndroidComposeRule<ComponentActivity>()
    @get:Rule val rules = releaseComposeHost(ui)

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
    @Test fun unboundDeviceOffersExistingEnrollmentRecoveryWithoutCardInput() {
        var choice = ""
        ui.setContent { MaterialTheme {
            EntitlementAccountDialog("manage",false,onDismiss={},onChoose={choice=it},onConfirm={_,_->})
        } }
        ui.onNodeWithText("恢复本机授权").assertIsDisplayed().performClick()
        ui.runOnIdle { assertEquals("restore-device",choice) }
        ui.onNodeWithText("使用恢复码").assertIsDisplayed()
        ui.onNodeWithText("解绑设备").assertDoesNotExist()
    }

    @Test fun convenienceRestoredDeviceCanDisableBindingButCannotResetAccountRecoveryCode() {
        var choice = ""
        ui.setContent { MaterialTheme {
            EntitlementAccountDialog("manage",true,bindingEnabled=true,convenienceRestored=true,onDismiss={},onChoose={choice=it},onConfirm={_,_->})
        } }
        ui.onNodeWithText("关闭本机重装恢复").assertIsDisplayed().performClick()
        ui.runOnIdle { assertEquals("disable-device",choice) }
        ui.onNodeWithText("使用恢复码").assertIsDisplayed()
        ui.onNodeWithText("重置恢复码").assertDoesNotExist()
    }
}
