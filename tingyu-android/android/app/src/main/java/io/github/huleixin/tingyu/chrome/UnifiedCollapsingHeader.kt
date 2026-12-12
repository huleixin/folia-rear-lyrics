package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import kotlinx.coroutines.flow.distinctUntilChanged

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/UnifiedCollapsingHeader.kt
// 四个一级页面共享的统一折叠顶部栏与平台筛选栏：无硬分界线，单套平台入口平滑交接。

internal object UnifiedHeaderTokens {
    val HorizontalPadding = 20.dp
    val ExpandedTopPadding = 12.dp
    val TitleExpandedSp = 32f
    val TitleCollapsedSp = 22f
    val SubtitleSp = 13.sp
    val SubtitleGap = 6.dp
    val HeaderIconSize = 22.dp
    val HeaderTouchSize = 48.dp
    val PlatformBarHeight = 48.dp
    val PlatformVisualHeight = 44.dp
    val PlatformPillHeight = 36.dp
    val PlatformPillPaddingH = 14.dp
    val PlatformPillGap = 8.dp
    val SnapDurationMs = 200
    val SnapEasing = CubicBezierEasing(0.2f, 0f, 0f, 1f)
}

@Composable
internal fun rememberCollapsingProgress(
    listState: LazyListState,
    collapseRangeDp: Dp,
    reducedMotion: Boolean = false,
): State<Float> {
    val density = LocalDensity.current
    val rangePx = with(density) { collapseRangeDp.toPx() }.coerceAtLeast(1f)
    val progress = remember(listState, rangePx) {
        derivedStateOf {
            when {
                listState.firstVisibleItemIndex > 0 -> 1f
                else -> (listState.firstVisibleItemScrollOffset / rangePx).coerceIn(0f, 1f)
            }
        }
    }

    LaunchedEffect(listState, rangePx, reducedMotion) {
        var wasScrolling = false
        var lastIndex = 0
        var lastOffset = 0
        var scrollingUp = true
        snapshotFlow {
            Triple(
                listState.isScrollInProgress,
                listState.firstVisibleItemIndex,
                listState.firstVisibleItemScrollOffset
            )
        }.distinctUntilChanged().collect { (scrolling, idx, offset) ->
            if (scrolling) {
                if (idx != lastIndex) scrollingUp = idx > lastIndex
                else if (offset != lastOffset) scrollingUp = offset > lastOffset
                lastIndex = idx
                lastOffset = offset
                wasScrolling = true
            } else if (wasScrolling) {
                wasScrolling = false
                if (idx == 0 && offset > 0 && offset < rangePx) {
                    val p = offset / rangePx
                    val canCollapse = listState.canScrollForward || p < 0.5f
                    val target = if (canCollapse && (p >= 0.5f || (scrollingUp && p > 0.35f))) rangePx else 0f
                    val delta = target - offset
                    if (kotlin.math.abs(delta) > 2f) {
                        val anim = Animatable(offset.toFloat())
                        var prev = offset.toFloat()
                        anim.animateTo(
                            targetValue = target,
                            animationSpec = tween(
                                durationMillis = if (reducedMotion) 0 else UnifiedHeaderTokens.SnapDurationMs,
                                easing = UnifiedHeaderTokens.SnapEasing
                            )
                        ) {
                            val step = value - prev
                            prev = value
                            listState.dispatchRawDelta(step)
                        }
                    }
                }
            }
        }
    }
    return progress
}

@Composable
internal fun UnifiedHeaderIconButton(
    description: String,
    icon: String,
    tint: Color,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Box(
        Modifier
            .size(UnifiedHeaderTokens.HeaderTouchSize)
            .clip(RoundedCornerShape(24.dp))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = description },
        contentAlignment = Alignment.Center
    ) {
        PageIcon(icon, tint, Modifier.size(UnifiedHeaderTokens.HeaderIconSize))
    }
}

@Composable
internal fun CompactPlatformDropdown(
    section: NativePageSection,
    progress: PlatformHeaderProgress,
    action: PageAction,
) {
    if (section.items.isEmpty()) return
    val palette = LocalInterfacePalette.current
    val isGlacierLight = palette.light && palette.style == "glacier"
    val pillBg = if (isGlacierLight) Color(0xFFCEDDE9) else palette.selected
    val pillFg = if (isGlacierLight) Color(0xFF385B73) else palette.ink
    var open by remember { mutableStateOf(false) }
    val selected = section.items.firstOrNull { it.selected } ?: section.items.first()
    val interactive by remember(progress) { derivedStateOf { usePlatformCapsule(progress.transfer) } }
    LaunchedEffect(interactive) { if (!interactive) open = false }
    Box(Modifier.graphicsLayer { alpha = platformCapsuleAlpha(progress.transfer) }
        .then(if (interactive) Modifier else Modifier.clearAndSetSemantics {})) {
        Box(
            Modifier
                .heightIn(min = 48.dp)
                .then(
                    if (interactive) Modifier.clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        role = Role.Button
                    ) { open = true }
                    else Modifier
                ),
            contentAlignment = Alignment.Center
        ) {
            Row(
                Modifier
                    .height(32.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(pillBg)
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Text(
                    selected.title,
                    color = pillFg,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                PageIcon("chevron-down", pillFg, Modifier.size(14.dp))
            }
        }
        LiquidDropdown(expanded = open && interactive, onDismissRequest = { open = false }) {
            val menuInk = palette.menuInk
            val menuAccent = palette.accent
            section.items.forEach { item ->
                DropdownMenuItem(
                    text = {
                        Text(
                            item.title,
                            color = if (item.selected) menuAccent else menuInk,
                            fontSize = 14.sp,
                            fontWeight = if (item.selected) FontWeight.SemiBold else FontWeight.Normal
                        )
                    },
                    enabled = !item.disabled,
                    trailingIcon = if (item.selected) {
                        { PageIcon("check", menuAccent, Modifier.size(16.dp)) }
                    } else null,
                    onClick = {
                        open = false
                        action(item.action, "", 0.0)
                    }
                )
            }
        }
    }
}

/**
 * 统一平台筛选栏（轻透冰川风格）：
 * 选中项使用柔和 directorySelected 胶囊，未选中项保持透明轻盈，避免深色胶囊反客为主。
 */
@Composable
internal fun UnifiedPlatformFilterBar(
    section: NativePageSection,
    modifier: Modifier = Modifier,
    horizontalPadding: Dp = UnifiedHeaderTokens.HorizontalPadding,
    progress: PlatformHeaderProgress,
    action: PageAction,
) {
    val interactive by remember(progress) { derivedStateOf { !usePlatformCapsule(progress.transfer) } }
    val palette = LocalInterfacePalette.current
    val rowState = rememberLazyListState()
    val selectedIndex = section.items.indexOfFirst { it.selected }.coerceAtLeast(0)
    LaunchedEffect(selectedIndex, section.items.size) {
        if (section.items.isNotEmpty() && selectedIndex in section.items.indices) {
            rowState.animateScrollToItem(selectedIndex)
        }
    }
    LazyRow(
        state = rowState,
        userScrollEnabled = interactive,
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = UnifiedHeaderTokens.PlatformBarHeight)
            .graphicsLayer { alpha = platformStripAlpha(progress.transfer) }
            .then(if (interactive) Modifier else Modifier.clearAndSetSemantics {}),
        contentPadding = PaddingValues(horizontal = horizontalPadding),
        horizontalArrangement = Arrangement.spacedBy(UnifiedHeaderTokens.PlatformPillGap),
        verticalAlignment = Alignment.CenterVertically
    ) {
        itemsIndexed(section.items, key = { _, item -> item.id }) { _, item ->
            val selected = item.selected
            val isGlacierLight = palette.light && palette.style == "glacier"
            val pillBg = when {
                !selected -> Color.Transparent
                isGlacierLight -> Color(0xFFCEDDE9)
                else -> palette.directorySelected
            }
            val pillFg = when {
                !selected -> PageMuted
                isGlacierLight -> Color(0xFF385B73)
                else -> palette.accent
            }
            Box(
                Modifier
                    .height(UnifiedHeaderTokens.PlatformBarHeight)
                    .then(
                        if (interactive) {
                            Modifier.clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                enabled = !item.disabled,
                                role = Role.Tab
                            ) { action(item.action, "", 0.0) }
                        } else Modifier
                    ),
                contentAlignment = Alignment.Center
            ) {
                Box(
                    Modifier
                        .height(UnifiedHeaderTokens.PlatformPillHeight)
                        .clip(RoundedCornerShape(18.dp))
                        .background(pillBg)
                        .padding(horizontal = UnifiedHeaderTokens.PlatformPillPaddingH),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        item.title,
                        color = pillFg,
                        fontSize = 14.sp,
                        lineHeight = 18.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                        overflow = TextOverflow.Clip
                    )
                }
            }
        }
    }
}

// Settings uses its existing compact header without platform filters.
@Composable
internal fun UnifiedCollapsingHeader(
    title: String,
    subtitle: String = "",
    safeTopDp: Float,
    expandedHeightDp: Float,
    collapsedHeightDp: Float,
    progress: Float,
    horizontalPadding: Dp = UnifiedHeaderTokens.HorizontalPadding,
    headerBackgroundColor: Color = LocalInterfacePalette.current.backgrounds.first(),
    action: PageAction,
    trailingActions: @Composable RowScope.() -> Unit = {},
    bottomContent: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val palette = LocalInterfacePalette.current
    val p = progress.coerceIn(0f, 1f)
    val currentHeightDp = lerp(expandedHeightDp, collapsedHeightDp, p)
    val titleSize = lerp(UnifiedHeaderTokens.TitleExpandedSp, UnifiedHeaderTokens.TitleCollapsedSp, p).sp
    val titleWeight = if (p < 0.5f) FontWeight.Bold else FontWeight(650)
    val subtitleAlpha = (1f - p / 0.55f).coerceIn(0f, 1f)
    val bgAlpha = if (p <= 0.02f) 0f else if (p >= 0.90f) 1f else (0.78f + p * 0.24f).coerceIn(0f, 1f)

    Column(
        Modifier
            .fillMaxWidth()
            .background(headerBackgroundColor.copy(alpha = bgAlpha))
    ) {
        Spacer(Modifier.height(safeTopDp.dp))
        Box(
            Modifier
                .fillMaxWidth()
                .height(currentHeightDp.dp)
                .padding(horizontal = horizontalPadding)
        ) {
            Row(
                Modifier
                    .fillMaxSize()
                    .padding(top = lerp(UnifiedHeaderTokens.ExpandedTopPadding.value, 0f, p).dp),
                verticalAlignment = if (p < 0.5f) Alignment.Top else Alignment.CenterVertically
            ) {
                Column(
                    Modifier
                        .weight(1f)
                        .padding(end = 8.dp),
                    verticalArrangement = Arrangement.Center
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            title,
                            color = PageInk,
                            fontSize = titleSize,
                            lineHeight = (titleSize.value * 1.2f).sp,
                            fontWeight = titleWeight,
                            letterSpacing = lerp(-0.8f, -0.3f, p).sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    if (subtitle.isNotBlank() && subtitleAlpha > 0.01f) {
                        Text(
                            subtitle,
                            color = palette.muted,
                            fontSize = UnifiedHeaderTokens.SubtitleSp,
                            lineHeight = 18.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier
                                .padding(top = UnifiedHeaderTokens.SubtitleGap * subtitleAlpha)
                                .graphicsLayer { alpha = subtitleAlpha }
                        )
                    }
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(0.dp),
                    content = trailingActions
                )
            }
        }
        bottomContent?.invoke(this)
    }
}


// The one measured prefix includes the expansion gap, optional banner and platform row.
// Its trailing edge is the first card's top minus the constant card inset. No scroll writes.
@Stable
internal class PlatformHeaderProgress(private val list: LazyListState, private val key: String, density: Float) : State<Float> {
    // LazyList can reuse and move a measured item in place. Never remember that
    // mutable item as derived state: read its offset in the same snapshot as its size.
    private val travel = derivedStateOf {
        (list.layoutInfo.visibleItemsInfo.firstOrNull { it.key == key }?.size ?: 0) / density
    }
    private val fraction = derivedStateOf {
        val info = list.layoutInfo
        val item = info.visibleItemsInfo.firstOrNull { it.key == key }
        when {
            !list.canScrollBackward || info.visibleItemsInfo.isEmpty() -> 0f
            item == null -> 1f
            item.size <= 0 -> 0f
            else -> (-item.offset.toFloat() / item.size).coerceIn(0f, 1f)
        }
    }
    override val value: Float get() = fraction.value
    // Map the same card progress to the last 72dp. A tall update banner
    // must not hide the platform strip while it is still far from the header.
    val transfer: Float get() {
        val p = value
        val height = travel.value
        return if (height <= 72f) p else (1f - (1f - p) * height / 72f).coerceIn(0f, 1f)
    }
    val captionAlpha: Float get() = if (value >= 1f) 0f else 1f - ramp(value * travel.value, 0f, 23f)
}

@Composable
internal fun rememberPlatformHeaderProgress(list: LazyListState, key: String): PlatformHeaderProgress {
    val density = LocalDensity.current.density
    return remember(list, key, density) { PlatformHeaderProgress(list, key, density) }
}

private fun ramp(p: Float, start: Float, end: Float): Float {
    val t = ((p - start) / (end - start)).coerceIn(0f, 1f)
    return t * t * (3f - 2f * t)
}

// The shorter library prefix is 72dp. Its 48dp strip starts reaching the
// compact edge at 1/3 travel. Only the more visible control owns input.
internal fun platformStripAlpha(p: Float) = 1f - ramp(p, .04f, .335f)
internal fun platformCapsuleAlpha(p: Float) = ramp(p, .05f, .375f)
internal fun usePlatformCapsule(p: Float) = platformCapsuleAlpha(p) >= platformStripAlpha(p)

@Composable
internal fun UnifiedCollapsingHeader(
    title: String,
    subtitle: String = "",
    safeTopDp: Float,
    expandedHeightDp: Float,
    collapsedHeightDp: Float,
    progress: PlatformHeaderProgress,
    horizontalPadding: Dp,
    headerBackgroundColor: Color,
    platformSection: NativePageSection?,
    action: PageAction,
    trailingActions: @Composable RowScope.() -> Unit,
) {
    val expanded = UnifiedHeaderTokens.TitleExpandedSp
    val ratio = UnifiedHeaderTokens.TitleCollapsedSp / expanded
    // The expanded overlay never changes the LazyColumn's constraints. Layers read
    // the offset directly, including on reversal and during a fling.
    Box(Modifier.fillMaxWidth()) {
        Spacer(Modifier.fillMaxWidth().height((safeTopDp + collapsedHeightDp).dp).drawBehind {
            drawRect(headerBackgroundColor, alpha = ramp(progress.value, 0f, 1f))
        })
        Layout(
            modifier = Modifier.fillMaxWidth().padding(top = safeTopDp.dp, start = horizontalPadding, end = horizontalPadding)
                .height(expandedHeightDp.dp),
            content = {
                Row(verticalAlignment = Alignment.CenterVertically, content = trailingActions)
                Text(title, color = PageInk, fontSize = expanded.sp, lineHeight = (expanded * 1.2f).sp,
                    fontWeight = FontWeight.Bold, letterSpacing = (-.8f).sp,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                Box {
                    if (platformSection != null) CompactPlatformDropdown(platformSection, progress, action)
                }
                Box {
                    if (subtitle.isNotBlank()) Text(subtitle, color = LocalInterfacePalette.current.muted,
                        fontSize = UnifiedHeaderTokens.SubtitleSp, lineHeight = 18.sp,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            },
        ) { items, bounds ->
            val loose = bounds.copy(minWidth = 0, minHeight = 0)
            val buttons = items[0].measure(loose)
            val gap = 8.dp.roundToPx()
            val space = (bounds.maxWidth - buttons.width - gap).coerceAtLeast(0)
            val label = items[1].measure(loose.copy(maxWidth = space))
            val capsule = items[2].measure(loose.copy(maxWidth = (space - label.width - gap).coerceAtLeast(0)))
            val caption = items[3].measure(loose.copy(maxWidth = space))
            val top = UnifiedHeaderTokens.ExpandedTopPadding.toPx()
            val center = collapsedHeightDp.dp.toPx() / 2
            val startCenter = top + label.height / 2f
            val dir = if (layoutDirection == androidx.compose.ui.unit.LayoutDirection.Rtl) -1f else 1f
            layout(bounds.maxWidth, bounds.maxHeight) {
                buttons.placeRelativeWithLayer(bounds.maxWidth - buttons.width, 0) {
                    translationY = lerp(top, center - buttons.height / 2f, progress.value)
                }
                label.placeRelativeWithLayer(0, 0) {
                    transformOrigin = TransformOrigin(if (dir > 0f) 0f else 1f, .5f)
                    val p = progress.value
                    scaleX = lerp(1f, ratio, p)
                    scaleY = scaleX
                    translationY = lerp(top, center - label.height / 2f, p)
                }
                capsule.placeRelativeWithLayer(label.width + gap, 0) {
                    val p = progress.value
                    translationX = dir * label.width * (ratio - 1f) * p
                    translationY = lerp(startCenter, center, p) - capsule.height / 2f
                }
                caption.placeRelativeWithLayer(0, 0) {
                    val p = progress.value
                    alpha = progress.captionAlpha
                    translationY = top + label.height + UnifiedHeaderTokens.SubtitleGap.toPx() - 12.dp.toPx() * p
                }
            }
        }
    }
}
