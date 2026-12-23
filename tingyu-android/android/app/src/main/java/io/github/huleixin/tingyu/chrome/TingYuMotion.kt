package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.SpringSpec
import androidx.compose.animation.core.spring
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/TingYuMotion.kt
//
// TingYu Motion Tokens —— Compose 侧动效参数的单一事实源。
//
// 背景（1.3.182 UI 统一工程审计）：此前至少 4 套 easing 字面量散落在
// ComposeChromeHost / NativeStageExit / MinimalSheetMotion / NativeMotionPolicy 里，
// 时长魔法数互相依赖却无单一出处。本对象把跨页面共享的曲线与时长收编到一处；
// 页面内部的角色动画（歌词逐字、可视化器）不在此列。
//
// 与 JS 侧 src/components/shared/motionTokens.ts、CSS 侧 src/styles/tingyuTokens.css
// 数值一一对应。修改任何曲线必须三处同步，并在 docs/ui-system/MOTION_SYSTEM.md 记录原因。
// 1.3.182 收编的基线参数继续保留；Liquid Motion 新增独立语义参数，
// 并调整页面 Emphasized 曲线。原导航流动弹簧、舞台收起节奏不变。
//
// Miuix-derived values (added 2026-12-12):
// Copyright 2025-2026 compose-miuix-ui contributors.
// Source: https://github.com/compose-miuix-ui/miuix @ 5acd6ecc63fefdd81686c71989ff90f6944b2497
// Files: miuix-ui/.../layout/SheetMotion.kt, DialogMotion.kt, anim/MiuixEasing.kt;
//        miuix-glass/.../glass/GlassMotion.kt, GlassPress.kt.
// Licensed under the Apache License, Version 2.0 (see third_party/miuix/LICENSE).
// Only timing/physics constants are adapted; no Miuix component or dependency is used.
internal object TingYuMotion {
    // ---- Easing ----
    val Soft = CubicBezierEasing(.22f, 1f, .36f, 1f)
    val Standard = CubicBezierEasing(.2f, 0f, 0f, 1f)
    val Quick = CubicBezierEasing(.2f, .8f, .2f, 1f)
    const val MicroDamping = .9f
    const val MicroStiffness = 1100f

    /** 标准转场曲线：PUSH/POP/TAB 页面进出场（原 ComposeChromeHost 内联值）。 */
    val Emphasized = CubicBezierEasing(.16f, 1f, .3f, 1f)

    /** 极简播放页入场：底部上滑，减速收尾（原 ComposeChromeHost 内联值）。 */
    val StageEnter = CubicBezierEasing(.2f, .72f, .16f, 1f)

    /** 极简播放页退场/舞台收起：加速离场（原 ComposeChromeHost 内联值）。 */
    val StageExit = CubicBezierEasing(.42f, 0f, .74f, .3f)

    /** 舞台收起动画（stageExit 进度驱动）的极简档曲线（原 NativeStageExit 内联值）。 */
    val Collapse = CubicBezierEasing(.4f, 0f, .7f, .3f)

    /** 底部 sheet 进场（原 MinimalSheetMotion.EaseIn）。 */
    val SheetIn = CubicBezierEasing(0.2f, 0.7f, 0.2f, 1f)

    // ---- Duration (ms) ----

    /** tween-only micro feedback (opacity/colour). */
    const val ShortMs = 120
    /** tween-only standard fade. */
    const val MediumMs = 200
    /** tween-only theme/scrim fade. */
    const val LongMs = 320

    /** Collapsible content size; Miuix has no animateContentSize preset. */
    const val SizeShortMs = 180
    const val SizeMediumMs = 220

    // ---- Third-round semantic durations (2026-12-12) ----
    // These replace literals at visible page/panel/control sites. A-class physical
    // motion uses FastSpring/StandardOffsetSpring/Miuix panel springs; opacity and
    // colour keep tween because a spring would overshoot alpha/colour.
    const val QuickFadeMs = 80
    const val ExitFadeMs = 130
    const val ControlFadeMs = 180
    const val ControlColorMs = 160
    const val PanelEnterMs = 190
    const val PageFadeMs = 140
    const val PageExitFadeMs = 100
    const val OverlayEnterMs = 280
    const val SceneExitMs = 240
    const val FocusPulseMs = 360
    const val FooterEnterMs = 220
    const val FooterExitMs = 160
    const val StageControlsMs = 140
    const val CoverFadeOutMs = 90
    const val CoverFadeInMs = 130
    const val CoverCrossfadeMs = 220
    const val CoverTextFadeMs = 280

    /**
     * Remaining A-class literals found by the third-round scan (2026-12-12).
     * Brand launch is a fixed brand timeline: alpha and scale share one clock, so a
     * spring would overshoot alpha and is intentionally kept as a token tween.
     */
    const val BrandLaunchMs = 750
    const val IconMorphMs = 150
    const val LyricsControlsFadeMs = 220

    /** 二级页推进/返回时长。 */
    const val PushMs = 240
    /** 一级页签进入时长。 */
    const val TabInMs = 200
    /** 一级页签退出时长。 */
    const val TabOutMs = 180
    /** 极简页入场（360ms；320~380ms 目标带，真机录屏专项）。 */
    const val MinimalEnterMs = 360
    /** 极简页滑出时长。 */
    const val MinimalExitMs = 300
    /** 极简页退场伴随淡出的时长。 */
    const val MinimalFadeMs = 200
    /** 舞台收起（stageExit）极简档时长；经典档 280ms（原 NativeStageExit 内联值）。 */
    const val StageCollapseMinimalMs = 360
    const val StageCollapseClassicMs = 280
    /** sheet 上滑进场时长（原 MinimalSheetMotion）。 */
    const val SheetInMs = 260

    const val PlayerMorphMs = 520
    const val CoverMs = 480
    const val ThemeMs = 320
    const val PanelExitMs = 190
    const val PopupExitMs = 160
    const val PanelDamping = .92f
    const val PanelStiffness = 420f

    // ---- Spring（原 NativeMotionPolicy 参数，收编到此，NativeMotionPolicy 保留别名） ----

    /** 临界阻尼弹簧：非线性减速、无过冲。 */
    const val SpringStiffness = 520f
    const val SpringDamping = 1f

    // ---- 2026-12-11 全局动效三档弹簧 ----
    //
    // 触觉目标：起步快、末端减速、轻微过冲（不超过 2%），参考 iOS 26 / 椒盐。
    // visibilityThreshold 必须显式给，避免 VRR 设备上“动画该结束却不结束”。
    // 旧的 SpringStiffness/SpringDamping 继续保留给尚未迁移的局部实现。

    /** 小元素反馈：按钮、开关、选中态。过冲约 1.5%。 */
    val FastSpring: SpringSpec<Float> = spring(
        dampingRatio = .80f,
        stiffness = 900f,
        visibilityThreshold = .001f,
    )

    /** 标准场景：页面转场、弹窗、抽屉、列表项。过冲约 1.1%。 */
    val StandardSpring: SpringSpec<Float> = spring(
        dampingRatio = .82f,
        stiffness = 700f,
        visibilityThreshold = .001f,
    )

    /** 大面积场景：播放器、封面、歌词舞台。过冲约 1.5%，视觉落定约 0.55s。 */
    val SoftSpring: SpringSpec<Float> = spring(
        dampingRatio = .80f,
        stiffness = 180f,
        visibilityThreshold = .001f,
    )

    /** 页面位移专用：阈值按 1px，避免整页在亚像素上拖尾。 */
    val StandardOffsetSpring: SpringSpec<IntOffset> = spring(
        dampingRatio = .82f,
        stiffness = 700f,
        visibilityThreshold = IntOffset(1, 1),
    )

    val SoftOffsetSpring: SpringSpec<IntOffset> = spring(
        dampingRatio = .80f,
        stiffness = 180f,
        visibilityThreshold = IntOffset(1, 1),
    )

    /**
     * Dp-size spring for header/list offsets. Used only where the value is measured
     * on the layout pass; the animation itself still writes a single Dp target.
     */
    val StandardDpSpring: SpringSpec<Dp> = spring(
        dampingRatio = .82f,
        stiffness = 700f,
        visibilityThreshold = 0.5.dp,
    )

    /**
     * IntSize spring for expandVertically/shrinkVertically. Compose has no Miuix
     * size-spring preset; this reuses the standard physical response so panel/list
     * reveals do not fall back to a linear-looking tween.
     */
    val StandardSizeSpring: SpringSpec<IntSize> = spring(
        dampingRatio = .82f,
        stiffness = 700f,
        visibilityThreshold = IntSize(1, 1),
    )

    // ---- Miuix benchmark tokens (2026-12-12) ----
    //
    // Miuix expresses springs as damping ratio + response period (seconds):
    //   stiffness = (2π / response)^2
    // Values below keep the original damping/response pairs and convert them to Compose
    // stiffness, so they can be compared with the tokens above without changing the source.
    //
    // Source paths (all under the pinned commit in the file header):
    //   SheetMotion.slideSpec()        damping .90 / response .38  -> 273.396f
    //   SheetMotion.settleSpec()       damping .85 / response .40  -> 246.740f
    //   DialogMotion.enterSpec(false)  damping .82 / response .30  -> 438.649f
    //   DialogMotion.exitSpec(false)   200 ms DecelerateEasing(1.5)
    //   GlassMotion.navIndicator()     damping .70 / response .40  -> 246.740f
    //   GlassMotion.navIndicatorTrail damping .75 / response .50  -> 157.914f
    //   GlassMotion.popupEnter()       damping .80 / response .28  -> 503.551f
    //   GlassMotion.popupExit()        damping .95 / response .20  -> 986.960f
    //   GlassPress.pressDown()         damping .99 / response .15  -> 1754.600f
    //   GlassPress.pressUp()           damping .99 / response .30  -> 438.649f

    /** Bottom sheet slide/close. Source: SheetMotion.kt, slideSpec(). */
    val MiuixSheetSlideSpring: SpringSpec<Float> = spring(
        dampingRatio = .90f,
        stiffness = 273.396f,
        visibilityThreshold = .00005f,
    )

    /** Pixel-offset form of [MiuixSheetSlideSpring] for slideIn/OutVertically. */
    val MiuixSheetSlideOffsetSpring: SpringSpec<IntOffset> = spring(
        dampingRatio = .90f,
        stiffness = 273.396f,
        // Miuix uses a 0.00005 progress threshold; in pixels that is sub-pixel on a phone.
        // 2 px keeps the same visual settle while letting the exit finish inside the
        // existing 500 ms panel-removal guard (SettingsModalExitTest).
        visibilityThreshold = IntOffset(2, 2),
    )

    /** Bottom sheet drag settle. Source: SheetMotion.kt, settleSpec() (Default preset). */
    val MiuixSheetSettleSpring: SpringSpec<Float> = spring(
        dampingRatio = .85f,
        stiffness = 246.740f,
        visibilityThreshold = .001f,
    )

    /** Centered dialog enter. Source: DialogMotion.kt, enterSpec(largeScreen = false). */
    val MiuixDialogEnterSpring: SpringSpec<Float> = spring(
        dampingRatio = .82f,
        stiffness = 438.649f,
        visibilityThreshold = .001f,
    )

    /** Centered dialog exit duration. Source: DialogMotion.kt, exitSpec() for non-glass. */
    const val MiuixDialogExitMs = 200

    /** Navigation indicator leading edge. Source: GlassMotion.kt, navIndicator(). */
    val MiuixNavIndicatorSpring: SpringSpec<Float> = spring(
        dampingRatio = .70f,
        stiffness = 246.740f,
        visibilityThreshold = .001f,
    )

    /** Navigation indicator trailing edge; kept for the two-edge reference. Source: GlassMotion.kt. */
    val MiuixNavIndicatorTrailSpring: SpringSpec<Float> = spring(
        dampingRatio = .75f,
        stiffness = 157.914f,
        visibilityThreshold = .001f,
    )

    /** Popup enter. Source: GlassMotion.kt, popupEnter(). */
    val MiuixPopupEnterSpring: SpringSpec<Float> = spring(
        dampingRatio = .80f,
        stiffness = 503.551f,
        visibilityThreshold = .001f,
    )

    /** Popup exit. Source: GlassMotion.kt, popupExit(). */
    val MiuixPopupExitSpring: SpringSpec<Float> = spring(
        dampingRatio = .95f,
        stiffness = 986.960f,
        visibilityThreshold = .001f,
    )

    /** Anchored menu morph. Source: GlassMotion.kt, popupMorph(). */
    val MiuixPopupMorphEnterSpring: SpringSpec<Float> = spring(
        dampingRatio = .82f,
        stiffness = 362.520f,
        visibilityThreshold = .001f,
    )

    /** Press-in. Source: GlassPress.kt, GlassMotion.pressDown(). */
    val MiuixPressDownSpring: SpringSpec<Float> = spring(
        dampingRatio = .99f,
        stiffness = 1754.600f,
        visibilityThreshold = .001f,
    )

    /** Press-out. Source: GlassPress.kt, GlassMotion.pressUp(). */
    val MiuixPressUpSpring: SpringSpec<Float> = spring(
        dampingRatio = .99f,
        stiffness = 438.649f,
        visibilityThreshold = .001f,
    )

    /** Popup opacity: 80 ms in / 150 ms out, linear. Source: GlassMotion.kt, fadeIn/fadeOut. */
    const val MiuixPopupFadeInMs = 80
    const val MiuixPopupFadeOutMs = 150

    /** Sheet scrim: 300 ms in / 250 ms out. Source: SheetMotion.kt. */
    const val MiuixSheetScrimInMs = 300
    const val MiuixSheetScrimOutMs = 250

    /** Miuix DecelerateEasing(1.5): 1 - (1 - t)^3. Source: miuix-ui/.../anim/DecelerateEasing.kt. */
    val MiuixDecelerate: Easing = Easing { fraction ->
        1f - (1f - fraction).pow(3f)
    }

    /** Miuix AccelerateEasing(1.5): t^3. Source: miuix-ui/.../anim/AccelerateEasing.kt. */
    val MiuixAccelerate: Easing = Easing { fraction ->
        fraction.pow(3f)
    }

    // ---- Miuix navigation (2026-12-12, round 2) ----
    //
    // The previous round read only NavDriverSpec (live spring 146 / programmatic 500 ms)
    // and missed the actual page curve. miuix-nav uses:
    //   programmatic push/pop: 500 ms tween through NavSettleEasing(response=.8, damping=.95)
    //   gesture commit/cancel: spring(damping=1, stiffness=146, threshold=.0025)
    //   geometry: entering page full-width slide; covered page 25% parallax + alpha .9
    // Source: miuix-nav/.../transition/NavTransitions.kt (MiuixDefault),
    //         miuix-nav/.../runtime/NavSettleEasing.kt, NavDriver.kt (NavDriverSpec).
    const val MiuixNavProgrammaticMs = 500

    /** Same step response as NavSettleEasing(response = .8, damping = .95), played over 500 ms. */
    val MiuixNavProgrammaticEasing: Easing = MiuixNavSettleEasing()

    /** Live gesture spring after a predictive-back / edge-swipe release. */
    val MiuixNavLiveSpring: SpringSpec<Float> = spring(
        dampingRatio = 1f,
        stiffness = 146f,
        visibilityThreshold = .0025f,
    )

    // ---- Miuix Switch / Slider (2026-12-12, round 2) ----
    //
    // Source: miuix-ui/.../basic/Switch.kt and Slider.kt.
    // Switch thumb: folmeSpring(damping=.6, response=.346) -> (2π/.346)^2 = 329.9
    // Switch thumb scale: .6 / 987; track colour: .99 / 438.6
    // Slider drag: .9 / 1755; settle: .96 / 322; thumb scale: .6 / 987
    val MiuixSwitchThumbSpring: SpringSpec<Float> = spring(
        dampingRatio = .60f,
        stiffness = 329.90f,
        visibilityThreshold = .001f,
    )
    val MiuixSwitchThumbScaleSpring: SpringSpec<Float> = spring(
        dampingRatio = .60f,
        stiffness = 987f,
        visibilityThreshold = .001f,
    )
    val MiuixSwitchTrackSpring: SpringSpec<androidx.compose.ui.graphics.Color> = spring(
        dampingRatio = .99f,
        stiffness = 438.6f,
    )
    val MiuixSliderDragSpring: SpringSpec<Float> = spring(
        dampingRatio = .90f,
        stiffness = 1755f,
        visibilityThreshold = .0001f,
    )
    val MiuixSliderSettleSpring: SpringSpec<Float> = spring(
        dampingRatio = .96f,
        stiffness = 322f,
        visibilityThreshold = .0001f,
    )
    val MiuixSliderThumbScaleSpring: SpringSpec<Float> = spring(
        dampingRatio = .60f,
        stiffness = 987f,
        visibilityThreshold = .001f,
    )
}

/**
 * Port of miuix-nav/.../runtime/NavSettleEasing.kt.
 *
 * Copyright 2026 compose-miuix-ui contributors.
 * Licensed under the Apache License, Version 2.0 (third_party/miuix/LICENSE).
 */
private class MiuixNavSettleEasing(
    response: Float = .8f,
    damping: Float = .95f,
) : Easing {
    private val r: Float
    private val w: Float
    private val c2: Float

    init {
        val omega = (2.0 * PI) / response
        val k = omega * omega
        val c = damping * 2.0 * (2.0 * PI) / response
        w = (sqrt(4.0 * k - c * c) / 2.0).toFloat()
        r = (-c / 2.0).toFloat()
        c2 = r / w
    }

    override fun transform(fraction: Float): Float {
        val t = fraction.toDouble()
        val decay = exp(r * t)
        return (decay * (-cos(w * t) + c2 * sin(w * t)) + 1.0).toFloat()
    }
}
