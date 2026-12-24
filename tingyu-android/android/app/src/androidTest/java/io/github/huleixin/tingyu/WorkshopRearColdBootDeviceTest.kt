package io.github.huleixin.tingyu

import android.app.Presentation
import android.content.Context
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.os.SystemClock
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import org.json.JSONArray
import org.json.JSONTokener
import java.io.ByteArrayInputStream
import java.util.Collections
import io.github.huleixin.tingyu.playback.UnifiedLyricsStore
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.getcapacitor.JSObject
import io.github.huleixin.tingyu.workshop.WorkshopInstrumentationFixture
import io.github.huleixin.tingyu.workshop.WorkshopStore
import io.github.huleixin.tingyu.workshop.WorkshopRepository
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

/** Recreate a signed native ledger with a simulated app-owned native track identity, no MainActivity
 * or front-end config publication. The actual rear virtual-display WebView must draw the selected
 * scene from reopened storage. The paused clock is authored QA data, not audio or physical LSP. */
@RunWith(AndroidJUnit4::class)
class WorkshopRearColdBootDeviceTest {
    @Test fun persistedRearChoiceRendersWithoutForegroundPublisher()=runBlocking { verify(false) }
    @Test fun persistedRearChoiceWaitsForDelayedAuthorizationWithoutForegroundPublisher()=runBlocking { verify(true) }
    private suspend fun verify(delayAuthorization:Boolean) {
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
        val authPending=AtomicBoolean(false)
        val coldTransportAttempts=AtomicInteger(0)
        val ledgerRead=CountDownLatch(1)
        val allowRestore=CountDownLatch(1)
        val timeline=Collections.synchronizedList(mutableListOf<JSONObject>())
        val report=File(context.filesDir,if(delayAuthorization)"rear-cold-delayed-auth-report.json" else "rear-cold-signed-report.json");if(report.exists())check(report.delete())
        var restoredAt=0L
        var lastImageHash:Int?=null
        var packetCount=0
        val firstPacket=CountDownLatch(1)
        val firstPanel=CountDownLatch(1)
        var browser=JSONArray()
        fun record(value:JSONObject){synchronized(timeline){if(timeline.size<1500)timeline.add(value.put("wallMs",System.currentTimeMillis()).put("elapsedMs",SystemClock.elapsedRealtime()))}}
        fun await(description:String,deadlineMs:Long=30_000,condition:()->Boolean) {
            val stop=SystemClock.elapsedRealtime()+deadlineMs
            while(!condition()&&SystemClock.elapsedRealtime()<stop)SystemClock.sleep(100)
            check(condition()){description}
        }
        fun browserEvents():JSONArray {
            val result=AtomicReference<String>()
            val latch=CountDownLatch(1)
            inst.runOnMainSync{web!!.evaluateJavascript("JSON.stringify(window.__qaColdBootTimeline||[])"){value->result.set(value);latch.countDown()}}
            check(latch.await(5,TimeUnit.SECONDS))
            val raw=JSONTokener(result.get()?:"null").nextValue()
            return if(raw is String)JSONArray(raw)else JSONArray()
        }
        // The real renderer's HTML gets a read-only, early test observer. The original page,
        // JS/CSS, native state/lyrics transport, and renderer are otherwise unchanged.
        val observation="""<script>(()=>{if(window.parent===window){window.__qaColdBootTimeline=[];return;}
          const output=window.parent.__qaColdBootTimeline;if(!Array.isArray(output))return;
          const next=window.requestAnimationFrame.bind(window);const scratch=document.createElement('canvas');scratch.width=24;scratch.height=16;
          const read=scratch.getContext('2d',{willReadFrequently:true});let prev='',frames=0;
          const fixture=['QA COLD FRAME ALPHA','QA COLD FRAME BRAVO','Authored cold-start fixture','Silent QA','ALPHA','BRAVO','COLD FRAME','Authored'];
          const visible=e=>{if(!e||!e.isConnected)return false;const r=e.getBoundingClientRect();if(!r.width||!r.height||r.right<=0||r.left>=innerWidth||r.bottom<=0||r.top>=innerHeight)return false;
           for(let p=e;p&&p.nodeType===1;p=p.parentElement){const c=getComputedStyle(p);if(p.hidden||c.display==='none'||c.visibility==='hidden'||Number(c.opacity)<.02)return false;}return true;};
          const pixels=c=>{if(!read||!c.width||!c.height||!visible(c))return null;try{read.clearRect(0,0,24,16);read.drawImage(c,0,0,24,16);const d=read.getImageData(0,0,24,16).data;let alpha=0,rgb=0,h=0;
              for(let i=0;i<d.length;i+=4){if(d[i+3]>=250)alpha++;if(d[i+3]>10&&(d[i]||d[i+1]||d[i+2]))rgb++;h=(Math.imul(h,31)+d[i]+d[i+1]*257+d[i+2]*65537+d[i+3])|0;}return {alpha,rgb,hash:h};}catch(_){return null;}};
          const textIn=(root)=>{const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);for(let n=w.nextNode();n;n=w.nextNode()){const value=(n.textContent||'').trim();if(!value||!fixture.some(s=>value.includes(s)))continue;if(visible(n.parentElement)){const range=document.createRange();range.selectNodeContents(n);const rect=range.getBoundingClientRect();if(rect.width>0&&rect.height>0)return true;}}return false;};
          const tick=()=>{frames++;const panel=document.querySelector('[data-testid="rear-lyrics-panel"]');const stage=document.querySelector('[data-visualizer-mode]');let content='neutral',workshop=null,pixel=null,fixtureText=false,ordinaryScene=null;
            if(stage&&visible(stage)){
              const c=Array.from(stage.querySelectorAll('canvas[data-workshop-stage]')).find(v=>visible(v)&&v.hasAttribute('data-workshop-line'));
              if(c){workshop=c.dataset.workshopStage||null;pixel=pixels(c);if(pixel&&(pixel.alpha>0||pixel.rgb>0))content='workshop';}
              if(content!=='workshop'){
                const normal=Array.from(stage.querySelectorAll('[data-stage-scene]:not([data-stage-scene-preparing])')).find(visible);
                const inspect=normal||stage;ordinaryScene=normal?.dataset.stageScene||stage.dataset.visualizerMode||null;
                fixtureText=textIn(inspect);const normalCanvas=Array.from(inspect.querySelectorAll('canvas:not([data-workshop-stage]):not([data-fixed-stage])')).map(pixels).find(p=>p&&p.rgb>0&&p.alpha>0);
                if(fixtureText||normalCanvas){content='builtin';pixel=normalCanvas||pixel;}
              }
            }
            const marker=!!document.querySelector('[data-workshop-rear-pending]');
            const signature=JSON.stringify({content,workshop,ordinaryScene,fixtureText,pixel,marker,panel:!!panel,stage:!!stage});
            if(signature!==prev||frames===1||frames%60===0){prev=signature;if(output.length<900)output.push({...JSON.parse(signature),frame:frames,atMs:Date.now(),perfMs:Math.round(performance.now())});}
            next(tick);
          };next(tick);
        })();</script>"""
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
            UnifiedLyricsStore.get(context).put("qa-cold-native-song","ok",JSONObject().put("lyric","[00:00.00]QA COLD FRAME ALPHA\n[00:12.00]QA COLD FRAME BRAVO\n").toString(),false,false,"test","test",false,"default")
            RearNativeTrack.onPlayback(false,1600)
            if(delayAuthorization){grant.set(false);authPending.set(true);record(JSONObject().put("type","authorization-read-pending"))}
            WorkshopInstrumentationFixture.install(inst,entitled={grant.get()},reopenSecondBatch=true,coldTransportAttempt={kind->coldTransportAttempts.incrementAndGet();record(JSONObject().put("type","forbidden-cold-transport").put("kind",kind))},testEntitlementReadPending=if(delayAuthorization)({authPending.get()})else null,beforeLedgerRead={
                record(JSONObject().put("type","ledger-read-start"));ledgerRead.countDown()
                if(!delayAuthorization)check(allowRestore.await(60,TimeUnit.SECONDS)){"timed out at controlled local restore fence"}
            }).use{s->
                check(ledgerRead.await(8,TimeUnit.SECONDS)){"fixture ledger did not enter cold read"}
                if(delayAuthorization)await("local signed ledger must finish while authorization read is held"){s.store.state.value.optJSONArray("installed")?.let{a->(0 until a.length()).any{a.optJSONObject(it)?.optJSONObject("manifest")?.optString("id")==id}}==true}
                assertFalse("restore must still be held",s.store.rearRegistryReady())
                inst.runOnMainSync{
                    reader=ImageReader.newInstance(960,540,PixelFormat.RGBA_8888,3).also{r->r.setOnImageAvailableListener({source->
                        source.acquireLatestImage()?.use{image->
                            val plane=image.planes.first();val buffer=plane.buffer;var hash=1;var colorful=0;var bright=0
                            for(y in 0 until 18)for(x in 0 until 32){val at=((y*image.height+image.height/2)/18)*plane.rowStride+((x*image.width+image.width/2)/32)*plane.pixelStride
                                if(at+3<buffer.limit()){val r=buffer.get(at).toInt() and 255;val g=buffer.get(at+1).toInt() and 255;val b=buffer.get(at+2).toInt() and 255;hash=31*hash+(r shl 16)+(g shl 8)+b;if(maxOf(r,g,b)-minOf(r,g,b)>18)colorful++;if(maxOf(r,g,b)>125)bright++}}
                            if(hash!=lastImageHash){lastImageHash=hash;record(JSONObject().put("type","compositor-pixels").put("imageTimestampNs",image.timestamp).put("hash",hash).put("colorfulSamples",colorful).put("brightSamples",bright))}
                        }
                    },android.os.Handler(android.os.Looper.getMainLooper()))}
                    display=(context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager).createVirtualDisplay("Cold rear signed fixture",960,540,160,reader!!.surface,DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY or DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION)
                    presentation=Presentation(context,checkNotNull(display?.display)).also{p->
                        web=WebView(p.context).also{w->w.settings.javaScriptEnabled=true;w.settings.domStorageEnabled=true;w.setBackgroundColor(android.graphics.Color.BLACK);val real=RearLyricsWebClient(context,object:RearLyricsWebClient.Events{override fun ready(){record(JSONObject().put("type","native-configured"))};override fun error(message:String){record(JSONObject().put("type","renderer-error").put("message",message.take(160)))};override fun rendererGone(){record(JSONObject().put("type","renderer-gone"))}})
                            w.webViewClient=object:WebViewClient(){
                                override fun shouldInterceptRequest(view:WebView?,request:WebResourceRequest):WebResourceResponse?{
                                    val result=real.shouldInterceptRequest(view,request)?:return null
                                    val uri=request.url
                                    if(uri.scheme!="https"||uri.host!="rear.folia.local")return result
                                    if(uri.path=="/__folia_rear/state"){
                                        val bytes=result.data.use{it.readBytes()};val state=JSONObject(bytes.toString(Charsets.UTF_8));val cfg=state.optJSONObject("config");val stage=state.optJSONObject("workshopRearStage")?.optJSONObject("manifest")?.optString("id")
                                        synchronized(timeline){packetCount++;if(packetCount<=150)record(JSONObject().put("type","state-packet").put("index",packetCount).put("pending",state.optBoolean("workshopRearPending")).put("config",cfg!=null).put("mode",cfg?.optString("visualizerMode")?:JSONObject.NULL).put("stage",stage?:JSONObject.NULL))}
                                        if(cfg!=null)firstPacket.countDown()
                                        result.data=ByteArrayInputStream(bytes);return result
                                    }
                                    if(uri.path=="/rear-lyrics.html"&&result.mimeType=="text/html"){
                                        val html=result.data.use{it.readBytes().toString(Charsets.UTF_8)};val at=html.indexOf("<head>",ignoreCase=true);check(at>=0)
                                        val injected=html.substring(0,at+6)+observation+html.substring(at+6)
                                        if(uri.getQueryParameter("layer")=="lyrics")firstPanel.countDown()
                                        result.data=ByteArrayInputStream(injected.toByteArray(Charsets.UTF_8));result.responseHeaders=result.responseHeaders?.filterKeys{!it.equals("Content-Length",true)};return result
                                    };return result
                                }
                                override fun shouldOverrideUrlLoading(view:WebView,request:WebResourceRequest)=real.shouldOverrideUrlLoading(view,request)
                            }}
                        p.setContentView(web);p.show();web!!.loadUrl("https://rear.folia.local/rear-lyrics.html")
                    }
                }
                // Boot before restoration: hold the local verified ledger until the actual panel
                // has received a state response and produced a meaningful sequence of rAF observations.
                check(firstPanel.await(20,TimeUnit.SECONDS)){"real lyric iframe did not start"}
                check(firstPacket.await(15,TimeUnit.SECONDS)){"native state did not deliver initial config while storage was held"}
                await("document-start frame observer did not capture initial visible-stage window",12_000){
                    val events=browserEvents();(0 until events.length()).any{events.getJSONObject(it).optBoolean("stage")&&events.getJSONObject(it).optInt("frame")>=120}||
                        (0 until events.length()).any{events.getJSONObject(it).optBoolean("panel")&&events.getJSONObject(it).optInt("frame")>=180}
                }
                browser=browserEvents();restoredAt=System.currentTimeMillis();record(JSONObject().put("type",if(delayAuthorization)"authorization-read-release" else "ledger-release"));allowRestore.countDown()
                if(delayAuthorization){
                    // Test-only isolated entitlement: no fake credentials, network call, or local grant record is written.
                    grant.set(true);authPending.set(false)
                    val repo=WorkshopStore::class.java.getDeclaredField("repository").apply{isAccessible=true}.get(s.store) as WorkshopRepository
                    repo.entitlementChanged()
                }
                await("signed ledger was not rehydrated without UI"){s.store.rearRegistryReady()&&s.store.cachedDirectorStage("rear")?.optJSONObject("manifest")?.optString("id")==id}
                await("cold rear did not draw the stored workshop scene without front app"){canvas()}
                await("first actual workshop pixel observation missing"){val events=browserEvents();(0 until events.length()).any{e->events.getJSONObject(e).optString("content")=="workshop"&&events.getJSONObject(e).optString("workshop")==id}}
                browser=browserEvents();record(JSONObject().put("type","workshop-validated"))
                val first=JSONObject(RearLyricsState.snapshotAppOwned(-1,WorkshopRearAutomation.resolve(context,null).descriptor,null))
                assertEquals(id,first.optJSONObject("workshopRearStage")?.optJSONObject("manifest")?.optString("id"))
                assertEquals("qa-cold-native-song",first.optJSONObject("track")?.optString("songKey"))
                val firstContent=(0 until browser.length()).map{browser.getJSONObject(it)}.firstOrNull{it.optString("content") in setOf("builtin","workshop")}
                val firstWorkshopAt=(0 until browser.length()).map{browser.getJSONObject(it)}.first{it.optString("content")=="workshop"&&it.optString("workshop")==id}.optLong("atMs")
                val premature=(0 until browser.length()).map{browser.getJSONObject(it)}.filter{it.optString("content")=="builtin"&&it.optLong("atMs")<=firstWorkshopAt}
                val pendingPacket=synchronized(timeline){timeline.any{it.optString("type")=="state-packet"&&it.optBoolean("pending")&&it.optLong("wallMs")<=restoredAt}}
                // DOM/canvas observations identify content. A separate real ImageReader frame
                // must have reached the compositor after that receipt; never count detached canvas alone.
                await("workshop canvas was not followed by a changed composed image"){synchronized(timeline){
                    val old=timeline.lastOrNull{it.optString("type")=="compositor-pixels"&&it.optLong("wallMs")<restoredAt}?.optInt("hash")
                    timeline.any{it.optString("type")=="compositor-pixels"&&it.optLong("wallMs")>=firstWorkshopAt-40&&it.optInt("hash")!=old&&it.optInt("brightSamples")>0}
                }}
                val revokedAt=System.currentTimeMillis();record(JSONObject().put("type","grant-revoked"));grant.set(false)
                await("revoked grant must retire even a persisted rendered scene"){!canvas()}
                assertNull(WorkshopRearAutomation.resolve(context,null).descriptor)
                await("confirmed denied entitlement must settle to an actual builtin frame"){val events=browserEvents();(0 until events.length()).any{e->val row=events.getJSONObject(e);row.optString("content")=="builtin"&&row.optLong("atMs")>=revokedAt}}
                grant.set(true)
                s.store.clear("rear")
                assertNull(WorkshopRearAutomation.resolve(context,null).descriptor)
                val finalBrowser=browserEvents()
                report.writeText(JSONObject().put("scope","actual Android app-owned virtual-display WebView, signed isolated ledger delayed reopen, simulated paused native identity, authored synthetic timing, no audio/physical host/MainActivity").put("firstCanvasOpaque",true).put("revocationCleared",true).put("ordinaryClear",true).put("offlineReopen",true).put("catalogOrPackageTransportAttempts",coldTransportAttempts.get()).put("delay",if(delayAuthorization)"local-authorization" else "local-signed-ledger").put("restoreReleasedWallMs",restoredAt).put("pendingPacketBeforeRelease",pendingPacket).put("firstActualContent",firstContent?:JSONObject.NULL).put("prematureBuiltinFrames",JSONArray(premature)).put("browserBeforeRevocation",browser).put("browserAfterRevocation",finalBrowser).put("nativeTimeline",synchronized(timeline){JSONArray(timeline)}).toString(2))
                assertNotNull("first actual stage content missing; no pass on blank output",firstContent)
                assertEquals("first actual lyric-bearing content must be the stored workshop; see report", "workshop",firstContent?.optString("content"))
                assertEquals(id,firstContent?.optString("workshop"))
                assertTrue("built-in content flickered before workshop; see timeline",premature.isEmpty())
                assertTrue("initial native state must explicitly communicate pending restore",pendingPacket)
                assertEquals("cold restore must not request catalog/package, even if denied internally",0,coldTransportAttempts.get())
            }
        }finally{
            allowRestore.countDown()
            if(!report.exists()){runCatching{if(web!=null)browser=browserEvents()};report.writeText(JSONObject().put("scope","partial cold test evidence; no pass inferred").put("offlineReopen",true).put("catalogOrPackageTransportAttempts",coldTransportAttempts.get()).put("browser",browser).put("nativeTimeline",synchronized(timeline){JSONArray(timeline)}).toString(2))}
            RearNativeTrack.clear()
            inst.runOnMainSync{presentation?.dismiss();web?.destroy();display?.release();reader?.close()}
            synchronized(RearLyricsState::class.java){fields.forEachIndexed{i,f->f.set(null,previous[i])}}
            val edit=prefs.edit().putBoolean("auto_enabled",previousAuto)
            if(previousBackend==null)edit.remove("backend")else edit.putString("backend",previousBackend)
            edit.commit()
        }
    }
}

