package io.github.huleixin.tingyu.stagepro

import android.content.Context
import io.github.huleixin.tingyu.workshop.WorkshopStore
import io.github.huleixin.tingyu.workshop.WorkshopTrackIdentity
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.collect
import java.util.concurrent.atomic.AtomicBoolean

/** Fixed audited stage profiles, separate from builtin tuning/renderer enums. Only a verified
 * installed manifest may supply availability and qualitative tags. Never read disk under StagePro lock. */
internal object WorkshopDirector {
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.IO)
    private val starting=AtomicBoolean()
    @Volatile private var store:WorkshopStore?=null
    private val allowedTags=setOf("calm","lyrical","dynamic","romantic","dreamy","rhythmic","minimal","atmospheric")
    val profiles=mapOf(
        // Scene Shift transitions/strands/cycle: high scene motion; no fabricated audio reactivity.
        "ext:cloudy.huanjing" to StageProStyleProfile.Visual(.69,.74,.41,.84,.76,.70,.65),
        // Pixel Journey: actual pixel landscape travel and timed lyric window.
        "ext:zilux.pixel-journey" to StageProStyleProfile.Visual(.48,.62,.55,.86,.65,.72,.58),
        // Moonfall: original moving camera, starlight, arc lyrics and optional bass ripple.
        "ext:folium.moonfall" to StageProStyleProfile.Visual(.72,.76,.65,.97,.84,.70,.94),
        // Sweet lyrics: actual bounce, hearts, split lines and soft stage decor.
        "ext:wjk.sweet-lyrics" to StageProStyleProfile.Visual(.56,.66,.66,.77,.68,.90,.50),
        // 52Hz: actual detected beat rings, full-line legibility, bounded cached glyph-distance field.
        "ext:tingyu.hz52" to StageProStyleProfile.Visual(.48,.56,.82,.86,.67,.92,.62),
        // IronTime: timed glyph strikes, spark arcs, compression; audio scales existing motion only.
        "ext:tingyu.iron-time" to StageProStyleProfile.Visual(.88,.86,.63,.52,.91,.68,.64),
        // Word Tide: per-line poster compositions and timed word reveal; not an audio-beat engine.
        "ext:tingyu.word-tide" to StageProStyleProfile.Visual(.58,.64,.30,.68,.70,.91,.43),
        // Vinyl: song-clock turntable, cover, tonearm and side lyrics; no fake beat input.
        "ext:tingyu.vinyl" to StageProStyleProfile.Visual(.30,.43,.16,.84,.33,.85,.38)
    )
    data class Candidates(val generation:Long,val ids:List<String>,val tags:Map<String,Set<String>>)
    fun prepare(context:Context,changed:()->Unit) {
        if(starting.compareAndSet(false,true)){
            val app=context.applicationContext
            scope.launch{
                val registry=WorkshopStore.get(app);store=registry
                // Registry changes (not per-frame music/job progress) refresh candidate UI;
                // existing initial scene still owns the current song and is never rerolled.
                registry.state.map{value->value.optLong("generation",-1L) to listOf("front","rear").map{target->projectCandidates(value,target,null,null)?.ids.orEmpty()}}
                    .distinctUntilChanged().collect{changed()}
            }
        }
    }
    fun candidates(target:String,requested:Set<String>?,identity:WorkshopTrackIdentity):Candidates?{
        val value=store?.state?.value?:return null
        return projectCandidates(value,target,requested,identity)
    }
    fun uiCandidates(target:String)=store?.state?.value?.let{projectCandidates(it,target,null,null)?.ids}.orEmpty()
    internal fun projectCandidates(value:org.json.JSONObject,target:String,requested:Set<String>?,identity:WorkshopTrackIdentity?):Candidates?{
        if(!value.optBoolean("configured")||target !in listOf("front","rear"))return null
        val manual=value.optJSONObject("manualOverrides")?.optJSONObject(target)
        if(identity!=null&&manual!=null&&manual.optString("songKey")==identity.songKey&&manual.optString("sessionId")==identity.sessionId&&manual.optString("epoch")==identity.epoch)return null
        val supported=value.optJSONArray("supportedTargets")?:return null
        if((0 until supported.length()).none{supported.optString(it)==target})return null
        val installed=value.optJSONArray("installed")?:return null
        val tags=linkedMapOf<String,Set<String>>()
        for(i in 0 until installed.length()){
            val row=installed.optJSONObject(i)?:continue
            // Native canonical per-target capability takes precedence over global catalogue availability.
            // A present but incomplete target matrix fails closed; legacy local fixtures omit it entirely.
            val availability=row.optJSONObject("availability")
            val canUse=if(availability==null)row.optBoolean("available")else availability.optJSONObject(target)?.optBoolean("canUse")==true
            if(!canUse)continue
            val manifest=row.optJSONObject("manifest")?:continue
            val id=manifest.optString("id")
            if(id !in profiles||requested!=null&&id !in requested)continue
            val targets=manifest.optJSONArray("targets")?:continue
            if((0 until targets.length()).none{targets.optString(it)==target})continue
            val styles=manifest.optJSONObject("visual")?.optJSONArray("styles")?:continue
            val verified=(0 until styles.length()).map{styles.optString(it)}.filter{it in allowedTags}.toSet()
            tags[id]=verified
        }
        return Candidates(value.optLong("generation",-1L),tags.keys.toList(),tags)
    }
    /** One unpresented initial scene may continue the same choice across native decoder adoption.
     * This is not a new selection or a mid-song reroll, and incomplete/older receipts never qualify. */
    internal fun canRebind(previous:StageProDecision.Receipt?,current:StageProDecision.Receipt,
        presented:Boolean,alreadyRebound:Boolean,samePlayInstance:Boolean,sameMode:Boolean,automatic:Boolean):Boolean =
        !presented&&!alreadyRebound&&samePlayInstance&&sameMode&&automatic&&previous!=null&&
            previous.track==current.track&&current.track.isNotBlank()&&current.lease.isNotBlank()&&current.epoch.isNotBlank()&&
            previous.generation<current.generation&&previous!=current
    /** Exact currently authorized song descriptor paired with the StagePro receipt. No disk or network. */
    fun activeDescriptor(target:String,id:String,identity:WorkshopTrackIdentity,sceneId:Long):org.json.JSONObject?{
        val descriptor=store?.cachedDirectorStage(target)?:return null
        if(descriptor.optString("scope")!="song"||descriptor.optJSONObject("manifest")?.optString("id")!=id||descriptor.optLong("directorSceneId",-1L)!=sceneId)return null
        val song=descriptor.optJSONObject("songIdentity")?:return null
        return descriptor.takeIf{song.optString("songKey")==identity.songKey&&song.optString("sessionId")==identity.sessionId&&song.optString("epoch")==identity.epoch}
    }
    suspend fun clearFailed(target:String,id:String,identity:WorkshopTrackIdentity,generation:Long,sceneId:Long):Boolean =
        store?.clearFailedDirector(target,id,identity,generation,sceneId)==true
    suspend fun activate(target:String,id:String,identity:WorkshopTrackIdentity,candidates:Candidates,sceneId:Long):Boolean{
        val registry=store?:return false
        if(id !in candidates.ids||candidates.generation<0)return false
        if(!registry.selectForSong(target,id,identity,candidates.generation,sceneId)){
            // The other screen may have committed its exact choice first. One guarded retry only;
            // never reroll, bypass identity/entitlement or extend the initial decision deadline.
            val refreshed=WorkshopDirector.candidates(target,setOf(id),identity)?:return false
            if(id !in refreshed.ids||refreshed.generation==candidates.generation||
                !registry.selectForSong(target,id,identity,refreshed.generation,sceneId))return false
        }
        val active=registry.activeStage(target)?:return false
        if(active.optJSONObject("manifest")?.optString("id")!=id||active.optString("scope")!="song"||active.optLong("directorSceneId",-1L)!=sceneId)return false
        val song=active.optJSONObject("songIdentity")?:return false
        return song.optString("songKey")==identity.songKey&&song.optString("sessionId")==identity.sessionId&&song.optString("epoch")==identity.epoch
    }
}
