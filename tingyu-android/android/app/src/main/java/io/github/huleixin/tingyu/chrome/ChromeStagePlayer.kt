package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kyant.backdrop.Backdrop
import io.github.huleixin.tingyu.minimal.ui.modeIsActive

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/ChromeStagePlayer.kt
//
// 歌词舞台底部播放胶囊（1.3.188 舞台专项）。
//
// 形态唯一：一条横向悬浮的液态玻璃胶囊，两行 —— 五个控制 + 一条进度（时间在轨道下方两端）。
// 没有展开态/收起态，没有二级面板，不放封面/歌名（顶部已有）。
//
// 三处共用悬浮样式，stageGlass 只读取舞台氛围底图，保留舞台自己的色阶与强调色。
// 进度和触控沿用原有 ChromeSeek、ChromeButton 与自动显隐时钟。
//
// 尺寸契约：外框 96dp（NativeFooterLayout.rect("stage")），左右各 10dp 安全边距，
// 内部 padding 14/7；第一行 46dp（侧键 44dp 触控、中心 46dp 圆片），第二行 18dp 轨道 + 12dp 时间。
internal enum class StageRegion { Header, Player, Menu }

internal data class StagePlayerPalette(
    val light: Boolean,
    val backdropColor: Color,
    val glassSurface: Color,
    val ink: Color,
    val accent: Color,
    val activeMode: Color,
    val playSurface: Color,
    val playSheen: Color,
    val playBorder: Color,
    val seekTrack: Color,
    val timeInk: Color,
    val highlightScale: Float,
    val ambientScale: Float,
)

private val StageDarkGlassBase = Color(0xFF0C1210)
private val StageLightGlassBase = Color(0xFFF6F7F4)
private val StageDefaultDarkBackdrop = Color(0xFF071312)
private val StageDefaultLightBackdrop = Color(0xFFF1F3EF)
private val StageDarkInk = Color(0xFF15221E)
private val StageLightInk = Color(0xFFFFFDF6)
private val StageDefaultAccent = Color(0xFFF3D17E)

internal fun resolveStagePlayerPalette(s: ChromeSurface?, region: StageRegion = StageRegion.Player): StagePlayerPalette {
    val fallback = if (s?.light == true) StageDefaultLightBackdrop else StageDefaultDarkBackdrop
    val base = chromeColor(s?.backdropColor.orEmpty(), fallback)
    val top = chromeColor(s?.labels?.get("stageTop").orEmpty(), base)
    val bottom = chromeColor(s?.labels?.get("stageBottom").orEmpty(), base)
    val backdropColor = when (region) {
        StageRegion.Header -> top
        StageRegion.Player -> bottom
        StageRegion.Menu -> lerp(top, bottom, .35f)
    }
    val fill = when (region) {
        StageRegion.Header -> .30f
        StageRegion.Player -> .36f
        StageRegion.Menu -> .61f
    }
    // Use the local composite, not the interface mode or a central highlight.
    // Stable scene colors keep foreground polarity independent of beat pulses.
    val frosted = lerp(StageLightGlassBase, backdropColor, .36f).copy(alpha = fill)
    val smoke = lerp(StageDarkGlassBase, backdropColor, .18f).copy(alpha = fill)
    val lightStage = smoke.compositeOver(backdropColor).luminance() > .18f ||
        backdropColor.luminance() > .36f
    val glassSurface = if (lightStage) frosted else smoke
    val rawInk = s?.ink?.takeIf { it.isNotBlank() }?.let { chromeColor(it, StageLightInk) } ?: StageLightInk
    val ink = when {
        lightStage && rawInk.luminance() > .45f -> StageDarkInk
        !lightStage && rawInk.luminance() < .45f -> StageLightInk
        else -> rawInk
    }
    val rawAccent = s?.accent?.takeIf { it.isNotBlank() }?.let { chromeColor(it, StageDefaultAccent) } ?: StageDefaultAccent
    val accent = when {
        lightStage && rawAccent.luminance() > .46f -> lerp(rawAccent, Color(0xFF14352B), .46f)
        // Compose lerp blends perceptually; a small sRGB-style mix stays too dim.
        !lightStage && rawAccent.luminance() < .26f -> lerp(rawAccent, Color(0xFFFFF4DC), .64f)
        else -> rawAccent
    }
    return StagePlayerPalette(
        light = lightStage,
        backdropColor = backdropColor,
        glassSurface = glassSurface,
        ink = ink,
        accent = accent,
        activeMode = accent,
        playSurface = lerp(ink, accent, .14f).copy(alpha = if (lightStage) .12f else .15f),
        playSheen = ink.copy(alpha = if (lightStage) .22f else .15f),
        playBorder = lerp(ink, accent, .20f).copy(alpha = if (lightStage) .18f else .16f),
        seekTrack = ink.copy(alpha = if (lightStage) .18f else .22f),
        timeInk = ink.copy(alpha = .84f),
        highlightScale = if (lightStage) .55f else .60f,
        ambientScale = if (lightStage) .44f else .54f,
    )
}

/**
 * Isolated translucent atmospheric backdrop for the lyric stage capsule.
 * Keeps `drawBackdrop`'s blur and lens effects grounded in stage colors without ever
 * sampling the hidden browsing page underneath or stale HWUI WebView functor tiles.
 */
internal fun DrawScope.drawStageAtmosphereBackdrop(palette: StagePlayerPalette) {
    val baseAlpha = if (palette.light) .12f else .10f
    drawRect(
        brush = Brush.verticalGradient(
            0f to palette.backdropColor.copy(alpha = baseAlpha * .85f),
            1f to palette.backdropColor.copy(alpha = baseAlpha),
        ),
    )
    drawRect(
        brush = Brush.radialGradient(
            0f to palette.accent.copy(alpha = if (palette.light) .045f else .055f),
            1f to Color.Transparent,
            center = Offset(size.width * .5f, size.height * .2f),
            radius = size.width.coerceAtLeast(size.height) * .85f,
        ),
    )
}

@Composable fun ChromeStagePlayer(s: ChromeSurface, timeline: ChromeTimeline?, backdrop: Backdrop, modifier: Modifier, action: (String,Double)->Unit) {
    val palette = remember(s.light, s.backdropColor, s.ink, s.accent, s.labels["stageBottom"]) { resolveStagePlayerPalette(s) }
    val material = rememberStageMaterial(palette, StageRegion.Player)
    val secondaryInk = palette.ink.copy(alpha = .92f)
    Column(
        modifier.stageGlass(backdrop, palette, 28.dp, material)
            .padding(horizontal=14.dp,vertical=7.dp),
        verticalArrangement=Arrangement.SpaceBetween,
    ) {
        Row(
            Modifier.fillMaxWidth().height(46.dp),
            verticalAlignment=Alignment.CenterVertically,
            horizontalArrangement=Arrangement.SpaceBetween,
        ) {
            // 播放模式 / 上一首 / 播放暂停 / 下一首 / 队列 —— 五个都保留，均不含文字标签。
            ChromeButton(s.label("loop","播放模式"),enabled=!s.disabled,size=44.dp,reduced=s.reducedMotion,pressScale=material.press,onClick={action("loop",0.0)}) {
                ChromeGlyph(s.loop,if(modeIsActive(s.loop))palette.activeMode else secondaryInk,Modifier.size(22.dp))
            }
            ChromeButton(s.label("previous","上一首"),enabled=!s.disabled&&s.canPrevious,size=44.dp,reduced=s.reducedMotion,pressScale=material.press,onClick={action("previous",0.0)}) {
                ChromeGlyph("previous",secondaryInk,Modifier.size(24.dp))
            }
            StagePlayButton(s,palette,material,onToggle={action("toggle",0.0)})
            ChromeButton(s.label("next","下一首"),enabled=!s.disabled&&s.canNext,size=44.dp,reduced=s.reducedMotion,pressScale=material.press,onClick={action("next",0.0)}) {
                ChromeGlyph("next",secondaryInk,Modifier.size(24.dp))
            }
            ChromeButton(s.label("queue","播放队列"),size=44.dp,reduced=s.reducedMotion,pressScale=material.press,onClick={action("queue",0.0)}) {
                ChromeGlyph("queue",secondaryInk,Modifier.size(22.dp))
            }
        }
        ChromeSeek(s,timeline,palette.accent,palette.ink,action,palette.seekTrack,palette.timeInk)
    }
}

/**
 * 中央播放键：46dp 圆形液态玻璃片。
 *
 * 与胶囊共享舞台色阶（主墨色 + 轻微主题点缀 + 柔和镜面与极轻内缘），不出现灰白死色。
 * 按压缩放 0.90、spring damping 0.38，抬手有轻微回弹。
 */
@Composable private fun StagePlayButton(s: ChromeSurface, palette: StagePlayerPalette, material: StageMaterial, onToggle: ()->Unit) {
    val interaction=remember{MutableInteractionSource()}
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue=if(pressed&&!s.reducedMotion) material.press - .04f else 1f,
        animationSpec=spring(dampingRatio=.38f,stiffness=620f),
        label="stage-play",
    )
    val label=s.label(if(s.playing)"pause" else "play",if(s.playing)"暂停" else "播放")
    Box(
        Modifier.size(46.dp)
            .graphicsLayer{scaleX=scale;scaleY=scale;alpha=if(s.disabled).4f else 1f}
            .semantics{contentDescription=label}
            .clickable(interactionSource=interaction,indication=null,enabled=!s.disabled,role=Role.Button,onClick=onToggle),
        contentAlignment=Alignment.Center,
    ) {
        Canvas(Modifier.fillMaxSize()) {
            val r=size.minDimension/2f
            val center=Offset(size.width/2f,size.height/2f)
            // ① 舞台统一色调的半透玻璃底膜
            drawCircle(if (pressed) material.tint.compositeOver(palette.playSurface) else palette.playSurface,r,center)
            // ② 左上镜面：光从左上打过来
            drawCircle(
                brush=Brush.linearGradient(
                    0f to palette.playSheen,
                    .55f to Color.Transparent,
                    start=Offset(0f,0f),
                    end=Offset(size.width,size.height),
                ),
                radius=r,center=center,
            )
            // ③ 极轻内缘与下缘微暗，保住圆片质感而不显灰白硬边
            drawCircle(palette.playBorder,radius=r-.5.dp.toPx(),center=center,style=Stroke(.75.dp.toPx()))
            drawCircle(
                brush=Brush.linearGradient(
                    0f to Color.Transparent,
                    .62f to Color.Transparent,
                    1f to (if(palette.light)Color.Black else Color.White).copy(alpha=.06f),
                    start=Offset(0f,0f),
                    end=Offset(size.width,size.height),
                ),
                radius=r,center=center,
            )
        }
        ChromeGlyph(if(s.playing)"pause" else "play",palette.ink,Modifier.size(21.dp))
    }
}

@Composable internal fun ChromeSeek(
    s: ChromeSurface,
    timeline: ChromeTimeline?,
    accent: Color,
    ink: Color,
    action: (String,Double)->Unit,
    trackColor: Color = ink.copy(alpha = .20f),
    timeColor: Color = ink.copy(alpha = .62f),
) {
    val now=rememberChromeNow(timeline);var dragged by remember(s.trackKey){mutableStateOf<Double?>(null)}
    val current by remember(timeline) { derivedStateOf { chromeTime(timeline?.at(now.value)?:0.0) } }
    val enabled=!s.disabled&&s.duration>0
    Column {
        Canvas(Modifier.fillMaxWidth().height(18.dp).semantics {
            contentDescription=s.label("seek","播放进度")
            progressBarRangeInfo=ProgressBarRangeInfo((timeline?.position?:0.0).toFloat(),0f..s.duration.toFloat().coerceAtLeast(1f))
            setProgress {if(enabled){action("seek",it.toDouble().coerceIn(0.0,s.duration));true}else false}
        }.pointerInput(enabled,s.duration,s.trackKey) {
            if(enabled)detectDragGestures(onDragStart={dragged=(it.x/size.width*s.duration).coerceIn(0.0,s.duration);action("interactionStart",0.0)},onDragEnd={dragged?.let{action("seek",it)};dragged=null;action("interactionEnd",0.0)},onDragCancel={dragged=null;action("interactionEnd",0.0)}) {change,_->change.consume();dragged=(change.position.x/size.width*s.duration).coerceIn(0.0,s.duration)}
        }.pointerInput(enabled,s.duration) {if(enabled)detectTapGestures{action("seek",(it.x/size.width*s.duration).coerceIn(0.0,s.duration))}}) {
            val position=dragged?:timeline?.at(now.value)?:0.0
            val fraction=if(s.duration>0)(position/s.duration).toFloat().coerceIn(0f,1f)else 0f
            val y=size.height/2
            val track=3.dp.toPx()
            val thumbX=size.width*fraction
            drawLine(trackColor,Offset(0f,y),Offset(size.width,y),track,StrokeCap.Round)
            drawLine(accent,Offset(0f,y),Offset(thumbX,y),track,StrokeCap.Round)
            // 拖动态给小圆点一圈柔光，静止时只留实心点（不画描边）。
            if(dragged!=null)drawCircle(accent.copy(alpha=.22f),8.dp.toPx(),Offset(thumbX,y))
            drawCircle(accent,4.5.dp.toPx(),Offset(thumbX,y))
        }
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
            Text(dragged?.let{chromeTime(it)}?:current,color=timeColor,fontSize=10.sp,lineHeight=12.sp)
            Text(chromeTime(s.duration),color=timeColor,fontSize=10.sp,lineHeight=12.sp)
        }
    }
}
