package io.github.huleixin.tingyu

import androidx.core.view.WindowInsetsCompat
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Verifies [MainSystemBars.ImeDispatchPolicy]:
 * - Compose routes & sheets keep parent content bottom padding at 0 and receive Type.ime() directly.
 * - Legacy WebView-only routes retain parent content padding and consume Type.ime().
 */
class ImePaddingStateTest {

    @Test
    fun composeOwnedImeKeepsContentPaddingZeroAndPassesImeThrough() {
        val policy = MainSystemBars.ImeDispatchPolicy()
        val showAnim = Any()
        val safeTypes = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()

        policy.onPrepare(showAnim)
        assertTrue(policy.isAnimating)
        assertEquals(0, policy.onApplyWindowInsets(900, false))
        assertEquals(0, policy.currentParentPaddingBottom)
        assertEquals(900, policy.settledImeBottom)

        for (step in listOf(180, 540, 900)) {
            assertEquals(0, policy.onProgress(step, false))
        }
        assertEquals(0, policy.onEnd(showAnim, 900, false))
        assertFalse(policy.isAnimating)

        val mask = MainSystemBars.ImeDispatchPolicy.consumeMask(
            safeTypes,
            WindowInsetsCompat.Type.ime(),
            false,
        )
        assertEquals(safeTypes, mask)
        assertEquals(0, mask and WindowInsetsCompat.Type.ime())
    }

    @Test
    fun webViewOnlyRouteUsesSmoothParentPaddingAndConsumesIme() {
        val policy = MainSystemBars.ImeDispatchPolicy()
        val showAnim = Any()
        val safeTypes = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()

        policy.onPrepare(showAnim)
        assertEquals(0, policy.onApplyWindowInsets(900, true))
        assertEquals(300, policy.onProgress(300, true))
        assertEquals(900, policy.onEnd(showAnim, 900, true))

        val mask = MainSystemBars.ImeDispatchPolicy.consumeMask(
            safeTypes,
            WindowInsetsCompat.Type.ime(),
            true,
        )
        assertEquals(safeTypes or WindowInsetsCompat.Type.ime(), mask)
    }

    @Test
    fun switchingFromWebViewToComposeClearsParentPaddingImmediately() {
        val policy = MainSystemBars.ImeDispatchPolicy()
        assertEquals(820, policy.onApplyWindowInsets(820, true))
        assertEquals(0, policy.onApplyWindowInsets(820, false))
        assertEquals(0, policy.currentParentPaddingBottom)
    }
}
