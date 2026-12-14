package io.github.huleixin.tingyu

import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.window.BackEvent
import android.window.OnBackAnimationCallback
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner

// One platform lifecycle feeds AndroidX: this adapter only arbitrates delivery, never navigation.
class SystemBackBridge(private val activity: ComponentActivity) : DefaultLifecycleObserver {
    private companion object {
        // Time to let a matching modern callback win when an older device/ROM sends both APIs.
        // This is NOT a navigation cooldown. A *new* key down/gesture flushes the preceding request.
        const val LEGACY_FALLBACK_MS = 32L
        const val KEY_PARTNER_MS = 120L
    }

    private data class KeyPress(val downTime: Long, val serial: Long, var modern: Boolean, val explicitDown: Boolean,
        var releasedAt: Long = -1L, var resolved: Boolean = false, var bareMirror: Boolean = false, var bareTail: Boolean = false)
    private class Deferred(val key: KeyPress?, val source: String) {
        var task: Runnable? = null
    }
    private data class ModernTail(val endTime: Long, val pairedDownTime: Long?, var barePartner: Boolean = true)
    private data class LegacyTail(val key: KeyPress)

    private val main = Handler(Looper.getMainLooper())
    private var preview = false
    private var registered = false
    private var gestureSequence = 0L
    private var keySequence = 0L
    private var requestSequence = 0L
    private var key: KeyPress? = null
    private var gestureKey: KeyPress? = null
    private var deferred: Deferred? = null
    private var modernTail: ModernTail? = null
    private var legacyTail: LegacyTail? = null
    private val dispatcher get() = activity.onBackPressedDispatcher

    private fun trace(phase: String, source: String, result: String = "") {
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("system-back", org.json.JSONObject()
            .put("phase", phase).put("source", source).put("result", result)
            .put("sdk", Build.VERSION.SDK_INT).put("gesture", gestureSequence)
            .put("keySequence", key?.serial ?: 0L).put("request", requestSequence)
            .put("preview", preview).put("deferred", deferred != null))
    }

    private val callback: OnBackInvokedCallback? = when {
        Build.VERSION.SDK_INT >= 34 -> object : OnBackAnimationCallback {
            override fun onBackStarted(event: BackEvent) {
                // An explicit new gesture is a separate action, even during the legacy grace period.
                finishDeferred()
                legacyTail = null
                modernTail = null
                gestureSequence++
                preview = true
                gestureKey = key?.takeUnless { it.resolved || it.releasedAt >= 0 }
                gestureKey?.modern = true
                trace("started", "modern-animation")
                dispatcher.dispatchOnBackStarted(BackEventCompat(event.touchX, event.touchY, event.progress, event.swipeEdge))
            }
            override fun onBackProgressed(event: BackEvent) {
                if (preview) dispatcher.dispatchOnBackProgressed(BackEventCompat(event.touchX, event.touchY, event.progress, event.swipeEdge))
            }
            override fun onBackCancelled() {
                trace("cancelled", "modern-animation", "no-navigation")
                if (preview) dispatcher.dispatchOnBackCancelled()
                preview = false
                gestureKey?.resolved = true
                rememberModernEnd(gestureKey)
                gestureKey = null
            }
            override fun onBackInvoked() = commitSystemBack()
        }
        Build.VERSION.SDK_INT >= 33 -> OnBackInvokedCallback { commitSystemBack() }
        else -> null
    }

    init {
        if (Build.VERSION.SDK_INT >= 33) {
            // AndroidX owns callback priority/modal selection. Its platform registration is
            // replaced by this adapter so modern and legacy input do not independently pop.
            dispatcher.setOnBackInvokedDispatcher(object : OnBackInvokedDispatcher {
                override fun registerOnBackInvokedCallback(priority: Int, callback: OnBackInvokedCallback) = Unit
                override fun unregisterOnBackInvokedCallback(callback: OnBackInvokedCallback) = Unit
            })
        }
        activity.lifecycle.addObserver(this)
    }

    private fun dispatch(source: String) {
        requestSequence++
        trace(if (source.startsWith("modern")) "system-confirmed" else "legacy-confirmed", source, "dispatch")
        io.github.huleixin.tingyu.chrome.NavigationTiming.contextEvent("system-back", -1.0)
        dispatcher.onBackPressed()
    }

    private fun rememberModernEnd(partner: KeyPress?) {
        val tail = ModernTail(SystemClock.uptimeMillis(), partner?.downTime)
        modernTail = tail
        // Activity.onBackPressed has no event ID; only absorb its same-dispatch-turn mirror.
        // An independent later callback must not be suppressed by a wall-clock cooldown.
        main.post { if (modernTail === tail) tail.barePartner = false }
    }

    private fun pairedWithModern(downTime: Long, eventTime: Long): Boolean {
        if (preview) return true
        val tail = modernTail ?: return false
        val now = SystemClock.uptimeMillis()
        return downTime <= tail.endTime && (downTime > 0 || eventTime <= tail.endTime) && now - tail.endTime <= KEY_PARTNER_MS &&
            kotlin.math.abs(eventTime - tail.endTime) <= KEY_PARTNER_MS
    }

    private fun takeDeferred(): Deferred? {
        val item = deferred ?: return null
        deferred = null
        item.task?.let(main::removeCallbacks)
        return item
    }

    private fun finishDeferred() {
        val item = takeDeferred() ?: return
        val press = item.key
        if (press?.resolved == true || preview) {
            trace("legacy-deferred", item.source, "deduplicated")
            return
        }
        press?.resolved = true
        // There is no event ID on a modern confirmation. After the short per-key wait
        // has committed, absorb at most a same-dispatch-turn partner; a later modern
        // confirmation is a separate action (never a global post-commit cooldown).
        if (Build.VERSION.SDK_INT >= 33 && press != null) {
            val tail = LegacyTail(press)
            legacyTail = tail
            main.post { if (legacyTail === tail) legacyTail = null }
        }
        dispatch(item.source)
    }

    private fun defer(press: KeyPress?, source: String) {
        if (Build.VERSION.SDK_INT < 33) {
            press?.resolved = true
            dispatch(source)
            return
        }
        val item = Deferred(press, source)
        val task = Runnable { if (deferred === item) finishDeferred() }
        item.task = task
        deferred = item
        trace("legacy-deferred", source, "await-modern")
        main.postDelayed(task, LEGACY_FALLBACK_MS)
    }

    private fun commitSystemBack() {
        val wasPreview = preview
        var partner = if (wasPreview) gestureKey else null
        if (!wasPreview) {
            val prior = takeDeferred()
            if (prior != null) {
                partner = prior.key
                partner?.apply { modern = true; resolved = true }
                trace("legacy-deferred", prior.source, "deduplicated-by-modern")
            } else {
                val tail = legacyTail
                legacyTail = null
                if (tail != null && tail.key === key) {
                    tail.key.modern = true
                    trace("modern-invoked", "modern", "deduplicated-after-legacy")
                    rememberModernEnd(tail.key)
                    return
                }
                partner = key?.takeUnless { it.resolved || it.releasedAt >= 0 }
                partner?.apply { modern = true; resolved = true }
            }
        }
        preview = false
        partner?.resolved = true
        gestureKey = null
        legacyTail = null
        rememberModernEnd(partner)
        dispatch(if (wasPreview) "modern-animation" else "modern")
    }

    fun legacyKeyDown(downTime: Long, eventTime: Long) {
        val old = key
        if (old != null && old.downTime == downTime && old.releasedAt < 0) return
        beginKey(downTime,eventTime,true)
    }

    private fun beginKey(downTime: Long, eventTime: Long, explicitDown: Boolean) {
        finishDeferred()
        legacyTail = null
        val paired = preview || (modernTail?.pairedDownTime == null && pairedWithModern(downTime, eventTime))
        if (!paired) modernTail = null
        key = KeyPress(downTime, ++keySequence, paired, explicitDown)
        if (preview) gestureKey = key
        trace(if (explicitDown) "legacy-down" else "legacy-up-only", "legacy-key",
            if (paired) "modern-partner" else "new")
    }

    fun legacyKeyUp(downTime: Long, eventTime: Long, cancelled: Boolean) {
        val prior = key
        // Synthetic/OEM UP-only callbacks may reuse downTime (including zero). Different
        // release event IDs are then separate actions; a real DOWN establishes its own identity.
        if (prior == null || prior.downTime != downTime ||
                (!prior.explicitDown && prior.releasedAt >= 0 && prior.releasedAt != eventTime))
            beginKey(downTime,eventTime,false)
        val press = key ?: return
        if (press.releasedAt >= 0) {
            trace("legacy-release", "legacy-key", "duplicate-release")
            return
        }
        press.releasedAt = eventTime
        press.bareTail = true
        main.post { press.bareTail = false }
        if (cancelled || press.modern || press.resolved || preview || pairedWithModern(downTime, eventTime)) {
            press.resolved = true
            trace("legacy-release", "legacy-key", if (cancelled) "cancelled" else "deduplicated")
            return
        }
        defer(press, "legacy-key")
    }

    fun legacyBackPressed() {
        val press = key
        if (preview) {
            trace("legacy-callback", "legacy-activity", "preview-owned")
            return
        }
        if (press != null && (press.releasedAt < 0 || (press.bareTail || deferred?.key === press) && !press.bareMirror)) {
            press.bareMirror = true
            modernTail?.barePartner = false
            trace("legacy-callback", "legacy-activity", "key-owned")
            return
        }
        val tail = modernTail
        if (tail?.barePartner == true) {
            tail.barePartner = false
            trace("legacy-callback", "legacy-activity", "deduplicated-by-modern")
            return
        }
        // A repeated bare callback is another legacy action: commit the previous one, not debounce it.
        finishDeferred()
        legacyTail = null
        modernTail = null
        defer(null, "legacy-activity")
    }

    override fun onStart(owner: LifecycleOwner) {
        if (Build.VERSION.SDK_INT >= 33 && !registered && callback != null) {
            activity.onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback)
            registered = true
        }
    }

    override fun onStop(owner: LifecycleOwner) {
        if (preview) dispatcher.dispatchOnBackCancelled()
        preview = false
        takeDeferred()
        key = null
        gestureKey = null
        modernTail = null
        legacyTail = null
        if (Build.VERSION.SDK_INT >= 33 && registered && callback != null) {
            activity.onBackInvokedDispatcher.unregisterOnBackInvokedCallback(callback)
            registered = false
        }
    }

    fun recordRoute(route: String, consumed: Boolean, webRequired: Boolean) {
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("system-back-route",org.json.JSONObject()
            .put("sdk",Build.VERSION.SDK_INT).put("request",requestSequence)
            .put("route",route).put("consumed",consumed).put("webRequired",webRequired))
    }

    internal fun platformCallbackForTest(): OnBackInvokedCallback? = callback
}
