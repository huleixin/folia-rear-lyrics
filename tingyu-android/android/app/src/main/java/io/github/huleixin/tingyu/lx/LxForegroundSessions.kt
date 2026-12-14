package io.github.huleixin.tingyu.lx

import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject

// Commands for the existing WebView controls. Foreground and background use the same native sandbox.
class LxForegroundSessions(private val context: android.content.Context) {
    private data class Session(val client: LxSandboxClient, val owned: Boolean) {
        fun close() { if (owned) client.shutdown() }
    }

    private val scope = CoroutineScope(Dispatchers.Main.immediate + SupervisorJob())
    private val sessions = mutableMapOf<String, Session>()

    fun command(call: PluginCall) {
        scope.launch {
            val id = call.getString("sessionId", "").orEmpty()
            val timeout = (call.getInt("timeoutMs", 60_000) ?: 60_000).toLong().coerceIn(1, 65_000)
            val data = call.data
            try {
                require(id.length in 1..80) { "Invalid LX session" }
                when (call.getString("action")) {
                    "open" -> {
                        require(sessions.size < 8 && id !in sessions) { "LX sandbox session limit" }
                        val code = data.optString("code")
                        require(code.toByteArray(Charsets.UTF_8).size in 1..LxSandboxWire.MAX_SCRIPT) { "音源脚本必须在 5 MiB 以内" }
                        val info = JSONObject().apply {
                            listOf("name", "version", "description", "author", "homepage").forEach { put(it, data.optString(it).take(160)) }
                        }
                        val borrowed = LxRuntimeHost.borrow(data.optString("scriptId"), code)
                        val session = Session(borrowed ?: LxSandboxClient(context), borrowed == null)
                        sessions[id] = session
                        try {
                            if (session.owned) session.client.start(code, info, timeout)
                            check(sessions[id] === session) { "音源已切换或停用" }
                            call.resolve(JSObject().put("capabilities", session.client.capabilityDetails)
                                .put("updateAlert", session.client.updateAlert))
                        } catch (error: Exception) {
                            if (sessions[id] === session) sessions.remove(id)
                            session.close()
                            throw error
                        }
                    }
                    "run" -> {
                        val session = sessions[id]
                        if (session == null) {
                            call.reject("音源运行环境已释放，请重新初始化", "LX_SESSION_CLOSED")
                            return@launch
                        }
                        val result = try {
                            session.client.request(data.getJSONObject("payload"), timeout, data.optString("task"))
                        } catch (error: Exception) {
                            if (session.client.isClosed) {
                                if (sessions[id] === session) sessions.remove(id)
                                call.reject("音源沙箱已关闭", "LX_SESSION_CLOSED")
                                return@launch
                            }
                            throw error
                        }
                        check(sessions[id] === session) { "音源已切换或停用" }
                        if (!result.ok) throw IllegalStateException(result.reason)
                        val value = if (result.json) JSONObject(result.value.orEmpty()) else result.value
                        call.resolve(JSObject().put("value", value))
                    }
                    "close" -> {
                        sessions.remove(id)?.close()
                        call.resolve()
                    }
                    else -> call.reject("Invalid LX action")
                }
            } catch (cancelled: CancellationException) {
                call.reject("音源沙箱调用超时或取消")
            } catch (error: Exception) {
                call.reject(LxRedaction.clean(error.message).take(160).ifBlank { "音源沙箱运行失败" })
            }
        }
    }

    fun destroy() {
        scope.launch {
            sessions.values.forEach(Session::close)
            sessions.clear()
            scope.cancel()
        }
    }
}
