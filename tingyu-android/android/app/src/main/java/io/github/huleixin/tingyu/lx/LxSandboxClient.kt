package io.github.huleixin.tingyu.lx

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import okhttp3.Call
import org.json.JSONObject
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

// App-side owner of one sandbox session. No script code runs in this process.
internal class LxSandboxClient(context: Context, private val hooks: LxHooks = LxHooks.NONE) {
    private val app = context.applicationContext
    private val id = UUID.randomUUID().toString().replace("-", "")
    private val scope = CoroutineScope(Dispatchers.Main.immediate + SupervisorJob())
    private val connected = CompletableDeferred<Messenger>()
    private val pending = ConcurrentHashMap<Int, CompletableDeferred<JSONObject>>()
    private val http = ConcurrentHashMap<Int, HttpTask>()
    private val commands = Mutex()
    private val serial = AtomicInteger()
    private val closed = AtomicBoolean()
    private val bindingLock = Any()
    private var bound = false
    @Volatile private var remote: Messenger? = null
    @Volatile var capabilityDetails = JSONObject()
        private set
    @Volatile var capabilities: Map<String, List<String>> = emptyMap()
        private set
    @Volatile var wireQualities: Map<String, Map<String, String>> = emptyMap()
        private set
    @Volatile var updateAlert: JSONObject? = null
        private set
    val started: Boolean get() = !closed.get() && capabilities.isNotEmpty()
    val isClosed: Boolean get() = closed.get()

    private val receiver = Messenger(Handler(Looper.getMainLooper(), ::receive))

    private val connection = object : ServiceConnection {
        private val death = IBinder.DeathRecipient { shutdown(IOException("音源沙箱进程已退出")) }
        override fun onServiceConnected(name: ComponentName, service: IBinder) {
            synchronized(bindingLock) {
                if (closed.get()) return
                try {
                    service.linkToDeath(death, 0)
                    val endpoint = Messenger(service)
                    remote = endpoint
                    connected.complete(endpoint)
                } catch (error: Exception) {
                    shutdown(IOException("音源沙箱连接失败", error))
                }
            }
        }
        override fun onServiceDisconnected(name: ComponentName) = death.binderDied()
        override fun onBindingDied(name: ComponentName) = death.binderDied()
        override fun onNullBinding(name: ComponentName) = death.binderDied()

        fun detach(endpoint: Messenger) {
            endpoint.binder.unlinkToDeath(death, 0)
        }
    }

    suspend fun start(code: String, info: JSONObject, timeout: Long) {
        synchronized(bindingLock) {
            check(!closed.get() && !bound)
            val intent = Intent(app, LxSandboxService::class.java)
            bound = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                app.bindIsolatedService(intent, Context.BIND_AUTO_CREATE, id, app.mainExecutor, connection)
            } else {
                app.bindService(intent, connection, Context.BIND_AUTO_CREATE)
            }
            check(bound) { "音源沙箱无法启动" }
        }
        val result = exchange(LxSandboxWire.START, JSONObject().put("code", code).put("info", info), LxSandboxWire.MAX_START, timeout)
        capabilityDetails = result.getJSONObject("capabilities")
        val snapshot = LxPlatform.validateCapabilitySnapshot(capabilityDetails)
        capabilities = snapshot.capabilities
        wireQualities = snapshot.wireQualities
        updateAlert = result.optJSONObject("updateAlert")
        hooks.note("lx-init", JSONObject().put("sources", capabilities.keys.joinToString(",")).put("bytes", code.length))
    }

    // The command mutex serializes actions. Capture the owner at HTTP dispatch, not completion.
    @Volatile private var actionTask = ""
    suspend fun request(payload: JSONObject, timeout: Long, task: String = ""): LxOutcome {
        val result = exchange(LxSandboxWire.RUN, payload, LxSandboxWire.MAX_COMMAND, timeout, task)
        return LxOutcome(result.optBoolean("ok"), result.optString("value").takeIf { result.has("value") },
            result.optString("reason"), result.optBoolean("json"))
    }

    private suspend fun exchange(kind: Int, body: JSONObject, limit: Int, timeout: Long, task: String = ""): JSONObject {
        val startedAt = System.nanoTime()
        var dispatched = false
        val answer = try {
            withTimeout(timeout) {
                commands.withLock {
                    val endpoint = connected.await()
                    check(!closed.get()) { "音源沙箱已关闭" }
                    val remaining = (timeout - (System.nanoTime() - startedAt) / 1_000_000).coerceAtLeast(1)
                    val requestId = serial.incrementAndGet()
                    val wait = CompletableDeferred<JSONObject>()
                    pending[requestId] = wait
                    try {
                        actionTask = task.takeIf { it.matches(Regex("[a-f0-9-]{36}")) }.orEmpty()
                        dispatched = true
                        LxSandboxWire.send(endpoint, LxSandboxWire.message(kind, id, requestId, remaining, receiver), body, limit)
                        wait.await()
                    } finally {
                        actionTask = ""
                        pending.remove(requestId)
                    }
                }
            }
        } catch (error: Exception) {
            if (kind == LxSandboxWire.START || dispatched) shutdown(error)
            throw error
        }
        if (!answer.optBoolean("completed")) throw IOException(answer.optString("error", "音源沙箱请求失败"))
        return answer
    }

    private fun receive(message: Message): Boolean {
        val requestId = message.arg1
        val pipe = LxSandboxWire.pipe(message)
        if (closed.get() || message.data.getString("session") != id) {
            pipe?.close()
            return true
        }
        when (message.what) {
            LxSandboxWire.RESULT -> {
                val wait = pending[requestId]
                if (pipe == null || wait == null) pipe?.close()
                else scope.launch {
                    try { wait.complete(LxSandboxWire.receive(pipe, LxSandboxWire.MAX_COMMAND)) }
                    catch (error: Exception) { wait.completeExceptionally(error) }
                }
            }
            LxSandboxWire.HTTP -> {
                if (pipe != null) {
                    val task = HttpTask(actionTask)
                    if (http.size >= 12 || http.putIfAbsent(requestId, task) != null) pipe.close()
                    else task.job = scope.launch {
                        try {
                            val input = LxSandboxWire.receive(pipe, LxSandboxWire.MAX_HTTP_REQUEST)
                            val answer = forward(input, task)
                            val endpoint = remote ?: return@launch
                            LxSandboxWire.send(endpoint,
                                LxSandboxWire.message(LxSandboxWire.HTTP_RESULT, id, requestId, reply = receiver),
                                answer, LxSandboxWire.MAX_HTTP_RESULT)
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (error: Exception) {
                            shutdown(error)
                        } finally {
                            http.remove(requestId, task)
                        }
                    }
                }
            }
            LxSandboxWire.CANCEL_HTTP -> {
                pipe?.close()
                http.remove(requestId)?.cancel()
            }
            else -> pipe?.close()
        }
        return true
    }

    private suspend fun forward(input: JSONObject, task: HttpTask): JSONObject {
        val url = input.getString("url")
        val options = input.getJSONObject("options")
        val host = LxHttp.hostOf(url)
        val startedAt = System.nanoTime()
        hooks.request(url, options)
        return try {
            val response = runInterruptible(Dispatchers.IO) { LxHttp.request(url, options, task::bind) }
            val parsed = JSONObject(response)
            task.note(parsed.optInt("statusCode"))
            hooks.http(host, parsed.optInt("statusCode"), response.length)
            JSONObject().put("response", parsed)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            val reason = LxRedaction.clean(error.message).replace(Regex("https?://\\S+"), "<url>").take(120)
            task.note(-1)
            hooks.http(host, -1, 0)
            hooks.note("lx-http-error", JSONObject().put("host", host.take(48)).put("type", error.javaClass.simpleName)
                .put("message", reason).put("elapsedMs", (System.nanoTime() - startedAt) / 1_000_000))
            JSONObject().put("error", reason.ifBlank { "LX HTTP request failed" })
        }
    }

    fun shutdown(error: Throwable = IOException("音源沙箱已关闭")) {
        if (!closed.compareAndSet(false, true)) return
        synchronized(bindingLock) {
            remote?.let { endpoint ->
                runCatching { endpoint.send(LxSandboxWire.message(LxSandboxWire.CLOSE, id, reply = receiver)) }
                runCatching { connection.detach(endpoint) }
            }
            remote = null
            if (bound) app.unbindService(connection)
            bound = false
        }
        connected.completeExceptionally(error)
        pending.values.forEach { it.completeExceptionally(error) }
        http.values.forEach(HttpTask::cancel)
        scope.cancel()
    }

    private class HttpTask(private val owner: String) {
        private val startNs = System.nanoTime()
        fun note(status: Int) {
            if(owner.isNotEmpty()) io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lx-action-http",
                JSONObject().put("task",owner).put("status",status).put("ms",(System.nanoTime()-startNs)/1_000_000L))
        }
        private val cancelled = AtomicBoolean()
        @Volatile private var call: Call? = null
        @Volatile var job: Job? = null
        fun bind(value: Call) {
            call = value
            if (cancelled.get()) value.cancel()
        }
        fun cancel() {
            cancelled.set(true)
            call?.cancel()
            job?.cancel()
        }
    }
}
