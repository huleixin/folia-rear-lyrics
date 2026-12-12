package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.core.Animatable
import androidx.compose.runtime.*
import androidx.activity.compose.PredictiveBackHandler
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePlayerEntry.kt
// Move the actual WebView over the retained native page; no screenshot or JS frame bridge.
@Composable internal fun Modifier.playerEntryTransform(enter:Boolean,reduced:Boolean,height:Float):Modifier {
    val offset=remember(enter){Animatable(if(enter&&!reduced)1f else 0f)}
    // Third-round A-class: translation only (graphicsLayer), spring instead of a fixed
    // 420 ms cubic. The applied surface is the WebView itself, so no layout is invalidated.
    LaunchedEffect(enter,reduced){offset.animateTo(0f,if(reduced) androidx.compose.animation.core.snap() else TingYuMotion.SoftSpring)}
    return graphicsLayer{translationY=height*offset.value}
}
@Composable internal fun Modifier.playerDetourTransform(phase:String,reduced:Boolean,height:Float):Modifier {
    // One physical stage surface: reversing a transition must keep its current position.
    // Recreating Animatable for each phase snapped the controls back to the screen edge.
    val offset=remember{Animatable(if(phase=="to-stage"&&!reduced)1f else 0f)}
    var previous by remember{mutableStateOf(phase)}
    LaunchedEffect(phase,reduced){
        val was=previous;previous=phase
        if(reduced||phase=="idle"){offset.snapTo(0f);return@LaunchedEffect}
        if(phase=="to-stage"&&was=="idle")offset.snapTo(1f)
        offset.animateTo(
            if(phase=="to-minimal")1f else 0f,
            if(reduced) androidx.compose.animation.core.snap() else TingYuMotion.StandardSpring,
        )
    }
    return graphicsLayer{translationY=height*offset.value}
}

/** 0 = live source, 1 = stage. Only the committed direction is sent across the bridge. */
@Composable internal fun rememberPlayerDetourProgress(
    enabled:Boolean, detour:Boolean, reduced:Boolean, token:Long=0L,
    canReturn:Boolean=false, onReturn:(Long)->Unit={}, onSettled:(Boolean,Long)->Unit={_,_->}
):State<Float> {
    val settled by rememberUpdatedState(onSettled)
    val commit by rememberUpdatedState(onReturn)
    val current by rememberUpdatedState(token)
    val shown by rememberUpdatedState(enabled && detour && canReturn)
    val progress=remember(enabled){Animatable(if(enabled && detour)1f else 0f)}
    val scope=rememberCoroutineScope()
    val release=remember { floatArrayOf(0f) }
    LaunchedEffect(enabled,detour,reduced,token){
        val target=if(enabled && detour)1f else 0f
        val speed=release[0]
        release[0]=0f
        if(reduced || !enabled) progress.snapTo(target)
        else progress.animateTo(target,TingYuMotion.StandardSpring,initialVelocity=if(speed!=0f)speed else progress.velocity)
        if(enabled && current==token)settled(detour,token)
    }
    PredictiveBackHandler(enabled=enabled && detour && canReturn){
        val visit=token
        var start:Float?=null
        var last=0L
        var velocity=0f
        try {
            it.collect { event->
                if(current!=visit || !shown || reduced)return@collect
                val anchor=start ?: progress.value.also { value->start=value }
                val value=anchor*(1f-event.progress.coerceIn(0f,1f))
                val now=System.nanoTime()
                if(last!=0L && now>last)velocity=((value-progress.value)*1e9f/(now-last)).coerceIn(-6f,6f)
                last=now
                progress.snapTo(value)
            }
            if(current==visit && shown) {
                release[0]=velocity.coerceAtMost(0f)
                commit(visit)
            }
        } catch(cancelled:CancellationException){
            if(start!=null && current==visit && shown)scope.launch {
                if(current==visit && shown){
                    progress.animateTo(1f,TingYuMotion.StandardSpring,initialVelocity=velocity.coerceAtLeast(0f))
                    if(current==visit && shown)settled(true,visit)
                }
            }
            throw cancelled
        }
    }
    return progress.asState()
}
