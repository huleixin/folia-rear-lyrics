package io.github.huleixin.tingyu

import android.app.Presentation
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.json.JSONTokener
import org.junit.Assert.*
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/** Optional, explicitly requested Android simulation. Uses standard app-owned Presentation,
 * real packaged rear page, WebClient and publisher, requires genuine Media3 playback.
 * Does not start or modify the production Shizuku coordinator, capability checks or external hosts.
 * Only reports renderer evidence on the actual extension canvas, never a mock config. */
internal object RearWorkshopRenderProbe {
    fun run() {
        val inst=InstrumentationRegistry.getInstrumentation()
        val context=inst.targetContext
        val marker=File(context.filesDir,"rear-workshop-render-probe.txt")
        marker.writeText("Waiting for existing real rear publisher + Media3 track; no test configuration injected.")
        context.startActivity(Intent(context,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        val stateDeadline=SystemClock.elapsedRealtime()+90_000
        fun actualTrackReady():Boolean {
            val snapshot=JSONObject(RearLyricsState.snapshot(-1))
            val track=snapshot.optJSONObject("track")?:return false
            val config=snapshot.optJSONObject("config")?:return false
            return RearLyricsState.hasConfig() && track.optString("engine")=="media3" &&
                track.optBoolean("playing") && config.optBoolean("hasTrack") &&
                config.optString("activePlaybackContext")=="main" &&
                config.optString("playbackSongKey")==track.optString("songKey")
        }
        while(!actualTrackReady()&&SystemClock.elapsedRealtime()<stateDeadline)SystemClock.sleep(150)
        check(actualTrackReady()){"No genuine rear publisher/Media3 track on this device; transport only, render NOT verified."}
        var reader:ImageReader?=null
        var display:VirtualDisplay?=null
        var presentation:Presentation?=null
        var web:WebView?=null
        try {
            inst.runOnMainSync {
                reader=ImageReader.newInstance(960,540,PixelFormat.RGBA_8888,3).also {
                    it.setOnImageAvailableListener({ r->r.acquireLatestImage()?.close() },Handler(Looper.getMainLooper()))
                }
                val dm=context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
                display=dm.createVirtualDisplay("TingYu QA owned render",960,540,160,reader!!.surface,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY or DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION)
                val d=checkNotNull(display?.display){"Standard app-owned VirtualDisplay unavailable"}
                presentation=Presentation(context,d).also { p->
                    web=WebView(p.context).also { w->
                        w.settings.apply{
                            javaScriptEnabled=true;domStorageEnabled=true;useWideViewPort=true;loadWithOverviewMode=false
                            textZoom=100;allowFileAccess=false;allowContentAccess=false
                            mediaPlaybackRequiresUserGesture=true;mixedContentMode=WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                        }
                        w.setBackgroundColor(android.graphics.Color.BLACK)
                        w.webViewClient=RearLyricsWebClient(context,object:RearLyricsWebClient.Events{
                            override fun ready()=Unit
                            override fun error(message:String)=Unit
                            override fun rendererGone()=Unit
                        })
                    }
                    p.setContentView(web);p.show()
                    web!!.loadUrl("https://rear.folia.local/rear-lyrics.html")
                }
            }
            // Read-only visual evidence from the actual extension canvas in the packaged iframe.
            val script="""(()=>{for(const frame of document.querySelectorAll('iframe')){const d=frame.contentDocument;
              const c=d&&d.querySelector('canvas[data-workshop-stage="ext:wjk.sweet-lyrics"][data-workshop-version]');
              if(!c||!c.hasAttribute('data-workshop-line'))continue;
              const ctx=c.getContext('2d'); if(!ctx||!c.width||!c.height)continue;
              let hash=0,nonzero=0;
              for(let y=0;y<16;y++)for(let x=0;x<16;x++){
                const p=ctx.getImageData(Math.min(c.width-1,Math.floor((x+.5)*c.width/16)),Math.min(c.height-1,Math.floor((y+.5)*c.height/16)),1,1).data;
                for(const v of p)hash=(Math.imul(31,hash)+v)|0;
                if(p[3]&&(p[0]||p[1]||p[2]))nonzero++;
              }
              return JSON.stringify({id:c.dataset.workshopStage,version:c.dataset.workshopVersion,line:c.dataset.workshopLine,
                 word:c.dataset.workshopWord,progress:c.dataset.workshopProgress,audio:c.dataset.workshopAudio,
                 time:c.dataset.workshopLyricTime,width:c.width,height:c.height,pixels:nonzero,hash});
            }return null})()"""
            fun sample():JSONObject? {
                val ref=AtomicReference<String>()
                val done=CountDownLatch(1)
                inst.runOnMainSync {web!!.evaluateJavascript(script){value->ref.set(value);done.countDown()}}
                check(done.await(3,TimeUnit.SECONDS))
                val raw=JSONTokener(ref.get()?:"null").nextValue()
                return if(raw is String)JSONObject(raw)else null
            }
            val renderDeadline=SystemClock.elapsedRealtime()+30_000
            var first:JSONObject?=null
            while(first==null&&SystemClock.elapsedRealtime()<renderDeadline) {
                val p=sample();if(p!=null&&p.optInt("pixels")>0)first=p else SystemClock.sleep(500)
            }
            checkNotNull(first){"No actual stage canvas pixels on app-owned simulated rear surface"}
            SystemClock.sleep(1200)
            val second=checkNotNull(sample())
            assertTrue(second.getInt("pixels")>0)
            assertTrue("Real playback clock must advance",second.getDouble("time")>first.getDouble("time"))
            assertNotEquals("Expected actual pixel change during playback",first.getInt("hash"),second.getInt("hash"))
            marker.writeText(JSONObject().put("scope","standard virtual display, not physical rear coordinator")
                .put("first",first).put("second",second).toString(2))
        } finally {
            inst.runOnMainSync {
                presentation?.dismiss();web?.stopLoading();web?.destroy();display?.release();reader?.close()
            }
        }
    }
}
