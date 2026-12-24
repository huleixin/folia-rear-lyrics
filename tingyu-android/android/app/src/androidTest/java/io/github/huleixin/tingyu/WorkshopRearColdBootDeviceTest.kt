package io.github.huleixin.tingyu

import android.app.Presentation
import android.content.Context
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.os.SystemClock
import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.getcapacitor.JSObject
import io.github.huleixin.tingyu.workshop.WorkshopInstrumentationFixture
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** Recreate a signed native ledger with a simulated app-owned native track identity, no MainActivity
 * or front-end config publication. The actual rear virtual-display WebView must draw the selected
 * scene from reopened storage. The paused clock is authored QA data, not audio or physical LSP. */
@RunWith(AndroidJUnit4::class)
class WorkshopRearColdBootDeviceTest {
    @Test fun persistedRearChoiceRendersWithoutForegroundPublisher()=runBlocking {
        val inst=InstrumentationRegistry.getInstrumentation()
        val context=inst.targetContext
        check(BuildConfig.DEBUG&&context.packageName=="io.github.huleixin.tingyu.motiontest")
        val id="ext:tingyu.vinyl"
        val prefs=context.getSharedPreferences("rear_lyrics",0)
        val previousBackend=prefs.getString("backend",null)
        val previousAuto=prefs.getBoolean("auto_enabled",false)
        check(RearNativeTrack.snapshot().optString("engine")=="none")
        val fields=listOf("config","clock","audio","uploadedFont","fixedMainPlayback","revision").map{RearLyricsState::class.java.getDeclaredField(it).apply{isAccessible=true}}
        val previous=synchronized(RearLyricsState::class.java){fields.map{it.get(null)}}
        var web:WebView?=null
        var reader:ImageReader?=null
        var display:VirtualDisplay?=null
        var presentation:Presentation?=null
        val grant=AtomicBoolean(true)
        fun await(description:String,deadlineMs:Long=30_000,condition:()->Boolean) {
            val stop=SystemClock.elapsedRealtime()+deadlineMs
            while(!condition()&&SystemClock.elapsedRealtime()<stop)SystemClock.sleep(100)
            check(condition()){description}
        }
        fun canvas():Boolean{
            val result=AtomicReference<String>()
            val latch=CountDownLatch(1)
            inst.runOnMainSync{web!!.evaluateJavascript("""(()=>{for(const f of document.querySelectorAll('iframe')){const d=f.contentDocument;if(!d)continue;const c=d.querySelector('canvas[data-workshop-stage="ext:tingyu.vinyl"]');if(c&&c.width>0&&c.height>0){const t=document.createElement('canvas');t.width=24;t.height=16;const x=t.getContext('2d');x.drawImage(c,0,0,24,16);const p=x.getImageData(0,0,24,16).data;return Array.from(p).filter((v,i)=>i%4===3&&v>=250).length>360;}}return false;})()"""){value->result.set(value);latch.countDown()}}
            check(latch.await(5,TimeUnit.SECONDS))
            return result.get()=="true"
        }
        try{
            prefs.edit().putString("backend","shizuku").putBoolean("auto_enabled",true).commit()
            WorkshopInstrumentationFixture.install(inst,entitled={grant.get()}).use{s->
                s.store.refresh()
                await("fixture catalog (signed transport must succeed)"){s.store.state.value.optBoolean("catalogFresh")}
                s.store.install(id)
                await("signed pack unavailable"){s.store.state.value.optJSONArray("installed")?.let{a->(0 until a.length()).any{a.optJSONObject(it)?.optJSONObject("manifest")?.optString("id")==id}}==true}
                assertTrue(s.store.select("rear",id))
            }
            synchronized(RearLyricsState::class.java){
                for(i in 0..3)fields[i].set(null,null)
                fields[4].setBoolean(null,false)
                fields[5].setInt(null,0)
            }
            RearColdVisualConfig.prepare(context)
            RearNativeTrack.bindNative("qa-cold-native-lease","qa-cold-native-song",JSObject().apply{put("title","Authored cold-start fixture");put("artist","Silent QA");put("durationMs",24000)})
            RearNativeTrack.onPlayback(false,1600)
            WorkshopInstrumentationFixture.install(inst,entitled={grant.get()},reopenSecondBatch=true).use{s->
                await("signed ledger was not rehydrated without UI"){s.store.rearRegistryReady()&&s.store.cachedDirectorStage("rear")?.optJSONObject("manifest")?.optString("id")==id}
                inst.runOnMainSync{
                    reader=ImageReader.newInstance(960,540,PixelFormat.RGBA_8888,3).also{r->r.setOnImageAvailableListener({it.acquireLatestImage()?.close()},android.os.Handler(android.os.Looper.getMainLooper()))}
                    display=(context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager).createVirtualDisplay("Cold rear signed fixture",960,540,160,reader!!.surface,DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY or DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION)
                    presentation=Presentation(context,checkNotNull(display?.display)).also{p->
                        web=WebView(p.context).also{w->w.settings.javaScriptEnabled=true;w.settings.domStorageEnabled=true;w.setBackgroundColor(android.graphics.Color.BLACK);w.webViewClient=RearLyricsWebClient(context,object:RearLyricsWebClient.Events{override fun ready()=Unit;override fun error(message:String)=Unit;override fun rendererGone()=Unit})}
                        p.setContentView(web);p.show();web!!.loadUrl("https://rear.folia.local/rear-lyrics.html")
                    }
                }
                await("cold rear did not draw the stored workshop scene without front app"){canvas()}
                val first=JSONObject(RearLyricsState.snapshotAppOwned(-1,WorkshopRearAutomation.resolve(context,null).descriptor,null))
                assertEquals(id,first.optJSONObject("workshopRearStage")?.optJSONObject("manifest")?.optString("id"))
                assertEquals("qa-cold-native-song",first.optJSONObject("track")?.optString("songKey"))
                grant.set(false)
                await("revoked grant must retire even a persisted rendered scene"){!canvas()}
                assertNull(WorkshopRearAutomation.resolve(context,null).descriptor)
                grant.set(true)
                s.store.clear("rear")
                assertNull(WorkshopRearAutomation.resolve(context,null).descriptor)
                File(context.filesDir,"rear-cold-signed-report.json").writeText(JSONObject().put("scope","actual Android app-owned WebView, signed isolated ledger reopen, simulated paused native identity, no audio/physical host/MainActivity").put("firstCanvasOpaque",true).put("revocationCleared",true).put("ordinaryClear",true).toString(2))
            }
        }finally{
            RearNativeTrack.clear()
            inst.runOnMainSync{presentation?.dismiss();web?.destroy();display?.release();reader?.close()}
            synchronized(RearLyricsState::class.java){fields.forEachIndexed{i,f->f.set(null,previous[i])}}
            val edit=prefs.edit().putBoolean("auto_enabled",previousAuto)
            if(previousBackend==null)edit.remove("backend")else edit.putString("backend",previousBackend)
            edit.commit()
        }
    }
}

