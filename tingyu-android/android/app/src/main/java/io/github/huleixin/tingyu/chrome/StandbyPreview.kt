package io.github.huleixin.tingyu.chrome

import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.drawable.AnimatedImageDrawable
import android.net.Uri
import android.os.Build
import android.view.TextureView
import android.widget.ImageView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.lifecycle.Lifecycle
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.PlaybackException
import androidx.media3.exoplayer.ExoPlayer
import io.github.huleixin.tingyu.StandbyMedia
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

// Same normalized aspect-fill crop used by the device's standby surface.
internal data class StandbyCrop(val x:Float, val y:Float, val zoom:Float) {
    fun transform(w:Float,h:Float,aspect:Float,cx:Float,cy:Float,dx:Float,dy:Float,factor:Float):StandbyCrop {
        if (w<=0 || h<=0 || aspect<=0 || !factor.isFinite() || factor<=0) return this
        val next=(zoom*factor).coerceIn(1f,5f)
        val ratio=next/zoom
        fun axis(size:Float,extent:Float,position:Float,center:Float,delta:Float):Float {
            val travel=extent*next-size
            if (travel<.001f) return .5f
            return (((center+(extent*zoom-size)*position)*ratio-center-delta)/travel).coerceIn(0f,1f)
        }
        return StandbyCrop(axis(w,maxOf(w,h*aspect),x,cx,dx),axis(h,maxOf(h,w/aspect),y,cy,dy),next)
    }
}

@Composable
internal fun StandbyPreview(spec:JSONObject, loop:Boolean, crop:MutableState<StandbyCrop>, modifier:Modifier,
                            ready:()->Unit, failure:()->Unit) {
    val context=LocalContext.current.applicationContext
    val id=spec.getString("id")
    val aspect=spec.getInt("width").toFloat()/spec.getInt("height").coerceAtLeast(1)
    val resumed=LocalLifecycleOwner.current.lifecycle.currentStateAsState().value.isAtLeast(Lifecycle.State.RESUMED)
    val error by rememberUpdatedState(failure)
    val poster by produceState<android.graphics.Bitmap?>(null,spec){
        value=withContext(Dispatchers.IO){
            runCatching { StandbyMedia.open(context,spec,"poster").use { BitmapFactory.decodeStream(it) } }.getOrNull()
        }
        if (value==null) error() else ready()
    }
    Box(modifier.background(Color.Black).pointerInput(spec){
        detectTransformGestures { center, pan, zoom, _ ->
            crop.value=crop.value.transform(size.width.toFloat(),size.height.toFloat(),aspect,
                center.x,center.y,pan.x,pan.y,zoom)
        }
    }) {
        val media=Modifier.fillMaxSize().graphicsLayer {
            val c=crop.value
            transformOrigin=TransformOrigin(0f,0f)
            scaleX=maxOf(1f,size.height*aspect/size.width.coerceAtLeast(1f))*c.zoom
            scaleY=maxOf(1f,size.width/aspect/size.height.coerceAtLeast(1f))*c.zoom
            translationX=size.width*(1-scaleX)*c.x
            translationY=size.height*(1-scaleY)*c.y
        }
        AndroidView(factory={ImageView(it).apply { scaleType=ImageView.ScaleType.FIT_XY }},
            update={it.setImageBitmap(poster)},modifier=media)
        when(spec.optString("kind")){
            "video" -> {
                val player=remember(id) { ExoPlayer.Builder(context).build() }
                var first by remember(player){mutableStateOf(false)}
                DisposableEffect(player){
                    val listener=object:Player.Listener {
                        override fun onRenderedFirstFrame(){first=true}
                        override fun onPlayerError(e:PlaybackException){first=false;error()}
                    }
                    player.addListener(listener)
                    player.volume=0f
                    val uri=if(id=="default") Uri.parse("asset:///"+StandbyMedia.DEFAULT_VIDEO)
                        else Uri.fromFile(StandbyMedia.draftFile(context,id,"motion"))
                    player.setMediaItem(MediaItem.fromUri(uri))
                    player.prepare()
                    onDispose { player.removeListener(listener);player.release() }
                }
                LaunchedEffect(player,loop,resumed){
                    player.repeatMode=if(loop)Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
                    if(loop && player.playbackState==Player.STATE_ENDED) player.seekTo(0)
                    player.playWhenReady=resumed
                }
                AndroidView(factory={TextureView(it).also { v->player.setVideoTextureView(v) }},
                    modifier=media.graphicsLayer { alpha=if(first)1f else 0f })
            }
            "animation" -> if(Build.VERSION.SDK_INT>=28){
                val animation by produceState<AnimatedImageDrawable?>(null,id){
                    value=withContext(Dispatchers.IO) {
                        runCatching { ImageDecoder.decodeDrawable(ImageDecoder.createSource(
                            StandbyMedia.draftFile(context,id,"motion"))) as? AnimatedImageDrawable }.getOrNull()
                    }
                    if (value==null) error()
                }
                AndroidView(factory={ImageView(it).apply { scaleType=ImageView.ScaleType.FIT_XY }},
                    update={it.setImageDrawable(animation)},modifier=media)
                DisposableEffect(animation,resumed,loop){
                    val a=animation
                    a?.repeatCount=if(loop)AnimatedImageDrawable.REPEAT_INFINITE else 0
                    if(resumed) a?.start()
                    onDispose { a?.stop() }
                }
            } else LegacyStandbyAnimation(id,resumed,loop,media,failure)
        }
        Canvas(Modifier.fillMaxSize()) {
            fun lens(fraction:Float){
                val center=Offset(size.width*.164f,size.height*fraction)
                drawCircle(Color(0xcc05070a),size.width*.12f,center)
                drawCircle(Color.White.copy(alpha=.5f),size.width*.12f,center,style=Stroke(density))
            }
            lens(.25f)
            lens(.73f)
        }
    }
}

@Suppress("DEPRECATION")
@Composable private fun LegacyStandbyAnimation(id:String,running:Boolean,loop:Boolean,modifier:Modifier,failure:()->Unit){
    val context=LocalContext.current
    val movie by produceState<android.graphics.Movie?>(null,id){
        value=withContext(Dispatchers.IO){
            android.graphics.Movie.decodeFile(StandbyMedia.draftFile(context,id,"motion").absolutePath)
        }
        if(value==null) failure()
    }
    val m=movie ?: return
    var position by remember(m){mutableIntStateOf(0)}
    LaunchedEffect(m,running,loop){
        val duration=m.duration().coerceAtLeast(1)
        if(running){
            val origin=withFrameMillis { it }-position
            do {
                val t=withFrameMillis { it }-origin
                position=if(loop)(t%duration).toInt() else minOf(t.toInt(),duration-1)
            } while(loop || position<duration-1)
        }
    }
    AndroidView(factory={contextObject->object:android.view.View(contextObject){
        init { setLayerType(LAYER_TYPE_SOFTWARE,null) }
        override fun onDraw(canvas:android.graphics.Canvas){
            canvas.save()
            canvas.scale(width.toFloat()/m.width(),height.toFloat()/m.height())
            m.draw(canvas,0f,0f)
            canvas.restore()
        }
    }},update={m.setTime(position);it.invalidate()},modifier=modifier)
}
