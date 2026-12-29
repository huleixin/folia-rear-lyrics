package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.TingYuMotion

import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.focusable
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.type
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.width
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.testTag
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import kotlin.math.roundToInt
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import io.github.huleixin.tingyu.minimal.ui.CheckGlyph
import kotlin.math.roundToInt

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanel.kt
//
// 统一二级面板渲染层：Sheet / Dialog / Menu 三种容器 + 六种内容块。
//
// 这一层只做三件事：
//   1. 把 TyPanel 画出来（视觉全部取自 TyPanelTheme，没有页面自定义色）；
//   2. 命中后把动作 id 原样回传（不解释语义，不做业务判断）；
//   3. 处理返回、遮罩、键盘、焦点与深浅色。
//
// 因此"新增一个二级操作面板"= React 侧拼一个 TyPanelModel，Kotlin 一行不改。

// ---------------------------------------------------------------------------
// 容器
// ---------------------------------------------------------------------------

/** 底部上滑面板容器：圆角 22dp、内容超高才滚动、键盘避让、返回键关闭。 */
@Composable
internal fun TySheetFrame(
    theme: TyPanelTheme,
    title: String,
    subtitle: String,
    heightFraction: Float,
    onClose: () -> Unit,
    headerExtra: @Composable () -> Unit = {},
    footer: (@Composable () -> Unit)? = null,
    /**
     * 内容是否由本容器滚动。true（默认）适合普通动作列表；false 用于内容自己就是
     * 一个 LazyColumn / 自带拖拽排序的长列表（队列抽屉、效果器页）—— 外面再套一层
     * verticalScroll 会和内层滚动抢手势。
     */
    scrollContent: Boolean = true,
    dragToDismiss: Boolean = false,
    image: String = "",
    navigationKey: String = "",
    canGoBack: Boolean = false,
    content: @Composable ColumnScope.() -> Unit,
) {
    BackHandler(enabled = true) { onClose() }
    val padWindow = LocalPadWindow.current
    val reduced = LocalLiquidReduced.current
    val scroll = key(navigationKey) { rememberScrollState() }
    val dismiss by rememberUpdatedState(onClose)
    val dragHandle = if (dragToDismiss) Modifier.pointerInput(Unit) {
        var distance = 0f
        detectVerticalDragGestures(
            onDragStart = { distance = 0f },
            onDragEnd = { if (distance > 56.dp.toPx()) dismiss() },
        ) { change, delta ->
            change.consume()
            distance += delta
        }
    } else Modifier
    // 遮罩由宿主统一画（TyPanelScrim），面板本体只滑自己；使用 Box + layout 约束最大高度，
    // 避免 IME 高度逐帧变化时触发 BoxWithConstraints 子组合。
    Box(Modifier.fillMaxSize().imePadding(), contentAlignment = Alignment.BottomCenter) {
        val sheetMaxWidth = if (padWindow.tablet) 680.dp else 560.dp
        Column(
            Modifier
                .widthIn(max = sheetMaxWidth)
                .fillMaxWidth()
                .layout { measurable, constraints ->
                    val maxPx = if (constraints.hasBoundedHeight) {
                        (constraints.maxHeight * heightFraction).roundToInt().coerceAtLeast(0)
                    } else {
                        constraints.maxHeight
                    }
                    val placeable = measurable.measure(
                        constraints.copy(maxHeight = minOf(constraints.maxHeight, maxPx)),
                    )
                    layout(placeable.width, placeable.height) {
                        placeable.placeRelative(0, 0)
                    }
                }
                .then(if (navigationKey.isNotEmpty() && !reduced) {
                    Modifier.animateContentSize(tween(TingYuMotion.PanelExitMs, easing = TingYuMotion.StageExit), alignment = Alignment.BottomCenter)
                } else Modifier)
                .liquidPanel("sheet")
                .clip(RoundedCornerShape(topStart = TyPanelDims.TopRadius.dp, topEnd = TyPanelDims.TopRadius.dp))
                .background(theme.surface)
                .then(if (dragToDismiss) Modifier.semantics { paneTitle = title } else Modifier)
                .align(Alignment.BottomCenter),
        ) {
            if (dragToDismiss) {
                Box(Modifier.fillMaxWidth().height(20.dp).then(dragHandle), contentAlignment = Alignment.Center) {
                    TySheetHandle(theme)
                }
            }
            TyPanelHeader(theme, title, subtitle, onClose, headerExtra, image = image, modifier = dragHandle,
                topInset = if (dragToDismiss) 2.dp else 14.dp, canGoBack = canGoBack)
            Column(
                Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .then(if (scrollContent) Modifier.verticalScroll(scroll) else Modifier)
                    .padding(horizontal = TyPanelDims.HorizontalPadding.dp),
                content = content,
            )
            if (footer != null) {
                Box(Modifier.fillMaxWidth().padding(horizontal = TyPanelDims.HorizontalPadding.dp)) { footer() }
            }
            Spacer(Modifier.height(TyPanelDims.BottomPadding.dp))
            Spacer(Modifier.navigationBarsPadding())
        }
    }
}

/** 居中卡片容器：受窗口可用高度、系统安全区与输入法约束；头部固定、中部独立滚动、底部操作区可固定。 */
@Composable
internal fun TyDialogFrame(
    theme: TyPanelTheme,
    title: String,
    subtitle: String,
    onClose: () -> Unit,
    settingsLayout: Boolean = false,
    footer: (@Composable ColumnScope.() -> Unit)? = null,
    bottomAligned: Boolean = false,
    content: @Composable ColumnScope.() -> Unit,
) {
    BackHandler(enabled = true) { onClose() }
    val padWindow = LocalPadWindow.current
    val sheet = bottomAligned && !padWindow.tablet
    val maxDialogWidth = if (padWindow.tablet && settingsLayout) 520.dp else if(sheet) 640.dp else 400.dp
    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .imePadding()
            .padding(horizontal = if(sheet) 0.dp else 16.dp, vertical = if(sheet) 0.dp else 16.dp),
        contentAlignment = if(sheet) Alignment.BottomCenter else Alignment.Center,
    ) {
        val maxCardHeight = maxHeight.coerceAtMost(720.dp)
        val horizPad = if (settingsLayout) 24.dp else TyPanelDims.HorizontalPadding.dp
        Column(
            Modifier
                .widthIn(max = maxDialogWidth)
                .fillMaxWidth(if(sheet) 1f else if (padWindow.tablet && settingsLayout) 0.96f else 0.92f)
                .heightIn(max = maxCardHeight)
                .liquidPanel(if (sheet) "sheet" else "dialog")
                .clip(if(sheet) RoundedCornerShape(28.dp,28.dp,0.dp,0.dp) else RoundedCornerShape(TyPanelDims.DialogRadius.dp))
                .background(theme.surface)
                .testTag("ty-dialog-card"),
        ) {
            if(sheet) {
                Spacer(Modifier.height(8.dp))
                Box(Modifier.align(Alignment.CenterHorizontally).size(36.dp,4.dp).clip(RoundedCornerShape(2.dp)).background(theme.muted.copy(alpha=0.42f)))
            }
            if (title.isNotBlank()) {
                Column(Modifier.fillMaxWidth().padding(horizontal = horizPad).testTag("ty-dialog-header")) {
                    Spacer(Modifier.height(20.dp))
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            title,
                            color = theme.text,
                            fontSize = if (settingsLayout) 20.sp else 17.sp,
                            lineHeight = if (settingsLayout) 28.sp else 23.sp,
                            fontWeight = if (settingsLayout) FontWeight.Bold else FontWeight.SemiBold,
                            modifier = Modifier.weight(1f),
                        )
                        if (settingsLayout) {
                            Box(
                                Modifier
                                    .size(32.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .semantics { contentDescription = "关闭" }
                                    .chromeClickable(role = Role.Button) { onClose() },
                                contentAlignment = Alignment.Center,
                            ) {
                                PageIcon("x", theme.muted, Modifier.size(18.dp))
                            }
                        }
                    }
                    if (subtitle.isNotBlank()) {
                        Spacer(Modifier.height(6.dp))
                        Text(subtitle, color = theme.muted, fontSize = 12.5.sp, lineHeight = 18.sp)
                    }
                    Spacer(Modifier.height(12.dp))
                }
            } else {
                Spacer(Modifier.height(16.dp))
            }
            Column(
                Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = horizPad)
                    .testTag("ty-dialog-body"),
                content = content,
            )
            if (footer != null) {
                Box(Modifier.fillMaxWidth().height(1.dp).background(theme.line))
                Column(
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = horizPad, vertical = 14.dp)
                        .testTag("ty-dialog-footer"),
                    content = footer,
                )
            } else {
                Spacer(Modifier.height(18.dp))
            }
        }
    }
}

/**
 * 贴触发元素展开的浮层菜单。
 *
 * 定位策略：以锚点矩形为准，向左下展开；下方空间不足时向上翻；四周各留 12dp 安全边距。
 * 拿不到可用锚点（或屏幕过小）时由调用方退化为 sheet —— 菜单可以变形状，不能消失。
 */
@Composable
internal fun TyMenuFrame(
    theme: TyPanelTheme,
    panel: TyPanel,
    onAction: (String, String, Double) -> Unit,
    onClose: () -> Unit,
) {
    BackHandler(enabled = true) { onClose() }
    val density = LocalDensity.current
    val origin=LocalMotionOrigin.current
    val menuFocus=remember { FocusRequester() }
    val focusManager=LocalFocusManager.current
    LaunchedEffect(panel.session) { menuFocus.requestFocus(); focusManager.moveFocus(FocusDirection.Next) }
    val nativeAnchor=remember(panel.session){origin.recent()}
    val anchor=nativeAnchor?:with(density){androidx.compose.ui.geometry.Rect(panel.anchor.x.dp.toPx(),panel.anchor.y.dp.toPx(),(panel.anchor.x+panel.anchor.w).dp.toPx(),(panel.anchor.y+panel.anchor.h).dp.toPx())}
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val screenW = maxWidth
        val screenH = maxHeight
        val margin = 12.dp
        val menuWidth = minOf(screenW - margin * 2, 264.dp)
        val anchorLeft = with(density) { anchor.left.toDp() }
        val anchorBottom = with(density) { anchor.bottom.toDp() }
        val anchorTop = with(density) { anchor.top.toDp() }
        // 菜单估算高度：标题 44 + 每行 46，上限屏高 60%；用估算值决定向上还是向下。
        val rows = panel.blocks.sumOf { block -> if (block is TyPanelBlock.Actions) block.items.size else 1 }
        val estimated = (52 + rows * 46).dp.coerceAtMost(screenH * 0.6f)
        val openUp = anchorBottom + estimated + margin > screenH && anchorTop - estimated - margin > 0.dp
        val x = anchorLeft.coerceIn(margin, (screenW - menuWidth - margin).coerceAtLeast(margin))
        val y = if (openUp) (anchorTop - estimated - 6.dp) else (anchorBottom + 6.dp)
        val position = with(density) { Offset(x.toPx(), y.coerceIn(margin, (screenH-estimated-margin).coerceAtLeast(margin)).toPx()) }
        Box(Modifier.offset { IntOffset(position.x.roundToInt(), position.y.roundToInt()) }) {
            Column(
                Modifier
                    .width(menuWidth)
                    .heightIn(max=screenH*.6f)
                    .focusRequester(menuFocus).focusable()
                    .semantics { paneTitle=panel.title }
                    .onPreviewKeyEvent { event ->
                        if(event.type!=KeyEventType.KeyDown) false else when(event.key) {
                            Key.Escape -> {onClose();true}
                            Key.DirectionDown -> focusManager.moveFocus(FocusDirection.Next)
                            Key.DirectionUp -> focusManager.moveFocus(FocusDirection.Previous)
                            else -> false
                        }
                    }
                    .liquidPanel("menu",anchor,position)
                    .clip(RoundedCornerShape(16.dp))
                    .background(theme.surface)
                    .border(1.dp, theme.line, RoundedCornerShape(16.dp))
                    .verticalScroll(rememberScrollState())
                    .padding(vertical = 6.dp),
            ) {
                if (panel.title.isNotBlank()) {
                    Text(
                        panel.title,
                        color = theme.muted,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                    )
                }
                panel.blocks.forEach { block ->
                    when (block) {
                        is TyPanelBlock.Actions -> block.items.forEach { item ->
                            TyActionRow(theme, item, enabled = !panel.busy) {
                                onAction(TyPanelEvent.action(item.id), "", 0.0)
                            }
                        }
                        is TyPanelBlock.Note -> TyNoteLine(theme, block)
                        else -> Unit // menu 只承载动作，其余块类型由 sheet 承担。
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 标题与通用件
// ---------------------------------------------------------------------------

@Composable
internal fun TySheetHandle(theme: TyPanelTheme) {
    Box(Modifier.size(InterfaceDesign.HandleWidth.dp, InterfaceDesign.HandleHeight.dp)
        .background(theme.muted.copy(alpha = .32f), RoundedCornerShape(50)))
}

@Composable
internal fun TyPanelHeader(
    theme: TyPanelTheme,
    title: String,
    subtitle: String,
    onClose: () -> Unit,
    headerExtra: @Composable () -> Unit = {},
    image: String = "",
    modifier: Modifier = Modifier,
    topInset: androidx.compose.ui.unit.Dp = 14.dp,
    canGoBack: Boolean = false,
) {
    Row(
        modifier.fillMaxWidth().padding(start = TyPanelDims.HorizontalPadding.dp, end = 12.dp, top = topInset, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (image.isNotBlank()) {
            PageArtwork(image, Modifier.size(48.dp), radius = 10.dp)
            Spacer(Modifier.size(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(title, color = theme.text, fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold,
                maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (subtitle.isNotBlank()) {
                Spacer(Modifier.height(3.dp))
                Text(subtitle, color = theme.muted, fontSize = 12.5.sp, lineHeight = 17.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        headerExtra()
        TyCloseButton(theme, onClose, label = if (canGoBack) "返回" else "关闭", back = canGoBack)
    }
    Spacer(Modifier.height(8.dp))
}

@Composable
internal fun TyCloseButton(theme: TyPanelTheme, onClose: () -> Unit, label: String = "关闭", back: Boolean = false) {
    Box(
        Modifier
            .size(44.dp)
            .semantics { contentDescription = label }
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, role = Role.Button, onClick = onClose),
        contentAlignment = Alignment.Center,
    ) {
        if (back) PageIcon("chevron-left", theme.text, Modifier.size(22.dp))
        else Canvas(Modifier.size(17.dp)) {
            val u = size.minDimension / 17f
            val w = 1.8f * u
            drawLine(theme.text, Offset(3f * u, 3f * u), Offset(14f * u, 14f * u), w, androidx.compose.ui.graphics.StrokeCap.Round)
            drawLine(theme.text, Offset(14f * u, 3f * u), Offset(3f * u, 14f * u), w, androidx.compose.ui.graphics.StrokeCap.Round)
        }
    }
}

/** 一行动作。触摸目标 ≥48dp；选中/危险/禁用各有明确视觉，不靠颜色单通道表达。 */
@Composable
internal fun TyActionRow(
    theme: TyPanelTheme,
    item: TyPanelAction,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val active = enabled && !item.disabled
    val palette = LocalInterfacePalette.current
    val ink = when {
        !active -> palette.disabled
        item.tone == "danger" -> theme.danger
        item.selected -> palette.choiceInk
        else -> theme.text
    }
    Column(modifier.fillMaxWidth()) {
        if (item.dividerBefore) {
            Box(Modifier.fillMaxWidth().padding(vertical = 6.dp).height(0.75.dp).background(theme.line.copy(alpha = 0.7f)))
        }
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(when {
                    item.selected -> palette.choiceSurface
                    pressed && active -> theme.card
                    else -> Color.Transparent
                })
                .clickable(
                    interactionSource = interaction,
                    indication = null,
                    enabled = active,
                    role = Role.Button,
                    onClick = onClick,
                )
                .padding(horizontal = 4.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (item.image.isNotBlank()) {
                PageArtwork(item.image, Modifier.size(40.dp), radius = 9.dp, resourceKey = item.id)
                Spacer(Modifier.size(12.dp))
            } else if (item.icon.isNotBlank()) {
                Box(Modifier.size(22.dp), contentAlignment = Alignment.Center) { PageIcon(item.icon, ink, Modifier.fillMaxSize()) }
                Spacer(Modifier.size(12.dp))
            }
            Column(Modifier.weight(1f)) {
                Text(item.label, color = ink, fontSize = 15.sp, lineHeight = 20.sp,
                    fontWeight = if (item.selected) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (item.hint.isNotBlank()) {
                    Spacer(Modifier.height(2.dp))
                    Text(item.hint, color = theme.muted.copy(alpha = if (active) 0.88f else 0.5f), fontSize = 12.sp,
                        lineHeight = 16.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            if (item.badge.isNotBlank()) {
                Spacer(Modifier.size(8.dp))
                Text(item.badge, color = theme.muted, fontSize = 12.sp, maxLines = 1)
            }
            if (item.selected) {
                Spacer(Modifier.size(8.dp))
                Box(Modifier.size(16.dp)) { CheckGlyph(theme.accent, Modifier.fillMaxSize()) }
            }
            if (item.disclosure && !item.selected) {
                Spacer(Modifier.size(8.dp))
                PageIcon("chevron-right", if (item.tone == "danger") theme.danger.copy(alpha = 0.72f) else theme.muted, Modifier.size(16.dp))
            }
        }
    }
}

@Composable
private fun TySheetActionRow(theme: TyPanelTheme, item: TyPanelAction, enabled: Boolean, click: (String) -> Unit) {
    val trailing = item.secondary
    if (trailing == null) {
        TyActionRow(theme, item, enabled) { click(item.id) }
        return
    }
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        TyActionRow(theme, item, enabled, modifier = Modifier.weight(1f)) { click(item.id) }
        Box(
            Modifier.size(48.dp).clip(RoundedCornerShape(12.dp))
                .background(if (pressed && enabled) theme.card else Color.Transparent)
                .semantics { contentDescription = trailing.label }
                .clickable(interactionSource = interaction, indication = null, enabled = enabled,
                    role = Role.Button, onClick = { click(trailing.id) }),
            contentAlignment = Alignment.Center,
        ) { PageIcon("ellipsis", if (enabled) theme.muted else LocalInterfacePalette.current.disabled, Modifier.size(20.dp)) }
    }
}

@Composable
private fun TyNoteLine(theme: TyPanelTheme, block: TyPanelBlock.Note) {
    val color = when (block.tone) {
        "error" -> theme.danger
        "accent" -> theme.accent
        else -> theme.muted
    }
    Text(block.text, color = color, fontSize = 12.5.sp, lineHeight = 18.sp,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp))
}

/** 分区小标题：面板里出现多段动作时给一段说明，避免十几行按钮糊成一片。 */
@Composable
private fun TyBlockLabel(theme: TyPanelTheme, label: String) {
    if (label.isBlank()) return
    Text(
        label,
        color = LocalInterfacePalette.current.settingsGroup,
        fontSize = 12.5.sp,
        lineHeight = 17.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(start = 4.dp, top = 14.dp, bottom = 5.dp),
    )
}

@Composable
private fun TyPanelActions(theme: TyPanelTheme, block: TyPanelBlock.Actions, enabled: Boolean, click: (String) -> Unit) {
    if (block.separated) {
        Box(Modifier.fillMaxWidth().padding(vertical = 6.dp).height(0.75.dp).background(theme.line))
    }
    TyBlockLabel(theme, block.label)
    if (block.layout == "quick") {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            block.items.forEach { item ->
                val palette = LocalInterfacePalette.current
                val active = enabled && !item.disabled
                val interaction = remember { MutableInteractionSource() }
                val pressed by interaction.collectIsPressedAsState()
                val ink = if (!active) palette.disabled else if (item.selected) palette.choiceInk else theme.accent
                Column(
                    Modifier.weight(1f).heightIn(min = 76.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (item.selected || pressed && active) palette.choiceSurface else theme.card)
                        .clickable(interactionSource = interaction, indication = null, enabled = active,
                            role = Role.Button, onClick = { click(item.id) })
                        .padding(horizontal = 2.dp, vertical = 12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
                ) {
                    PageIcon(item.icon, ink, Modifier.size(22.dp))
                    Text(item.label, color = ink, fontSize = 12.sp, lineHeight = 17.sp,
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        softWrap = false, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    } else if (block.compact && block.items.size in 2..3) {
        val fontScale = LocalDensity.current.fontScale
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            if (maxWidth >= (block.items.size * 96).dp && fontScale <= 1.2f) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    block.items.forEach { item ->
                        Box(Modifier.weight(1f)) { TyActionRow(theme, item, enabled) { click(item.id) } }
                    }
                }
            } else {
                Column { block.items.forEach { item -> TyActionRow(theme, item, enabled) { click(item.id) } } }
            }
        }
    } else {
        block.items.forEach { item -> TySheetActionRow(theme, item, enabled, click) }
    }
}

/** 主按钮（确认/创建）：只在输入与确认块里出现，使用主题高对比实心语义填充。 */
@Composable
internal fun TyPrimaryButton(
    theme: TyPanelTheme,
    label: String,
    enabled: Boolean,
    danger: Boolean = false,
    height: Dp = 46.dp,
    onClick: () -> Unit,
) {
    val palette = LocalInterfacePalette.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed && enabled && !LocalLiquidReduced.current) 0.985f else 1f, TingYuMotion.FastSpring, label = "ty-primary-press")
    val bg = when {
        !enabled -> theme.card
        danger -> palette.ordinary.error.surface
        else -> palette.button
    }
    val fg = when {
        !enabled -> palette.disabled
        danger -> palette.ordinary.error.ink
        else -> palette.onAccent
    }
    Box(
        Modifier
            .fillMaxWidth()
            .height(height)
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .clip(RoundedCornerShape(13.dp))
            .background(bg)
            .clickable(interactionSource = interaction, indication = null, enabled = enabled, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = fg,
            fontSize = 14.5.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun TySecondaryButton(theme: TyPanelTheme, label: String, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    Box(
        Modifier
            .fillMaxWidth()
            .height(44.dp)
            .clip(RoundedCornerShape(13.dp))
            .background(theme.card)
            .clickable(interactionSource = interaction, indication = null, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Text(label, color = theme.text.copy(alpha = 0.86f), fontSize = 14.sp, fontWeight = FontWeight.Medium) }
}

// ---------------------------------------------------------------------------
// 内容块
// ---------------------------------------------------------------------------

/** 把一张面板的内容块按序画出来。所有交互都只回传 id，不做业务判断。 */
@Composable
internal fun TyPanelBlocks(
    theme: TyPanelTheme,
    panel: TyPanel,
    onAction: (String, String, Double) -> Unit,
) {
    val busy = panel.busy
    panel.blocks.forEach { block ->
        when (block) {
            is TyPanelBlock.Actions -> {
                if(panel.id=="library-platform-order" && block.id=="order"){
                    val node=remember(block.items){
                        TySettingNode("order","order","","","","",false,"",0f,0f,1f,"","","",false,
                            block.items.map { TySettingOption(it.id,it.label) },"order",inputType="inline-order")
                    }
                    SettingsOrder(theme,node,{ _,text,_->onAction(TyPanelEvent.select(block.id),text,0.0) },false)
                }else TyPanelActions(theme, block, !busy) { id ->
                    onAction(TyPanelEvent.action(id), "", 0.0)
                }
            }
            is TyPanelBlock.Tabs -> {
                TyTabsBlock(theme, block, enabled = !busy) { tabId ->
                    onAction(TyPanelEvent.select(block.id), tabId, 0.0)
                }
            }
            is TyPanelBlock.Cards -> {
                TyCardsBlock(theme, block, enabled = !busy) { actionId ->
                    onAction(TyPanelEvent.action(actionId), "", 0.0)
                }
            }
            is TyPanelBlock.Select -> {
                TySelectRow(theme, block, enabled = !busy) { value ->
                    onAction(TyPanelEvent.select(block.id), value, 0.0)
                }
            }
            is TyPanelBlock.Toggle -> TyToggleRow(theme, block, enabled = !busy) { next ->
                onAction(TyPanelEvent.toggle(block.id), if (next) "1" else "0", 0.0)
            }
            is TyPanelBlock.Input -> TyInputRow(theme, block, enabled = !busy) { text ->
                onAction(TyPanelEvent.submit(block.id), text, 0.0)
            }
            is TyPanelBlock.Form -> TyFormBlock(
                theme = theme,
                block = block,
                enabled = !busy,
                onSubmit = { payloadJson -> onAction(TyPanelEvent.submit(block.id), payloadJson, 0.0) },
                onSecondary = { actionId, payloadJson -> onAction(TyPanelEvent.action(actionId), payloadJson, 0.0) },
            )
            is TyPanelBlock.Confirm -> TyConfirmBlock(theme, block, enabled = !busy) {
                onAction(TyPanelEvent.confirm(block.id), "", 0.0)
            }
            is TyPanelBlock.Note -> TyNoteLine(theme, block)
        }
    }
    if (panel.error.isNotBlank()) {
        Spacer(Modifier.height(6.dp))
        Text(panel.error, color = theme.danger, fontSize = 12.5.sp, lineHeight = 18.sp,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp))
    }
    if (busy) {
        Spacer(Modifier.height(10.dp))
        Text("处理中…", color = theme.muted, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 4.dp))
        Spacer(Modifier.height(6.dp))
    }
}

/**
 * 下拉选择行：左侧标题，右侧当前值 + 箭头，点开是贴着行的原生浮层菜单。
 * 这里不依赖 DOM 测量 —— 行高、内边距、菜单宽度全部由 Compose 决定。
 */
@Composable
private fun TySelectRow(
    theme: TyPanelTheme,
    block: TyPanelBlock.Select,
    enabled: Boolean,
    onSelect: (String) -> Unit,
) {
    var expanded by remember(block.id, block.value) { mutableStateOf(false) }
    val current = block.options.firstOrNull { it.value == block.value }?.label
        ?: block.placeholder.ifEmpty { block.value }
    val active = enabled && !block.disabled
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .clip(RoundedCornerShape(12.dp))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    enabled = active,
                    role = Role.DropdownList,
                    onClick = { expanded = true },
                )
                .padding(horizontal = 4.dp, vertical = 12.dp)
                .alpha(if (block.disabled) 0.55f else 1f),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(block.label, color = theme.text, fontSize = 14.5.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.size(10.dp))
            Text(current, color = if (active) theme.accent else theme.muted, fontSize = 13.5.sp, maxLines = 1,
                overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.size(4.dp))
            Box(Modifier.size(16.dp)) { PageIcon("chevron-down", theme.muted, Modifier.fillMaxSize()) }
        }
        run {
            LiquidPopup(visible = expanded, onDismissRequest = { expanded = false }) {
                Column(
                    Modifier
                        .widthIn(min = 200.dp, max = 300.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(theme.surface)
                        .border(1.dp, theme.line, RoundedCornerShape(14.dp))
                        .verticalScroll(rememberScrollState())
                    .padding(vertical = 6.dp),
                ) {
                    Text(block.label, color = theme.muted, fontSize = 11.sp,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp), maxLines = 1,
                        overflow = TextOverflow.Ellipsis)
                    block.options.forEach { option ->
                        val selected = option.value == block.value
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .heightIn(min = 44.dp)
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    role = Role.Button,
                                    onClick = { expanded = false; onSelect(option.value) },
                                )
                                .background(if (selected) theme.accent.copy(alpha = 0.10f) else Color.Transparent)
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(option.label, color = if (selected) theme.accent else theme.text, fontSize = 14.sp,
                                modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                            if (selected) Box(Modifier.size(16.dp)) { CheckGlyph(theme.accent, Modifier.fillMaxSize()) }
                        }
                    }
                }
            }
        }
    }
}

/** 开关行：自绘轨道与滑块（不引入 Material Switch，避免在非 Material 组合里的主题错配）。 */
@Composable
private fun TyToggleRow(
    theme: TyPanelTheme,
    block: TyPanelBlock.Toggle,
    enabled: Boolean,
    onChange: (Boolean) -> Unit,
) {
    val active = enabled && !block.disabled
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .clip(RoundedCornerShape(12.dp))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                enabled = active,
                role = Role.Switch,
                onClick = { onChange(!block.value) },
            )
            .padding(horizontal = 4.dp, vertical = 12.dp)
            .alpha(if (block.disabled) 0.55f else 1f),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (block.icon.isNotBlank()) {
            PageIcon(block.icon, theme.accent, Modifier.size(22.dp))
            Spacer(Modifier.size(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(block.label, color = theme.text, fontSize = 14.sp, lineHeight = 20.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (block.hint.isNotBlank()) {
                Spacer(Modifier.height(2.dp))
                Text(block.hint, color = theme.muted, fontSize = 12.sp, lineHeight = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        Spacer(Modifier.size(12.dp))
        val progress by animateFloatAsState(if (block.value) 1f else 0f, if(LocalLiquidReduced.current) androidx.compose.animation.core.snap() else TingYuMotion.MiuixSwitchThumbSpring, label = "ty-toggle")
        Canvas(Modifier.size(width = 46.dp, height = 28.dp)) {
            val trackH = 28.dp.toPx()
            val knob = 22.dp.toPx()
            val travel = size.width - knob - 4.dp.toPx()
            drawRoundRect(
                color = if (block.value) theme.accent.copy(alpha = 0.75f) else theme.muted.copy(alpha = 0.28f),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(trackH / 2f),
                size = androidx.compose.ui.geometry.Size(size.width, trackH),
            )
            val x = 2.dp.toPx() + travel * progress
            drawCircle(theme.knob.copy(alpha = if (block.value) 0.95f else 0.85f), knob / 2f,
                Offset(x + knob / 2f, size.height / 2f))
        }
    }
}

/** 文本输入块：本地持有草稿（输入法组词不被快照打断），确认时整值回传。 */
@Composable
private fun TyInputRow(
    theme: TyPanelTheme,
    block: TyPanelBlock.Input,
    enabled: Boolean,
    onSubmit: (String) -> Unit,
) {
    var draft by remember(block.id) { mutableStateOf(block.value) }
    val focus = LocalFocusManager.current
    val requester = remember(block.id) { FocusRequester() }
    // 面板重发（业务侧把服务端值规范化了）时才覆盖草稿，用户正在输入时不打断。
    LaunchedEffect(block.value) { if (block.value != draft && draft.isEmpty()) draft = block.value }
    LaunchedEffect(block.id) {
        withFrameNanos {}
        runCatching { requester.requestFocus() }
    }
    fun submit() { if (draft.isNotBlank() && enabled) { focus.clearFocus(); onSubmit(draft) } }
    Column(Modifier.fillMaxWidth().padding(top = 10.dp)) {
        if (block.label.isNotBlank()) {
            Text(block.label, color = theme.muted, fontSize = 11.5.sp,
                modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp))
        }
        Box(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clip(RoundedCornerShape(13.dp))
                .background(theme.card)
                .border(0.75.dp, theme.line.copy(alpha = 0.7f), RoundedCornerShape(13.dp))
                .padding(horizontal = 14.dp, vertical = 12.dp),
            contentAlignment = Alignment.CenterStart,
        ) {
            if (draft.isEmpty() && block.placeholder.isNotBlank()) {
                Text(block.placeholder, color = theme.muted.copy(alpha = 0.7f), fontSize = 14.sp)
            }
            BasicTextField(
                value = draft,
                onValueChange = { draft = it },
                enabled = enabled,
                singleLine = !block.multiline,
                textStyle = TextStyle(color = theme.text, fontSize = 14.sp, lineHeight = 20.sp),
                cursorBrush = SolidColor(theme.accent),
                keyboardOptions = KeyboardOptions(imeAction = if (block.multiline) ImeAction.Default else ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { submit() }),
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(requester)
                    .onPreviewKeyEvent { event ->
                        if (event.key == Key.Enter && !block.multiline) { submit(); true } else false
                    },
            )
        }
        Spacer(Modifier.height(12.dp))
        TyPrimaryButton(theme, block.confirmLabel, enabled = enabled && draft.isNotBlank(), danger = block.danger) { submit() }
        Spacer(Modifier.height(4.dp))
    }
}

/** 统一多字段表单块：所有输入框共享状态，仅展示一个通栏主操作按钮与可选居中次级操作。 */
@Composable
private fun TyFormBlock(
    theme: TyPanelTheme,
    block: TyPanelBlock.Form,
    enabled: Boolean,
    onSubmit: (String) -> Unit,
    onSecondary: (String, String) -> Unit,
) {
    val values = remember(block.id) {
        mutableStateMapOf<String, String>().apply {
            block.fields.forEach { put(it.id, it.value) }
        }
    }
    LaunchedEffect(block.fields) {
        block.fields.forEach { field ->
            if (!values.containsKey(field.id)) values[field.id] = field.value
        }
    }
    val focus = LocalFocusManager.current
    val firstRequester = remember(block.id) { FocusRequester() }
    LaunchedEffect(block.id) {
        if (block.cover == null) {
            withFrameNanos {}
            runCatching { firstRequester.requestFocus() }
        }
    }
    fun serialize(): String {
        val json = org.json.JSONObject()
        block.fields.forEach { field -> json.put(field.id, values[field.id] ?: "") }
        return json.toString()
    }
    val valid = enabled && block.fields.all { !it.required || !(values[it.id] ?: "").isBlank() }
    fun submitForm() {
        if (!valid) return
        focus.clearFocus()
        onSubmit(serialize())
    }
    Column(Modifier.fillMaxWidth().padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        block.cover?.let { cover ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                PageArtwork(cover.image, Modifier.size(84.dp), 14.dp)
                Column(Modifier.weight(1f)) {
                    Text("歌单封面", color = theme.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    SelectionTextButton(cover.changeLabel, theme.accent, enabled) {
                        focus.clearFocus()
                        onSecondary("cover", serialize())
                    }
                    if (cover.resetLabel.isNotBlank()) {
                        SelectionTextButton(cover.resetLabel, theme.muted, enabled) { onSecondary("auto", serialize()) }
                    }
                }
            }
        }
        block.fields.forEachIndexed { index, field ->
            val current = values[field.id] ?: ""
            val hasNextSingle = index < block.fields.lastIndex && !field.multiline
            var focused by remember(field.id) { mutableStateOf(false) }
            Column(Modifier.fillMaxWidth()) {
                if (field.label.isNotBlank()) {
                    Text(
                        field.label,
                        color = theme.muted,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 5.dp),
                    )
                }
                Box(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = if (field.multiline) 88.dp else 48.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(theme.card)
                        .then(if (focused) Modifier.border(1.dp, theme.accent, RoundedCornerShape(14.dp)) else Modifier)
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    contentAlignment = if (field.multiline) Alignment.TopStart else Alignment.CenterStart,
                ) {
                    if (current.isEmpty() && field.placeholder.isNotBlank()) {
                        Text(field.placeholder, color = theme.muted.copy(alpha = 0.72f), fontSize = 14.5.sp)
                    }
                    BasicTextField(
                        value = current,
                        onValueChange = { values[field.id] = it },
                        enabled = enabled,
                        singleLine = !field.multiline,
                        maxLines = if (field.multiline) 4 else 1,
                        textStyle = TextStyle(color = theme.text, fontSize = 15.sp, lineHeight = 21.sp),
                        cursorBrush = SolidColor(theme.accent),
                        keyboardOptions = KeyboardOptions(
                            imeAction = when {
                                field.multiline -> ImeAction.Default
                                hasNextSingle -> ImeAction.Next
                                else -> ImeAction.Done
                            },
                        ),
                        keyboardActions = KeyboardActions(
                            onNext = { focus.moveFocus(FocusDirection.Next) },
                            onDone = { submitForm() },
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .then(if (index == 0) Modifier.focusRequester(firstRequester) else Modifier)
                            .onFocusChanged { focused = it.isFocused },
                    )
                }
            }
        }
        TyPrimaryButton(theme, block.submitLabel, enabled = valid, danger = block.danger, height = if (block.cover != null) 50.dp else 46.dp) { submitForm() }
        block.secondaryAction?.let { secondary ->
            Row(
                Modifier
                    .align(Alignment.CenterHorizontally)
                    .heightIn(min = 48.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        enabled = enabled,
                        role = Role.Button,
                        onClick = {
                            focus.clearFocus()
                            onSecondary(secondary.id, serialize())
                        },
                    )
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (secondary.icon.isNotBlank()) {
                    PageIcon(secondary.icon, theme.accent, Modifier.size(18.dp))
                }
                Text(
                    secondary.label,
                    color = theme.accent,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                )
            }
        }
    }
}

/** 二次确认块：说明 + 主/次按钮。危险动作走 danger 色。 */
@Composable
private fun TyConfirmBlock(
    theme: TyPanelTheme,
    block: TyPanelBlock.Confirm,
    enabled: Boolean,
    onConfirm: () -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
        if (block.label.isNotBlank()) {
            Text(block.label, color = theme.text, fontSize = 14.5.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium,
                modifier = Modifier.padding(horizontal = 4.dp, vertical = 6.dp))
        }
        if (block.message.isNotBlank()) {
            Text(block.message, color = theme.muted, fontSize = 13.sp, lineHeight = 19.sp,
                modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp))
        }
        Spacer(Modifier.height(12.dp))
        TyPrimaryButton(theme, block.confirmLabel, enabled, danger = block.danger, onClick = onConfirm)
        Spacer(Modifier.height(2.dp))
        // 取消在本块内没有独立语义：面板本身可由遮罩/返回/关闭键收起，
        // 单独再画一个"取消"只会让确认框出现两个返回入口。
    }
}

// ---------------------------------------------------------------------------
// 面板总装
// ---------------------------------------------------------------------------

/**
 * 一张面板的完整呈现。宿主只调这一个函数，容器差异（sheet / dialog / menu）全在这里收口。
 * `onAction(action, text, value)` 的三个参数与页面动作总线同形，宿主可直接转发。
 */
@Composable
internal fun TyPanelHostView(
    panel: TyPanel,
    light: Boolean,
    onAction: (String, String, Double) -> Unit,
    onClose: () -> Unit,
) {
    if (panel.id == "stage-menu" && panel.kind == "menu") {
        // An exiting menu still owns the opening material and geometry, even
        // when the live stage surface was retired by the new destination.
        val openingGlass = LocalStageGlass.current
        val openingStage = LocalStageMenuSurface.current
        val glass = remember(panel.session) { openingGlass }
        val stage = remember(panel.session) { openingStage }
        if (glass != null && stage != null) {
            StageOptionsMenu(panel, stage, glass, onAction, onClose)
            return
        }
    }
    val theme = if (panel.id == "add-owned-playlist") playerPanelTheme() else TyPanelTheme.from(LocalInterfacePalette.current)
    val origin = LocalMotionOrigin.current
    val hasNativeAnchor = remember(panel.session) { origin.recent() != null }
    val kind = resolvePanelKind(panel, hasNativeAnchor)
    when (kind) {
        "page" -> if(panel.id=="benchmark-results")StageBenchmarkReport(panel,onAction,onClose)
        else panel.selectionPage?.let { NativeSelectionPageView(theme, panel, it, onAction, onClose) }
        "menu" -> TyMenuFrame(theme, panel, onAction, onClose)
        "dialog" -> TyDialogFrame(theme, panel.title, panel.subtitle, onClose) {
            key(panel.session) { TyPanelBlocks(theme, panel, onAction) }
            Spacer(Modifier.height(6.dp))
        }
        else -> TySheetFrame(
            theme = theme,
            title = panel.title,
            subtitle = panel.subtitle,
            heightFraction = panel.heightFraction,
            onClose = onClose,
            dragToDismiss = panel.dragHandle,
            image = panel.image,
            navigationKey = panel.navigationKey,
            canGoBack = panel.backAction.isNotEmpty(),
            headerExtra = {
                panel.headerAction?.let { actionItem ->
                    TyHeaderActionButton(theme, actionItem, enabled = !panel.busy && !actionItem.disabled) {
                        onAction(TyPanelEvent.action(actionItem.id), "", 0.0)
                    }
                }
            },
        ) {
            key(panel.session, panel.navigationKey) { TyPanelBlocks(theme, panel, onAction) }
        }
    }
}

@Composable
private fun TyHeaderActionButton(
    theme: TyPanelTheme,
    action: TyPanelHeaderAction,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val reduced = LocalLiquidReduced.current
    val rendering = LocalChromeRendering.current && !reduced
    val spinAngle = if (action.spinning && rendering) {
        val transition = rememberInfiniteTransition(label = "ty-panel-header-spin")
        val value by transition.animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(tween(900, easing = LinearEasing), RepeatMode.Restart),
            label = "ty-panel-header-spin-angle",
        )
        value
    } else 0f
    val active = enabled && !action.spinning
    Row(
        Modifier
            .heightIn(min = 34.dp)
            .clip(RoundedCornerShape(999.dp))
            .background(theme.card)
            .border(1.dp, theme.line, RoundedCornerShape(999.dp))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                enabled = active,
                role = Role.Button,
                onClick = onClick,
            )
            .padding(horizontal = 10.dp, vertical = 6.dp)
            .alpha(if (active || action.spinning) 1f else 0.5f),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        PageIcon(
            action.icon.ifBlank { "refresh-cw" },
            if (action.spinning) theme.accent else theme.muted,
            Modifier.size(14.dp).graphicsLayer { rotationZ = spinAngle },
        )
        if (action.label.isNotBlank()) {
            Text(
                action.label,
                color = if (action.spinning) theme.accent else theme.muted,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun TyTabsBlock(
    theme: TyPanelTheme,
    block: TyPanelBlock.Tabs,
    enabled: Boolean,
    onSelect: (String) -> Unit,
) {
    val listState = rememberLazyListState()
    val reduced = LocalLiquidReduced.current
    val selectedIndex = block.items.indexOfFirst { it.selected }
    LaunchedEffect(selectedIndex) {
        if (selectedIndex >= 0) {
            runCatching { listState.animateScrollToItem(selectedIndex) }
        }
    }
    LazyRow(
        state = listState,
        modifier = Modifier.fillMaxWidth().padding(top = 2.dp, bottom = 12.dp).testTag("ty-panel-tabs"),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(end = 4.dp),
    ) {
        items(block.items, key = { it.id }) { item ->
            val canTap = enabled && !item.disabled
            val targetBg = if (item.selected) theme.accent.copy(alpha = 0.18f) else theme.card
            val targetBorder = if (item.selected) theme.accent.copy(alpha = 0.78f) else theme.line.copy(alpha = 0.78f)
            val targetInk = when {
                !canTap -> theme.muted.copy(alpha = 0.45f)
                item.selected -> theme.accent
                else -> theme.text.copy(alpha = 0.84f)
            }
            val bg by animateColorAsState(targetBg, tween(if (reduced) 0 else TingYuMotion.ControlColorMs), label = "tab-bg")
            val border by animateColorAsState(targetBorder, tween(if (reduced) 0 else TingYuMotion.ControlColorMs), label = "tab-border")
            val ink by animateColorAsState(targetInk, tween(if (reduced) 0 else TingYuMotion.ControlColorMs), label = "tab-ink")
            Box(
                Modifier
                    .heightIn(min = 36.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(bg)
                    .border(if (item.selected) 1.5.dp else 1.dp, border, RoundedCornerShape(999.dp))
                    .semantics { selected = item.selected }
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        enabled = canTap,
                        role = Role.Tab,
                        onClick = { onSelect(item.id) },
                    )
                    .padding(horizontal = 14.dp, vertical = 8.dp)
                    .testTag("ty-panel-tab:${item.id}"),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    item.label,
                    color = ink,
                    fontSize = 13.sp,
                    fontWeight = if (item.selected) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun TyCardsBlock(
    theme: TyPanelTheme,
    block: TyPanelBlock.Cards,
    enabled: Boolean,
    onCardClick: (String) -> Unit,
) {
    val reduced = LocalLiquidReduced.current
    val transitionKey = "${block.groupKey}:${block.loading && block.items.isEmpty()}:${block.items.size}:${block.emptyText}"
    Column(Modifier.fillMaxWidth()) {
        TyBlockLabel(theme, block.label)
        AnimatedContent(
            targetState = transitionKey,
            transitionSpec = {
                if (reduced) {
                    fadeIn(tween(0)) togetherWith fadeOut(tween(0))
                } else {
                    (fadeIn(tween(TingYuMotion.ControlFadeMs)) + slideInVertically(TingYuMotion.StandardOffsetSpring) { it / 20 }) togetherWith fadeOut(tween(TingYuMotion.ShortMs))
                }
            },
            label = "ty-panel-cards-transition",
        ) { _ ->
            if (block.loading && block.items.isEmpty()) {
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    repeat(3) {
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .height(84.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(theme.card)
                                .border(1.dp, theme.line.copy(alpha = 0.5f), RoundedCornerShape(16.dp))
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Box(
                                Modifier
                                    .size(60.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(theme.line.copy(alpha = 0.45f)),
                            )
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Box(Modifier.fillMaxWidth(0.45f).height(14.dp).clip(RoundedCornerShape(6.dp)).background(theme.line.copy(alpha = 0.55f)))
                                Box(Modifier.fillMaxWidth(0.7f).height(11.dp).clip(RoundedCornerShape(6.dp)).background(theme.line.copy(alpha = 0.35f)))
                            }
                        }
                    }
                }
            } else if (block.items.isEmpty()) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(theme.card)
                        .border(1.dp, theme.line.copy(alpha = 0.65f), RoundedCornerShape(16.dp))
                        .padding(horizontal = 16.dp, vertical = 20.dp)
                        .testTag("ty-panel-cards-empty"),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    PageIcon(
                        if (block.emptyTone == "error") "triangle-exclamation-point" else "info",
                        if (block.emptyTone == "error") theme.danger else theme.muted,
                        Modifier.size(22.dp),
                    )
                    if (block.emptyText.isNotBlank()) {
                        Text(
                            block.emptyText,
                            color = if (block.emptyTone == "error") theme.danger else theme.muted,
                            fontSize = 13.sp,
                            lineHeight = 19.sp,
                        )
                    }
                    if (block.retryActionId.isNotBlank()) {
                        Box(
                            Modifier
                                .heightIn(min = 36.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(theme.accent.copy(alpha = 0.12f))
                                .border(1.dp, theme.accent.copy(alpha = 0.4f), RoundedCornerShape(999.dp))
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    enabled = enabled,
                                    role = Role.Button,
                                    onClick = { onCardClick(block.retryActionId) },
                                )
                                .padding(horizontal = 16.dp, vertical = 8.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                block.retryLabel.ifBlank { "重试" },
                                color = theme.accent,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            } else {
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val columns = if (maxWidth >= 480.dp) 2 else 1
                    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (columns == 1) {
                            block.items.forEach { card ->
                                TyMediaChartCard(theme, card, enabled = enabled, modifier = Modifier.fillMaxWidth()) {
                                    onCardClick(card.id)
                                }
                            }
                        } else {
                            block.items.chunked(2).forEach { pair ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    pair.forEach { card ->
                                        TyMediaChartCard(theme, card, enabled = enabled, modifier = Modifier.weight(1f)) {
                                            onCardClick(card.id)
                                        }
                                    }
                                    if (pair.size == 1) {
                                        Spacer(Modifier.weight(1f))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TyMediaChartCard(
    theme: TyPanelTheme,
    card: TyPanelCardItem,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val reduced = LocalLiquidReduced.current
    val active = enabled && !card.disabled
    val scale by animateFloatAsState(if (pressed && active && !reduced) 0.985f else 1f, TingYuMotion.FastSpring, label = "chart-card-press")
    var imageFailed by remember(card.coverUrl) { mutableStateOf(false) }

    Row(
        modifier
            .heightIn(min = 84.dp)
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .clip(RoundedCornerShape(16.dp))
            .background(theme.card)
            .border(1.dp, theme.line.copy(alpha = 0.72f), RoundedCornerShape(16.dp))
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = active,
                role = Role.Button,
                onClick = onClick,
            )
            .padding(12.dp)
            .alpha(if (card.disabled) 0.55f else 1f)
            .testTag("ty-panel-card:${card.id}"),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            Modifier
                .size(60.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(theme.surface)
                .border(1.dp, theme.line.copy(alpha = 0.5f), RoundedCornerShape(12.dp)),
            contentAlignment = Alignment.Center,
        ) {
            if (card.coverUrl.isNotBlank() && !imageFailed) {
                coil.compose.AsyncImage(
                    model = pageImage(card.coverUrl),
                    contentDescription = null,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop,
                    onError = { imageFailed = true },
                )
            } else {
                PageIcon(
                    card.icon.ifBlank { "list-ordered" },
                    theme.accent.copy(alpha = 0.85f),
                    Modifier.size(22.dp),
                )
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                card.title,
                color = theme.text,
                fontSize = 15.sp,
                lineHeight = 20.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (card.subtitle.isNotBlank()) {
                Text(
                    card.subtitle,
                    color = theme.muted,
                    fontSize = 12.sp,
                    lineHeight = 16.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (card.badge.isNotBlank()) {
                Box(
                    Modifier
                        .padding(top = 2.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(theme.accent.copy(alpha = 0.1f))
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                ) {
                    Text(
                        card.badge,
                        color = theme.accent,
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                    )
                }
            }
        }
        PageIcon("chevron-right", theme.muted, Modifier.size(16.dp))
    }
}
