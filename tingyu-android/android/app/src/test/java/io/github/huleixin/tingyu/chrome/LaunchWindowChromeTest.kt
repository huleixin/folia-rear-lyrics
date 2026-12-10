package io.github.huleixin.tingyu.chrome

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.view.ContextThemeWrapper
import android.view.View
import android.view.Window
import androidx.test.core.app.ApplicationProvider
import androidx.appcompat.app.AppCompatActivity
import io.github.huleixin.tingyu.R
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [31, 34])
class LaunchWindowChromeTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    private fun assertThemeChrome(context: Context, theme: Int) {
        val themed = ContextThemeWrapper(context, theme)
        val attrs = themed.obtainStyledAttributes(intArrayOf(
            android.R.attr.windowActionBar, android.R.attr.windowNoTitle,
            androidx.appcompat.R.attr.windowActionBar, androidx.appcompat.R.attr.windowNoTitle,
        ))
        try {
            for (i in 0..3) assertTrue("Missing chrome attribute $i in theme $theme", attrs.hasValue(i))
            assertFalse("Framework actionbar in theme $theme", attrs.getBoolean(0, true))
            assertTrue("Framework title in theme $theme", attrs.getBoolean(1, false))
            assertFalse("AppCompat actionbar in theme $theme", attrs.getBoolean(2, true))
            assertTrue("AppCompat title in theme $theme", attrs.getBoolean(3, false))
        } finally { attrs.recycle() }
    }

    @Test fun everyLaunchThemeAndRuntimeThemeKeepsBothTitleBarsDisabled() {
        for (night in listOf(Configuration.UI_MODE_NIGHT_NO, Configuration.UI_MODE_NIGHT_YES)) {
            val configuration = Configuration(context.resources.configuration)
            configuration.uiMode = (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or night
            val configured = context.createConfigurationContext(configuration)
            assertThemeChrome(configured, R.style.AppTheme_NoActionBarLaunch_System)
            assertThemeChrome(configured, R.style.AppTheme_NoActionBar)
            for (style in listOf("classic", "glacier", "custom")) for (mode in listOf("light", "dark", "system")) {
                assertThemeChrome(configured, InterfaceThemes.launchTheme(style, mode))
            }
        }
    }

    @Test fun windowDecorCreatedFromStartupThemeCannotExposeSystemTitle() {
        val controller = Robolectric.buildActivity(Activity::class.java)
        val activity = controller.get()
        activity.setTheme(InterfaceThemes.launchTheme("custom", "system"))
        try {
            controller.setup()
            activity.setContentView(View(activity))
            activity.window.decorView
            assertFalse(activity.window.hasFeature(Window.FEATURE_ACTION_BAR))
            assertTrue(activity.window.hasFeature(Window.FEATURE_NO_TITLE))
            assertNull(activity.actionBar)
        } finally { controller.pause().stop().destroy() }
    }

    @Test fun capacitorThemeHandoffKeepsAppCompatDecorWithoutTitle() {
        val controller = Robolectric.buildActivity(AppCompatActivity::class.java)
        val activity = controller.get()
        activity.setTheme(InterfaceThemes.launchTheme("custom", "system"))
        try {
            controller.create()
            // BridgeActivity switches to this theme immediately after super.onCreate.
            activity.setTheme(R.style.AppTheme_NoActionBar)
            activity.setContentView(View(activity))
            controller.start().resume().visible()
            assertFalse(activity.window.hasFeature(Window.FEATURE_ACTION_BAR))
            assertNull(activity.supportActionBar)
        } finally { controller.pause().stop().destroy() }
    }
}
