package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.core.Animatable
import androidx.compose.runtime.*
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
    canReturn:Boolean=false, onReturn:(Long)->Unit={}, waveEntry:Boolean=false, onSettled:(Boolean,Long)->Unit={_,_->}
):State<Float> {
    val settled by rememberUpdatedState(onSettled)
    val commit by rememberUpdatedState(onReturn)
    val current by rememberUpdatedState(token)
    val shown by rememberUpdatedState(enabled && detour && canReturn)
    val progress=remember(enabled){Animatable(if(enabled && detour)1f else 0f)}
    LaunchedEffect(enabled,detour,reduced,token,waveEntry && !detour){
        val target=if(enabled && detour)1f else 0f
        // The wave already owns the handoff. Do not run the old radial reveal under it.
        if(reduced || !enabled || waveEntry) progress.snapTo(target)
        else progress.animateTo(target,TingYuMotion.StandardSpring)
        if(enabled && current==token && (detour || !waveEntry)) settled(detour,token)
    }
    CommittedBackHandler(enabled = enabled && detour && canReturn) {
        if (shown) commit(current)
    }
    return progress.asState()
}
