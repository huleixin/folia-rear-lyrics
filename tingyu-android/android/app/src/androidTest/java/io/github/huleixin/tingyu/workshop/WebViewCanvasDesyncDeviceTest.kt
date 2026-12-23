package io.github.huleixin.tingyu.workshop

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.PixelCopy
import android.view.Window
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/** Android graphics-compositor A/B. Test-only, offline, separate from the actual player.
 * A debug host is temporarily populated by a hardware WebView. The test never touches
 * the app's stage registry, user configuration, playback or production manifest.
 */
@RunWith(AndroidJUnit4::class)
class WebViewCanvasDesyncDeviceTest {
    private val inst = InstrumentationRegistry.getInstrumentation()

    private data class Viewport(val window: Window, val inWindow: Rect, val onScreen: Rect)

    @Test fun compareCanvasAfterDomOverlayAndHiddenResume() {
        val context = inst.targetContext
        check(BuildConfig.DEBUG && context.packageName == "io.github.huleixin.tingyu.motiontest")
        check(InstrumentationRegistry.getArguments().getString("canvasProbeScope") == "offline-local-597")
        check(Build.VERSION.SDK_INT >= 26)
        val directory = File(context.filesDir, "qa-canvas-desync").apply { mkdirs() }
        val output = JSONArray()
        for ((name,requested) in listOf("sync" to false,"desync" to true,"sync-repeat" to false)) {
            val intent = Intent().setClassName(context.packageName,
                "io.github.huleixin.tingyu.chrome.PlayerLayoutPreviewActivity")
            ActivityScenario.launch<Activity>(intent).use { scenario ->
                lateinit var web: WebView
                scenario.onActivity { activity ->
                    web = WebView(activity).apply {
                        settings.javaScriptEnabled = true
                        settings.blockNetworkLoads = true
                        settings.allowFileAccess = false
                        settings.allowContentAccess = false
                        setBackgroundColor(Color.rgb(22,40,125))
                    }
                    activity.setContentView(web)
                    web.loadDataWithBaseURL("https://canvas-probe.invalid/", page(requested),
                        "text/html", "UTF-8", null)
                }
                fun eval(script: String): JSONObject? {
                    val ref = AtomicReference<String?>()
                    val latch = CountDownLatch(1)
                    scenario.onActivity { web.evaluateJavascript(script) { raw ->
                        ref.set(raw); latch.countDown()
                    } }
                    check(latch.await(5,TimeUnit.SECONDS)) { "JavaScript timeout $name" }
                    val decoded = JSONTokener(ref.get() ?: "null").nextValue()
                    return (decoded as? String)?.let { JSONObject(it) }
                }
                val deadline = SystemClock.elapsedRealtime()+15_000L
                var observed: JSONObject? = null
                while (SystemClock.elapsedRealtime()<deadline) {
                    observed=eval("window.probe ? JSON.stringify(window.probe.state()) : null")
                    if ((observed?.optInt("frames") ?: 0)>=15&&observed?.optBoolean("visible")==true) break
                    SystemClock.sleep(100)
                }
                checkNotNull(observed)
                check(observed.optInt("frames")>=15&&observed.optBoolean("visible")) { observed.toString() }
                lateinit var viewport: Viewport
                scenario.onActivity { activity ->
                    check(web.isHardwareAccelerated) { "WebView isn't attached to hardware canvas" }
                    check(web.width>0 && web.height>0)
                    val a=IntArray(2);val b=IntArray(2)
                    web.getLocationInWindow(a);web.getLocationOnScreen(b)
                    viewport=Viewport(activity.window,Rect(a[0],a[1],a[0]+web.width,a[1]+web.height),
                        Rect(b[0],b[1],b[0]+web.width,b[1]+web.height))
                }
                val captures=JSONArray()
                // Capture actual Android compositor pixels first; no script readback before this.
                for (sample in 0..2) {
                    SystemClock.sleep(if(sample==0) 160 else 420)
                    val screen=checkNotNull(inst.uiAutomation.takeScreenshot()) { "Android screenshot unavailable" }
                    val screenInfo=stats(screen,viewport.onScreen)
                    File(directory,"$name-screen-$sample.png").outputStream().use{screen.compress(Bitmap.CompressFormat.PNG,100,it)}
                    screen.recycle()
                    val copy=Bitmap.createBitmap(viewport.inWindow.width(),viewport.inWindow.height(),Bitmap.Config.ARGB_8888)
                    val latch=CountDownLatch(1)
                    var result=-1
                    PixelCopy.request(viewport.window,viewport.inWindow,copy,{status->result=status;latch.countDown()},Handler(Looper.getMainLooper()))
                    check(latch.await(5,TimeUnit.SECONDS)) { "PixelCopy timeout" }
                    val copyInfo=if(result==PixelCopy.SUCCESS) {
                        File(directory,"$name-window-$sample.png").outputStream().use{copy.compress(Bitmap.CompressFormat.PNG,100,it)}
                        stats(copy,Rect(0,0,copy.width,copy.height))
                    } else JSONObject.NULL
                    copy.recycle()
                    captures.put(JSONObject().put("screen",screenInfo).put("windowCopy",copyInfo).put("pixelCopyResult",result))
                }
                // Single full Canvas2D readback after all compositor evidence; this can force
                // a backing buffer sync, so never use it to validate what was on screen earlier.
                val receipt=checkNotNull(eval("JSON.stringify(window.probe.readOnce())"))
                output.put(JSONObject().put("name",name).put("requestedDesync",requested)
                    .put("dom",observed).put("captures",captures).put("lastCanvasReadback",receipt))
                scenario.onActivity { web.stopLoading(); (web.parent as? android.view.ViewGroup)?.removeView(web);web.destroy() }
            }
        }
        fun visibleCount(mode: JSONObject): Int {
            val a=mode.getJSONArray("captures")
            return (0 until a.length()).count { a.getJSONObject(it).getJSONObject("screen").optDouble("greenFraction")>.50 }
        }
        val sync=output.getJSONObject(0)
        val desync=output.getJSONObject(1)
        val control=output.getJSONObject(2)
        val validControls=visibleCount(sync)>0 && visibleCount(control)>0
        val supported=desync.getJSONObject("lastCanvasReadback").optJSONObject("attrs")?.optBoolean("desynchronized")==true
        val readbackGreen=desync.getJSONObject("lastCanvasReadback").optDouble("greenFraction")>.30
        val classification=when {
            !validControls -> "inconclusive_control_not_visible"
            !supported -> "inconclusive_desync_not_honored"
            !readbackGreen -> "inconclusive_canvas_readback_absent"
            visibleCount(desync)==0 -> "reproduced_screen_blank_desync_only"
            visibleCount(desync)<3 -> "intermittent_desync_screen_visibility"
            else -> "not_reproduced"
        }
        val report=JSONObject().put("scope","isolated debug Android hardware WebView; synthetic canvas, not physical device")
            .put("webViewPackage",WebView.getCurrentWebViewPackage()?.let{it.packageName+" "+it.versionName})
            .put("androidSdk",Build.VERSION.SDK_INT).put("classification",classification).put("cases",output)
        File(directory,"receipt.json").writeText(report.toString(2))
        println("WorkshopCanvasDesyncProbe: "+report)
        check(validControls) { "Canvas compositor control invalid; see receipt.json" }
    }

    private fun stats(bitmap: Bitmap,rect: Rect): JSONObject {
        var green=0;var blue=0;var yellow=0;var n=0
        for(y in 0 until 20)for(x in 0 until 20) {
            val px=(rect.left+rect.width()*(.30+.40*(x+.5)/20)).toInt().coerceIn(0,bitmap.width-1)
            val py=(rect.top+rect.height()*(.30+.40*(y+.5)/20)).toInt().coerceIn(0,bitmap.height-1)
            val c=bitmap.getPixel(px,py);val r=Color.red(c);val g=Color.green(c);val b=Color.blue(c)
            if(g>150&&r<110&&b<130)green++
            if(b>90&&g<100&&r<100)blue++
            n++
        }
        for(x in 0 until 20){
            val px=(rect.left+rect.width()*(.2+.6*(x+.5)/20)).toInt().coerceIn(0,bitmap.width-1)
            val py=(rect.top+rect.height()*.05).toInt().coerceIn(0,bitmap.height-1)
            val c=bitmap.getPixel(px,py)
            if(Color.red(c)>180&&Color.green(c)>140&&Color.blue(c)<90)yellow++
        }
        return JSONObject().put("greenFraction",green.toDouble()/n).put("blueFraction",blue.toDouble()/n)
            .put("domYellowFraction",yellow/20.0).put("sampleCount",n)
    }

    private fun page(desync: Boolean): String = """
        <!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          html,body{margin:0;width:100%;height:100%;overflow:hidden;background:rgb(22,40,125)}
          #stage{position:absolute;inset:0;visibility:hidden;z-index:1;pointer-events:none}
          canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
          #top,#bottom{position:absolute;left:0;right:0;height:10%;z-index:2;background:rgb(255,216,0);color:#111;text-align:center;display:grid;place-items:center}
          #top{top:0}#bottom{bottom:0}
          #badge{position:absolute;top:16%;right:5%;z-index:3;background:rgba(255,255,255,.65);border-radius:12px;padding:8px}
        </style>
        <div id="stage"><canvas id="c"></canvas></div>
        <div id="top">DOM OVERLAY</div><div id="bottom">CONTROLS</div><div id="badge">Settings closed</div>
        <script>
        (()=>{
          const stage=document.querySelector('#stage'),c=document.querySelector('#c');
          c.width=Math.max(2,Math.round(innerWidth*devicePixelRatio));c.height=Math.max(2,Math.round(innerHeight*devicePixelRatio));
          const ctx=c.getContext('2d',{alpha:true,desynchronized:$desync});
          if(!ctx)throw new Error('Canvas2D missing');
          let frames=0, visible=false, read=false;
          function state(){return {frames,visible,attrs:ctx.getContextAttributes?.()||null,
            css:getComputedStyle(stage).visibility,dpr:devicePixelRatio,w:c.width,h:c.height,domOverlay:!!document.querySelector('#badge')}}
          function frame(){
            frames++;
            ctx.clearRect(0,0,c.width,c.height);
            ctx.fillStyle='rgb(24,220,80)';
            ctx.fillRect(c.width*.18,c.height*.22,c.width*.64,c.height*.56);
            ctx.fillStyle='rgb(253,70,180)';
            ctx.fillRect(c.width*(.20+.10*Math.sin(frames/15)),c.height*.18,c.width*.10,c.height*.025);
            ctx.fillStyle='white';ctx.font='bold '+Math.round(c.width*.035)+'px sans-serif';
            ctx.fillText('CANVAS 2D '+frames,c.width*.22,c.height*.76);
            // Actual DOM settings overlay + hidden stage, then resume; identical between modes.
            if(frames===8){visible=true;stage.style.visibility='visible'}
            requestAnimationFrame(frame);
          }
          window.probe={state,readOnce(){
            if(read)throw new Error('Unexpected second Canvas read');read=true;
            const data=ctx.getImageData(0,0,c.width,c.height).data;let green=0,transparent=0;
            for(let i=0;i<data.length;i+=4){if(data[i+3]===0)transparent++;if(data[i+3]>128&&data[i+1]>150&&data[i]<110&&data[i+2]<130)green++;}
            return Object.assign(state(),{greenFraction:green/(data.length/4),transparentFraction:transparent/(data.length/4)});
          }};
          requestAnimationFrame(frame);
        })()
        </script>
    """.trimIndent()
}
