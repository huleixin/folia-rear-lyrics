// android/app/src/main/java/io/github/huleixin/tingyu/chrome/LiquidInteraction.kt
// 移植自 AuraPlayer (https://github.com/ColdP/AuraPlayer) 的
// app/src/main/java/btm/m/auraplayer/ui/navigation/LiquidInteraction.kt
// 该文件为 Apache-2.0（源自 Kyant0/AndroidLiquidGlass Backdrop catalog）。
//
// 与上游的差异（听屿使用 kyant0 backdrop 1.0.6，而非上游的 2.0.0）：
//   · 1.0.6 没有 com.kyant.backdrop.RuntimeShader / asComposeShader / isRuntimeShaderSupported，
//     这里直接用 android.graphics.RuntimeShader（API 33+）并自行做版本判断；
//   · 低版本走与上游一致的 drawCircle 退化路径。
package io.github.huleixin.tingyu.chrome

import android.os.Build
import android.os.SystemClock
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.VisibilityThreshold
import androidx.compose.animation.core.spring
import androidx.compose.foundation.MutatorMutex
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerId
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.changedToUpIgnoreConsumed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.util.fastCoerceIn
import androidx.compose.ui.util.fastFirstOrNull
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlin.math.abs

/** 拖动/按压驱动：值、按压进度、缩放与速度各自独立弹簧，按下放大、松手回弹。 */
internal class DampedDragAnimation(
    private val animationScope: CoroutineScope,
    initialValue: Float,
    private val valueRange: ClosedRange<Float>,
    private val visibilityThreshold: Float,
    private val initialScale: Float,
    private val pressedScale: Float,
    private val onDragStopped: DampedDragAnimation.() -> Unit,
    private val onDrag: DampedDragAnimation.(size: IntSize, dragAmount: Offset) -> Unit,
    private val awaitTargetBeforeRelease: Boolean = true,
    private val followFingerImmediately: Boolean = false,
    private val onTap: (DampedDragAnimation.(size: IntSize, position: Offset) -> Unit)? = null,
    private val onDragStarted: (DampedDragAnimation.(size: IntSize, position: Offset) -> Unit)? = null,
    private val onDragCancelled: (DampedDragAnimation.() -> Unit)? = null,
    private val trackDirectVelocity: Boolean = false,
    /**
     * 选中位置的弹簧阻尼。上游固定 1f（临界阻尼，无过冲、收得快），
     * 液态玻璃沿用该值；澎湃悬浮需要「缓慢回弹」，由调用方传入欠阻尼参数。
     */
    valueSpringDamping: Float = 1f,
    /** 选中位置的弹簧刚度。上游固定 1000f。 */
    valueSpringStiffness: Float = 1000f,
    /**
     * 按「剩余距离」选弹簧（澎湃用）。距离单位是页签格数：
     * 近距离 → 阻尼高、收敛快，Q 弹路径短；远距离 → 阻尼低、路径长，过冲更明显。
     * 不传时一律用构造参数里的固定弹簧（液态/鸿蒙行为不变）。
     */
    private val valueSpringFor: ((distance: Float) -> androidx.compose.animation.core.AnimationSpec<Float>)? = null,
) {
    private val valueAnimationSpec = spring(valueSpringDamping, valueSpringStiffness, visibilityThreshold)

    /**
     * 距离相关的弹簧：澎湃按「起点到目标的距离」选阻尼/刚度，其它样式走固定弹簧。
     *
     * 按**本次动画的起点**（animateTo 被调用那一刻的 value）分档缓存，一次动画内不再变档：
     * 1.5.322 之前每次调用都新建一个 spring 对象，拖动时 updateValue 每帧走到这里；
     * 而按「target - 当前 value」分档会在动画中途反复跳档（距离缩小 → 落到更近的档），
     * 阻尼被中途改掉，手感会抖。
     * 现在按起点距离取一次档，动画全程用同一个 spec，最多新建 4 个对象。
     */
    private val specCache = arrayOfNulls<androidx.compose.animation.core.AnimationSpec<Float>>(4)

    private fun specFor(start: Float, target: Float): androidx.compose.animation.core.AnimationSpec<Float> {
        val provider = valueSpringFor ?: return valueAnimationSpec
        val distance = abs(target - start)
        val span = (valueRange.endInclusive - valueRange.start).coerceAtLeast(1e-3f)
        val bucket = ((distance / span) * 3f).toInt().coerceIn(0, 3)
        return specCache[bucket] ?: provider(distance).also { specCache[bucket] = it }
    }
    private val velocityAnimationSpec = spring(0.5f, 300f, visibilityThreshold * 10f)
    private val pressProgressAnimationSpec = spring(1f, 1000f, 0.001f)
    // 按压缩放的回弹：0.6/0.7 太弹（果冻感），0.88/0.90 又过于收敛。
    // 取 0.75/0.78：压下去与弹回来有一点余韵，但不晃。
    private val scaleXAnimationSpec = spring(0.75f, 235f, 0.001f)
    private val scaleYAnimationSpec = spring(0.78f, 235f, 0.001f)
    private val valueAnimation = Animatable(initialValue, visibilityThreshold)
    private val velocityAnimation = Animatable(0f, 5f)
    private val pressProgressAnimation = Animatable(0f, 0.001f)
    private val scaleXAnimation = Animatable(initialScale, 0.001f)
    private val scaleYAnimation = Animatable(initialScale, 0.001f)
    private val mutatorMutex = MutatorMutex()
    private val velocityTracker = VelocityTracker()
    private var directValue by mutableStateOf<Float?>(null)
    private var directVelocity by mutableFloatStateOf(0f)
    var isDragging by mutableStateOf(false)
        private set
    private var directValueJob: Job? = null

    val value: Float get() = directValue ?: valueAnimation.value
    val targetValue: Float get() = directValue ?: valueAnimation.targetValue
    val pressProgress: Float get() = pressProgressAnimation.value
    val scaleX: Float get() = scaleXAnimation.value
    val scaleY: Float get() = scaleYAnimation.value
    val velocity: Float get() = if (trackDirectVelocity && directValue != null) directVelocity else velocityAnimation.value

    val modifier: Modifier = Modifier.pointerInput(Unit) {
        inspectDragGestures(
            ignoreConsumed = followFingerImmediately,
            onDragStart = { change ->
                if (followFingerImmediately) {
                    directValueJob?.cancel()
                    directValue = value
                    directVelocity = 0f
                    isDragging = true
                }
                velocityTracker.resetTracking()
                if (trackDirectVelocity) velocityTracker.addPosition(change.uptimeMillis, Offset(value, 0f))
                press()
                onDragStarted?.invoke(this@DampedDragAnimation, size, change.position)
            },
            onDragEnd = {
                isDragging = false
                onDragStopped()
                release()
            },
            onTap = { change ->
                isDragging = false
                onTap?.invoke(this@DampedDragAnimation, size, change.position)
                release()
            },
            onDragCancel = {
                isDragging = false
                if (onDragCancelled != null) onDragCancelled.invoke(this@DampedDragAnimation) else onDragStopped()
                release()
            },
            onDrag = { change, dragAmount ->
                onDrag(size, dragAmount)
                val range = valueRange.endInclusive - valueRange.start
                if (trackDirectVelocity && range > 0f && dragAmount.x != 0f) {
                    velocityTracker.addPosition(change.uptimeMillis, Offset(value, 0f))
                    directVelocity = velocityTracker.calculateVelocity().x / range
                }
            }
        )
    }

    private fun press() {
        animationScope.launch {
            launch { pressProgressAnimation.animateTo(1f, pressProgressAnimationSpec) }
            launch { scaleXAnimation.animateTo(pressedScale, scaleXAnimationSpec) }
            launch { scaleYAnimation.animateTo(pressedScale, scaleYAnimationSpec) }
        }
    }

    private fun release() {
        animationScope.launch {
            withFrameNanos { }
            if (awaitTargetBeforeRelease && value != targetValue) {
                val threshold = (valueRange.endInclusive - valueRange.start) * 0.025f
                snapshotFlow { valueAnimation.value }
                    .filter { abs(it - valueAnimation.targetValue) < threshold }
                    .first()
            }
            launch { pressProgressAnimation.animateTo(0f, pressProgressAnimationSpec) }
            launch { scaleXAnimation.animateTo(initialScale, scaleXAnimationSpec) }
            launch { scaleYAnimation.animateTo(initialScale, scaleYAnimationSpec) }
        }
    }

    fun updateValue(value: Float) {
        val range = valueRange.endInclusive - valueRange.start
        if (range == 0f) return
        val target = value.coerceIn(valueRange)
        if (followFingerImmediately) {
            // 指针增量已是逐帧节奏：同步写入；逐事件排队 snap/animate 会丢增量并滞后于手指。
            directValue = target
            return
        }
        animationScope.launch {
            val start = valueAnimation.value
            valueAnimation.animateTo(target, specFor(start, target)) {
                velocityTracker.addPosition(SystemClock.uptimeMillis(), Offset(this.value, 0f))
                val targetVelocity = velocityTracker.calculateVelocity().x / range
                animationScope.launch {
                    velocityAnimation.animateTo(targetVelocity, velocityAnimationSpec)
                }
            }
        }
    }

    fun animateToValue(value: Float) {
        if (followFingerImmediately && (!trackDirectVelocity || directValue != null)) {
            if (isDragging) return // 拖动中途不允许宿主选中态抢走控制权。
            directValueJob?.cancel()
            directValueJob = animationScope.launch {
                directValue?.let { valueAnimation.snapTo(it) }
                if (trackDirectVelocity) velocityAnimation.snapTo(directVelocity)
                directValue = null
                if (trackDirectVelocity) launch { velocityAnimation.animateTo(0f, velocityAnimationSpec) }
                val target = value.coerceIn(valueRange)
                val start = valueAnimation.value
                valueAnimation.animateTo(target, specFor(start, target))
            }
            return
        }
        animationScope.launch {
            mutatorMutex.mutate {
                press()
                val target = value.coerceIn(valueRange)
                val start = valueAnimation.value
                launch { valueAnimation.animateTo(target, specFor(start, target)) }
                if (velocity != 0f) launch { velocityAnimation.animateTo(0f, velocityAnimationSpec) }
                release()
            }
        }
    }
}

/** 跟随触点的柔光高亮：API 33+ 用 AGSL 着色器，否则退化为圆形叠加。 */
internal class InteractiveHighlight(
    private val animationScope: CoroutineScope,
    private val radiusMultiplier: Float = 1.5f,
    private val surfaceAlpha: Float = 0.08f,
    private val falloffMultiplier: Float = 0.5f,
    /**
     * 光斑半径（px）。默认按短边的 [radiusMultiplier] 倍；
     * 鸿蒙要「只亮三分之一」，由调用方按自身宽度给值。
     */
    private val radius: ((Size) -> Float)? = null,
    /**
     * 松手后光斑是否滑回按下时的起点。
     * 鸿蒙按华为原版行为传 false：光就停在最后一次触点位置淡出，「点哪就在哪消失」。
     */
    private val returnToStartOnRelease: Boolean = true,
    /**
     * 光效曝光（纯白 alpha 上限）。默认 0.45；鸿蒙在此基础上再提 50% → 0.675，
     * 对齐华为原版实拍里触点处近乎过曝的亮度。
     */
    private val exposure: Float = 0.45f,
    private val position: (size: Size, offset: Offset) -> Offset,
) {
    private val pressSpec = spring(0.85f, 320f, 0.001f)
    private val positionSpec = spring(0.5f, 300f, Offset.VisibilityThreshold)
    private val pressAnimation = Animatable(0f, 0.001f)
    private val positionAnimation = Animatable(Offset.Zero, Offset.VectorConverter, Offset.VisibilityThreshold)
    private var startPosition = Offset.Zero

    // 上游用 smoothstep(radius, radius * falloff, dist) 做线性夹断：边缘处亮度陡降，
    // 看起来是一圈有轮廓的光斑。鸿蒙要的是「柔和弥漫、无轮廓感」的提亮。
    // 做法是三层高斯，对照华为原版实拍：
    //   · hot  —— 触点处一小片接近过曝的亮核（0.38σ，权重 28%）；
    //   · core —— 主体光斑（σ，权重 50%）；
    //   · halo —— 1.9 倍宽、权重 22% 的尾巴，让衰减一直延续到 0，没有硬边。
    private val shader = if (Build.VERSION.SDK_INT >= 33) android.graphics.RuntimeShader(
        """
        uniform float2 size;
        layout(color) uniform half4 color;
        uniform float radius;
        uniform float falloffMultiplier;
        uniform float2 position;
        half4 main(float2 coord) {
            float dist = distance(coord, position);
            float sigma = radius * falloffMultiplier;
            float d2 = dist * dist;
            float hot = exp(-d2 / (2.0 * sigma * 0.38 * sigma * 0.38));
            float core = exp(-d2 / (2.0 * sigma * sigma));
            float halo = exp(-d2 / (2.0 * sigma * 1.9 * sigma * 1.9));
            float intensity = 0.28 * hot + 0.50 * core + 0.22 * halo;
            return color * intensity;
        }
        """.trimIndent()
    ) else null

    val modifier: Modifier = Modifier.drawWithContent {
        val progress = pressAnimation.value
        if (progress > 0f) {
            if (shader != null) {
                // 整面极淡的提亮，保证触点之外也有均匀的漫射感。
                // 鸿蒙传 surfaceAlpha = 0：需求是「只亮三分之一」，整面提亮会让整条底栏都泛白。
                if (surfaceAlpha > 0f) {
                    drawRect(Color.White.copy(alpha = surfaceAlpha * progress), blendMode = BlendMode.Plus)
                }
                val highlightPosition = position(size, positionAnimation.value)
                shader.setFloatUniform("size", size.width, size.height)
                // 纯白、无色相，只做提亮；曝光由调用方给（鸿蒙 0.675，液态 0.45）。
                shader.setColorUniform("color", Color.White.copy(alpha = exposure * progress).toArgb())
                shader.setFloatUniform("radius", radius?.invoke(size) ?: (size.minDimension * radiusMultiplier))
                shader.setFloatUniform("falloffMultiplier", falloffMultiplier)
                shader.setFloatUniform(
                    "position",
                    highlightPosition.x.fastCoerceIn(0f, size.width),
                    highlightPosition.y.fastCoerceIn(0f, size.height)
                )
                drawRect(ShaderBrush(shader), blendMode = BlendMode.Plus)
            } else {
                // API 33 以下没有 AGSL：用径向渐变代替硬边圆，同样保持“无轮廓”的观感。
                val r = radius?.invoke(size) ?: (size.minDimension * radiusMultiplier)
                val center = position(size, positionAnimation.value)
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(
                            Color.White.copy(alpha = exposure * progress),
                            Color.White.copy(alpha = exposure * 0.44f * progress),
                            Color.White.copy(alpha = exposure * 0.16f * progress),
                            Color.Transparent,
                        ),
                        center = center,
                        radius = r * 1.9f,
                    ),
                    radius = r * 1.9f,
                    center = center,
                    blendMode = BlendMode.Plus,
                )
            }
        }
        drawContent()
    }

    val gestureModifier: Modifier = Modifier.pointerInput(animationScope) {
        inspectDragGestures(
            // 页签 clickable 会在 Main pass 消费手势；这个观察者仍需拿到事件流，高亮才能跟手。
            ignoreConsumed = true,
            onDragStart = { down -> onPress(down.position) },
            onDragEnd = { onRelease() },
            onDragCancel = { onRelease() },
            onDrag = { change, _ -> onMove(change.position) }
        )
    }

    /**
     * 外部驱动入口。鸿蒙不再单独挂 [gestureModifier]——那一层 pointerInput 盖在整条底栏最上面，
     * 会把点击事件全部截走，导致整条底栏点不动。改为由 DampedDragAnimation 的回调驱动。
     */
    fun onPress(target: Offset) {
        startPosition = target
        animationScope.launch {
            launch { pressAnimation.animateTo(1f, pressSpec) }
            launch { positionAnimation.snapTo(target) }
        }
    }

    fun onMove(target: Offset) {
        animationScope.launch { positionAnimation.snapTo(target) }
    }

    fun onRelease() {
        animationScope.launch {
            launch { pressAnimation.animateTo(0f, pressSpec) }
            // 鸿蒙（returnToStartOnRelease = false）：光停在最后的触点位置淡出，不滑回按下时的起点。
            if (returnToStartOnRelease) launch { positionAnimation.animateTo(startPosition, positionSpec) }
        }
    }
}

private suspend fun PointerInputScope.inspectDragGestures(
    ignoreConsumed: Boolean = false,
    onDragStart: (PointerInputChange) -> Unit,
    onDragEnd: (PointerInputChange) -> Unit,
    onTap: (PointerInputChange) -> Unit = onDragEnd,
    onDragCancel: () -> Unit,
    onDrag: (PointerInputChange, Offset) -> Unit
) {
    awaitEachGesture {
        val initialDown = awaitFirstDown(false, PointerEventPass.Initial)
        val down = awaitFirstDown(false)
        onDragStart(down)
        onDrag(initialDown, Offset.Zero)
        var totalDrag = Offset.Zero
        val up = drag(initialDown.id, ignoreConsumed) {
            val delta = if (ignoreConsumed) it.position - it.previousPosition else it.positionChange()
            totalDrag += delta
            onDrag(it, delta)
        }
        if (up == null) {
            onDragCancel()
        } else if (totalDrag.getDistance() < viewConfiguration.touchSlop) {
            onTap(up)
        } else {
            onDragEnd(up)
        }
    }
}

private suspend inline fun AwaitPointerEventScope.drag(
    pointerId: PointerId,
    ignoreConsumed: Boolean = false,
    onDrag: (PointerInputChange) -> Unit
): PointerInputChange? {
    if (currentEvent.changes.fastFirstOrNull { it.id == pointerId }?.pressed != true) return null
    var pointer = pointerId
    while (true) {
        val event = awaitPointerEvent()
        val change = event.changes.fastFirstOrNull { it.id == pointer } ?: return null
        if (!ignoreConsumed && change.isConsumed) return null
        if (change.changedToUpIgnoreConsumed()) {
            val other = event.changes.fastFirstOrNull { it.pressed }
            if (other == null) return change
            pointer = other.id
        } else if (change.previousPosition != change.position) {
            onDrag(change)
            pointer = change.id
        }
    }
}
