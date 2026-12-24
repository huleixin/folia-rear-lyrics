package io.github.huleixin.tingyu

import android.content.Context
import android.os.Handler
import android.os.Looper
import io.github.huleixin.tingyu.workshop.FixedBuiltinSelection
import io.github.huleixin.tingyu.workshop.WorkshopStore
import io.github.huleixin.tingyu.workshop.WorkshopTrackIdentity
import kotlinx.coroutines.*
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean

/** Normal app-owned LSP fixed-default routing. No new private host schema, no separate preference.
 * The standard Workshop rear registry is the sole selection/entitlement authority. */
object RearFixedBuiltinMode {
    private const val REAR_PREFS="rear_lyrics"
    private data class Decision(val owner:WorkshopTrackIdentity,val generation:Long,val fixed:FixedBuiltinSelection?,val builtin:String?)
    private data class Suppressed(val id:String,val version:Int,val sha:String)
    @Volatile private var app:Context?=null
    @Volatile private var decision:Decision?=null
    @Volatile private var suppressed:Suppressed?=null
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.IO)
    private val running=AtomicBoolean(false)
    private val dirty=AtomicBoolean(false)
    private val main by lazy{Handler(Looper.getMainLooper())}
    private val signal=Runnable{RearHostUpdates.changed()}
    private fun signalChanged(){main.removeCallbacks(signal);main.post(signal)}
    private fun selectedBackend(c:Context)=c.getSharedPreferences(REAR_PREFS,Context.MODE_PRIVATE).getString("backend","shizuku")=="lsp"
    private fun owner(track:JSONObject):WorkshopTrackIdentity?{
        if(track.optString("engine")!="media3")return null
        val song=track.optString("songKey");val epoch=track.optString("epoch");val session=track.optString("outputSessionId")
        if(song.isBlank()||epoch.isBlank()||session.isBlank()||song.length>512||epoch.length>512||session.length>512||RearNativeTrack.standbyFor(song))return null
        return WorkshopTrackIdentity(song,session,epoch)
    }
    @JvmStatic fun reason(c:Context):String?{
        if(!selectedBackend(c))return "lsp_transport_unavailable"
        if(!c.getSharedPreferences(REAR_PREFS,Context.MODE_PRIVATE).getBoolean("auto_enabled",false))return "lsp_rear_disabled"
        if(!RearHostBridge.connected())return "lsp_transport_unavailable"
        if(!RearLyricsState.fixedMainPlaybackAvailable()||owner(RearNativeTrack.snapshot())==null)return "lsp_native_owner_unavailable"
        return null
    }
    @JvmStatic fun eligible(c:Context)=reason(c)==null
    private fun suppresses(s:FixedBuiltinSelection):Boolean=s.identity==null&&suppressed==Suppressed(s.candidate.id,s.candidate.version,s.candidate.sha)
    private fun publish(next:Decision?){if(decision!=next){decision=next;signalChanged()}}
    /** Only semantic existing host/registry events schedule decisions. Native snapshot never waits for IO. */
    private fun schedule(c:Context){
        val ctx=c.applicationContext;app=ctx
        if(!selectedBackend(ctx)){publish(null);return}
        dirty.set(true)
        if(!running.compareAndSet(false,true))return
        scope.launch{
            try{do{dirty.set(false);try{refresh(ctx)}catch(e:CancellationException){throw e}catch(_:Exception){publish(null)}}while(dirty.get())}
            finally{running.set(false);if(dirty.get())schedule(ctx)}
        }
    }
    private fun refresh(c:Context){
        val track=RearNativeTrack.snapshot();val identity=owner(track)
        if(!eligible(c)||identity==null){publish(null);return}
        val store=WorkshopStore.get(c)
        val receipt=WorkshopRearAutomation.resolveLsp(c,RearLyricsState.appOwnedRandomInput())
        if(!eligible(c)||owner(RearNativeTrack.snapshot())!=identity){publish(null);return}
        val raw=receipt.descriptor
        val selected=store.lspFixedSelected()?.takeUnless(::suppresses)?.takeIf{fixed->
            val manifest=raw?.optJSONObject("manifest")
            manifest!=null&&manifest.optString("id")==fixed.candidate.id&&manifest.optInt("versionCode")==fixed.candidate.version&&
                raw.optLong("generation",-1)==fixed.generation&&
                (if(fixed.identity==null)raw.optString("scope")=="manual" else raw.optString("scope")=="song"&&fixed.identity==identity)
        }
        val builtin=receipt.builtin?.takeIf{it in RearStageProProjection.APP_STYLES}
        val gen=store.fixedGeneration()
        if(!eligible(c)||owner(RearNativeTrack.snapshot())!=identity||gen<0){publish(null);return}
        // Null descriptor/builtin during restoration is not a definitive ordinary choice.
        if(receipt.pending&&selected==null){publish(null);return}
        publish(Decision(identity,gen,selected,builtin))
    }
    @JvmStatic fun registryChanged(c:Context){schedule(c)}
    @JvmStatic fun hostChanged(c:Context){schedule(c)}
    @JvmStatic fun modeChanged(c:Context){publish(null);schedule(c)}
    /** An explicit normal Workshop selection (including clear) wins over any older raw-config fallback. */
    fun manualSelectionChanged(c:Context){suppressed=null;schedule(c)}
    /** The ordinary app mode remains authoritative. Suppress immediately, compare-and-clear asynchronously
     * so an older raw update cannot erase a newer explicit Workshop selection. */
    @JvmStatic fun ordinaryModeChanged(){
        val c=app?:return
        if(!selectedBackend(c))return
        val store=WorkshopStore.get(c);val selected=store.lspFixedSelected()?.takeIf{it.identity==null}?:return
        suppressed=Suppressed(selected.candidate.id,selected.candidate.version,selected.candidate.sha);publish(null)
        scope.launch{store.clearFailedStage("rear",selected.candidate.id,selected.candidate.version,selected.generation,"manual",null);schedule(c)}
    }
    private fun validDecision(track:JSONObject,appOwned:Boolean):Decision?{
        if(appOwned)return null
        val c=app?:return null
        val d=decision?:return null
        val identity=owner(track)?:return null
        if(d.owner!=identity||!eligible(c)||owner(RearNativeTrack.snapshot())!=identity)return null
        val store=WorkshopStore.get(c)
        if(store.fixedGeneration()!=d.generation)return null
        val fixed=d.fixed
        if(fixed!=null&&(suppresses(fixed)||store.lspFixedSelected()!=fixed))return null
        return d.takeIf{decision===d&&eligible(c)&&owner(RearNativeTrack.snapshot())==identity&&store.fixedGeneration()==d.generation&&(fixed==null||store.lspFixedSelected()==fixed)}
    }
    /** Only a first native-card config is gated. Actual renderer preparation remains
     * asynchronous, and the existing bounded host lease controls failed startup/retry. */
    @JvmStatic fun firstProjectionPending(context:Context,track:JSONObject):Boolean {
        val c=context.applicationContext
        if(!selectedBackend(c)||!c.getSharedPreferences(REAR_PREFS,Context.MODE_PRIVATE).getBoolean("auto_enabled",false)||
            !RearHostBridge.connected()||!RearLyricsState.fixedMainPlaybackAvailable())return false
        // A true compatible-output owner cannot use LSP fixed modes. A native owner
        // not yet bound (none/handoff) only waits if local selected intent is restoring.
        if(owner(track)==null){
            return track.optString("engine") in setOf("none","handoff")&&!RearNativeTrack.standbyFor(track.optString("songKey"))&&WorkshopStore.rearRestorePending(c)
        }
        val resolved=validDecision(track,false)
        if(resolved?.fixed!=null)return false
        if(resolved!=null&&!WorkshopStore.rearRestorePending(c))return false
        schedule(c)
        return true
    }
    @JvmStatic fun projectedMode(track:JSONObject,appOwned:Boolean):String?=validDecision(track,appOwned)?.fixed?.candidate?.mode
    @JvmStatic fun projectedBuiltin(track:JSONObject,appOwned:Boolean):String?=validDecision(track,appOwned)?.takeIf{it.fixed==null}?.builtin
}
