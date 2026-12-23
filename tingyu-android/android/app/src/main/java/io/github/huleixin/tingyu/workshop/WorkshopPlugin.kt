package io.github.huleixin.tingyu.workshop

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Host-owned native registry API only. No script import, generic filesystem or network endpoint. */
@CapacitorPlugin(name="TingyuStageWorkshop")
class WorkshopPlugin:Plugin(){
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.IO.limitedParallelism(1))
    private val store by lazy{WorkshopStore.get(context)}
    override fun load(){
        scope.launch{store.state.collect{notifyListeners("changed",JSObject(it.toString()))}}
    }
    @PluginMethod fun snapshot(call:PluginCall){scope.launch{call.resolve(JSObject(store.snapshot().toString()))}}
    @PluginMethod fun activeStage(call:PluginCall){
        val target=call.getString("target")?:""
        if(target !in setOf("front","rear")){call.reject("invalid_target");return}
        scope.launch{
            val active=store.activeStage(target)
            call.resolve(JSObject().put("active",active?:JSONObject.NULL).put("generation",active?.optLong("generation")?:store.state.value.optLong("generation")))
        }
    }
    /** Return only the current selected and verified fixed WOFF2 asset. No arbitrary path/URL,
     * file list, catalog package bytes, or generic resource read capability. */
    @PluginMethod fun activeFont(call:PluginCall){
        val target=call.getString("target")?:"";val id=call.getString("id")?:""
        val version=call.data.opt("versionCode");val sha=call.getString("sha256")?:""
        if(target !in setOf("front","rear")||id!=WORKSHOP_SWEET_ID||version !is Number||
            version.toDouble()!=version.toLong().toDouble()||version.toLong() !in 1..Int.MAX_VALUE.toLong()||!WORKSHOP_HASH.matches(sha)){
            call.reject("invalid_asset");return
        }
        scope.launch{
            val asset=store.activeFont(target,id,version.toInt(),sha)
            call.resolve(if(asset!=null)JSObject(asset.toString())else JSObject().put("ok",false))
        }
    }
    @PluginMethod fun select(call:PluginCall){
        val target=call.getString("target")?:""; val id=call.getString("id")
        if(target !in setOf("front","rear")||id==null||!WORKSHOP_ID.matches(id)||id.length>96){call.reject("invalid_selection");return}
        scope.launch{call.resolve(JSObject().put("ok",store.select(target,id)))}
    }
    @PluginMethod fun selectForSong(call:PluginCall){
        val target=call.getString("target")?:"";val id=call.getString("id")
        val raw=call.data.optJSONObject("identity");val rawGeneration=call.data.opt("expectedGeneration")
        if(target !in setOf("front","rear")||id!=null&&(id.length>96||!WORKSHOP_ID.matches(id))||raw==null||rawGeneration !is Number||rawGeneration.toDouble()!=rawGeneration.toLong().toDouble()||rawGeneration.toLong()<0){call.reject("invalid_selection");return}
        val fields=listOf("songKey","sessionId","epoch").map{raw.opt(it) as? String?:""}
        if(fields.any{it.isBlank()||it.length>512}){call.reject("invalid_selection");return}
        val identity=WorkshopTrackIdentity(fields[0],fields[1],fields[2])
        scope.launch{call.resolve(JSObject().put("ok",store.selectForSong(target,id,identity,rawGeneration.toLong())))}
    }
    @PluginMethod fun clear(call:PluginCall){
        val target=call.getString("target")?:""
        if(target !in setOf("front","rear")){call.reject("invalid_target");return}
        scope.launch{call.resolve(JSObject().put("ok",store.clear(target)))}
    }
    @PluginMethod fun clearFailedStage(call:PluginCall){
        val target=call.getString("target")?:"";val id=call.getString("id")?:"";val mode=call.getString("scope")?:""
        val version=call.data.opt("versionCode");val generation=call.data.opt("expectedGeneration")
        if(target !in setOf("front","rear")||!WORKSHOP_ID.matches(id)||id.length>96||mode !in setOf("manual","song")||version !is Number||version.toDouble()!=version.toLong().toDouble()||version.toLong() !in 1..Int.MAX_VALUE.toLong()||generation !is Number||generation.toDouble()!=generation.toLong().toDouble()||generation.toLong()<0){call.reject("invalid_selection");return}
        val identity=if(mode=="song"){
            val raw=call.data.optJSONObject("identity");if(raw==null){call.reject("invalid_selection");return}
            val fields=listOf("songKey","sessionId","epoch").map{raw.opt(it) as? String?:""}
            if(fields.any{it.isBlank()||it.length>512}){call.reject("invalid_selection");return}
            WorkshopTrackIdentity(fields[0],fields[1],fields[2])
        }else null
        scope.launch{call.resolve(JSObject().put("ok",store.clearFailedStage(target,id,version.toInt(),generation.toLong(),mode,identity)))}
    }
    @PluginMethod fun advance(call:PluginCall){
        val target=call.getString("target")?:""
        if(target !in setOf("front","rear")){call.reject("invalid_target");return}
        scope.launch{call.resolve(JSObject().put("ok",store.advance(target)))}
    }
    @PluginMethod fun parameter(call:PluginCall){
        val target=call.getString("target")?:"";val id=call.getString("id")?:"";val key=call.getString("key")?:""
        val value=call.data.opt("value")
        if(target !in setOf("front","rear")||id.length>96||!WORKSHOP_ID.matches(id)||!Regex("[a-z][a-zA-Z0-9]{0,31}").matches(key)||
            !(value is Boolean||value is Number||value is String&&value.length<=32)){call.reject("invalid_parameter");return}
        scope.launch{call.resolve(JSObject().put("ok",store.parameter(target,id,key,value)))}
    }
    // Package installs/uninstalls intentionally only via native user-facing Workshop UI.
    override fun handleOnDestroy(){scope.cancel();super.handleOnDestroy()}
}
