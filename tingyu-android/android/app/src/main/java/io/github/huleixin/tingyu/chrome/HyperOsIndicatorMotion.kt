// android/app/src/main/java/io/github/huleixin/tingyu/chrome/HyperOsIndicatorMotion.kt
// 澎湃（HyperOS）底栏选中胶囊的动效模型。
//
// 来源（两处，均为本次 1.5.329 新增移植）：
//   · MIUIX（compose-miuix-ui）miuix-glass 的 GlassNavigationBar / GlassNavigationIndicator /
//     NavigationDragTarget / GlassMotion —— Apache-2.0
//   · AuraPlayer 1.0.2 新增的「HyperOS 底部导航栏」（HyperOsGlassNavigation）—— AGPL-3.0-or-later
// 上游那套导航栏是 MIUIX 的 GlassNavigationBar；听屿不引入 MIUIX 依赖（玻璃材质走 kyant0
// backdrop 1.0.6，见 DockGlassOptics），这里只复刻它的**动效模型**：
//
//   1. 双边缘弹簧：指示器左右两条边各跑一个弹簧，前缘 0.7/0.4s、后缘 0.75/0.5s。
//      前缘快、后缘慢 → 行程中胶囊被自然拉长成水滴形，收住时两端各自回弹。
//      （旧实现是「单值弹簧 + 按剩余距离手工拉伸」，形变与速度无关，手感是假的。）
//   2. 拖动跟手：改用临界阻尼的快速弹簧（1.0/0.15s），同一格内拖动带最多 60px 的拖尾；
//      跨格时拖尾归零，换回双边缘弹簧。
//   3. 按下即预览、松手才提交：手指按下那一刻指示器就滑到触点所在格，松手才发 navigate；
//      手势取消则退回原选中项，不触发回调。
//   4. 按压反馈：指示器整体按短边让出 10dp（下限 0.9 倍）并加深填充色；
//      内容不再变灰、不再缩放图标，只把整项透明度降到 0.6（150ms）。
//
// 红线：**不新增任何 pointerInput 层**。手势仍由 DampedDragAnimation 提供，这里只接它的
// onDragStarted / onDrag / onTap / onDragStopped / onDragCancelled 回调。
// 1.5.327 之前整条底栏被一层 pointerInput 盖住导致「完全点不动」，这条不能再踩。

package io.github.huleixin.tingyu.chrome

// 本文件的手势与几何部分为听屿原创实现：HyperOsGesture / 双 Animatable 边 /
// HyperOsDragTarget / hyperOsDragTarget / hyperOsIndicatorBounds / hyperOsPressScale。
// 弹簧时间常数取自 MIUIX，仅参数对齐，未复用其代码。
// 作者 Kirito-Jun <https://github.com/Kirito-Jun>　原创声明见仓库根 AUTHORS.md。

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.SpringSpec
import androidx.compose.animation.core.spring
import androidx.compose.ui.geometry.Offset
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.max

/**
 * 上游 folmeSpring：阻尼比 + 响应时间（秒）换算成 Compose 弹簧，刚度 = (2π / response)²。
 * 与 MIUIX `MiuixEasing.folmeSpring` 完全同式。
 */
private fun <T> folmeSpring(damping: Float, response: Float, visibilityThreshold: T? = null): SpringSpec<T> {
    val angularFrequency = (2.0 * Math.PI / response).toFloat()
    return spring(
        dampingRatio = damping,
        stiffness = angularFrequency * angularFrequency,
        visibilityThreshold = visibilityThreshold,
    )
}

/** 上游 GlassMotion 里与底栏相关的全部参数，逐值照抄。 */
internal object HyperOsMotion {
    /** 指示器前缘：0.7 阻尼 / 0.4s 响应。 */
    fun <T> leading(): SpringSpec<T> = folmeSpring(0.7f, 0.4f)

    /** 指示器后缘：0.75 阻尼 / 0.5s 响应，比前缘慢一档，行程中把胶囊拉长。 */
    fun <T> trailing(): SpringSpec<T> = folmeSpring(0.75f, 0.5f)

    /** 拖动跟随：临界阻尼 / 0.15s 响应，几乎与手指同步。 */
    fun <T> dragFollow(): SpringSpec<T> = folmeSpring(1f, 0.15f)

    /** 前缘用快弹簧、后缘用慢弹簧。 */
    fun <T> edgeSpring(leading: Boolean): SpringSpec<T> = if (leading) leading() else trailing()

    /** 按下时指示器收紧。 */
    fun pressDown(): SpringSpec<Float> = folmeSpring(0.99f, 0.15f, 0.001f)

    /** 松手时指示器弹回。 */
    fun pressUp(): SpringSpec<Float> = folmeSpring(0.99f, 0.3f, 0.001f)

    /** 按下时填充色加深。 */
    fun pressFillEnter(): SpringSpec<Float> = folmeSpring(1f, 0.2f, 0.001f)

    /** 松手时填充色回落。 */
    fun pressFillExit(): SpringSpec<Float> = folmeSpring(0.95f, 0.35f, 0.001f)

    /** 内容着色曲线：150ms cubic-bezier(0.33, 0, 0.67, 1)。 */
    const val ContentFadeMs: Int = 150
    val ContentEasing = CubicBezierEasing(0.33f, 0f, 0.67f, 1f)

    /** 同一格内拖动的拖尾上限（像素，上游刻意不随密度缩放）。 */
    const val TrailCapPx: Float = 60f

    /**
     * 走位范围比**渲染**范围宽出的量（dp）。
     *
     * 上游来源：`travelStart = contentStart - contentInset` = 8dp − 8dp = **0**，
     * 而渲染下限 `contentStart - overhang` = 8dp − 5dp = **3dp** —— 走位比渲染宽 3dp。
     *
     * 手指推过最外侧目的地时，弹簧目标继续往外走这么多，渲染边被 [hyperOsIndicatorBounds]
     * 夹住 → 胶囊被压扁；弹簧本身不停，所以松手回弹。
     * **这段与拖动速度无关** —— 慢速长按拖到边缘同样有挤压。
     *
     * 1.5.329 漏了这一段：走位与渲染都设成 `[0, width]`，静态挤压量 = 0，
     * 只剩「拖尾被夹住」这条与速度成正比的路径，表现为快拖有挤压、慢拖没有。
     *
     * 注意上游的胶囊本身还带 `overhang × 2 = 10dp` 的加宽（比格宽），听屿没有加宽
     * （内框只有 3.28dp 内边距，加宽会让首末格被夹掉一侧），所以听屿的胶囊窄 10dp，
     * 同样 3dp 的挤压在这里占比更大。
     */
    const val TravelOvershootDp: Float = 3f

    /** 按压时指示器在短边上让出的距离（dp）。 */
    const val PressInsetDp: Float = 10f

    /** 按压缩放下限。 */
    const val PressScaleMin: Float = 0.9f

    /** 按下项的内容透明度。 */
    const val PressedAlpha: Float = 0.6f

    /** 按下时填充色在静止值上再加深多少（暗 / 亮），取自上游 0.12→0.26、0.06→0.16 的绝对增量。 */
    const val PressFillDeltaDark: Float = 0.14f
    const val PressFillDeltaLight: Float = 0.10f
}

/**
 * 一次手势期间的指针状态。全部是普通字段：只在手势回调里读写，不参与重组。
 */
internal class HyperOsGesture {
    /** 手势所在矩形的宽高（像素），松手回调拿不到 size，用它兜底。 */
    var width: Float = 0f
    var height: Float = 0f

    /** 手指按下时的 x（像素，相对内框）。 */
    var downX: Float = 0f

    /** 累计位移后的「选择坐标」，用来判断当前落在哪一格。 */
    var selectionX: Float = 0f

    /** 按下时手指相对胶囊左缘的偏移；NaN 表示还没越过 touchSlop、胶囊尚未开始跟手。 */
    var grabOffset: Float = Float.NaN

    /** 当前所在格。 */
    var current: Int = 0
}

/**
 * 指示器两条边 + 按压反馈的弹簧状态。
 *
 * 两条边各是一个 [Animatable]，目标变化时沿用当前速度（Compose 的 animateTo 默认以当前速度为初速），
 * 因此拖动中途改目标不会顿一下。
 */
internal class HyperOsIndicatorMotion(private val scope: CoroutineScope) {
    // 像素单位：0.5px 以下不可见，用它当收敛阈值，省掉一长串亚像素尾帧。
    private val leftEdge = Animatable(0f, 0.5f)
    private val rightEdge = Animatable(0f, 0.5f)
    private val pressScale = Animatable(1f, 0.001f)
    private val pressFill = Animatable(0f, 0.001f)

    val left: Float get() = leftEdge.value
    val right: Float get() = rightEdge.value
    val scale: Float get() = pressScale.value
    val fill: Float get() = pressFill.value.coerceIn(0f, 1f)

    /** 尚未摆放（首次布局前）：两条边都是 0。 */
    val unplaced: Boolean get() = rightEdge.value <= leftEdge.value

    fun snapTo(newLeft: Float, newRight: Float) {
        scope.launch { leftEdge.snapTo(newLeft) }
        scope.launch { rightEdge.snapTo(newRight) }
    }

    /**
     * 把两条边送到新目标。默认按「往哪边走」选弹簧：目标在右侧时左缘是前缘（快）、右缘是后缘（慢）。
     * 拖动时由调用方显式传 [leftSpring] / [rightSpring]。
     */
    fun animateTo(
        newLeft: Float,
        newRight: Float,
        leftSpring: SpringSpec<Float> = HyperOsMotion.edgeSpring(newLeft <= left),
        rightSpring: SpringSpec<Float> = HyperOsMotion.edgeSpring(newLeft > left),
    ) {
        if (leftEdge.targetValue == newLeft && rightEdge.targetValue == newRight) return
        scope.launch { leftEdge.animateTo(newLeft, leftSpring) }
        scope.launch { rightEdge.animateTo(newRight, rightSpring) }
    }

    /** 按下 / 松手：[targetScale] 是按压时的目标缩放（由 [hyperOsPressScale] 算）。 */
    fun setPressed(pressed: Boolean, targetScale: Float = 1f) {
        scope.launch {
            pressScale.animateTo(
                if (pressed) targetScale else 1f,
                if (pressed) HyperOsMotion.pressDown() else HyperOsMotion.pressUp(),
            )
        }
        scope.launch {
            pressFill.animateTo(
                if (pressed) 1f else 0f,
                if (pressed) HyperOsMotion.pressFillEnter() else HyperOsMotion.pressFillExit(),
            )
        }
    }
}

/** 一次拖动事件算出的两条边目标与各自该用的弹簧。 */
internal class HyperOsDragTarget(
    val left: Float,
    val right: Float,
    val leftSpring: SpringSpec<Float>,
    val rightSpring: SpringSpec<Float>,
)

/**
 * 上游 navigationDragTarget：同格拖动带拖尾、跨格拖尾归零并换回边缘弹簧。
 *
 * @param left 当前胶囊左缘（像素）。
 * @param width 胶囊宽度（像素）。
 * @param minLeft 可走范围左端。
 * @param maxRight 可走范围右端。
 * @param delta 本次指针位移（像素，带符号）。
 * @param changedItem 这次移动是否跨到了另一格。
 */
internal fun hyperOsDragTarget(
    left: Float,
    width: Float,
    minLeft: Float,
    maxRight: Float,
    delta: Float,
    changedItem: Boolean,
): HyperOsDragTarget {
    val start = left.coerceIn(minLeft, (maxRight - width).coerceAtLeast(minLeft))
    val end = start + width
    val trail = if (changedItem) 0f else (abs(delta) * 4f).coerceAtMost(HyperOsMotion.TrailCapPx)
    val following = !changedItem
    val movingRight = delta > 0f
    return HyperOsDragTarget(
        // 拖尾只加在**移动方向的反侧**：往右拖时左缘往后拖，往左拖时右缘往后拖。
        left = if (delta > 0f && end < maxRight) start - trail else start,
        right = if (delta < 0f && start > minLeft) end + trail else end,
        leftSpring = if (following) HyperOsMotion.dragFollow() else HyperOsMotion.edgeSpring(!movingRight),
        rightSpring = if (following) HyperOsMotion.dragFollow() else HyperOsMotion.edgeSpring(movingRight),
    )
}

/**
 * 上游 navigationIndicatorBounds：只夹住**渲染**出来的两条边，弹簧本身不停，
 * 所以被夹住的那条边之后仍会回弹。
 */
internal fun hyperOsIndicatorBounds(
    left: Float,
    right: Float,
    containerWidth: Float,
    inset: Float,
    endInset: Float = inset,
): Offset {
    val min = inset.coerceIn(0f, containerWidth.coerceAtLeast(0f) / 2f)
    val max = (containerWidth - endInset.coerceAtLeast(0f)).coerceAtLeast(min)
    val start = left.coerceIn(min, max)
    return Offset(start, right.coerceIn(start, max))
}

/** 上游 glassPressScale：按压时在短边上让出 10dp，下限 0.9 倍。 */
internal fun hyperOsPressScale(shorterSidePx: Float, density: Float): Float = if (shorterSidePx <= 0f) {
    1f
} else {
    max(
        (shorterSidePx - HyperOsMotion.PressInsetDp * density) / shorterSidePx,
        HyperOsMotion.PressScaleMin,
    )
}
