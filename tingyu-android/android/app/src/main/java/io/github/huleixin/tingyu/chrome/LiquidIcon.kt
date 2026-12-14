package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.TingYuMotion

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/LiquidIcon.kt
/** Small state changes share one interruptible clock without affecting button hit bounds. */
@Composable internal fun <T> LiquidIcon(value:T, content:@Composable (T)->Unit) {
    val reduced=LocalLiquidReduced.current
    // Third-round A-class: 150 ms was the last hard-coded control morph. Alpha keeps a
    // token tween; scale uses the fast physical spring so selection feedback is not
    // linear-looking. Source scale still only writes graphicsLayer properties.
    val fade: androidx.compose.animation.core.FiniteAnimationSpec<Float> =
        tween(if(reduced)0 else TingYuMotion.IconMorphMs, easing = TingYuMotion.Quick)
    val scale: androidx.compose.animation.core.FiniteAnimationSpec<Float> =
        if(reduced) tween<Float>(0) else TingYuMotion.FastSpring
    AnimatedContent(value,transitionSpec={
        ((fadeIn(fade)+scaleIn(scale,initialScale=.92f)) togetherWith fadeOut(fade)).using(null)
    },label="control-state") { content(it) }
}
