package io.github.huleixin.tingyu.workshop

import android.content.Context
import android.content.SharedPreferences
import android.system.Os
import android.system.OsConstants
import android.util.Base64
import io.github.huleixin.tingyu.RearNativeTrack
import io.github.huleixin.tingyu.ThemeWorkshopProjection
import io.github.huleixin.tingyu.RearFixedBuiltinMode
import io.github.huleixin.tingyu.RearHostUpdates
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.coroutines.cancel
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

internal object AndroidWorkshopBase64:WorkshopBase64{
    override fun encode(bytes:ByteArray)=Base64.encodeToString(bytes,Base64.NO_WRAP)
    override fun decode(value:String):ByteArray{
        demand(value.length<=24*1024*1024&&value.all{it in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/="},"base64")
        return try{Base64.decode(value,Base64.NO_WRAP).also{demand(encode(it)==value,"base64")}}catch(e:WorkshopException){throw e}catch(_:Exception){throw WorkshopException("base64")}
    }
}
internal class WorkshopDisk(context:Context, dirName:String = "stage-workshop-v1"):WorkshopPersistence {
    private val dir=File(context.applicationContext.noBackupFilesDir,dirName)
    private val file=File(dir,"ledger.json")
    private val pending=File(dir,"ledger.tmp")
    override fun read():ByteArray?=if(file.isFile)file.inputStream().use{it.bounded(16*1024*1024)}else null
    override fun replace(bytes:ByteArray) {
        demand(bytes.size<=16*1024*1024,"storage_limit")
        demand(dir.isDirectory||dir.mkdirs(),"storage")
        demand(dir.usableSpace>bytes.size+65536,"no_space")
        try {
            FileOutputStream(pending).use{f->f.write(bytes);f.fd.sync()}
            // Same filesystem, previous ledger remains intact until atomic rename.
            Os.rename(pending.absolutePath,file.absolutePath)
            // Rename succeeded; fsync best effort to persist metadata. Do not falsely roll back memory if durable rename succeeded.
            runCatching{val fd=Os.open(dir.absolutePath,OsConstants.O_RDONLY,0);try{Os.fsync(fd)}finally{Os.close(fd)}}
        }catch(_:Exception){throw WorkshopException("storage")}finally{pending.delete()}
    }
}
/** Explicit unified paid Pro entitlement only; standalone sound/Hi-Fi/rear/stage-test/promo grants never unlock Stage Workshop. */
internal fun workshopProEntitled(a:ProEntitlementRecord,now:Long=System.currentTimeMillis()):Boolean =
    a.hasUnifiedPro(now)

/** Production trust is dedicated to this independent resource catalogue and only enabled after explicit
 * enrollment. Isolated Android tests use dependency injection in androidTest, never this bootstrap. */
internal class WorkshopStore internal constructor(
    context:Context,policy:WorkshopPolicy?,transport:WorkshopTransport?,
    persistence:WorkshopPersistence=WorkshopDisk(context),entitled:()->Boolean={workshopProEntitled(ProAuthManager.entitlementState.value)},
    private val subscribeEntitlement:Boolean=true,
    legacyParameters:((String)->Map<String,JSONObject>)?=null
) {
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.IO.limitedParallelism(3))
    private val app=context.applicationContext
    private val rearPrefs=context.applicationContext.getSharedPreferences("rear_lyrics",Context.MODE_PRIVATE)
    private fun rearMode()=rearPrefs.getString("backend","shizuku") ?: "unknown"
    private fun appOwnedRear()=rearMode()=="shizuku"
    private fun themeRear()=rearMode()=="theme"&&ThemeWorkshopProjection.supported(app)
    private fun lspRear()=rearMode()=="lsp"&&RearFixedBuiltinMode.eligible(app)
    private fun rearAllowed()=appOwnedRear()||themeRear()||lspRear()
    private fun entryAllowed(target:String,id:String)=target!="rear"||appOwnedRear()||(themeRear()&&ThemeWorkshopProjection.supportedId(app,id)||lspRear())&&id in FixedBuiltinReviewed.pins
    private fun entryVersionAllowed(target:String,id:String,version:Int,hash:String):Boolean{
        if(target=="rear"&&rearMode()=="theme")return ThemeWorkshopProjection.supportedVersion(app,id,version)
        if(target!="rear"||rearMode()!="lsp")return true
        val pin=FixedBuiltinReviewed.pinFor(id,version)?:return false
        return pin.version==version&&pin.sha==hash
    }
    private fun withRearCapability(snapshot:JSONObject):JSONObject{
        val targets=snapshot.optJSONArray("supportedTargets")
        val supported=targets!=null&&(0 until targets.length()).any{targets.optString(it)=="rear"}
        return snapshot.put("rearCapability",workshopRearCapability(rearMode(),supported,themeRear(),RearFixedBuiltinMode.reason(app)))
    }
    private val supported=setOf("front","rear")
    private val mutable=MutableStateFlow(withRearCapability(JSONObject().put("configured",policy!=null&&transport!=null)
        .put("catalogFresh",false).put("catalogExpiresAt",JSONObject.NULL).put("supportedTargets",org.json.JSONArray(supported.filter{it!="rear"||rearAllowed()})).put("entitled",entitled()).put("parameters",JSONObject()).put("catalogEntries",org.json.JSONArray()).put("installed",org.json.JSONArray())
        .put("songSelections",JSONObject()).put("selections",JSONObject().put("front",JSONObject.NULL).put("rear",JSONObject.NULL)).put("jobs",org.json.JSONArray())
        .put("generation",0).put("localBytes",0).put("errorCode",JSONObject.NULL)))
    val state:StateFlow<JSONObject> = mutable.asStateFlow()
    private val repository=WorkshopRepository(policy,transport,persistence,AndroidWorkshopBase64,entitled,supportedTargets=supported,currentIdentity={RearNativeTrack.snapshot().let { t -> if(t.optString("engine")=="media3"&&t.optString("songKey").isNotBlank()&&t.optString("epoch").isNotBlank()) WorkshopTrackIdentity(t.getString("songKey"),t.optString("outputSessionId"),t.getString("epoch")) else null }},notify={val previous=mutable.value.optLong("generation",-1);mutable.value=withRearCapability(it);if(previous!=it.optLong("generation",-1)){if(themeRear())ThemeWorkshopProjection.registryChanged(app);RearFixedBuiltinMode.registryChanged(app)}},targetAllowed={it!="rear"||rearAllowed()},entryTargetAllowed=::entryAllowed,entryVersionAllowed=::entryVersionAllowed,parameterAllowed={it!="rear"||rearMode()!="lsp"},entitlementPending={subscribeEntitlement&&ProAuthManager.entitlementState.value.unifiedProPending()},legacyParameters=legacyParameters)
    private val rearCapabilityListener=SharedPreferences.OnSharedPreferenceChangeListener{_,key->
        if(key=="backend"||key=="auto_enabled"){ThemeWorkshopProjection.modeChanged(app);RearFixedBuiltinMode.modeChanged(app);scope.launch{repository.capabilityChanged()}}
    }
    private val lastLspAvailable=java.util.concurrent.atomic.AtomicBoolean(lspRear())
    private val hostListener=RearHostUpdates.Listener {
        val now=lspRear();if(lastLspAvailable.getAndSet(now)!=now)scope.launch{repository.capabilityChanged()}
        if(rearMode()=="lsp")RearFixedBuiltinMode.hostChanged(app)
    }
    private val initialized=CompletableDeferred<Unit>()
    internal fun rearRegistryReady():Boolean=initialized.isCompleted&&(!subscribeEntitlement||!ProAuthManager.entitlementState.value.unifiedProPending())
    private var expiry:Job?=null
    private data class WorkshopGate(val accountId:String,val deviceToken:String,val entitled:Boolean,val pending:Boolean)
    private val entitlementGateLock=Any()
    private var lastGate:WorkshopGate?=null
    private fun reconcileEntitlementGate() = synchronized(entitlementGateLock){
        val account=ProAuthManager.entitlementState.value
        val now=System.currentTimeMillis()
        val gate=WorkshopGate(account.accountId,account.deviceToken,workshopProEntitled(account,now),account.unifiedProPending(now))
        if(gate!=lastGate){
            lastGate=gate
            repository.entitlementChanged()
        }
    }
    init{
        rearPrefs.registerOnSharedPreferenceChangeListener(rearCapabilityListener)
        RearHostUpdates.observe(hostListener)
        scope.launch{
            // Hydrate Keystore-backed offline Pro snapshot before reading saved selections so cold background start stays accurate.
            if(subscribeEntitlement&&ProAuthManager.entitlementState.value.accountId.isBlank()) runCatching{ProAuthManager(app).getEntitlementSnapshot()}
            repository.initialize()
            initialized.complete(Unit)
            // The first publication may precede native host/selection readiness; notify after the
            // initialization fence so an already connected rear can resolve without opening the UI.
            if(themeRear())ThemeWorkshopProjection.registryChanged(app)
            RearFixedBuiltinMode.registryChanged(app)
            if (subscribeEntitlement && policy != null && transport != null &&
                ProAuthManager.entitlementState.value.deviceToken.isNotBlank())
                runCatching { ProAuthManager(app).refreshStatus(force = false) }
        }
        if(subscribeEntitlement&&policy!=null&&transport!=null)scope.launch{
            initialized.await()
            ProAuthManager.entitlementState.collect{a->
                expiry?.cancel()
                reconcileEntitlementGate()
                // Changes to quota, verification time and other rights may renew a deadline,
                // but must not invalidate the selected renderer's generation unless access changed.
                val now=System.currentTimeMillis()
                val grant=a.unifiedProGrant
                if(grant!=null&&grant.fresh(now)){
                    val deadlines=listOfNotNull(grant.expiresAtMs,grant.verifiedAtMs+io.github.huleixin.tingyu.pro.UnifiedProGrant.MAX_OFFLINE_MS)
                        .distinct().sorted().filter{it>now}
                    expiry=scope.launch{
                        for(end in deadlines){
                            delay((end-System.currentTimeMillis()).coerceAtLeast(1))
                            reconcileEntitlementGate()
                        }
                    }
                }
            }
        }
    }
    suspend fun snapshot():JSONObject=withContext(Dispatchers.IO){withRearCapability(repository.snapshot())}
    fun refresh(force: Boolean = false){
        if (subscribeEntitlement && ProAuthManager.entitlementState.value.deviceToken.isNotBlank())
            scope.launch { runCatching { ProAuthManager(app).refreshStatus(force = force) } }
        scope.launch { repository.refresh() }
    }
    fun install(id:String){scope.launch{repository.install(id)}}
    fun cancel(id:String){repository.cancel(id)}
    fun remove(id:String){scope.launch{runCatching{repository.remove(id)}}}
    suspend fun select(target:String,id:String?):Boolean=withContext(Dispatchers.IO){runCatching{repository.select(target,id)}.getOrDefault(false).also{if(it&&target=="rear"&&rearMode()=="lsp")RearFixedBuiltinMode.manualSelectionChanged(app)}}
    suspend fun clear(target:String)=select(target,null)
    suspend fun clearFailedStage(target:String,id:String,version:Int,generation:Long,scope:String,identity:WorkshopTrackIdentity?):Boolean=withContext(Dispatchers.IO){runCatching{repository.clearFailedStage(target,id,version,generation,scope,identity)}.getOrDefault(false)}
    suspend fun selectForSong(target:String,id:String?,identity:WorkshopTrackIdentity,expectedGeneration:Long,directorScene:Long?=null):Boolean=withContext(Dispatchers.IO){runCatching{repository.selectForSong(target,id,identity,expectedGeneration,directorScene)}.getOrDefault(false)}
    internal suspend fun clearFailedDirector(target:String,id:String,identity:WorkshopTrackIdentity,generation:Long,sceneId:Long):Boolean=withContext(Dispatchers.IO){runCatching{repository.clearFailedDirector(target,id,identity,generation,sceneId)}.getOrDefault(false)}
    suspend fun parameter(target:String,id:String,key:String,value:Any):Boolean=withContext(Dispatchers.IO){runCatching{repository.parameter(target,id,key,value)}.getOrDefault(false)}
    suspend fun advance(target:String):Boolean=withContext(Dispatchers.IO){runCatching{repository.advance(target)}.getOrDefault(false)}
    suspend fun activeStage(target:String):JSONObject?=withContext(Dispatchers.IO){if(target=="rear"&&rearMode()=="lsp")repository.activeFixedDefaultRear() else repository.activeStage(target)}
    /** Immutable verified cache only; no I/O or repository lock in the song director. */
    internal fun cachedDirectorStage(target:String):JSONObject?=repository.cachedStage(target)
    internal fun fixedGeneration()=repository.fixedBuiltinGeneration()
    internal fun fixedCandidates()=repository.fixedBuiltinCandidates()
    internal fun fixedCandidate(id:String,version:Int,sha:String,generation:Long)=repository.fixedBuiltinCandidate(id,version,sha,generation)
    internal fun lspFixedSelected()=if(lspRear())repository.fixedSelectedRear()else null
    internal fun lspFixedDescriptor()=if(lspRear())repository.cachedStage("rear")else null
    fun close(){rearPrefs.unregisterOnSharedPreferenceChangeListener(rearCapabilityListener);RearHostUpdates.unobserve(hostListener);scope.cancel()}
    suspend fun activeFont(target:String,id:String,versionCode:Int,sha256:String):JSONObject?=withContext(Dispatchers.IO){
        if(target=="rear"&&rearMode()=="lsp"&&repository.fixedSelectedRear()==null)null else repository.cachedFont(target,id,versionCode,sha256)?.let{JSONObject().put("ok",true).put("mime","font/woff2").put("size",it.size).put("sha256",sha256).put("base64",AndroidWorkshopBase64.encode(it))}
    }
    companion object{
        @Volatile private var instance:WorkshopStore?=null
        @Volatile private var instanceChannel:String?=null
        fun get(context:Context):WorkshopStore {
            val channel=WorkshopOnlineBootstrap.activeChannel(context)
            val existing=instance
            if(existing!=null&&instanceChannel==channel)return existing
            return synchronized(this){
                val again=instance
                if(again!=null&&instanceChannel==channel)again
                else {
                    again?.close()
                    WorkshopOnlineBootstrap.create(context.applicationContext).also{instance=it;instanceChannel=channel}
                }
            }
        }
        private val rearStartupScope=CoroutineScope(SupervisorJob()+Dispatchers.IO)
        private val rearStartupPending=java.util.concurrent.atomic.AtomicBoolean(false)
        /** Native demand is sufficient to start verification; the foreground Activity is not required. */
        @JvmStatic fun prepareRear(context:Context){
            val app=context.applicationContext
            if(instance!=null||!app.getSharedPreferences("rear_lyrics",Context.MODE_PRIVATE).getBoolean("auto_enabled",false))return
            if(!rearStartupPending.compareAndSet(false,true))return
            rearStartupScope.launch{try{get(app)}finally{rearStartupPending.set(false)}}
        }
        /** App-owned RearLyricsWebClient only. Not a public/shared provider or transferable capability.
         * Access is dynamically restricted to Shizuku mode and current verified selection. Async init
         * fails closed (null) until registry has published a validated cache; no per-request disk work. */
        @JvmStatic fun appRearDescriptor(context:Context):JSONObject?=get(context).let{if(it.appOwnedRear())it.repository.cachedStage("rear")else null}
        @JvmStatic fun appRearFont(context:Context,id:String,versionCode:Int,sha256:String):ByteArray?=get(context).let{
            if(it.appOwnedRear())it.repository.cachedFont("rear",id,versionCode,sha256)else null
        }
        @JvmStatic fun themeCapabilityChanged(context:Context){get(context).let{it.scope.launch{it.repository.capabilityChanged()}}}
        @JvmStatic fun themeRearDescriptor(context:Context):JSONObject?=get(context).let{if(it.themeRear())it.repository.cachedStage("rear") else null}
        @JvmStatic fun themeRearFontPacket(context:Context,id:String,versionCode:Int,sha256:String,chunk:Int):JSONObject?=get(context).let{if(it.themeRear())it.repository.cachedFontPacket("rear",id,versionCode,sha256,chunk)else null}
        @JvmStatic fun appEditorFont(context:Context,target:String,id:String,versionCode:Int,sha256:String):ByteArray?=
            if(target !in setOf("front","rear"))null else get(context).let{if(target=="rear"&&it.rearMode()=="lsp"&&it.repository.fixedSelectedRear()==null)null else it.repository.cachedFont(target,id,versionCode,sha256)}
    }
}
