package io.github.huleixin.tingyu.chrome

import android.graphics.Canvas as PlatformCanvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.platform.LocalView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import org.json.JSONObject
import kotlin.math.*

// One local clock per visible editor, independent of playback. Only draw reads the ticker.
// Never punch a hole through a transitioning page for an ordinary settings sample.
internal class SampleClock {
    private var last = 0L
    var seconds = 0f
        private set
    fun suspendClock() { last = 0L }
    fun frame(now: Long, duration: Float): Float {
        if (last != 0L && now > last) seconds = (seconds + (now-last)/1e9f) % duration.coerceAtLeast(1f)
        last = now
        return seconds
    }
}

private fun JSONObject.number(key:String, fallback:Float, min:Float=0f, max:Float=1f) =
    optDouble(key, fallback.toDouble()).takeIf { it.isFinite() }?.toFloat()?.coerceIn(min,max) ?: fallback

internal class StageSample(val data:JSONObject) {
    val session=data.optInt("session")
    val request=data.optInt("request")
    val mode=data.optString("mode","classic")
    val text=data.optString("text")
    val play=data.optBoolean("audition")
    val ready=play && data.optBoolean("ready")
    val paused=data.optBoolean("paused")
    val still=data.optBoolean("staticMode") || mode=="still"
    val duration=data.number("duration",14f,1f,120f)
    val title=data.optString("label")
    val caption=data.optString("caption")
    val lines=data.optJSONArray("lines")?.let { lines ->
        List(lines.length().coerceAtMost(32)) { lines.optJSONObject(it) }.filterNotNull()
    }.orEmpty()
}

private class SampleInk(private val sample:StageSample, val w:Float, val h:Float, val density:Float) {
    private val data=sample.data
    private val options=data.optJSONObject("params") ?: JSONObject()
    private val mode=sample.mode
    private val paint=Paint(Paint.ANTI_ALIAS_FLAG)
    private val unit=min(w/340f,h/208f)
    private val foreground=sampleColor("primary", Color.WHITE)
    private val backdrop=sampleColor("backdrop",0xff252831.toInt())
    private val accent=sampleColor("accent",0xffb7cdc7.toInt())
    private val secondary=sampleColor("secondary",0xffc8cad0.toInt())
    private val opacity=data.number("opacity",1f)
    private val bgOpacity=data.number("bgOpacity",.75f)
    private val translationColor=sampleColor("subColor",foreground)
    private val name=data.optString("background")
    private val vignette=data.optBoolean("vignette",true)
    private val geometry=data.optBoolean("geometry",true)
    private val glow=RadialGradient(0f,0f,w*.68f,secondary,secondary and 0xffffff,Shader.TileMode.CLAMP)
    private val tint=RadialGradient(0f,0f,w*.61f,accent,accent and 0xffffff,Shader.TileMode.CLAMP)
    private val shade=RadialGradient(w*.5f,h*.5f,w*.69f,0,0xa5000000.toInt(),Shader.TileMode.CLAMP)
    private val grid=FloatArray(2*38*28).also { points->
        for (i in 0 until points.size/2) {
            points[i*2]=w*(i%38+.5f)/38
            points[i*2+1]=h*(i/38+.5f)/28
        }
    }
    private fun sampleColor(k:String,default:Int) = try { data.optString(k).takeIf { it.isNotBlank() }?.let { Color.parseColor(it) } ?: default } catch (_:IllegalArgumentException){ default }
    private fun font(key:String,weight:Int):Typeface {
        val type=when(data.optString(key)){
            "serif"->Typeface.SERIF
            "mono"->Typeface.MONOSPACE
            else->Typeface.SANS_SERIF
        }
        return if (Build.VERSION.SDK_INT>=28) Typeface.create(type,weight.coerceIn(1,1000),false)
            else Typeface.create(type,if(weight>=600) Typeface.BOLD else Typeface.NORMAL)
    }
    private val primary=font("font",data.optInt("weight",700))
    private val sub=font("subFont",500)
    private val baseSize=unit*30f*data.number("fontScale",1f,.35f,3f)
    private val subtitleSize=unit*12f*data.number("subtitleScale",1f,.35f,3f)
    private val entries=sample.lines.map { line ->
        Row(line.optString("body"),line.optString("translation"),line.optString("harmony"),
            line.number("start",0f,0f,120f),line.number("end",sample.duration,0f,120f),line)
    }
    private inner class Row(val body:String,val translation:String,val harmony:String,val start:Float,val end:Float,record:JSONObject) {
        val words=record.optJSONArray("words")
        val width:Float
        val positions:FloatArray
        init {
            paint.typeface=primary
            paint.textSize=baseSize
            width=paint.measureText(body)
            positions=FloatArray((words?.length() ?: 0)+1)
            var n=0
            for(i in 1..positions.lastIndex){
                n=(n+(words?.optJSONArray(i-1)?.optString(0)?.length ?: 0)).coerceAtMost(body.length)
                positions[i]=paint.measureText(body,0,n)
            }
        }
        fun cursor(seconds:Float):Float {
            val list=words
            if(list==null || list.length()==0) return width*((seconds-start)/max(.01f,end-start)).coerceIn(0f,1f)
            for(i in 0 until list.length()){
                val word=list.optJSONArray(i) ?: continue
                val a=word.optDouble(1).toFloat()
                val b=word.optDouble(2).toFloat()
                if(seconds<b)return positions[i]+(positions[i+1]-positions[i])*((seconds-a)/max(.001f,b-a)).coerceIn(0f,1f)
            }
            return width
        }
    }
    private fun fill(color:Int, alpha:Float=1f) {
        paint.shader=null
        paint.color=color
        paint.alpha=(alpha.coerceIn(0f,1f)*255).roundToInt()
    }
    private fun drawGlow(canvas:PlatformCanvas,shader:Shader,x:Float,y:Float,s:Float,a:Float) {
        canvas.save()
        canvas.translate(x,y)
        canvas.scale(s,s)
        paint.shader=shader
        paint.alpha=(a*255f).toInt().coerceIn(0,255)
        canvas.drawRect(-w,-h-w,w,h+w,paint)
        canvas.restore()
    }
    private fun background(canvas:PlatformCanvas,t:Float){
        canvas.drawColor(backdrop)
        val wave=t*(if(name=="nomand") .81f else .47f)
        drawGlow(canvas,glow,w*(.40f+.32f*sin(wave)),h*(.36f+.31f*cos(.68f*wave)),1.32f,bgOpacity*.84f)
        drawGlow(canvas,tint,w*(.65f+.22f*cos(wave)),h*(.67f+.29f*sin(.8f*wave)),1.1f,bgOpacity*.67f)
        if(geometry){
            fill(foreground,.16f)
            paint.strokeWidth=unit*1.05f
            canvas.drawPoints(grid,paint)
        }
        if (vignette){
            paint.shader=shade
            paint.alpha=184
            canvas.drawRect(0f,0f,w,h,paint)
        }
        fill(Color.BLACK,.15f)
        canvas.drawRect(0f,0f,w,h,paint)
    }
    private fun motifs(canvas:PlatformCanvas, t:Float){
        when(mode){
            "hanabi","fume","nebbia","monet","tempera","lumiere" -> {
                for(i in 0 until 26){
                    val f=(i*.618f+t*.33f)%1f
                    val theta=i*2.4f
                    val burst=mode=="hanabi"
                    val x=if(burst) w*(.5f+.47f*f*cos(theta)) else w*((i*.618f+.1f*sin(theta+t*.8f)+1)%1f)
                    val y=if(burst) h*(.45f+.57f*f*sin(theta)) else h*(1f-f)
                    if(mode=="nebbia" || mode=="fume" || mode=="tempera" || mode=="monet")
                        drawGlow(canvas,if(i%2==0)tint else glow,x,y,.2f+.22f*f,.28f*sin(3.14f*f))
                    else {
                        fill(if(i%2==0)accent else foreground,sin(3.14f*f)*.65f)
                        canvas.drawCircle(x,y,(if(burst)1.6f else 3.5f)*unit,paint)
                    }
                }
            }
            "machi","diorama","cadenza" -> for (i in 0..22){
                fill(if(i%3==0)accent else secondary,.24f)
                val x=(i*.05f+.014f*t)%1.1f*w
                canvas.drawRect(x-.05f*w,h*(.78f+.11f*cos(i*15f)),x,h,paint)
            }
            "claddagh","partita" -> {
                canvas.save()
                canvas.rotate(options.number("ellipseTiltDeg",-14f,-90f,90f),w*.5f,h*.5f)
                paint.style=Paint.Style.STROKE
                paint.strokeWidth=unit
                for(i in 0..2){
                    fill(foreground,.32f-i*.07f)
                    val r=(.33f+.08f*i+.02f*cos(t))*options.number("radiusScale",1f,.4f,2f)
                    canvas.drawOval(w*(.5f-r),h*(.5f-r*.6f),w*(.5f+r),h*(.5f+r*.6f),paint)
                }
                paint.style=Paint.Style.FILL
                canvas.restore()
            }
        }
    }
    private fun line(canvas:PlatformCanvas,value:String,y:Float,size:Float,alpha:Float,color:Int=foreground){
        if(value.isBlank())return
        paint.typeface=sub
        paint.textSize=size
        paint.textSize*=min(1f,w*.9f/max(1f,paint.measureText(value)))
        paint.textAlign=Paint.Align.CENTER
        fill(color,alpha)
        canvas.drawText(value,w*.5f,y,paint)
    }
    fun draw(canvas:PlatformCanvas,seconds:Float){
        val t=if(sample.still)0f else seconds
        background(canvas,t)
        motifs(canvas,t)
        if(entries.isEmpty())return
        val index=entries.indexOfLast { seconds>=it.start }.coerceAtLeast(0)
        val entry=entries[index]
        val cursor=entry.cursor(seconds)
        val y=h*(.50f+.025f*sin(t*2.2f))
        canvas.save()
        val angle=when(mode){
            "tilt"-> -13f
            "classic"-> -5f+7f*sin(t*1.1f)
            "pendolo"-> 15f*sin(t*1.7f)
            "metaphor"->5f*cos(t*1.4f)
            else->0f
        }
        canvas.rotate(angle,w*.5f,y)
        val x=if(entry.width<=w*.9f)(w-entry.width)*.5f
            else (w*.50f-cursor).coerceIn(w*.94f-entry.width,w*.06f)
        paint.typeface=primary
        paint.textSize=baseSize
        paint.textAlign=Paint.Align.LEFT
        fill(foreground,opacity*.32f)
        canvas.drawText(entry.body,x,y,paint)
        canvas.clipRect(0f,0f,x+cursor,h)
        fill(foreground,opacity)
        canvas.drawText(entry.body,x,y,paint)
        canvas.restore()
        if(mode=="cappella") line(canvas,"♫   ♪   ♬",h*.31f,19f*unit,opacity,accent)
        if(data.optBoolean("showHarmony",true))line(canvas,entry.harmony,h*.62f,subtitleSize,opacity*.92f)
        if(data.optBoolean("showTranslation",true))line(canvas,entry.translation,h*.73f,subtitleSize,
            data.number("subtitleOpacity",.7f),translationColor)
        if(mode=="sonnet"||mode=="still")line(canvas,entries[(index+1)%entries.size].body,h*.86f,subtitleSize,.42f)
    }
}

@Composable
internal fun NativeStageSample(sample:StageSample) {
    val owner=LocalLifecycleOwner.current
    val view=LocalView.current
    val clock=remember(sample.session,sample.text){ SampleClock() }
    var visible by remember { mutableStateOf(false) }
    var time by remember(clock){mutableFloatStateOf(clock.seconds)}
    val active=visible && !sample.paused
    LaunchedEffect(active,clock,owner){
        if(active)owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED){
            try {
                while(true)withFrameNanos { now -> time=clock.frame(now,sample.duration) }
            } finally { clock.suspendClock() }
        }
    }
    val scene=remember(sample.session){System.nanoTime()}
    val request=remember(sample){System.nanoTime()}
    val trace=NavigationTiming.enabled()
    DisposableEffect(scene) {
        if(trace)settingsTrace("sample-start","session" to sample.session,"scene" to scene)
        onDispose { if(trace)settingsTrace("sample-release","session" to sample.session,"scene" to scene) }
    }
    val issued=remember(request){booleanArrayOf(false)}
    val current by rememberUpdatedState(request)
    val cached=remember(sample){arrayOfNulls<SampleInk>(1)}
    Canvas(Modifier.fillMaxSize().onGloballyPositioned { visible = !it.boundsInWindow().isEmpty }) {
        if(size.width<=0 || size.height<=0)return@Canvas
        val ink=cached[0]?.takeIf { it.w==size.width && it.h==size.height && it.density==density }
            ?: SampleInk(sample,size.width,size.height,density).also { cached[0]=it }
        ink.draw(drawContext.canvas.nativeCanvas,time)
        if(trace && !issued[0]){
            issued[0]=true
            settingsTrace("sample-draw","session" to sample.session,"scene" to scene,"request" to request,"mode" to sample.mode)
            if(Build.VERSION.SDK_INT>=29 && view.isHardwareAccelerated) {
                view.viewTreeObserver.registerFrameCommitCallback {
                    if(current==request)settingsTrace("sample-buffer-commit","session" to sample.session,"scene" to scene,"request" to request)
                }
            }
        }
    }
}
