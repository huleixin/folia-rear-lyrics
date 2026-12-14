package io.github.huleixin.tingyu.playback.usb

import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import io.github.huleixin.tingyu.MainActivity
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class UsbFrameworkPlaybackDeviceTest {
    @Test fun androidSeesPlaybackOnlyWhileUsbOutputIsActive() {
        assumeTrue(Build.VERSION.SDK_INT >= 31)
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val audio = context.getSystemService(AudioManager::class.java)
        val manager = AudioOutputManager.get(context).usbAudioManager
        fun mediaCount() = audio.activePlaybackConfigurations.count {
            it.audioAttributes.usage == AudioAttributes.USAGE_MEDIA
        }

        val activity = instrumentation.startActivitySync(
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        val baseline = mediaCount()
        try {
            manager.setDirectPlaybackActive(true)
            manager.setDirectPlaybackActive(true)
            // Allow both the STARTED and mute-state notifications to arrive.
            SystemClock.sleep(1800)
            assertEquals("active framework media players", baseline + 1, mediaCount())
            ParcelFileDescriptor.AutoCloseInputStream(
                instrumentation.uiAutomation.executeShellCommand("input keyevent KEYCODE_HOME")
            ).use { it.readBytes() }
            SystemClock.sleep(1500)
            assertTrue("activity no longer focused", !activity.hasWindowFocus())
            assertEquals("playback stays visible after Home", baseline + 1, mediaCount())
        } finally {
            manager.setDirectPlaybackActive(false)
            instrumentation.runOnMainSync { activity.finish() }
        }
        val deadline = SystemClock.elapsedRealtime() + 3000
        while (mediaCount() != baseline && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(100)
        assertTrue("framework track released on stop", mediaCount() == baseline)
    }
}
