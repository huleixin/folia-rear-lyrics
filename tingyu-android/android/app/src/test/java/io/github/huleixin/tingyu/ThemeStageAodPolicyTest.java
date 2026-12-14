package io.github.huleixin.tingyu;

import android.view.Display;
import org.junit.Test;
import static org.junit.Assert.*;

/** Display power admission only. This cannot establish physical WebView presentation. */
public class ThemeStageAodPolicyTest {
    @Test public void admitsOnAndDozeWithoutTreatingDeepSuspendAsAodRendering() {
        assertTrue(ThemeRearData.renderableDisplayState(Display.STATE_ON));
        assertTrue(ThemeRearData.renderableDisplayState(Display.STATE_DOZE));
        assertFalse(ThemeRearData.renderableDisplayState(Display.STATE_DOZE_SUSPEND));
        assertFalse(ThemeRearData.renderableDisplayState(Display.STATE_OFF));
        assertFalse(ThemeRearData.renderableDisplayState(Display.STATE_ON_SUSPEND));
        assertFalse(ThemeRearData.renderableDisplayState(Display.STATE_UNKNOWN));
    }
}
