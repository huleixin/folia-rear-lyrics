package io.github.huleixin.tingyu.chrome

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import android.os.SystemClock
import android.util.Log
import android.webkit.*
import androidx.compose.runtime.*
import java.io.ByteArrayInputStream
import java.net.URLConnection
import org.json.JSONObject

// Local renderer only. The same origin lets FontFace restore the original uploaded font
// from IndexedDB. No Capacitor plugins, JS interfaces, app routes or network fallback.
internal fun editorAsset(path: String?): String? {
    if (path.isNullOrBlank() || !path.startsWith("/") || ".." in path || '\\' in path || '\u0000' in path) return null
    if (path.endsWith(".html") && path != "/editor-stage.html") return null
    return "public$path"
}

// Only the original two font files declared by index.css can leave the asset origin.
internal fun editorTypeface(url: String) = url == EDITOR_FONT + "400-normal.woff2" || url == EDITOR_FONT + "500-normal.woff2"
private const val EDITOR_FONT = "https://cdn.jsdmirror.cn/npm/@fontsource/noto-serif-sc@5.2.9/files/noto-serif-sc-chinese-simplified-"

private class EditorClient(val gone: () -> Unit) : WebViewClient() {
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        gone()
        return true
    }
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        fun missing() = WebResourceResponse("text/plain","UTF-8",404,"Not Found",emptyMap(),ByteArrayInputStream(byteArrayOf()))
        val uri = request.url
        if (!request.isForMainFrame && request.method == "GET" && editorTypeface(uri.toString())) return null
        if (request.method != "GET" || uri.scheme != "https" || uri.authority != "localhost") return missing()
        if (uri.path == "/workshop/active-font.woff2") {
            if (request.isForMainFrame || uri.queryParameterNames != setOf("target","id","versionCode","sha256") ||
                uri.queryParameterNames.any { uri.getQueryParameters(it).size != 1 }) return missing()
            val target = uri.getQueryParameter("target") ?: return missing()
            val id = uri.getQueryParameter("id") ?: return missing()
            val version = uri.getQueryParameter("versionCode")?.toIntOrNull() ?: return missing()
            val sha = uri.getQueryParameter("sha256") ?: return missing()
            if (target !in setOf("front","rear") || id != "ext:wjk.sweet-lyrics" || version < 1 || !sha.matches(Regex("[a-f0-9]{64}"))) return missing()
            val bytes = io.github.huleixin.tingyu.workshop.WorkshopStore.appEditorFont(view.context,target,id,version,sha) ?: return missing()
            return WebResourceResponse("font/woff2",null,200,"OK",mapOf("Content-Length" to bytes.size.toString(),"Cache-Control" to "no-store","X-Content-Type-Options" to "nosniff"),ByteArrayInputStream(bytes))
        }
        val asset = editorAsset(uri.path) ?: return missing()
        if (asset == "public/registerSW.js")
            return WebResourceResponse("application/javascript","UTF-8",ByteArrayInputStream(byteArrayOf()))
        val mime = when (asset.substringAfterLast('.')) {
            "js","mjs" -> "application/javascript"
            "css" -> "text/css"
            "html" -> "text/html"
            "json" -> "application/json"
            "wasm" -> "application/wasm"
            "woff","woff2","ttf","otf" -> "font/" + asset.substringAfterLast('.')
            "svg" -> "image/svg+xml"
            else -> URLConnection.guessContentTypeFromName(asset) ?: "application/octet-stream"
        }
        return try { WebResourceResponse(mime, "UTF-8", view.context.assets.open(asset)) }
        catch (_: java.io.IOException) { missing() }
    }
}

internal class EditorRequests {
    // A short-lived detached document may be handed to the next page owner.
    private companion object { val sequence = java.util.concurrent.atomic.AtomicLong() }
    var ticket = 0L
        private set
    var running = false
        private set
    var payload: String? = null
        private set
    fun update(next: String?): Boolean {
        if (running == (next != null) && payload == next) return false
        ticket = sequence.incrementAndGet()
        running = next != null
        payload = next
        return true
    }
    fun accepts(value: Long) = running && ticket == value
}

// One idle renderer, detached, paused, and only for a quick return to the same
// Activity. Never keep it after backgrounding, on low RAM, or after a failed load.
private object RecentEditor : LifecycleEventObserver {
    private val handler = Handler(Looper.getMainLooper())
    private var item: WebView? = null
    private var owner: Lifecycle? = null
    private var tracing = false
    private var payload: String? = null
    private val expire = Runnable { clear() }

    override fun onStateChanged(source: androidx.lifecycle.LifecycleOwner, event: Lifecycle.Event) {
        if (event == Lifecycle.Event.ON_STOP || event == Lifecycle.Event.ON_DESTROY) clear()
    }

    private fun remove(): WebView? {
        handler.removeCallbacks(expire)
        owner?.removeObserver(this)
        owner = null
        payload = null
        return item.also { item = null }
    }

    private fun clear() {
        val view = remove() ?: return
        Looper.myQueue().addIdleHandler {
            view.destroy()
            settingsTrace("editor-expired")
            false
        }
    }

    fun take(context: Context, lifecycle: Lifecycle, trace: Boolean, next: String?): WebView? {
        val view = item ?: return null
        if (context !== view.context || owner !== lifecycle || tracing != trace || payload != next) {
            clear()
            return null
        }
        return remove()
    }

    fun store(view: WebView, lifecycle: Lifecycle, trace: Boolean, current: String): Boolean {
        if (!lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) || current.length > 128_000 ||
            view.context.getSystemService(android.app.ActivityManager::class.java)?.isLowRamDevice == true) return false
        clear()
        item = view
        owner = lifecycle
        payload = current
        tracing = trace
        view.webChromeClient = null
        view.webViewClient = EditorClient { if (item === view) clear() }
        lifecycle.addObserver(this)
        handler.postDelayed(expire,8000L)
        return true
    }
}

internal class EditorStageSession(private val lifecycle: Lifecycle) {
    private val requests = EditorRequests()
    private var web: WebView? = null
    private var fence: StageDrawFence? = null
    private var validPayload: String? = null
    private var canResume = false
    private var retainedPayload: String? = null
    private var booted = false
    private var started = false
    private var sent = -1L
    private var start = SystemClock.elapsedRealtime()
    private val id = SystemClock.elapsedRealtimeNanos()
    private val trace = NavigationTiming.enabled() || Log.isLoggable("TingyuSettings",Log.DEBUG)
    var paint by mutableStateOf(true)
        private set
    var drawn by mutableLongStateOf(0L)
        private set
    var failed by mutableStateOf(false)
        private set
    var gone by mutableStateOf(false)
        private set

    fun mark(phase: String, vararg extra: Pair<String,Any?>) {
        if (trace) settingsTrace("editor-$phase","editor" to id,"ticket" to requests.ticket,
            "elapsed" to (SystemClock.elapsedRealtime() - start), *extra)
    }

    fun matches(ticket: Long, payload: String) = requests.accepts(ticket) && requests.payload == payload

    fun activate(payload: String, cached: Boolean = false) {
        if (!requests.update(payload)) return
        start = SystemClock.elapsedRealtime()
        failed = false
        validPayload = null
        canResume = cached
        fence?.clear()
        mark("active")
        web?.onResume()
    }

    @SuppressLint("SetJavaScriptEnabled")
    fun create(context: Context): WebView {
        check(web == null)
        val recent = RecentEditor.take(context,lifecycle,trace,requests.payload)
        if (recent != null) {
            started = true
            booted = true
            // Do not submit the detached document's stale GPU display list on attach.
            paint = false
            retainedPayload = requests.payload
            mark("reuse")
        } else mark("create")
        return (recent ?: WebView(context)).also { view ->
            web = view
            fence = StageDrawFence(view)
            view.setBackgroundColor(android.graphics.Color.TRANSPARENT)
            view.isFocusable = false
            view.importantForAccessibility = android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            view.isHorizontalScrollBarEnabled = false
            view.isVerticalScrollBarEnabled = false
            view.settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                textZoom = 100
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            }
            view.webViewClient = EditorClient {
                requests.update(null)
                gone = true
                mark("renderer-gone")
            }
            if (recent != null) view.onResume()
            view.webChromeClient = object: WebChromeClient() {
                override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                    if (trace && message.messageLevel() == ConsoleMessage.MessageLevel.ERROR)
                        mark("script-error","line" to message.lineNumber())
                    val line = message.message()
                    if (line.startsWith("TY.editor:") && web === view) signal(view,line.split(':'))
                    return true
                }
            }
        }
    }

    fun load() {
        val view = web ?: return
        if (!requests.running || gone) return
        if (!started) {
            started = true
            mark("load","width" to view.width,"height" to view.height)
            view.loadUrl("https://localhost/editor-stage.html" + if (trace) "?trace" else "")
        } else send()
    }

    private fun send() {
        val view = web ?: return
        if (gone || !booted || sent == requests.ticket || !requests.running) return
        sent = requests.ticket
        val resume = canResume && retainedPayload == requests.payload
        retainedPayload = null
        if (resume) {
            // Only the exact verified detached document can take this path.
            val resumeTicket = sent
            mark("resume")
            view.evaluateJavascript("window.tyResume?.($sent) === true") { accepted ->
                if (accepted != "true" && web === view && requests.accepts(resumeTicket) && sent == resumeTicket) {
                    sent = -1L
                    send()
                }
            }
            return
        }
        mark("send")
        // A single native-to-web command per accepted change. Never evaluate model text as code.
        view.evaluateJavascript("window.tyEditor($sent,JSON.parse(" + JSONObject.quote(requests.payload) + "))",null)
        if (trace) {
            val token = sent
            view.postDelayed({
                if (web === view && requests.accepts(token) && drawn != token) {
                    view.evaluateJavascript("""(() => {
                        const el=document.querySelector('[data-request]');
                        return [document.visibilityState,document.fonts.status,innerWidth,innerHeight,
                            el?.clientWidth,el?.clientHeight,el?.childElementCount,el?.querySelectorAll('canvas').length];
                    })()""") { value -> mark("pending","geometry" to value.take(100)) }
                }
            },2000L)
        }
    }

    private fun signal(view: WebView, parts: List<String>) {
        val token = parts.getOrNull(2)?.toLongOrNull() ?: return
        val event = parts[1]
        when (event) {
            "boot" -> { booted = true; mark("boot"); send(); return }
            "long" -> {
                if (trace) mark("long","ms" to token,"startMs" to parts.getOrNull(3)?.toLongOrNull())
                return
            }
        }
        if (!requests.accepts(token)) return
        when (event) {
            "resources", "committed", "layout", "fonts", "decoded" -> mark(event)
            "failed" -> { failed = true; mark("failed") }
            "ready" -> {
                paint = true
                mark("ready")
                view.postVisualStateCallback(token, object: WebView.VisualStateCallback() {
                    override fun onComplete(requestId: Long) {
                        if (!requests.accepts(requestId) || web !== view) return
                        fence?.afterDraw { success ->
                            if (requests.accepts(requestId) && web === view) {
                                if (success) {
                                    failed = false
                                    validPayload = requests.payload
                                    drawn = requestId
                                    mark("drawn")
                                } else failed = true
                            }
                        }
                    }
                })
            }
        }
    }

    fun timeout() {
        if (requests.running) {
            failed = true
            mark("timeout")
        }
    }

    fun pause(freeze: Boolean = false) {
        if (!requests.update(null)) return
        fence?.clear()
        mark("pause")
        if (freeze) paint = false
        if (booted) web?.evaluateJavascript("window.tyEditor(${requests.ticket},null,$freeze)",null)
        web?.onPause() // pauseTimers would freeze the player and the settings model too.
    }

    fun release() {
        pause()
        fence?.clear()
        fence = null
        val view = web ?: return
        web = null
        // SettingsLayers retains the outgoing slot until committed motion finishes.
        // Defer destruction past AndroidView detachment, also for interrupted gestures.
        Looper.myQueue().addIdleHandler {
            (view.parent as? android.view.ViewGroup)?.removeView(view)
            val current = validPayload
            if (!gone && !failed && current != null && RecentEditor.store(view,lifecycle,trace,current)) {
                mark("parked")
            } else {
                view.destroy()
                mark("released")
            }
            false
        }
    }
}
