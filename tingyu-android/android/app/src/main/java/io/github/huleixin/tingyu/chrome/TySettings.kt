package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.TingYuMotion

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.key
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import io.github.huleixin.tingyu.minimal.ui.CheckGlyph
import kotlinx.coroutines.CancellationException
import kotlin.math.abs
import kotlin.math.round
import kotlin.math.roundToInt

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/TySettings.kt
//
// 可复用的原生设置控件（原生化专项·第 21 轮）。
//
// 这八个组件是设置二级页脱离 DOM 测量的**唯一**入口：
//   SettingsGroup  分组标题 + 卡片容器
//   SettingsItem   基础行（标题 / 说明 / 右侧内容 / 点击），所有控件都由它派生
//   SettingsSwitch 开关
//   SettingsSelect 下拉
//   SettingsSlider 滑块
//   SettingsInput  文本输入
//   SettingsAction 普通动作行（跳转 / 执行）
//   SettingsDialog 二次确认对话框
//
// 硬约束（写在这里，页面不再各自发明）：
//   · 触摸目标 ≥48dp，行内点击区域与视觉区域同一块；
//   · 深浅色只从 TyPanelTheme 取，页面不允许自带色；
//   · 字体缩放跟随系统，不使用固定 px；
//   · 开关/下拉/滑块都有原生无障碍语义（Role.Switch / DropdownList / 进度）。
//
// 为什么不做成"每个页面一套"：设置里有 40+ 个子页，各写一套开关的结果就是
// 点击区不一样、深浅色不一样、无障碍语义不一样 —— 这正是本轮要收敛的东西。

// ---------------------------------------------------------------------------
// 分组与基础行
// ---------------------------------------------------------------------------

@Composable
internal fun SettingsGroup(
    theme: TyPanelTheme,
    title: String,
    hint: String = "",
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(top = 14.dp)) {
        if (title.isNotBlank()) {
            Text(
                title,
                color = LocalInterfacePalette.current.settingsGroup,
                fontSize = 13.sp,
                lineHeight = 18.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(start = 4.dp, bottom = 7.dp),
            )
        }
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(theme.card)
                .padding(horizontal = 14.dp, vertical = 4.dp),
            content = content,
        )
        if (hint.isNotBlank()) {
            Text(
                hint,
                color = theme.muted.copy(alpha = 0.88f),
                fontSize = 12.sp,
                lineHeight = 17.sp,
                modifier = Modifier.padding(start = 4.dp, top = 6.dp),
            )
        }
    }
}

/**
 * 基础设置行。所有具体控件都由它派生，保证"点击区、行高、禁用态、深浅色"只有一份实现。
 */
@Composable
internal fun SettingsItem(
    theme: TyPanelTheme,
    title: String,
    hint: String = "",
    icon: String = "",
    iconColor: Color = Color.Unspecified,
    titleColor: Color = Color.Unspecified,
    enabled: Boolean = true,
    onClick: (() -> Unit)? = null,
    onPressedChange: ((Boolean) -> Unit)? = null,
    trailing: @Composable (() -> Unit)? = null,
) {
    val palette = LocalInterfacePalette.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    LaunchedEffect(pressed) { onPressedChange?.invoke(pressed) }
    val resolvedIconColor = if (iconColor != Color.Unspecified) iconColor else palette.settingsIcon
    val resolvedTitleColor = if (titleColor != Color.Unspecified) titleColor else theme.text
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(10.dp))
            .chromePressed(interaction, scaleTo = .995f)
            .then(
                if (onClick != null) Modifier.clickable(
                    interactionSource = interaction,
                    indication = null,
                    enabled = enabled,
                    role = Role.Button,
                    onClick = onClick,
                ) else Modifier
            )
            .padding(vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon.isNotBlank()) {
            Box(Modifier.size(NativePageDesign.SettingsIcon.dp)) { PageIcon(icon, if (enabled) resolvedIconColor else theme.muted, Modifier.fillMaxSize()) }
            Spacer(Modifier.size(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(
                title,
                color = if (enabled) resolvedTitleColor else theme.muted,
                fontSize = 14.5.sp,
                lineHeight = 20.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (hint.isNotBlank()) {
                Spacer(Modifier.height(2.dp))
                Text(
                    hint,
                    color = theme.muted.copy(alpha = 0.88f),
                    fontSize = 12.sp,
                    lineHeight = 16.5.sp,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (trailing != null) {
            Spacer(Modifier.size(12.dp))
            trailing()
        }
    }
}

/** 分隔线：相邻两条设置项之间画一条，最后一条不画（由调用方控制）。 */
@Composable
internal fun SettingsDivider(theme: TyPanelTheme) {
    Box(Modifier.fillMaxWidth().height(0.75.dp).background(LocalInterfacePalette.current.controlDivider))
}

// ---------------------------------------------------------------------------
// 控件
// ---------------------------------------------------------------------------

@Composable
internal fun SettingsSwitch(
    theme: TyPanelTheme,
    title: String,
    hint: String = "",
    checked: Boolean,
    enabled: Boolean = true,
    onCheckedChange: (Boolean) -> Unit,
) {
    var pressed by remember { mutableStateOf(false) }
    SettingsItem(
        theme = theme,
        title = title,
        hint = hint,
        enabled = enabled,
        onClick = { onCheckedChange(!checked) },
        onPressedChange = { pressed = it },
        trailing = {
            SettingsSwitchGlyph(theme, checked, enabled, pressed, Modifier.semantics { contentDescription = title })
        },
    )
}

@Composable
internal fun SettingsSwitchGlyph(
    theme: TyPanelTheme,
    checked: Boolean,
    enabled: Boolean,
    pressed: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val reduced = LocalLiquidReduced.current
    // Miuix Switch: thumb position damping .6 / response .346, track colour .99 / 438.6,
    // pressed thumb scale 1.127 on .6 / 987.
    // Source: miuix-ui/.../basic/Switch.kt.
    val progress by animateFloatAsState(
        targetValue = if (checked) 1f else 0f,
        animationSpec = if (reduced) androidx.compose.animation.core.snap() else TingYuMotion.MiuixSwitchThumbSpring,
        label = "settings-switch-thumb",
    )
    val thumbScale by animateFloatAsState(
        targetValue = if (pressed && enabled) 1.127f else 1f,
        animationSpec = if (reduced) androidx.compose.animation.core.snap() else TingYuMotion.MiuixSwitchThumbScaleSpring,
        label = "settings-switch-thumb-scale",
    )
    val track by animateColorAsState(
        targetValue = when {
            !enabled -> theme.muted.copy(alpha = .20f)
            checked -> theme.accent.copy(alpha = .75f)
            else -> theme.muted.copy(alpha = .28f)
        },
        animationSpec = if (reduced) androidx.compose.animation.core.snap() else TingYuMotion.MiuixSwitchTrackSpring,
        label = "settings-switch-track",
    )
    Canvas(modifier.size(width = 46.dp, height = 28.dp)) {
        val radius = 11.dp.toPx()
        val start = 2.dp.toPx()
        val travel = (size.width - start * 2f - radius * 2f).coerceAtLeast(0f)
        val center = start + radius + travel * progress
        drawRoundRect(track, cornerRadius = androidx.compose.ui.geometry.CornerRadius(size.height / 2))
        drawCircle(theme.knob.copy(alpha = if (enabled) .95f else .58f), radius * thumbScale, Offset(center, size.height / 2))
    }
}

@Composable
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
internal fun SettingsSelect(
    theme: TyPanelTheme,
    title: String,
    hint: String = "",
    value: String,
    options: List<TySettingOption>,
    enabled: Boolean = true,
    placeholder: String = "",
    onOpen: () -> Unit = {},
    sheet:Boolean=false,
    onSelect: (String) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    val current = options.firstOrNull { it.value == value }?.label ?: placeholder.ifEmpty { value }
    Box {
        SettingsItem(
            theme = theme,
            title = title,
            hint = hint,
            enabled = enabled,
            onClick = { onOpen(); expanded = true },
            trailing = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        current,
                        modifier=Modifier.widthIn(max=130.dp),
                        color = if (enabled) theme.accent else theme.muted,
                        fontSize = 13.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.size(4.dp))
                    Box(Modifier.size(16.dp)) { PageIcon("chevron-down", theme.muted, Modifier.fillMaxSize()) }
                }
            },
        )
        val dialogSheet = if (sheet && expanded) androidx.compose.material3.rememberModalBottomSheetState() else null
        if (dialogSheet != null) androidx.compose.material3.ModalBottomSheet(
            onDismissRequest = { expanded = false }, containerColor = theme.surface, sheetState = dialogSheet,
            properties = androidx.compose.material3.ModalBottomSheetProperties(shouldDismissOnBackPress = false),
        ) {
            CommittedSheetBack(dialogSheet) { expanded = false }
            Column(Modifier.fillMaxWidth().padding(horizontal=20.dp).heightIn(max=520.dp).verticalScroll(rememberScrollState())){
                Text(title,color=theme.text,fontSize=18.sp,fontWeight=FontWeight.SemiBold,modifier=Modifier.padding(vertical=12.dp))
                options.forEach { option ->
                    SettingsChoice(theme, option.label, option.value == value, !option.disabled) {
                        expanded = false
                        onSelect(option.value)
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
        if(!sheet)SettingsOptionPopup(theme, title, options, value, visible = expanded, onClose = { expanded = false }) { picked ->
            expanded = false
            onSelect(picked)
        }
    }
}

/** A value choice uses the whole row and never implies another destination. */
@Composable
internal fun SettingsChoice(theme: TyPanelTheme, title: String, selected: Boolean, enabled: Boolean = true, onClick: () -> Unit) {
    val palette = LocalInterfacePalette.current
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(10.dp))
        .background(if (selected) palette.choiceSurface else Color.Transparent)
        .semantics { this.selected = selected }
        .clickable(enabled = enabled, role = Role.RadioButton, onClick = onClick)
        .padding(horizontal = 12.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, modifier = Modifier.weight(1f), fontSize = 14.sp,
            color = if (!enabled) theme.muted else if (selected) palette.choiceInk else theme.text)
        if (selected) CheckGlyph(palette.choiceInk, Modifier.size(16.dp))
    }
}

/** 下拉弹层：与面板里的选择块共用同一套外观（自绘 Popup，不依赖 Material 主题）。 */
@Composable
internal fun SettingsOptionPopup(
    theme: TyPanelTheme,
    label: String,
    options: List<TySettingOption>,
    value: String,
    onClose: () -> Unit,
    visible: Boolean,
    onDismiss: (String) -> Unit,
) {
    val palette = LocalInterfacePalette.current
    LiquidPopup(visible = visible, onDismissRequest = onClose) {
        Column(
            Modifier
                .widthIn(min = 200.dp, max = 280.dp)
                .heightIn(max = 360.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(theme.surface)
                .border(0.75.dp, palette.controlStroke, RoundedCornerShape(14.dp))
                .padding(vertical = 6.dp),
        ) {
            if (label.isNotBlank()) {
                Text(
                    label, color = theme.muted, fontSize = 11.sp, maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                )
            }
            Column(Modifier.verticalScroll(rememberScrollState())) { options.forEach { option ->
                val selected = option.value == value
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 44.dp)
                        .chromeClickable(
                            corner = 10.dp,
                            enabled = !option.disabled,
                            role = Role.Button,
                            onClick = { onDismiss(option.value) },
                        )
                        .background(if (selected) palette.choiceSurface else Color.Transparent)
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        option.label,
                        color = if (option.disabled) theme.muted else if (selected) palette.choiceInk else theme.text,
                        fontSize = 14.sp,
                        modifier = Modifier.weight(1f),
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (selected) Box(Modifier.size(16.dp)) { CheckGlyph(palette.choiceInk, Modifier.fillMaxSize()) }
                }
            } }
        }
    }
}

/**
 * 滑块：拖动中只更新本地视觉，松手才回传终值（不打业务层，也不打断正在播放的音频线程）。
 */
internal fun quantizeSettingSliderValue(raw: Float, min: Float, max: Float, step: Float): Float {
    val span = (max - min).coerceAtLeast(0.0001f)
    val clamped = raw.coerceIn(min, min + span)
    return if (step > 0f) (min + round((clamped - min) / step) * step).coerceIn(min, max) else clamped
}

/**
 * Shared horizontal-intent slider gesture:
 * - Vertical swipes yield immediately to parent vertical scroll containers.
 * - Tapping on the track never causes sudden accidental parameter jumps.
 * - Explicit horizontal drag past touchSlop arms smooth relative adjustment.
 */
@Composable
internal fun Modifier.horizontalSettingSliderGesture(
    key: Any?,
    enabled: Boolean,
    min: Float,
    max: Float,
    step: Float,
    edgeInsetPx: Float,
    currentValue: Float,
    onDragStateChange: (Boolean) -> Unit,
    onDraftChange: (Float) -> Unit,
    onCommit: (Float) -> Unit,
    onCancel: (Float) -> Unit = onDraftChange,
): Modifier {
    val latestValue by rememberUpdatedState(currentValue)
    val latestInset by rememberUpdatedState(edgeInsetPx)
    val latestOnDragStateChange by rememberUpdatedState(onDragStateChange)
    val latestOnDraftChange by rememberUpdatedState(onDraftChange)
    val latestOnCommit by rememberUpdatedState(onCommit)
    val latestOnCancel by rememberUpdatedState(onCancel)
    return this.pointerInput(key, enabled, min, max, step) {
        if (!enabled) return@pointerInput
        val span = (max - min).coerceAtLeast(0.0001f)
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false)
            val startValue = latestValue.coerceIn(min, max)
            var armed = false
            var armX = down.position.x
            var latest = startValue
            var endedByUp = false
            try {
                while (true) {
                    val event = awaitPointerEvent()
                    val change = event.changes.firstOrNull { it.id == down.id } ?: break
                    if (!change.pressed) {
                        endedByUp = change.previousPressed
                        break
                    }
                    if (!armed) {
                        if (change.isConsumed) break
                        val dx = change.position.x - down.position.x
                        val dy = change.position.y - down.position.y
                        val slop = viewConfiguration.touchSlop
                        if (abs(dy) > slop && abs(dy) >= abs(dx)) break
                        if (abs(dx) > slop && abs(dx) > abs(dy) * 1.25f) {
                            armed = true
                            armX = change.position.x
                            change.consume()
                            latestOnDragStateChange(true)
                        }
                    } else {
                        change.consume()
                        val usableWidth = (size.width - latestInset * 2f).coerceAtLeast(1f)
                        val next = quantizeSettingSliderValue(
                            startValue + ((change.position.x - armX) / usableWidth) * span,
                            min,
                            max,
                            step,
                        )
                        if (next != latest) {
                            latest = next
                            latestOnDraftChange(next)
                        }
                    }
                }
                if (armed) {
                    latestOnDragStateChange(false)
                    if (endedByUp && latest != startValue) {
                        latestOnCommit(latest)
                    } else {
                        latestOnCancel(startValue)
                    }
                }
            } catch (cancelled: CancellationException) {
                if (armed) {
                    latestOnDragStateChange(false)
                    latestOnCancel(startValue)
                }
                throw cancelled
            }
        }
    }
}

@Composable
internal fun SettingsSlider(
    theme: TyPanelTheme,
    title: String,
    hint: String = "",
    value: Float,
    min: Float,
    max: Float,
    step: Float = 0f,
    unit: String = "",
    enabled: Boolean = true,
    showLabel: Boolean = true,
    onPreview: ((Float) -> Unit)? = null,
    onCommit: (Float) -> Unit,
) {
    var draft by remember(title, min, max) { mutableFloatStateOf(value.coerceIn(min, max)) }
    var dragging by remember { mutableStateOf(false) }
    val preview by rememberUpdatedState(onPreview)
    val latestCommit by rememberUpdatedState(onCommit)
    // Sync external updates when idle without interrupting active horizontal dragging.
    LaunchedEffect(value, min, max) { if (!dragging) draft = value.coerceIn(min, max) }
    val span = (max - min).coerceAtLeast(0.0001f)
    val palette = LocalInterfacePalette.current
    val density = LocalDensity.current
    val trackRadiusPx = with(density) { 10.dp.toPx() }
    val formattedValue = "${formatSettingValue(draft, step)}$unit"
    val rangeSteps = if (step > 0f && span / step <= 100f) ((span / step).roundToInt() - 1).coerceAtLeast(0) else 0

    Column(Modifier.fillMaxWidth().padding(vertical = if (showLabel) 8.dp else 0.dp)) {
        if (showLabel) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(
                        title,
                        color = if (enabled) theme.text else theme.muted,
                        fontSize = 14.5.sp,
                        lineHeight = 20.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    if (hint.isNotBlank()) {
                        Spacer(Modifier.height(2.dp))
                        Text(
                            hint,
                            color = theme.muted.copy(alpha = 0.88f),
                            fontSize = 12.sp,
                            lineHeight = 16.5.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                Spacer(Modifier.size(12.dp))
                Text(
                    formattedValue,
                    color = if (enabled) theme.accent else theme.muted,
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Spacer(Modifier.height(4.dp))
        }
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val widthPx = with(density) { maxWidth.toPx() }
            val progress = ((draft - min) / span).coerceIn(0f, 1f)
            val reduced = LocalLiquidReduced.current
            // Miuix Slider: while dragging damping .9 / stiffness 1755, on settle .96 / 322,
            // thumb scale .6 / 987. Source: miuix-ui/.../basic/Slider.kt.
            val visualProgress by animateFloatAsState(
                targetValue = progress,
                animationSpec = when {
                    reduced -> androidx.compose.animation.core.snap()
                    dragging -> TingYuMotion.MiuixSliderDragSpring
                    else -> TingYuMotion.MiuixSliderSettleSpring
                },
                label = "settings-slider-progress",
            )
            val thumbScale by animateFloatAsState(
                // Miuix Slider.kt: pressed/dragging thumb target is 1.127, not a hand-picked
                // 1.1875. Keep the 8dp base and let the reference scale drive it.
                targetValue = if (dragging && enabled) 1.127f else 1f,
                animationSpec = if (reduced) androidx.compose.animation.core.snap() else TingYuMotion.MiuixSliderThumbScaleSpring,
                label = "settings-slider-thumb",
            )
            val thumbCenterPx = trackRadiusPx + (widthPx - trackRadiusPx * 2f).coerceAtLeast(0f) * progress
            Canvas(
                Modifier
                    .fillMaxWidth()
                    .height(42.dp)
                    .alpha(if (enabled) 1f else 0.45f)
                    .focusable(enabled)
                    .onKeyEvent { keyEvent ->
                        if (!enabled || keyEvent.type != KeyEventType.KeyDown) return@onKeyEvent false
                        val delta = if (step > 0f) step else span / 20f
                        val nextRaw = when (keyEvent.key) {
                            Key.DirectionLeft, Key.Minus, Key.NumPadSubtract -> draft - delta
                            Key.DirectionRight, Key.Plus, Key.Equals, Key.NumPadAdd -> draft + delta
                            else -> return@onKeyEvent false
                        }
                        val next = quantizeSettingSliderValue(nextRaw, min, max, step)
                        val prev = draft
                        draft = next
                        preview?.invoke(next)
                        if (next != prev) latestCommit(next)
                        true
                    }
                    .semantics(mergeDescendants = true) {
                        if (title.isNotBlank()) contentDescription = title
                        stateDescription = formattedValue
                        progressBarRangeInfo = ProgressBarRangeInfo(draft.coerceIn(min, max), min..max, rangeSteps)
                        if (enabled) {
                            setProgress { target ->
                                val next = quantizeSettingSliderValue(target, min, max, step)
                                val prev = draft
                                draft = next
                                preview?.invoke(next)
                                if (next != prev) latestCommit(next)
                                true
                            }
                        }
                    }
                    .horizontalSettingSliderGesture(
                        key = title,
                        enabled = enabled,
                        min = min,
                        max = max,
                        step = step,
                        edgeInsetPx = trackRadiusPx,
                        currentValue = draft,
                        onDragStateChange = { dragging = it },
                        onDraftChange = { next ->
                            draft = next
                            preview?.invoke(next)
                        },
                        onCommit = { finalValue ->
                            draft = finalValue
                            preview?.invoke(finalValue)
                            latestCommit(finalValue)
                        },
                        onCancel = { initialValue ->
                            draft = initialValue
                            preview?.invoke(initialValue)
                        },
                    ),
            ) {
                val y = size.height / 2f
                val baseRadius = 8.dp.toPx()
                val activeRadius = baseRadius * thumbScale
                val restEdge = 10.dp.toPx()
                val x = restEdge + (size.width - restEdge * 2f).coerceAtLeast(0f) * visualProgress
                val inactiveColor = theme.muted.copy(alpha = if (palette.light) 0.24f else 0.28f)
                val activeColor = if (enabled) theme.accent else theme.accent.copy(alpha = 0.45f)
                drawLine(inactiveColor, Offset(restEdge, y), Offset(size.width - restEdge, y), 4.dp.toPx(), StrokeCap.Round)
                drawLine(activeColor, Offset(restEdge, y), Offset(x, y), 4.dp.toPx(), StrokeCap.Round)
                if (dragging && enabled) {
                    drawCircle(theme.accent.copy(alpha = 0.22f), 16.dp.toPx(), Offset(x, y))
                }
                drawCircle(palette.surface, activeRadius + 1.5.dp.toPx(), Offset(x, y))
                drawCircle(activeColor, activeRadius, Offset(x, y))
            }
            if (dragging && !showLabel) {
                Popup(
                    alignment = Alignment.TopStart,
                    offset = IntOffset(
                        x = (thumbCenterPx - with(density) { 28.dp.roundToPx() }).roundToInt().coerceAtLeast(0),
                        y = -with(density) { 28.dp.roundToPx() },
                    ),
                    properties = PopupProperties(focusable = false),
                ) {
                    Box(
                        Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(palette.surface)
                            .border(1.dp, palette.border, RoundedCornerShape(999.dp))
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        Text(
                            formattedValue,
                            color = theme.accent,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
    }
}

/** 数值格式化：整数不显示小数位，其余按步长决定精度。 */
internal fun formatSettingValue(value: Float, step: Float): String = when {
    step >= 1f || value == value.toInt().toFloat() -> value.toInt().toString()
    step >= 0.1f -> String.format("%.1f", value)
    else -> String.format("%.2f", value)
}

@Composable
internal fun SettingsInput(
    theme: TyPanelTheme,
    title: String,
    hint: String = "",
    value: String,
    placeholder: String = "",
    confirmLabel: String = "确定",
    multiline: Boolean = false,
    enabled: Boolean = true,
    immediate: Boolean = false,
    inputType: String = "text",
    onFocus: (Boolean) -> Unit = {},
    onDone: () -> Unit = {},
    onSubmit: (String) -> Unit,
) {
    var draft by remember(title) { mutableStateOf(value) }
    var focused by remember { mutableStateOf(false) }
    val palette = LocalInterfacePalette.current
    LaunchedEffect(value, focused) { if (!focused && value != draft) draft = value }
    Column(Modifier.fillMaxWidth().padding(vertical = 10.dp)) {
        Text(title, color = theme.text, fontSize = 14.5.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold)
        if (hint.isNotBlank()) {
            Spacer(Modifier.height(2.dp))
            Text(hint, color = theme.muted.copy(alpha = 0.88f), fontSize = 12.sp, lineHeight = 16.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Spacer(Modifier.height(8.dp))
        Box(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 46.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(palette.subtle)
                .then(if (focused) Modifier.border(1.dp, palette.fieldFocus, RoundedCornerShape(12.dp)) else Modifier)
                .padding(horizontal = 12.dp, vertical = 12.dp)
                .alpha(if (enabled) 1f else 0.45f),
            contentAlignment = Alignment.CenterStart,
        ) {
            if (draft.isEmpty() && placeholder.isNotBlank()) {
                Text(placeholder, color = theme.muted.copy(alpha = 0.7f), fontSize = 13.5.sp)
            }
            BasicTextField(
                value = draft,
                onValueChange = { draft = it; if (immediate) onSubmit(it) },
                enabled = enabled,
                singleLine = !multiline,
                textStyle = TextStyle(color = theme.text, fontSize = 13.5.sp, lineHeight = 19.sp),
                cursorBrush = SolidColor(theme.accent),
                visualTransformation = if (inputType == "password") PasswordVisualTransformation() else VisualTransformation.None,
                keyboardOptions = KeyboardOptions(keyboardType = when(inputType) { "password" -> KeyboardType.Password; "number" -> KeyboardType.Decimal; "url" -> KeyboardType.Uri; "email" -> KeyboardType.Email; else -> KeyboardType.Text }, imeAction = if (multiline) ImeAction.Default else ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { onSubmit(draft); onDone() }),
                modifier = Modifier.fillMaxWidth().onFocusChanged { if (focused != it.isFocused) { focused = it.isFocused; onFocus(focused) } },
            )
        }
        if (!immediate) {
            Spacer(Modifier.height(10.dp))
            DialogButton(
                theme = theme,
                label = confirmLabel,
                primary = true,
                danger = false,
                enabled = enabled,
                modifier = Modifier.fillMaxWidth(),
            ) { onSubmit(draft) }
        }
    }
}

@Composable
internal fun SettingsAction(
    theme: TyPanelTheme,
    title: String,
    hint: String = "",
    detail: String = "",
    icon: String = "",
    enabled: Boolean = true,
    danger: Boolean = false,
    onClick: () -> Unit,
) {
    SettingsItem(
        theme = theme,
        title = title,
        hint = hint,
        icon = icon,
        iconColor = if (danger) theme.danger else Color.Unspecified,
        titleColor = if (danger) theme.danger else Color.Unspecified,
        enabled = enabled,
        onClick = onClick,
        trailing = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (detail.isNotBlank()) {
                    Text(detail, color = theme.muted, fontSize = 12.5.sp, maxLines = 1)
                    Spacer(Modifier.size(4.dp))
                }
                Box(Modifier.size(16.dp)) { PageIcon("chevron-right", if (danger) theme.danger else theme.muted, Modifier.fillMaxSize()) }
            }
        },
    )
}

/**
 * 二次确认对话框（居中，危险动作用 danger 色）。
 * 与面板里的 confirm 块同一份外观，只是容器不同 —— 设置页里不弹底部面板。
 */
@Composable
internal fun SettingsDialog(
    theme: TyPanelTheme,
    title: String,
    message: String,
    confirmLabel: String,
    cancelLabel: String = "取消",
    danger: Boolean = true,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    io.github.huleixin.tingyu.chrome.CommittedBackHandler(enabled = true) { onDismiss() }
    Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(TyPanelDims.DialogRadius.dp))
                .background(theme.surface)
                .border(0.5.dp, theme.line.copy(alpha = 0.45f), RoundedCornerShape(TyPanelDims.DialogRadius.dp))
                .padding(22.dp),
        ) {
            if (title.isNotBlank()) {
                Text(title, color = theme.text, fontSize = 17.sp, lineHeight = 23.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(8.dp))
            }
            Text(message, color = theme.muted, fontSize = 13.5.sp, lineHeight = 20.sp)
            Spacer(Modifier.height(20.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                DialogButton(theme, cancelLabel, primary = false, danger = false, modifier = Modifier.weight(1f), onClick = onDismiss)
                DialogButton(theme, confirmLabel, primary = true, danger = danger, modifier = Modifier.weight(1f), onClick = onConfirm)
            }
        }
    }
}

@Composable
internal fun DialogButton(
    theme: TyPanelTheme,
    label: String,
    primary: Boolean,
    danger: Boolean,
    modifier: Modifier,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val palette = LocalInterfacePalette.current
    val fill = when {
        !enabled -> theme.card
        primary && danger -> theme.danger
        primary -> palette.button
        else -> theme.card
    }
    val ink = when {
        !enabled -> theme.muted.copy(alpha = 0.55f)
        primary && danger -> Color.White
        primary -> palette.onAccent
        else -> theme.text.copy(alpha = 0.88f)
    }
    Box(
        modifier
            .height(44.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(fill)
            .then(
                if (!primary) Modifier.border(0.5.dp, theme.line.copy(alpha = 0.55f), RoundedCornerShape(12.dp))
                else Modifier
            )
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                enabled = enabled,
                role = Role.Button,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = ink,
            fontSize = 14.sp,
            fontWeight = if (primary) FontWeight.SemiBold else FontWeight.Medium,
        )
    }
}

// ---------------------------------------------------------------------------
// 页面
// ---------------------------------------------------------------------------

/**
 * 语义化设置页：Compose 自己排版，不消费任何 DOM 测量结果。
 *
 * 一次只呈现一个设置分区（与 WebView 侧"打开一个 section"等价），滚动、键盘、深浅色
 * 由本函数负责。相邻同类条目之间自动画分隔线，分组之间留 14dp。
 */
internal val LocalSettingsScrollState = androidx.compose.runtime.compositionLocalOf<androidx.compose.foundation.ScrollState?> { null }

@Composable
internal fun TySettingsPageView(
    page: TySettingsPage,
    theme: TyPanelTheme,
    modifier: Modifier = Modifier,
    /** 顶部固定栏（毛玻璃标题栏）占用的高度：内容从这里往下开始，滚动时从玻璃后方穿出。 */
    contentTop: androidx.compose.ui.unit.Dp = 0.dp,
    bottomPadding: androidx.compose.ui.unit.Dp = 28.dp,
    scrollState: androidx.compose.foundation.ScrollState = rememberScrollState(),
    onAction: (String, String, Double) -> Unit,
) {
    // 标题由页面外框（SettingsFlowPage 的固定顶栏）绘制，这里只出内容 ——
    // 两级都画标题会在滚动时出现两个。
    androidx.compose.runtime.CompositionLocalProvider(LocalSettingsScrollState provides scrollState) {
        val window = LocalPadWindow.current
        val isSplitDetail = window.settingsDualPane
        val maxContentWidth = if (isSplitDetail || window.tablet) {
            window.settingsDetailMaxWidth.dp
        } else {
            androidx.compose.ui.unit.Dp.Unspecified
        }
        val horizontalPad = if (page.layout == null) {
            if (isSplitDetail) 22.dp else window.pageHorizontalMargin.dp
        } else {
            0.dp
        }
        Column(
            modifier.fillMaxSize().imePadding(),
            horizontalAlignment = if (isSplitDetail) androidx.compose.ui.Alignment.Start else androidx.compose.ui.Alignment.CenterHorizontally,
        ) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .then(if (maxContentWidth != androidx.compose.ui.unit.Dp.Unspecified) Modifier.widthIn(max = maxContentWidth) else Modifier)
                    .weight(1f)
                    .verticalScroll(scrollState)
                    .padding(start = horizontalPad, end = horizontalPad, top = contentTop)
                    .padding(bottom = bottomPadding),
            ) {
                // 分组切分：group 节点开一张卡片，其后的普通节点都装进这张卡片，
                // 直到遇到下一个 group。语义化模型的顺序即排版顺序，不需要 rect。
                TySettingsContent(page, theme, onAction)
            }
        }
    }
}

@Composable
internal fun TySettingsContent(page: TySettingsPage, theme: TyPanelTheme, onAction: PageAction) {
    if(page.layout!=null){
        androidx.compose.runtime.CompositionLocalProvider(androidx.compose.material3.LocalTextStyle provides TextStyle(color=theme.text,fontSize=14.sp,lineHeight=20.sp)){
            SettingsLayoutView(page.layout,page.nodes.associateBy{it.id},theme,onAction)
        }
        return
    }
    groupSettingsNodes(page.nodes).forEach { (group, items) ->
        key(group?.id ?: "ungrouped") {
            @Composable fun Items() {
                items.forEachIndexed { index, node ->
                    if (index > 0 && node.kind != "note" && items[index - 1].kind != "note") SettingsDivider(theme)
                    key(node.id) { TySettingItemView(theme, node, onAction) }
                }
            }
            if (group != null && group.id.startsWith("anchor:") && group.id == page.subtitle) {
                FocusedPreferenceGroup(page.key) { SettingsGroup(theme, group.title, group.hint) { Items() } }
            } else if (group != null) SettingsGroup(theme, group.title, group.hint) { Items() } else Items()
        }
    }
}

/** 把线性节点序列切成 (分组头, 组内条目) 的有序对。第一个 group 之前的条目自成一段。 */
internal fun groupSettingsNodes(nodes: List<TySettingNode>): List<Pair<TySettingNode?, List<TySettingNode>>> {
    val out = mutableListOf<Pair<TySettingNode?, List<TySettingNode>>>()
    var currentGroup: TySettingNode? = null
    var current = mutableListOf<TySettingNode>()
    fun flush() {
        if (current.isNotEmpty() || currentGroup != null) out += currentGroup to current
        current = mutableListOf()
    }
    nodes.forEach { node ->
        if (node.kind == "group") { flush(); currentGroup = node; return@forEach }
        current += node
    }
    flush()
    return out
}

/** 单个设置条目的渲染。所有控件都在这里集中分派，页面不再各写一套。 */
@Composable
private fun TySettingItemView(
    theme: TyPanelTheme,
    node: TySettingNode,
    onAction: (String, String, Double) -> Unit,
) {
    when (node.kind) {
        "switch" -> SettingsSwitch(theme, node.title, node.hint, node.value == "1", !node.disabled) { next ->
            onAction(TySettingEvent.set(node.action), if (next) "1" else "0", 0.0)
        }
        "select" -> if (node.inputType == "illustrated" || node.inputType == "cards") {
            PreferenceCards(theme, node, onAction)
        } else SettingsSelect(
            theme, node.title, node.hint, node.value, node.options, !node.disabled, node.placeholder,
            onOpen = { onAction("open:${node.action}", "", 0.0) },
        ) { picked -> onAction(TySettingEvent.set(node.action), picked, 0.0) }
        "slider" -> SettingsSlider(
            theme, node.title, node.hint, node.value.toFloatOrNull() ?: node.min,
            node.min, node.max, node.step, node.unit, !node.disabled,
        ) { next -> onAction(TySettingEvent.slide(node.action), "", next.toDouble()) }
        "input" -> SettingsInput(
            theme, node.title, node.hint, node.value, node.placeholder,
            node.confirmLabel, node.multiline, !node.disabled,
            immediate = node.immediate, inputType = node.inputType,
            onFocus = { onAction("focus:${node.action}", "", if (it) 1.0 else 0.0) },
            onDone = { onAction("enter:${node.action}", "", 0.0) },
        ) { text -> onAction(TySettingEvent.submit(node.action), text, 0.0) }
        "color" -> SettingsColor(theme, node, onAction)
        "checkbox" -> SettingsCheckbox(theme, node, onAction)
        "multiSelect" -> SettingsMultiSelect(theme, node, onAction)
        "reorder" -> SettingsOrder(theme, node, onAction)
        "source" -> DiscoverySourceSetting(theme, node, onAction)
        "sourceOrder" -> DiscoverySourceOrder(theme, node, onAction)
        "moduleOrder" -> DiscoveryModuleOrder(theme, node, onAction)
        "preview" -> SettingsPreview(node, onAction)
        "image" -> if (node.inputType == "qr") AccountQr(node) else SettingsImage(node)
        "action" -> when (node.inputType) {
            "provider" -> ProviderRow(theme, node, onAction)
            "fnmusic-server" -> ServerConnection(theme, node, onAction)
            else -> DefaultSettingsAction(theme, node, onAction)
        }
        "note" -> Text(
            node.title.ifEmpty { node.hint },
            color = if (node.value == "error") theme.danger else theme.muted,
            fontSize = 11.5.sp,
            lineHeight = 16.sp,
            modifier = Modifier.padding(horizontal = 4.dp, vertical = 8.dp),
        )
        else -> DefaultSettingsAction(theme, node, onAction)
    }
}

@Composable
private fun DefaultSettingsAction(theme: TyPanelTheme, node: TySettingNode, onAction: PageAction) {
        if (node.inputType == "choice") SettingsChoice(theme, node.title, node.detail == "✓", !node.disabled) {
            onAction(TySettingEvent.action(node.action), "", 0.0)
        } else SettingsAction(
            theme, node.title, node.hint, node.detail, node.icon, !node.disabled, node.value == "danger",
        ) { onAction(TySettingEvent.action(node.action), "", 0.0) }
}
