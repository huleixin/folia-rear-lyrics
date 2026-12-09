package io.github.huleixin.tingyu;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class AuthWebViewContainerTest {

    @Test
    public void portraitGestureNavigationReservesTopAndBottomInsetsOnce() {
        AuthWebViewContainer.ComputedInsets insets = AuthWebViewContainer.computeInsets(
            118, 64, 0, 0, 0, 0
        );
        assertEquals(118, insets.top);
        assertEquals(64, insets.bottom);
        assertEquals(0, insets.left);
        assertEquals(0, insets.right);
    }

    @Test
    public void threeButtonNavigationBarReservesFullBottomBarHeight() {
        AuthWebViewContainer.ComputedInsets insets = AuthWebViewContainer.computeInsets(
            96, 144, 0, 0, 0, 0
        );
        assertEquals(96, insets.top);
        assertEquals(144, insets.bottom);
    }

    @Test
    public void landscapeNotchAndCutoutReserveSideAndTopInsets() {
        AuthWebViewContainer.ComputedInsets insets = AuthWebViewContainer.computeInsets(
            64, 48, 112, 32, 0, 0
        );
        assertEquals(64, insets.top);
        assertEquals(48, insets.bottom);
        assertEquals(112, insets.left);
        assertEquals(32, insets.right);
    }

    @Test
    public void softKeyboardOpenAvoidsDoubleBottomWhitespaceWhenParentConsumedIme() {
        AuthWebViewContainer.ComputedInsets insets = AuthWebViewContainer.computeInsets(
            118, 64, 0, 0, 840, 840
        );
        assertEquals(118, insets.top);
        assertEquals(0, insets.bottom);
    }
}
