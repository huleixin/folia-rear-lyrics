package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.TingYuMotion

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanelStyle.kt
//
// 统一面板视觉与运动（原生化专项·第 21 轮）。
//
// 背景：Android 上的"二级操作面板"此前有三种互不相干的实现 ——
//   1. 极简播放器：minimal/ui 的 MinimalQueueSheet / MinimalToolsSheets（自绘 surface + 宿主级遮罩）；
//   2. 支持与交流：SupportSheets 的 Material3 ModalBottomSheet（另一套圆角、另一套进出场）；
//   3. 其余全部仍是 WebView 的 .ml-sheet（DOM portal）。
// 三种方言的圆角、遮罩浓度、进出场曲线都不同，用户在不同入口看到的是"三个 App 的弹窗"。
//
// 本文件是唯一事实源：所有 Compose 面板（队列/工具页/支持/二级操作面板）都从这里取
// surface 色、圆角、遮罩浓度与进出场。数值 = 1.3.182 基线 MinimalToolsSheets 的既有值，
// 属于**收编**，不是重设计 —— 极简页因此视觉零变化。
//
// 与 JS 侧 src/components/shared/motionTokens.ts、CSS 侧 src/styles/tingyuTokens.css 对应。

/** 面板 surface 常量。字段与 MinimalToolsSheets 的 ToolsTheme 历史结构一致（保持兼容）。 */
@Immutable
internal data class TyPanelTheme(
    val surface: Color,
    val card: Color,
    val text: Color,
    val muted: Color,
    val accent: Color,
    val line: Color,
    val scrim: Float,
    val danger: Color,
    val knob: Color = Color.White,
) {
    companion object {
        // The optional style is supplied only by ordinary app panels. Minimal-player callers
        // retain the classic palette and their own cover/daylight ownership.
        // Ordinary tools/queue now supply the global style too; the player canvas stays independent.
        internal fun of(light: Boolean, style: String = "classic"): TyPanelTheme {
            return from(InterfacePalette(light, style))
        }
        internal fun from(p: InterfacePalette): TyPanelTheme {
            return TyPanelTheme(p.sheet,p.surface,p.ink,p.muted,p.ordinary.link,
                p.controlDivider,if(p.light) .28f else .55f,p.ordinary.error.ink,p.toggleKnob)
        }
    }
}

/** Opaque surfaces for player chrome; artwork tint is sampled when the menu opens. */
@Composable
internal fun playerPanelTheme(backdrop: Color? = null): TyPanelTheme {
    val current = LocalInterfacePalette.current
    return remember(current, backdrop) {
        val light = backdrop?.let { it.luminance() > .38f } ?: current.light
        val p = if (light == current.light) current else InterfacePalette(light, current.style)
        val theme = TyPanelTheme.from(p)
        val tone = backdrop ?: p.backgrounds.firstOrNull() ?: p.surface
        val surface = lerp(theme.surface.copy(alpha = 1f), tone.copy(alpha = 1f), if (backdrop == null) .32f else .16f)
        fun legible(color: Color, ratio: Float): Color {
            val bg = surface.luminance()
            fun contrast(c: Color): Float {
                val l = c.luminance()
                return (maxOf(l, bg) + .05f) / (minOf(l, bg) + .05f)
            }
            if (contrast(color) >= ratio) return color.copy(alpha = 1f)
            val anchor = if (contrast(Color.Black) > contrast(Color.White)) Color.Black else Color.White
            return (1..10).asSequence().map { lerp(color.copy(alpha = 1f), anchor, it / 10f) }
                .firstOrNull { contrast(it) >= ratio } ?: anchor
        }
        theme.copy(surface = surface, text = legible(theme.text, 4.5f), muted = legible(theme.muted, 4.5f), accent = legible(theme.accent, 4.5f))
    }
}

/** 面板尺寸常量（dp）。进出场、圆角、行高全部收在这里，页面不再各写一份。 */
internal object TyPanelDims {
    /** 底部面板顶圆角：22dp（原 MinimalToolsSheets）。 */
    val TopRadius = InterfaceDesign.SheetRadius.toFloat()
    /** 居中对话框圆角：20dp。 */
    val DialogRadius = InterfaceDesign.DialogRadius.toFloat()
    /** 操作行最小高度：48dp（触摸目标下限）。 */
    val ActionRowMinHeight = InterfaceDesign.ActionRow.toFloat()
    /** 面板左右内边距。 */
    val HorizontalPadding = InterfaceDesign.SheetInset.toFloat()
    /** 面板底部安全留白（无手势条时的呼吸位）。 */
    val BottomPadding = InterfaceDesign.SheetBottom.toFloat()
    /** 默认最大高度占屏比；长列表页由调用方提高。 */
    const val DefaultHeightFraction = 0.86f
}

/**
 * 统一底部面板进出场（2026-12-12 Miuix 对标）：
 * 进入/收起走 Miuix Glass bottom sheet 的 .90 / .38s 弹簧；
 * 遮罩 300ms 渐显、250ms 渐隐。几何位移仍用听屿原有 0.6/0.55 屏高，保留视觉设计。
 * Source: compose-miuix-ui/miuix @ 5acd6ec, miuix-ui/.../layout/SheetMotion.kt.
 */
internal object TyPanelMotion {
    val Enter: EnterTransition = slideInVertically(
        animationSpec = TingYuMotion.MiuixSheetSlideOffsetSpring,
        initialOffsetY = { (it * 0.6f).toInt() },
    ) + fadeIn(tween(TingYuMotion.MediumMs, easing = TingYuMotion.SheetIn))

    val Exit: ExitTransition = slideOutVertically(
        animationSpec = TingYuMotion.MiuixSheetSlideOffsetSpring,
        targetOffsetY = { (it * 0.55f).toInt() },
    ) + fadeOut(tween(TingYuMotion.ShortMs, easing = TingYuMotion.StageExit))

    /** 遮罩只渐显渐隐；数值取自 Miuix SheetMotion 的 Glass 预设。 */
    val ScrimEnter: EnterTransition = fadeIn(
        tween(TingYuMotion.MiuixSheetScrimInMs, easing = TingYuMotion.MiuixDecelerate),
    )
    val ScrimExit: ExitTransition = fadeOut(
        tween(TingYuMotion.MiuixSheetScrimOutMs, easing = TingYuMotion.MiuixAccelerate),
    )
}

/**
 * 面板遮罩。宿主级调用（面板本体只滑自己）。
 * 点击关闭 = 与 WebView .ml-sheet-scrim 的"点空白处关闭"同一语义。
 */
@Composable
internal fun TyPanelScrim(visible: Boolean, light: Boolean, onClose: () -> Unit, modifier: Modifier = Modifier) {
    val reduced=LocalLiquidReduced.current
    AnimatedVisibility(visible = visible, enter = if(reduced)EnterTransition.None else TyPanelMotion.ScrimEnter, exit = if(reduced)ExitTransition.None else TyPanelMotion.ScrimExit, modifier = modifier) {
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = TyPanelTheme.of(light).scrim))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = { if (visible) onClose() },
                ),
        )
    }
}
