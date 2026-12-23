package io.github.huleixin.tingyu.lx

import android.content.Context
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import io.github.huleixin.tingyu.playback.PlaybackDiagnostics
import io.github.huleixin.tingyu.resolver.SourceResolution

/** Backup VMs exist only during an attempt, so eight imported scripts do not remain in memory. */
object LxScriptChain {
    interface Access {
        fun qualities(provider: String): List<String>?
        fun wireQuality(provider: String, canonical: String): String = canonical
        fun resolve(source: String, quality: String, info: JSONObject, timeout: Long): LxOutcome
    }
    fun interface Work { fun run(access: Access): SourceResolution }
    @Volatile private var scripts: List<JSONObject> = emptyList()
    @Volatile private var revision = 0L
    private var file: File? = null
    private var appContext: Context? = null
    private val digestPattern = Regex("[0-9a-f]{64}")

    private fun bodyFile(ref: String): File? = file?.parentFile?.resolve("backup-bodies")?.resolve("$ref.js")
        ?.takeIf { digestPattern.matches(ref) }

    fun stage(context: Context, ref: String, code: String) = synchronized(this) {
        attach(context)
        val target = bodyFile(ref) ?: error("Invalid LX script reference")
        val bytes = code.toByteArray(Charsets.UTF_8)
        require(bytes.size in 1..LxSandboxWire.MAX_SCRIPT) { "音源脚本必须在 5 MiB 以内" }
        val digest = java.security.MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        require(ref == digest) { "LX script reference does not match" }
        if (!target.exists()) {
            target.parentFile?.mkdirs()
            val atomic = android.util.AtomicFile(target)
            val stream = atomic.startWrite()
            try { stream.write(bytes); atomic.finishWrite(stream) }
            catch (failure: Exception) { atomic.failWrite(stream); throw failure }
        }
    }
    fun attach(context: Context) { synchronized(this) {
        if(file!=null)return
        appContext = context.applicationContext
        file=File(context.filesDir,"lx-source/fallbacks.json")
        try { install(JSONArray(file!!.readText()), false) } catch (_: Exception) { }
    } }
    @JvmOverloads fun install(input: JSONArray?, persist: Boolean = true) { synchronized(this) {
        val next = (0 until minOf(input?.length()?:0,15)).mapNotNull { input?.optJSONObject(it) }
            .filter { it.optString("id").length in 1..160 && (bodyFile(it.optString("codeRef"))?.isFile == true ||
                it.optString("code").toByteArray().size in 1..LxSandboxWire.MAX_SCRIPT) }
        if(next.toString()==scripts.toString())return
        scripts=next; revision++
        if(persist)try {
            file?.parentFile?.mkdirs()
            val tmp=File(file!!.path+".tmp")
            tmp.writeText(JSONArray(next).toString())
            if(tmp.renameTo(file!!)) {
                val keep = next.map { it.optString("codeRef") }.toSet()
                file?.parentFile?.resolve("backup-bodies")?.listFiles()?.forEach { body ->
                    if (digestPattern.matches(body.nameWithoutExtension) && body.nameWithoutExtension !in keep) body.delete()
                }
            } else tmp.delete()
        }catch (_: Exception) { }
    } }
    fun ids(): List<String> = listOf("") + scripts.map {it.optString("id")}
    fun run(id: String, deadlineNs: Long, work: Work) = run(id,deadlineNs,"",false,work)
    fun run(id: String, deadlineNs: Long, task: String, relay: Boolean, work: Work): SourceResolution {
        val own=revision
        // Initializing the next VM consumes the same budget as catalog search and musicUrl.
        fun remaining() = minOf(20_000L, (deadlineNs - System.nanoTime()) / 1_000_000L)
        val initDeadline = System.nanoTime() + if (relay) 7_000_000_000L else 15_000_000_000L
        fun initRemaining() = minOf(remaining(), (initDeadline - System.nanoTime()) / 1_000_000L)
        if (Thread.currentThread().isInterrupted || remaining() <= 0) return SourceResolution.failure("source deadline reached")
        if(id.isEmpty()) {
            var prepared = false
            val result=work.run(object: Access {
                override fun qualities(provider: String): List<String>? {
                    val time = if (prepared) remaining() else initRemaining()
                    return if (time > 0) LxRuntimeHost.prepare(provider,time)?.also { prepared = true } else null
                }
                override fun wireQuality(provider: String, canonical: String): String =
                    LxRuntimeHost.wireQualityFor(provider, canonical)
                override fun resolve(source: String,quality: String,info: JSONObject,timeout: Long): LxOutcome {
                    val time=minOf(timeout,remaining())
                    return if(time>0)LxRuntimeHost.resolve(source,quality,info,time,task) else LxOutcome(false,null,"source deadline reached")
                }
            })
            return if(own==revision&&System.nanoTime()<deadlineNs)result else SourceResolution.failure("script changed or source deadline reached")
        }
        val script=scripts.find {it.optString("id")==id}?:return SourceResolution.failure("script changed")
        val context = appContext ?: return SourceResolution.failure("音源沙箱无法启动")
        val engine=LxSandboxClient(context, object:LxHooks {
            override fun note(event: String,fields: JSONObject){PlaybackDiagnostics.note(event,fields)}
            override fun http(host: String,status: Int,bytes: Int){}
            override fun request(url: String,options: JSONObject){}
        })
        return try {
            val body = bodyFile(script.optString("codeRef"))
            val code = if (body != null && body.length() in 1..LxSandboxWire.MAX_SCRIPT.toLong()) body.readText() else script.optString("code")
            val info = JSONObject().apply {
                listOf("name", "version", "description", "author", "homepage").forEach { put(it, script.optString(it).take(160)) }
            }
            runBlocking {engine.start(code,info,initRemaining().coerceAtLeast(1L))}
            val result=work.run(object:Access {
                override fun qualities(provider: String)=engine.capabilities[LxPlatform.sourceFor(provider)]
                override fun wireQuality(provider: String, canonical: String): String {
                    val source = LxPlatform.sourceFor(provider) ?: return canonical
                    return LxPlatform.wireTypeFor(canonical, engine.wireQualities[source])
                }
                override fun resolve(source: String,quality: String,info: JSONObject,timeout: Long): LxOutcome {
                    val payload=JSONObject().put("source",source).put("action","musicUrl").put("info",JSONObject().put("type",quality).put("musicInfo",info))
                    val time=minOf(timeout,remaining())
                    return if(time>0)runBlocking {engine.request(payload,time,task)} else LxOutcome(false,null,"source deadline reached")
                }
            })
            if(own==revision&&System.nanoTime()<deadlineNs)result else SourceResolution.failure("script changed or source deadline reached")
        } catch (error: Exception) {
            if(error is InterruptedException)Thread.currentThread().interrupt()
            PlaybackDiagnostics.note("lx-native-startup-failed",JSONObject().put("script",id)
                .put("category",LxFailureInfo.category(error.message)).put("detail",LxFailureInfo.safeDetail(error.javaClass.simpleName+": "+error.message)))
            SourceResolution.failure(LxFailureInfo.userMessage(error.message))
        }
        finally {engine.shutdown()}
    }
}
