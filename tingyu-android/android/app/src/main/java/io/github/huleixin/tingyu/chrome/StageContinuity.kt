package io.github.huleixin.tingyu.chrome

import android.graphics.*
import android.graphics.drawable.Drawable
import android.webkit.WebView
import androidx.compose.runtime.State
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import kotlin.math.hypot

// The current scenes paint background + foreground as an inseparable surface. Never
// invent a cover endpoint. Leave the source background running under a feathered reveal.
internal fun sourceInk(p:Float) = (1f-p/.34f).coerceIn(0f,1f)
internal fun stageInk(p:Float) = ((p-.34f)/.66f).coerceIn(0f,1f)
internal fun stageControls(p:Float) = ((p-.56f)/.44f).coerceIn(0f,1f)

private object CoveredDetour : State<Float> { override val value = 1f }

/** The editor takes over from the full Web stage, not its retained native cover page. */
internal fun settingsDetourContinuity(webStageParent: Boolean, detour: Boolean, progress: State<Float>): State<Float>? =
    if (webStageParent) CoveredDetour else if (detour) progress else null

internal fun Modifier.detourSource(progress:State<Float>?):Modifier =
    if(progress==null)this else graphicsLayer { alpha=sourceInk(progress.value) }

internal fun Modifier.revealStage(progress:State<Float>, warming:Boolean, visible:Boolean):Modifier =
    drawWithCache {
        val w=size.width
        val h=size.height
        val radius=hypot(w*.5f,h*.54f).coerceAtLeast(1f)
        val mask=RadialGradient(0f,0f,radius,intArrayOf(Color.BLACK,Color.BLACK,Color.TRANSPARENT),
            floatArrayOf(0f,.58f,1f),Shader.TileMode.CLAMP)
        val matrix=Matrix()
        val paint=Paint().apply { shader=mask;xfermode=PorterDuffXfermode(PorterDuff.Mode.DST_IN) }
        onDrawWithContent {
            val value=stageInk(progress.value)
            when {
                warming && !visible -> drawContent() // covered by the still opaque, live source
                !visible || value<=0f -> Unit
                value>=1f -> drawContent()
                else -> {
                    // One transient alpha mask. No readback, second blur, or WebView layout.
                    val canvas=drawContext.canvas.nativeCanvas
                    val save=canvas.saveLayer(0f,0f,w,h,null)
                    drawContent()
                    matrix.setScale(value*1.74f,value*1.74f)
                    matrix.postTranslate(w*.5f,h*.46f)
                    mask.setLocalMatrix(matrix)
                    canvas.drawRect(0f,0f,w,h,paint)
                    canvas.restoreToCount(save)
                }
            }
        }
    }

// ViewOverlay is recorded by this WebView after its own content, unlike a window-wide
// OnDrawListener which can be triggered by another view alone. This is a draw fence,
// not a guarantee that SurfaceFlinger presented the buffer.
internal class StageDrawFence(private val web: WebView) {
    private var cancel:(()->Unit)?=null
    fun clear(){cancel?.invoke()}
    fun afterDraw(complete:(Boolean)->Unit){
        clear()
        var done=false
        lateinit var marker:Drawable
        lateinit var timeout:Runnable
        fun finish(success:Boolean) {
            if(done)return
            done=true
            cancel=null
            web.removeCallbacks(timeout)
            web.overlay.remove(marker)
            complete(success)
        }
        timeout=Runnable { finish(false) }
        marker=object:Drawable(){
            private var queued=false
            override fun draw(canvas:Canvas) {
                if(!queued && !done){
                    queued=true
                    web.post { finish(true) }
                }
            }
            override fun setAlpha(alpha:Int) {}
            override fun setColorFilter(filter:ColorFilter?) {}
            @Deprecated("Drawable opacity") override fun getOpacity()=PixelFormat.TRANSLUCENT
        }
        cancel={finish(false)}
        marker.setBounds(0,0,web.width,web.height)
        web.overlay.add(marker)
        web.postDelayed(timeout,3000)
        web.postInvalidateOnAnimation()
    }
}

@androidx.compose.runtime.Composable
internal fun Modifier.stageSettingsParent(coverage: State<Float>): Modifier {
    val direction = nativeRouteDirection()
    return graphicsLayer { translationX = direction * size.width * settingsOffset(coverage.value) }
}

@androidx.compose.runtime.Composable
internal fun Modifier.playerSettingsChild(coverage: State<Float>): Modifier {
    val direction = nativeRouteDirection()
    return graphicsLayer { translationX = direction * size.width * (1f - coverage.value) }
}

// Direct entry has no native lyric panel. Both directions use the route clock,
// including a Back that interrupts entry; never borrow the idle panel clock.
internal fun directMiniOpacity(progress: Float) = 1f - playerMotionReveal(progress, 0f, .12f)
