package io.github.huleixin.tingyu

import android.app.Presentation
import android.content.Context
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.workshop.WorkshopInstrumentationFixture
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** Actual app-owned rear WebClient + packaged outer page/iframe on standard virtual display.
 * Authored test-only timed lyrics and clock, NO simulated hardware support/Media3 owner or PCM claim.
 * No production renderer props injected; the real native state endpoint and signed store are used. */
@RunWith(AndroidJUnit4::class)
class RearWorkshopSecondBatchRenderDeviceTest {
    @Test fun allSecondBatchSignedStagesRenderThroughAppOwnedRearPage()=runBlocking {
        val inst=InstrumentationRegistry.getInstrumentation()
        val context=inst.targetContext
        check(BuildConfig.DEBUG && context.packageName=="io.github.huleixin.tingyu.motiontest")
        val output=File(context.filesDir,"rear-workshop-second-batch-render").apply{mkdirs()}
        val prefs=context.getSharedPreferences("rear_lyrics",0)
        val previousBackend=prefs.getString("backend",null)
        val ids=listOf("ext:tingyu.hz52","ext:tingyu.iron-time","ext:tingyu.word-tide","ext:tingyu.vinyl")
        // Native Media3 remains authoritative: never overwrite an actual owner's track in test.
        // RearNativeTrack.snapshot() always returns a heartbeat object even with engine=none.
        // A stopped session must have no active output, no song and no playing owner.
        val owner=RearNativeTrack.snapshot()
        check(owner.optString("engine")=="none"&&owner.optString("outputSessionId").isBlank()&&owner.optString("songKey").isBlank()&&!owner.optBoolean("playing")){"Stop playback in isolated motiontest before authored clock simulation."}
        val stateFields=listOf("config","clock","audio","uploadedFont","revision","styleStamp","styledConfig","styledSource","manualQuality")
            .map{RearLyricsState::class.java.getDeclaredField(it).apply{isAccessible=true}}
        val previousState=synchronized(RearLyricsState::class.java){stateFields.map{it.get(null)}}
        var reader:ImageReader?=null
        var display:VirtualDisplay?=null
        var presentation:Presentation?=null
        var web:WebView?=null
        val wantCapture=AtomicBoolean(false)
        val screen=AtomicReference<Bitmap?>()
        val error=AtomicReference<String?>()
        val receipts=JSONArray()
        val fidelity=InstrumentationRegistry.getArguments().getString("workshopFixtureScope")=="second-batch-v2"
        check(fidelity||InstrumentationRegistry.getArguments().getString("workshopFixtureScope")=="second-batch-v1")
        val expectedVersions=ids.associateWith{if(fidelity)2 else 1}

        val key="workshop-second-batch-authored-rear-fixture"
        // Author an isolated compatible-output lease through the same ownership API used by
        // the browser audio route. No real player is running and no PCM is claimed.
        val lease="qa-simulated-clock"
        val request="qa-render-request"
        val lineTexts=listOf("晨光轻轻 穿过树林","Across a violet paper sky","晚风吹散 远山薄雾","The window frames a silver dawn")
        val lines=JSONArray()
        lineTexts.forEachIndexed { i,text ->
            val start=i*6.0;val parts=text.split(" ");val words=JSONArray()
            parts.forEachIndexed{j,word->
                val begin=start+j*(5.3/parts.size)
                words.put(JSONObject().put("text",(if(j>0)" " else "")+word).put("startTime",begin)
                    .put("endTime",begin+(5.3/parts.size)*.95))
            }
            lines.put(JSONObject().put("fullText",text).put("startTime",start).put("endTime",start+5.5)
                .put("words",words).put("translation","Authored QA subtitle ${i+1}").put("romanization",""))
        }
        val theme=JSONObject().put("name","QA actual host default").put("backgroundColor","#09090b")
            .put("primaryColor","#f4f4f5").put("accentColor","#f4f4f5").put("secondaryColor","#71717a")
            .put("fontStyle","sans").put("animationIntensity","normal")
        val config=JSONObject().put("activePlaybackContext","main").put("stageSource",JSONObject.NULL)
            .put("hasTrack",true).put("song",JSONObject().put("id",key).put("name","Original authored rear fixture"))
            .put("songArtist","QA authored").put("songAlbum",JSONObject.NULL).put("coverUrl",JSONObject.NULL)
            .put("playbackSongKey",key).put("playbackSessionId",lease).put("playbackEpoch",RearNativeTrack.epoch())
            .put("lyrics",JSONObject().put("lines",lines)).put("theme",theme).put("subtitleTheme",theme)
            .put("isDaylight",false).put("visualizerMode","classic").put("visualizerFrameRate",30)
            .put("background",JSONObject().put("mode","latent").put("transparent",false))
            .put("lyricsFontScale",1.0).put("subtitleFontScale",1.0).put("visualizerOpacity",1.0)
            .put("subtitleOverlayOpacity",0.6).put("staticMode",false).put("hideTranslationSubtitle",false)
            .put("showSubtitleTranslation",true).put("subtitleContentMode","translation")
            .put("seed",key).put("visualAssetsReady",true).put("rearTapControls",false).put("updatedAt",System.currentTimeMillis())
        fun clock(t:Double)=JSONObject().put("currentTime",t).put("duration",24.0).put("playerState","PAUSED")
            .put("sentAtMs",System.currentTimeMillis()).put("playbackRate",1.0).put("timelineId",key)
            .put("discontinuity","fixture-$t").put("playbackSongKey",key).put("playbackSessionId",lease).put("playbackEpoch",RearNativeTrack.epoch()).put("requestId",request)
        // No fabricated spectrum. Actual renderer should explicitly report unavailable.
        val audio=JSONObject().put("audioPower",0).put("bands",JSONObject().put("bass",0).put("lowMid",0)
            .put("mid",0).put("vocal",0).put("treble",0)).put("spectrum",JSONArray()).put("sentAtMs",System.currentTimeMillis())
        fun publish(t:Double,first:Boolean=false){
            RearNativeTrack.onCompatibleClock(lease,key,request,com.getcapacitor.JSObject().apply{put("positionMs",(t*1000).toLong());put("capturedAtMs",System.currentTimeMillis());put("rate",1);put("playing",false);put("buffering",false);put("durationMs",24_000)})
            val packet=JSONObject().put("clock",clock(t))
            if(first)packet.put("config",config).put("audio",audio)
            RearLyricsState.update(packet)
        }
        fun await(description:String,timeoutMs:Long=30_000,predicate:()->Boolean){
            val end=SystemClock.elapsedRealtime()+timeoutMs
            while(!predicate()&&SystemClock.elapsedRealtime()<end)SystemClock.sleep(100)
            check(predicate()){description+ (error.get()?.let{"; renderer error=$it"}?:"")}
        }
        fun readCanvas(id:String):JSONObject?{
            // Read-only receipt + actual canvas pixels (scaled only for diagnostic hash), not DOM/prop injection.
            val quoted=JSONObject.quote(id)
            val script="""(()=>{for(const frame of document.querySelectorAll('iframe')){
              const d=frame.contentDocument; if(!d)continue;
              const c=[...d.querySelectorAll('canvas[data-workshop-stage][data-workshop-version]')].find(x=>x.dataset.workshopStage===$quoted);
              if(!c||!c.hasAttribute('data-workshop-line')||!c.width||!c.height)continue;
              const small=document.createElement('canvas');small.width=96;small.height=54;
              const ctx=small.getContext('2d');ctx.drawImage(c,0,0,96,54);
              const pixels=ctx.getImageData(0,0,96,54).data;let hash=2166136261,count=0,leftOpaque=0,rightOpaque=0,opaque=0;
              for(let i=0;i<pixels.length;i++){hash=Math.imul(hash^pixels[i],16777619)>>>0;}
              for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]&&pixels[i]+pixels[i+1]+pixels[i+2]>12)count++;
                if(pixels[i+3]>=250){opaque++;const x=(i/4)%96;if(x<24)leftOpaque++;if(x>=72)rightOpaque++;}}
              const bounds=c.getBoundingClientRect();
              const owners=[...document.querySelectorAll('iframe')].flatMap(f=>[...(f.contentDocument?.querySelectorAll('canvas[data-workshop-stage]')||[])]).map(x=>x.dataset.workshopStage);
              const placeholder=d.querySelector("[data-workshop-placeholder]");
              const placeholderVisible=!!(placeholder&&placeholder.getBoundingClientRect().width>0&&placeholder.getBoundingClientRect().height>0&&d.defaultView.getComputedStyle(placeholder).display!=="none");
              return JSON.stringify({placeholderVisible,placeholderText:placeholderVisible?placeholder.textContent:"",id:c.dataset.workshopStage,version:c.dataset.workshopVersion,line:c.dataset.workshopLine,
                word:c.dataset.workshopWord,phase:c.dataset.workshopPhase,progress:c.dataset.workshopProgress,audio:c.dataset.workshopAudio,time:c.dataset.workshopLyricTime,
                width:c.width,height:c.height,nonblack:count,pixelHash:hash.toString(16),
                leftOpaque,rightOpaque,opaque,owners,canvasLeft:bounds.left,canvasTop:bounds.top,
                canvasWidth:bounds.width,canvasHeight:bounds.height,viewportWidth:d.documentElement.clientWidth,viewportHeight:d.documentElement.clientHeight});
            }return null;})()"""
            val result=AtomicReference<String>()
            val done=CountDownLatch(1)
            inst.runOnMainSync {web!!.evaluateJavascript(script){value->result.set(value);done.countDown()}}
            check(done.await(5,TimeUnit.SECONDS))
            val raw=JSONTokener(result.get()?:"null").nextValue()
            return if(raw is String)JSONObject(raw) else null
        }
        fun frame(id:String,t:Double,expectedLine:Int):JSONObject{
            publish(t)
            var result:JSONObject?=null
            await("Missing actual render $id at $t") {
                val test=readCanvas(id)
                if(test!=null&&test.optInt("line",-1)==expectedLine&&test.optInt("word",-1)>=0&&
                    (fidelity||test.optInt("nonblack",0)>0)&&test.optJSONArray("owners")?.length()==1&&!test.optBoolean("placeholderVisible")&&kotlin.math.abs(test.optDouble("time",-100.0)-t)<.5){
                    result=test;true
                }else false
            }
            return checkNotNull(result)
        }
        fun screenshot(name:String,t:Double){
            screen.getAndSet(null)?.recycle();wantCapture.set(true)
            publish(t+.03)
            inst.runOnMainSync{web?.invalidate()}
            await("Virtual display did not produce a capture for $name",5_000){screen.get()!=null}
            val bitmap=checkNotNull(screen.getAndSet(null));try{
                var colorful=0
                for(y in 0 until 12)for(x in 0 until 20){
                    val px=bitmap.getPixel((x+.5).times(bitmap.width/20.0).toInt().coerceAtMost(bitmap.width-1),
                        (y+.5).times(bitmap.height/12.0).toInt().coerceAtMost(bitmap.height-1))
                    if(((px shr 16) and 255)+((px shr 8) and 255)+(px and 255)>16)colorful++
                }
                check(colorful>0){"Captured display is black ($name)"}
                File(output,"$name.png").outputStream().use{check(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            }finally{bitmap.recycle()}
        }
        try{
            prefs.edit().putString("backend","shizuku").commit()
            WorkshopInstrumentationFixture.install(inst,entitled={true}).use{session->
                val store=session.store
                store.refresh();await("Signed catalogue unavailable"){store.state.value.optBoolean("catalogFresh")}
                ids.forEach{id->store.install(id);await("Signed install unavailable: $id"){
                    val arr=store.state.value.optJSONArray("installed")
                    arr!=null&&(0 until arr.length()).any{arr.optJSONObject(it)?.optJSONObject("manifest")?.optString("id")==id}
                }}
                RearNativeTrack.compatible(lease,key,request)
                config.put("playbackEpoch",RearNativeTrack.epoch())
                publish(1.6,true)
                inst.runOnMainSync{
                    reader=ImageReader.newInstance(960,540,PixelFormat.RGBA_8888,3).also{
                        it.setOnImageAvailableListener({r->
                            val image=r.acquireLatestImage()?:return@setOnImageAvailableListener
                            image.use{im->
                                if(wantCapture.compareAndSet(true,false)){
                                    runCatching {
                                        val plane=im.planes[0]
                                        check(plane.pixelStride==4)
                                        // ImageReader row padding may be omitted from the last row;
                                        // copy only real width instead of assuming padded buffer capacity.
                                        val source=plane.buffer.duplicate()
                                        val rowBytes=im.width*plane.pixelStride
                                        val packed=java.nio.ByteBuffer.allocateDirect(rowBytes*im.height)
                                        for(y in 0 until im.height){
                                            val row=source.duplicate();row.position(y*plane.rowStride)
                                            row.limit(y*plane.rowStride+rowBytes);packed.put(row)
                                        }
                                        packed.flip()
                                        val result=Bitmap.createBitmap(im.width,im.height,Bitmap.Config.ARGB_8888)
                                        result.copyPixelsFromBuffer(packed)
                                        screen.getAndSet(result)?.recycle()
                                    }.onFailure{error.set("Virtual display capture: "+it.javaClass.simpleName)}
                                }
                            }
                        },Handler(Looper.getMainLooper()))
                    }
                    val dm=context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
                    display=dm.createVirtualDisplay("TingYu isolated authored rear fixture",960,540,160,reader!!.surface,
                        DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY or DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION)
                    presentation=Presentation(context,checkNotNull(display?.display)).also{p->
                        web=WebView(p.context).also{w->
                            w.settings.apply{javaScriptEnabled=true;domStorageEnabled=true;useWideViewPort=true;loadWithOverviewMode=false;
                                textZoom=100;allowFileAccess=false;allowContentAccess=false;mediaPlaybackRequiresUserGesture=true;
                                mixedContentMode=WebSettings.MIXED_CONTENT_ALWAYS_ALLOW}
                            w.setBackgroundColor(android.graphics.Color.BLACK)
                            w.webViewClient=RearLyricsWebClient(context,object:RearLyricsWebClient.Events{
                                override fun ready()=Unit
                                override fun error(message:String){error.set(message)}
                                override fun rendererGone(){error.set("renderer gone")}
                            })
                        }
                        p.setContentView(web);p.show();web!!.loadUrl("https://rear.folia.local/rear-lyrics.html")
                    }
                }
                for(id in ids){
                    assertTrue(store.select("rear",id))
                    assertEquals(id,store.activeStage("rear")?.optJSONObject("manifest")?.optString("id"))
                    val installedVersion=store.activeStage("rear")!!.getJSONObject("manifest").getInt("versionCode")
                    assertEquals("Actual selected signed version: $id",expectedVersions.getValue(id),installedVersion)
                    val first=frame(id,1.6,0);screenshot(id.substringAfter(':')+"-line1",1.6)
                    val second=frame(id,8.1,1);screenshot(id.substringAfter(':')+"-line2",8.1)
                    assertEquals(installedVersion,first.optInt("version"));assertEquals(installedVersion,second.optInt("version"))
                    if(fidelity){
                        // The reviewed original may use DOM text and independent GL layers, not one Canvas2D surface.
                        val screenshotA=File(output,id.substringAfter(':')+"-line1.png").readBytes()
                        val screenshotB=File(output,id.substringAfter(':')+"-line2.png").readBytes()
                        assertFalse("Actual combined rear frame unchanged: $id",screenshotA.contentEquals(screenshotB))
                        if(id=="ext:tingyu.iron-time"){
                            // Dark source backdrop can be opaque yet show no metallic lyric. Verify the
                            // *composited DOM+Canvas* contains the CJK active word after cold paused resize.
                            fun brightText(bytes:ByteArray):Int {
                                val bm=android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size)!!
                                return try {
                                    val pixels=IntArray(bm.width*bm.height)
                                    bm.getPixels(pixels,0,bm.width,0,0,bm.width,bm.height)
                                    pixels.count{c->android.graphics.Color.red(c)>90&&android.graphics.Color.green(c)>90&&android.graphics.Color.blue(c)>90}
                                } finally {bm.recycle()}
                            }
                            assertTrue("Cold paused CJK word is visibly rendered",brightText(screenshotA)>150)
                            assertTrue("Retimed paused English word is visibly rendered",brightText(screenshotB)>10)
                        }
                    }else assertNotEquals("Actual canvas pixels did not change: $id",first.getString("pixelHash"),second.getString("pixelHash"))
                    File(output,"latest-render-${id.substringAfter(':')}.json").writeText(JSONArray().put(first).put(second).toString(2))
                    for(receipt in listOf(first,second)){
                        assertEquals("Fixture has no PCM, must not claim audio", "unavailable",receipt.optString("audio"))
                        assertFalse("No placeholder over fully rendered lyrics: $id",receipt.optBoolean("placeholderVisible"))
                        assertEquals("Exactly one owned workshop canvas: $id",1,receipt.getJSONArray("owners").length())
                        assertEquals(id,receipt.getJSONArray("owners").getString(0))
                        if(!fidelity)assertTrue("Full backdrop has opaque pixels on both camera and lyric sides: $id",receipt.optInt("leftOpaque")>=1250&&receipt.optInt("rightOpaque")>=1250)
                        if(!fidelity)assertTrue("Backdrop covers whole raster: $id",receipt.optInt("opaque")>=5100)
                        if(!fidelity)assertTrue("Canvas fills viewport: $id",kotlin.math.abs(receipt.getDouble("canvasWidth")-receipt.getDouble("viewportWidth"))<=2&&
                            kotlin.math.abs(receipt.getDouble("canvasHeight")-receipt.getDouble("viewportHeight"))<=2&&
                            kotlin.math.abs(receipt.getDouble("canvasLeft"))<=2&&kotlin.math.abs(receipt.getDouble("canvasTop"))<=2)
                    }
                    receipts.put(JSONObject().put("stage",id).put("first",first).put("second",second))
                    File(output,"partial-report.json").writeText(receipts.toString(2))
                    val prior=ids.getOrNull(ids.indexOf(id)-1)
                    if(prior!=null)await("Old stage still mounted after transition: $prior -> $id"){readCanvas(prior)==null}
                }
                assertTrue(store.clear("rear"))
                publish(9.0)
                await("Unloaded stage still mounted"){ids.all{readCanvas(it)==null}}
                ids.forEach{store.remove(it)}
                await("Fixture packages not removed"){val arr=store.state.value.optJSONArray("installed");arr==null||(0 until arr.length()).none{arr.optJSONObject(it)?.optJSONObject("manifest")?.optString("id") in ids}}
            }
            File(output,"report.json").writeText(JSONObject().put("scope","actual Android app-owned virtual display; authored simulated clock/lyrics, no Media3/physical rear/PCM")
                .put("passes",receipts.length()).put("stages",receipts).toString(2))
            assertEquals(4,receipts.length())
        }finally{
            RearNativeTrack.releaseCompatible(lease)
            wantCapture.set(false)
            inst.runOnMainSync{presentation?.dismiss();web?.stopLoading();web?.destroy();display?.release();reader?.close()}
            screen.getAndSet(null)?.recycle()
            synchronized(RearLyricsState::class.java){stateFields.forEachIndexed{index,field->field.set(null,previousState[index])}}
            val restore=prefs.edit();if(previousBackend==null)restore.remove("backend")else restore.putString("backend",previousBackend);restore.commit()
        }
    }
}
