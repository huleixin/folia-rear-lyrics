package io.github.huleixin.tingyu

import android.content.Context
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.stagepro.StageProRuntime
import io.github.huleixin.tingyu.workshop.WorkshopStore
import io.github.huleixin.tingyu.workshop.FixedBuiltinReviewed
import io.github.huleixin.tingyu.workshop.WorkshopTrackIdentity
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject

/** App-owned rear ordinary selection. Uses existing native random ledger + verified Workshop store
 * only. The LSP fixed renderer uses an asynchronous native decision; never forwards the descriptor to shared host. */
internal object WorkshopRearAutomation {
    // Null descriptor is not always a completed ordinary choice. A cold renderer must not
    // treat an unresolved local registry/authorization/host handshake as an ordinary fallback.
    data class Receipt(val descriptor:JSONObject?,val builtin:String?,val pending:Boolean=false)
    private data class Settled(val identity:WorkshopTrackIdentity,val extension:String?,val builtin:String?,val manual:Boolean=false)
    private data class Pending(val identity:WorkshopTrackIdentity,val backend:String,val extension:String,val fallback:String,var job:Job?=null)
    private val gate=Any()
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.IO)
    private var last:Settled?=null
    private var pending:Pending?=null
    private fun cancelPending(){pending?.job?.cancel();pending=null}
    private var lastMode=""
    private var directorOwnership:Pair<WorkshopTrackIdentity,Boolean>?=null
    private val idPattern=Regex("ext:[a-z][a-z0-9]*(?:[.][a-z][a-z0-9-]*){1,5}")
    private fun identity(track:JSONObject):WorkshopTrackIdentity? =
        if(track.optString("engine")=="media3"&&listOf("songKey","outputSessionId","epoch").all{track.optString(it).isNotBlank()})
            WorkshopTrackIdentity(track.getString("songKey"),track.getString("outputSessionId"),track.getString("epoch")) else null
    internal fun candidates(policy:JSONObject,snapshot:JSONObject):List<String>{
        if(!policy.optBoolean("enabled")||!snapshot.optBoolean("configured"))return emptyList()
        val all=policy.optBoolean("workshopDefaultAll")
        val requested=policy.optJSONArray("workshopExtensionIds")?.let{a->(0 until minOf(64,a.length())).map{a.optString(it)}.filter{idPattern.matches(it)&&it.length<=96}.toSet()}.orEmpty()
        if(!all&&requested.isEmpty())return emptyList()
        val targets=snapshot.optJSONArray("supportedTargets")?:return emptyList()
        if((0 until targets.length()).none{targets.optString(it)=="rear"})return emptyList()
        val arr=snapshot.optJSONArray("installed")?:return emptyList()
        return (0 until arr.length()).mapNotNull{arr.optJSONObject(it)?.takeIf{row->if(row.has("availability"))row.optJSONObject("availability")?.optJSONObject("rear")?.optBoolean("canUse")==true else row.optBoolean("available")}?.optJSONObject("manifest")}
            .filter{m->m.optJSONArray("targets")?.let{t->(0 until t.length()).any{t.optString(it)=="rear"}}==true}
            .map{it.optString("id")}.filter{idPattern.matches(it)&&it.length<=96&&(all||it in requested)}.distinct().take(64)
    }
    /** Unknown (null) is deliberately distinct from a known disabled director. No I/O here. */
    internal fun directorOwnsRear(stageEntitled:Boolean, snapshot:JSONObject):Boolean? {
        if(!stageEntitled)return false
        if(snapshot.optJSONObject("screens")?.optJSONObject("rear")==null)return null
        return FixedBuiltinReviewed.explicitDirectorEnabled(snapshot)
    }
    /** A registry or director still hydrating must not consume a random decision for this track. */
    internal fun canSettleRearChoice(registryReady:Boolean, directorOwns:Boolean?):Boolean =
        registryReady&&directorOwns==false
    private fun cached(context:Context,backend:String)=when(backend){"theme"->WorkshopStore.themeRearDescriptor(context);"lsp"->WorkshopStore.get(context).lspFixedDescriptor();else->WorkshopStore.appRearDescriptor(context)}
    private fun selectedDescriptor(context:Context,decision:Settled,backend:String):JSONObject? {
        val descriptor=cached(context,backend)?:return null
        if(decision.manual)return descriptor.takeIf{it.optString("scope","manual")=="manual"}
        if(decision.extension==null||descriptor.optJSONObject("manifest")?.optString("id")!=decision.extension||descriptor.optString("scope")!="song")return null
        val song=descriptor.optJSONObject("songIdentity")?:return null
        return descriptor.takeIf{song.optString("songKey")==decision.identity.songKey&&song.optString("epoch")==decision.identity.epoch&&song.optString("sessionId")==decision.identity.sessionId}
    }
    private fun settledReceipt(context:Context,d:Settled,backend:String):Receipt{
        val descriptor=selectedDescriptor(context,d,backend)
        // A package may be revoked/uninstalled while the same song plays. Never reuse
        // an old descriptor; retain a valid builtin choice without drawing again.
        return Receipt(descriptor,if(descriptor==null)d.builtin else null)
    }
    internal fun selectionModes(policy:JSONObject,builtins:List<String>,extensions:List<String>):List<String> =
        (if(policy.optBoolean("workshopOnly")&&extensions.isNotEmpty())extensions else builtins+extensions).distinct().take(64)
    internal fun selectionSeed(policy:JSONObject,backend:String)=policy.optString("seed","rear")+(if(backend=="shizuku")"" else ":$backend")+":workshop-rear"
    internal fun builtinFallback(builtins:List<String>,current:String):String? =
        current.takeIf{it in builtins}?:builtins.firstOrNull()
    /** One immutable song/backend choice, with at most one version-checked retry if
     * another screen committed its own selection after the snapshot was captured. */
    private fun beginSelection(app:Context,store:WorkshopStore,decision:Pending,policy:JSONObject,generation:Long){
        pending=decision
        decision.job=scope.launch{
            fun stillCurrent()=identity(RearNativeTrack.snapshot())==decision.identity&&
                app.getSharedPreferences("rear_lyrics",Context.MODE_PRIVATE).getString("backend","shizuku")==decision.backend
            val accepted=try{withTimeoutOrNull(800L){
                if(!stillCurrent())return@withTimeoutOrNull false
                if(store.selectForSong("rear",decision.extension,decision.identity,generation))return@withTimeoutOrNull true
                val refreshed=store.state.value
                val revision=refreshed.optLong("generation",-1L)
                if(!stillCurrent()||revision<0||revision==generation||decision.extension !in candidates(policy,refreshed))return@withTimeoutOrNull false
                store.selectForSong("rear",decision.extension,decision.identity,revision)
            }==true}catch(_:Exception){false}
            val changed=synchronized(gate){
                if(pending!==decision)return@synchronized false
                pending=null
                if(!stillCurrent())return@synchronized false
                last=Settled(decision.identity,decision.extension.takeIf{accepted},decision.fallback)
                true
            }
            if(changed)RearHostUpdates.changed()
        }
    }
    @JvmStatic fun resolve(context:Context,input:JSONObject?):Receipt=resolveInternal(context,input,"shizuku")
    @JvmStatic fun resolveTheme(context:Context,input:JSONObject?):Receipt=resolveInternal(context,input,"theme")
    @JvmStatic fun resolveLsp(context:Context,input:JSONObject?):Receipt=resolveInternal(context,input,"lsp")
    private fun resolveInternal(context:Context,input:JSONObject?,backend:String):Receipt {
        val theme=backend=="theme"
        val app=context.applicationContext
        val mode=app.getSharedPreferences("rear_lyrics",Context.MODE_PRIVATE).getString("backend","shizuku")
        if(mode!=backend||theme&&!ThemeWorkshopProjection.supported(app)||backend=="lsp"&&!RearFixedBuiltinMode.eligible(app))return Receipt(null,null)
        val policy=input?.optJSONObject("policy")
        val track=RearNativeTrack.snapshot()
        val id=identity(track)
        val store=WorkshopStore.get(app)
        if(id==null){
            val d=if(policy==null||!policy.optBoolean("enabled"))
                cached(app,backend)?.takeIf{it.optString("scope","manual")=="manual"} else null
            return Receipt(d,null,d==null&&store.rearRestorePending())
        }
        return synchronized(gate){
            if(lastMode!=mode){cancelPending();lastMode=mode;last=null;directorOwnership=null}
            if(pending?.identity!=id)cancelPending()
            val manual=store.state.value.optJSONObject("manualOverrides")?.optJSONObject("rear")
            if(manual!=null&&manual.optString("songKey")==id.songKey&&manual.optString("sessionId")==id.sessionId&&manual.optString("epoch")==id.epoch){
                cancelPending();last=Settled(id,null,null,true)
                val d=selectedDescriptor(app,last!!,backend)
                return@synchronized Receipt(d,null,d==null&&store.rearRestorePending())
            }
            val manualFallback= { cached(app,backend)?.takeIf{it.optString("scope","manual")=="manual"} }
            val fixedOrInitial=policy==null||!policy.optBoolean("enabled")||policy.optString("initialSongKey")==id.songKey
            // Signed persistence/entitlements hydrate asynchronously in the rear-only process. Do
            // not permanently settle the current track or consume a shuffle while still loading.
            if(!store.rearRegistryReady()){
                val d=if(fixedOrInitial)manualFallback()else null
                // For an ordinary fixed route with no saved manual intent, there is no reason
                // to hold playback for an unrelated entitlement status request after inspection.
                return@synchronized Receipt(d,null,d==null&&(store.rearRestorePending()||
                    (!fixedOrInitial&&policy?.optBoolean("enabled")==true)))
            }
            val paid=StageProRuntime.rearSelection(id.songKey,id.epoch,id.sessionId)
            if(paid?.optString("mode") in setOf("smart","random")&&(backend!="lsp"||FixedBuiltinReviewed.explicitDirectorEnabled(StageProRuntime.snapshot(app)))){
                cancelPending()
                val extension=paid?.optString("workshopStageId")?.takeIf(idPattern::matches)
                return@synchronized Receipt(selectedDescriptor(app,Settled(id,extension,null),backend),null)
            }
            if(directorOwnership?.first!=id){
                val entitled=ProAuthManager.stageProEntitled()
                val owns=directorOwnsRear(entitled,if(entitled)StageProRuntime.snapshot(app)else JSONObject())
                // snapshot() bootstraps asynchronously. An empty screens map is not proof that
                // director owns this track. Retry next native renderer read without any new shuffle.
                if(owns==null){
                    val d=if(fixedOrInitial)manualFallback()else null
                    return@synchronized Receipt(d,null,d==null&&(store.rearStoredIntentOrUnknown()||
                        policy?.optBoolean("enabled")==true))
                }
                directorOwnership=id to owns
            }
            if(directorOwnership?.second==true){cancelPending();return@synchronized Receipt(null,null,paid==null)}
            if(policy==null||!policy.optBoolean("enabled")){cancelPending();return@synchronized Receipt(manualFallback(),null)}
            val settled=last
            if(settled?.identity==id) {
                // A real manual workshop selection is authoritative for this track.
                val manual=cached(app,backend)?.takeIf{it.optString("scope","manual")=="manual"}
                if(manual!=null&&policy.optString("initialSongKey")==id.songKey)return@synchronized Receipt(manual,null)
                return@synchronized settledReceipt(app,settled,backend)
            }
            // Activation of a mode/pool only changes future songs. Existing custom/default provenance is not guessed.
            if(id.songKey==policy.optString("initialSongKey")){
                cancelPending();val selected=Settled(id,null,null,true);last=selected
                return@synchronized Receipt(selectedDescriptor(app,selected,backend),null)
            }
            if(pending?.identity==id)return@synchronized Receipt(null,null,true)
            if(!canSettleRearChoice(store.rearRegistryReady(),directorOwnership?.takeIf{it.first==id}?.second))
                return@synchronized Receipt(null,null,true)
            val snapshot=store.state.value
            val allowedBuiltins=RearStageProProjection.allowedStyles(theme,ThemeRearRuntime.tuneSupported(),ThemeRearRuntime.miroSupported())
            val extensionIds=candidates(policy,snapshot).take((64-allowedBuiltins.size).coerceAtLeast(0))
            // Follow-front legacy custom policies keep the original shared builtin receipt.
            // Independent rear policies always own a backend-specific shuffle, including
            // periods with no eligible extensions (uninstall, entitlement or capability).
            if(extensionIds.isEmpty()&&!policy.optString("seed").endsWith(":rear")&&!policy.has("workshopExtensionIds")){
                last=Settled(id,null,null);return@synchronized Receipt(null,null)
            }
            val original=policy.optJSONArray("modes")?:JSONArray()
            val builtins=(0 until original.length()).map{original.optString(it)}.filter{it in allowedBuiltins}.distinct()
                .ifEmpty{listOf("classic").filter{it in allowedBuiltins}}
            if(builtins.isEmpty()){
                last=Settled(id,null,null);return@synchronized Receipt(null,null)
            }
            val scoped=JSONObject(policy.toString()).put("modes",JSONArray(selectionModes(policy,builtins,extensionIds)))
                .put("seed",selectionSeed(policy,backend))
            val picked=RearRandomVisualizer.select(scoped,id.songKey,input.optString("current","classic"))
            if(picked in builtins){
                last=Settled(id,null,picked);return@synchronized Receipt(null,picked)
            }
            val fallback=builtinFallback(builtins,input.optString("current","classic"))?:return@synchronized Receipt(null,null)
            if(picked !in extensionIds){last=Settled(id,null,fallback);return@synchronized Receipt(null,fallback)}
            // Renderer reads never block on registry writes. Keep the verified pending
            // receipt until activation or its bounded timeout; no stale song may render.
            beginSelection(app,store,Pending(id,backend,picked,fallback),policy,snapshot.optLong("generation",-1L))
            Receipt(null,null,true)
        }
    }
}

