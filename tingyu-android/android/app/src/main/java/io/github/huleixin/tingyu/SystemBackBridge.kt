package io.github.huleixin.tingyu

import android.os.Build
import android.window.BackEvent
import android.window.OnBackAnimationCallback
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner

// SystemBackBridge.kt: one platform lifecycle feeds the existing AndroidX dispatcher.
class SystemBackBridge(private val activity: ComponentActivity) : DefaultLifecycleObserver {
    private var preview = false
    private var suppressLegacyRelease = false
    private var registered = false
    private var gestureSequence=0L
    private fun trace(phase:String){
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("system-back",org.json.JSONObject()
            .put("phase",phase).put("gesture",gestureSequence).put("preview",preview))
    }
    private val dispatcher get() = activity.onBackPressedDispatcher
    private val callback: OnBackInvokedCallback? = when {
        Build.VERSION.SDK_INT >= 34 -> object : OnBackAnimationCallback {
            override fun onBackStarted(event: BackEvent) {
                gestureSequence++
                preview = true
                trace("started")
                suppressLegacyRelease = true
                dispatcher.dispatchOnBackStarted(BackEventCompat(event.touchX,event.touchY,event.progress,event.swipeEdge))
            }
            override fun onBackProgressed(event: BackEvent) {
                if (preview) dispatcher.dispatchOnBackProgressed(BackEventCompat(event.touchX,event.touchY,event.progress,event.swipeEdge))
            }
            override fun onBackCancelled() {
                trace("cancelled")
                if (preview) dispatcher.dispatchOnBackCancelled()
                preview = false
            }
            override fun onBackInvoked() = commitSystemBack()
        }
        Build.VERSION.SDK_INT >= 33 -> OnBackInvokedCallback { commitSystemBack() }
        else -> null
    }

    init {
        if (Build.VERSION.SDK_INT >= 33) {
            // AndroidX still owns callback priority/modal selection. Its platform registration is
            // replaced by this adapter, so a legacy key cannot independently complete a live flow.
            dispatcher.setOnBackInvokedDispatcher(object : OnBackInvokedDispatcher {
                override fun registerOnBackInvokedCallback(priority: Int, callback: OnBackInvokedCallback) = Unit
                override fun unregisterOnBackInvokedCallback(callback: OnBackInvokedCallback) = Unit
            })
        }
        activity.lifecycle.addObserver(this)
    }

    private fun commitSystemBack() {
        trace("system-confirmed")
        preview = false
        suppressLegacyRelease = true
        dispatcher.onBackPressed()
    }

    fun legacyKeyDown() { suppressLegacyRelease = preview }
    fun legacyKeyUp(cancelled: Boolean) {
        if(Build.VERSION.SDK_INT>=33)trace("legacy-release-ignored")
        if (Build.VERSION.SDK_INT < 33 && !cancelled && !preview && !suppressLegacyRelease) dispatcher.onBackPressed()
    }
    fun legacyBackPressed() {
        if (Build.VERSION.SDK_INT < 33 && !preview && !suppressLegacyRelease) dispatcher.onBackPressed()
    }

    override fun onStart(owner: LifecycleOwner) {
        if (Build.VERSION.SDK_INT >= 33 && !registered && callback != null) {
            activity.onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT,callback)
            registered = true
        }
    }
    override fun onStop(owner: LifecycleOwner) {
        if (preview) dispatcher.dispatchOnBackCancelled()
        preview = false
        suppressLegacyRelease = false
        if (Build.VERSION.SDK_INT >= 33 && registered && callback != null) {
            activity.onBackInvokedDispatcher.unregisterOnBackInvokedCallback(callback)
            registered = false
        }
    }

    internal fun platformCallbackForTest(): OnBackInvokedCallback? = callback
}
