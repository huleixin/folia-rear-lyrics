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
class RearWorkshopFourStageRenderDeviceTest {
    @Test fun allFourSignedStagesRenderThroughAppOwnedRearPage()=runBlocking {
        val inst=InstrumentationRegistry.getInstrumentation()
        val context=inst.targetContext
        check(BuildConfig.DEBUG && context.packageName=="io.github.huleixin.tingyu.motiontest")
        val output=File(context.filesDir,"rear-workshop-four-render").apply{mkdirs()}
        val prefs=context.getSharedPreferences("rear_lyrics",0)
        val previousBackend=prefs.getString("backend",null)
        val ids=listOf("ext:cloudy.huanjing","ext:zilux.pixel-journey","ext:folium.moonfall","ext:wjk.sweet-lyrics")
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
        val scenePreludeReceipts=JSONArray()
        val checkPrelude=InstrumentationRegistry.getArguments().getString("rearCheckPrelude")=="true"
        val expectedVersions=InstrumentationRegistry.getArguments().getString("rearExpectedVersions")?.let{raw->val values=raw.split(",").map{it.toInt()};check(values.size==ids.size);ids.zip(values).toMap()}

        val key="workshop-authored-rear-fixture"
        // Author an isolated compatible-output lease through the same ownership API used by
        // the browser audio route. No real player is running and no PCM is claimed.
        val lease="qa-simulated-clock"
        val request="qa-render-request"
        val lineTexts=listOf("Where distant stars remember rain","Across the velvet autumn sky","A moonlit road will lead us home","And morning frees the winter light")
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
            .put("background",JSONObject().put("mode","latent").put("transparent",true))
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
              const pixels=ctx.getImageData(0,0,96,54).data;let hash=2166136261,count=0;
              for(let i=0;i<pixels.length;i++){hash=Math.imul(hash^pixels[i],16777619)>>>0;}
              for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]&&pixels[i]+pixels[i+1]+pixels[i+2]>12)count++;
              const placeholder=d.querySelector("[data-workshop-placeholder]");
              const placeholderVisible=!!(placeholder&&placeholder.getBoundingClientRect().width>0&&placeholder.getBoundingClientRect().height>0&&d.defaultView.getComputedStyle(placeholder).display!=="none");
              return JSON.stringify({placeholderVisible,placeholderText:placeholderVisible?placeholder.textContent:"",id:c.dataset.workshopStage,version:c.dataset.workshopVersion,line:c.dataset.workshopLine,
                word:c.dataset.workshopWord,phase:c.dataset.workshopPhase,progress:c.dataset.workshopProgress,audio:c.dataset.workshopAudio,time:c.dataset.workshopLyricTime,
                width:c.width,height:c.height,nonblack:count,pixelHash:hash.toString(16)});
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
                    test.optInt("nonblack",0)>0&&kotlin.math.abs(test.optDouble("time",-100.0)-t)<.5){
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
                for(id in if(InstrumentationRegistry.getArguments().getString("rearSweetOnly")=="true")listOf("ext:wjk.sweet-lyrics")else ids){
                    assertTrue(store.select("rear",id))
                    assertEquals(id,store.activeStage("rear")?.optJSONObject("manifest")?.optString("id"))
                    if(id=="ext:wjk.sweet-lyrics" && InstrumentationRegistry.getArguments().getString("rearSweetOnly")=="true"){
                        val probeUrl="/__folia_rear/workshop-font?id=ext%3Awjk.sweet-lyrics&version=1&sha256=325bce3f530ffcccdfe672b5a9aede2cd9554b67a0867b93d5bf99278f96f3b4"
                        fun evaluate(script:String):String? {
                            val out=AtomicReference<String>();val done=CountDownLatch(1)
                            inst.runOnMainSync{web!!.evaluateJavascript(script){out.set(it);done.countDown()}}
                            check(done.await(5,TimeUnit.SECONDS));return out.get()
                        }
                        await("Missing actual rear iframe for diagnostic"){evaluate("!!document.querySelector('iframe')?.contentWindow")=="true"}
                        evaluate("""(()=>{let f=document.querySelector('iframe').contentWindow;window.qaFontResult=null;
                            f.fetch("$probeUrl",{cache:'no-store',credentials:'omit'}).then(async r=>{
                                let b=await r.arrayBuffer(),x={status:r.status,mime:r.headers.get('content-type'),length:r.headers.get('content-length'),bytes:b.byteLength};
                                try{x.sha=[...new Uint8Array(await f.crypto.subtle.digest('SHA-256',b))].map(v=>v.toString(16).padStart(2,'0')).join('');}catch(e){x.shaError=String(e)}
                                try{const face=new f.FontFace('QAWorkshopFontProbe',b);await face.load();x.font=face.status;}catch(e){x.fontError=String(e)}
                                window.qaFontResult=JSON.stringify(x);
                            }).catch(e=>window.qaFontResult=JSON.stringify({error:String(e)}));return true})()""")
                        var diagnostic:String?=null
                        await("Font diagnostic missing",10000){val v=evaluate("window.qaFontResult");if(v!=null&&v!="null"){diagnostic=JSONTokener(v).nextValue() as? String;true}else false}
                        File(output,"sweet-font-probe.json").writeText(diagnostic?:"null")
                    }
                    val installedVersion=store.activeStage("rear")!!.getJSONObject("manifest").getInt("versionCode")
                    expectedVersions?.let{assertEquals("Actual selected signed version: $id",it.getValue(id),installedVersion)}
                    if(checkPrelude&&id=="ext:cloudy.huanjing"){
                        val delayed=JSONArray(lines.toString())
                        for(i in 0 until delayed.length()){
                            val line=delayed.getJSONObject(i)
                            line.put("startTime",line.getDouble("startTime")+5).put("endTime",line.getDouble("endTime")+5)
                            val words=line.getJSONArray("words")
                            for(j in 0 until words.length()){
                                val word=words.getJSONObject(j)
                                word.put("startTime",word.getDouble("startTime")+5).put("endTime",word.getDouble("endTime")+5)
                            }
                        }
                        fun prelude(t:Double,lyric:JSONArray,transparent:Boolean,phase:String){
                            config.put("lyrics",JSONObject().put("lines",lyric)).put("background",JSONObject().put("mode","latent").put("transparent",transparent))
                            publish(t,true)
                            var result:JSONObject?=null
                            await("Scene Shift $phase at $t"){
                                val actual=readCanvas(id)
                                if(actual!=null&&actual.optInt("version")==installedVersion&&actual.optInt("line",0)==-1&&actual.optInt("word",0)==-1&&actual.optString("phase")==phase&&actual.optInt("nonblack",0)>0&&kotlin.math.abs(actual.optDouble("time",-100.0)-t)<.5){result=actual;true}else false
                            }
                            val receipt=checkNotNull(result)
                            if(transparent){assertTrue(receipt.optBoolean("placeholderVisible"));assertTrue(receipt.optString("placeholderText").contains("Original authored rear fixture"))}
                            assertEquals("unavailable",receipt.optString("audio"))
                            scenePreludeReceipts.put(receipt)
                            screenshot("scene-${phase}-${t.toInt()}s",t)
                        }
                        prelude(0.0,JSONArray(),false,"paper-no-lyrics")
                        prelude(3.0,delayed,false,"paper-prelude")
                        assertTrue(store.parameter("rear",id,"transparentBackground",true))
                        prelude(3.0,delayed,true,"transparent-prelude")
                        val delayedFirst=frame(id,5.6,0);screenshot("scene-delayed-first-5s",5.6)
                        assertEquals(installedVersion,delayedFirst.optInt("version"));assertFalse(delayedFirst.optBoolean("placeholderVisible"));scenePreludeReceipts.put(delayedFirst)
                        assertTrue(store.parameter("rear",id,"transparentBackground",false))
                        config.put("lyrics",JSONObject().put("lines",lines)).put("background",JSONObject().put("mode","latent").put("transparent",true));publish(1.6,true)
                    }
                    val first=frame(id,1.6,0);screenshot(id.substringAfter(':')+"-line1",1.6)
                    val second=frame(id,8.1,1);screenshot(id.substringAfter(':')+"-line2",8.1)
                    assertEquals(installedVersion,first.optInt("version"));assertEquals(installedVersion,second.optInt("version"))
                    assertNotEquals("Actual canvas pixels did not change: $id",first.getString("pixelHash"),second.getString("pixelHash"))
                    assertEquals("Fixture has no PCM, must not claim audio", "unavailable",first.optString("audio"))
                    assertEquals("unavailable",second.optString("audio"))
                    receipts.put(JSONObject().put("stage",id).put("first",first).put("second",second))
                    File(output,"partial-report.json").writeText(receipts.toString(2))
                    assertTrue(store.clear("rear"))
                    publish(9.0)
                    await("Unloaded stage still mounted: $id"){readCanvas(id)==null}
                }
                ids.forEach{store.remove(it)}
                await("Fixture packages not removed"){val arr=store.state.value.optJSONArray("installed");arr==null||(0 until arr.length()).none{arr.optJSONObject(it)?.optJSONObject("manifest")?.optString("id") in ids}}
            }
            File(output,"report.json").writeText(JSONObject().put("scope","actual Android app-owned virtual display; authored simulated clock/lyrics, no Media3/physical rear/PCM")
                .put("passes",receipts.length()).put("stages",receipts).put("scenePrelude",scenePreludeReceipts).toString(2))
            assertEquals(if(InstrumentationRegistry.getArguments().getString("rearSweetOnly")=="true")1 else 4,receipts.length())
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
