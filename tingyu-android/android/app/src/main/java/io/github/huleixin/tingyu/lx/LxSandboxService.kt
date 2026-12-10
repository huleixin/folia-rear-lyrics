package io.github.huleixin.tingyu.lx

import android.app.Service
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.Process
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject

// Android gives this service an isolated UID. Its only network API is the caller's reply binder.
class LxSandboxService : Service() {
    private val scope = CoroutineScope(Dispatchers.Main.immediate + SupervisorJob())
    private val sessions = mutableMapOf<String, Session>()
    private val handler = Handler(Looper.getMainLooper(), ::receive)
    private val messenger = Messenger(handler)

    override fun onBind(intent: Intent) = messenger.binder

    override fun onDestroy() {
        // A JS loop can ignore coroutine cancellation. The whole service process is disposable.
        scope.cancel()
        if (sessions.isNotEmpty()) Process.killProcess(Process.myPid())
        super.onDestroy()
    }

    private fun receive(message: Message): Boolean {
        val sessionId = message.data.getString("session").orEmpty()
        val requestId = message.arg1
        val pipe = LxSandboxWire.pipe(message)
        val timeout = message.data.getLong("timeout").coerceIn(1L, 65_000L)
        val previous = sessions[sessionId]
        val sender = message.replyTo
        if (previous != null && sender?.binder != previous.parent.binder) {
            pipe?.close()
            return true
        }
        when (message.what) {
            LxSandboxWire.START -> {
                if (sender == null || pipe == null || previous != null || sessions.size >= 12) {
                    pipe?.close()
                    return true
                }
                val session = Session(sessionId, sender)
                sessions[sessionId] = session
                session.operation(requestId, timeout) {
                    val input = LxSandboxWire.receive(pipe, LxSandboxWire.MAX_START)
                    val code = input.getString("code")
                    require(code.toByteArray(Charsets.UTF_8).size <= LxSandboxWire.MAX_SCRIPT) { "音源脚本不能超过 5 MiB" }
                    session.engine.start(code, input.getJSONObject("info"), timeout)
                    JSONObject().put("capabilities", session.engine.capabilityDetails).put("updateAlert", session.engine.updateAlert)
                }
            }
            LxSandboxWire.RUN -> {
                if (previous == null || pipe == null) {
                    pipe?.close()
                    return true
                }
                previous.operation(requestId, timeout) {
                    val input = LxSandboxWire.receive(pipe, LxSandboxWire.MAX_COMMAND)
                    val result = previous.engine.request(input, timeout)
                    JSONObject().put("ok", result.ok).put("value", result.value).put("reason", result.reason)
                        .put("json", result.json)
                }
            }
            LxSandboxWire.HTTP_RESULT -> {
                val wait = previous?.http?.get(requestId)
                if (wait == null || pipe == null) pipe?.close()
                else scope.launch {
                    try { wait.complete(LxSandboxWire.receive(pipe, LxSandboxWire.MAX_HTTP_RESULT)) }
                    catch (error: Exception) { wait.completeExceptionally(error) }
                }
            }
            LxSandboxWire.CLOSE -> {
                pipe?.close()
                previous?.close()
            }
            else -> pipe?.close()
        }
        return true
    }

    private inner class Session(val id: String, val parent: Messenger) {
        val http = mutableMapOf<Int, CompletableDeferred<JSONObject>>()
        private var serial = 0
        private var closing = false
        private var running = false
        val engine = LxScriptEngine(network = { url, options, _ -> requestHttp(url, options) })

        fun operation(requestId: Int, timeout: Long, work: suspend () -> JSONObject) {
            val watchdog = Runnable { Process.killProcess(Process.myPid()) }
            handler.postDelayed(watchdog, timeout + 750)
            scope.launch {
                try {
                    check(!closing && !running) { "LX sandbox is busy" }
                    running = true
                    val answer = try { work() } finally { running = false }
                    answer.put("completed", true)
                    LxSandboxWire.send(parent, LxSandboxWire.message(LxSandboxWire.RESULT, id, requestId), answer, LxSandboxWire.MAX_COMMAND)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    val answer = JSONObject().put("error", LxRedaction.clean(error.message).take(160))
                    runCatching { LxSandboxWire.send(parent, LxSandboxWire.message(LxSandboxWire.RESULT, id, requestId), answer, LxSandboxWire.MAX_COMMAND) }
                } finally {
                    handler.removeCallbacks(watchdog)
                }
            }
        }

        private suspend fun requestHttp(url: String, options: JSONObject): String = withContextMain {
            check(!closing && http.size < 12) { "音源同时请求过多" }
            val requestId = ++serial
            val wait = CompletableDeferred<JSONObject>()
            http[requestId] = wait
            try {
                LxSandboxWire.send(parent, LxSandboxWire.message(LxSandboxWire.HTTP, id, requestId),
                    JSONObject().put("url", url).put("options", options), LxSandboxWire.MAX_HTTP_REQUEST)
                val answer = wait.await()
                if (answer.has("error")) throw java.io.IOException(answer.getString("error"))
                answer.getJSONObject("response").toString()
            } finally {
                http.remove(requestId)
                if (!wait.isCompleted) runCatching { parent.send(LxSandboxWire.message(LxSandboxWire.CANCEL_HTTP, id, requestId)) }
            }
        }

        fun close() {
            if (closing) return
            closing = true
            val watchdog = Runnable { Process.killProcess(Process.myPid()) }
            handler.postDelayed(watchdog, 2_000)
            scope.launch {
                http.values.forEach { it.cancel() }
                engine.shutdown()
                sessions.remove(id)
                handler.removeCallbacks(watchdog)
            }
        }
    }

    private suspend fun <T> withContextMain(work: suspend () -> T): T =
        kotlinx.coroutines.withContext(Dispatchers.Main.immediate) { work() }
}
