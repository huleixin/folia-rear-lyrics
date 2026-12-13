package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import kotlin.math.abs
import kotlin.math.roundToInt

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeDirectoryPage.kt
// 资料库与集合详情页：资料库使用统一折叠顶部栏(72dp->56dp) + 48dp吸顶分类工具栏(总折叠104dp) + 56dp内联搜索。

private object LibraryAccordionMotion {
    const val DurationMs = 300
    const val MinReverseDurationMs = 120
    const val MaxTransitionListRows = 12
    const val MaxTransitionGridRows = 5
    // 自然柔和减速缓动（无回弹、无过冲）
    val Easing = CubicBezierEasing(0.22f, 1.0f, 0.36f, 1.0f)
}

private class GroupAccordionState(initialCollapsed: Boolean) {
    var targetCollapsed by mutableStateOf(initialCollapsed)
    private var lastRemoteCollapsed: Boolean = initialCollapsed
    private var pendingLocalToggles: Int = 0
    val animatable = Animatable(if (initialCollapsed) 0f else 1f)
    val progress: Float get() = animatable.value

    fun syncRemote(remoteCollapsed: Boolean) {
        if (remoteCollapsed != lastRemoteCollapsed) {
            lastRemoteCollapsed = remoteCollapsed
            if (pendingLocalToggles > 0) {
                pendingLocalToggles -= 1
                if (pendingLocalToggles == 0) {
                    targetCollapsed = remoteCollapsed
                }
            } else {
                targetCollapsed = remoteCollapsed
            }
        }
    }

    fun toggleOptimistically() {
        pendingLocalToggles += 1
        targetCollapsed = !targetCollapsed
    }
}

private fun Modifier.libraryAccordionClip(progress: Float): Modifier {
    val clamped = progress.coerceIn(0f, 1f)
    // 透明度仅作为辅助过渡，主体由高度裁切与同步位移驱动，避免先留大片空白再突然闪出内容
    val auxAlpha = (0.32f + 0.68f * clamped).coerceIn(0f, 1f)
    return this
        .clipToBounds()
        .graphicsLayer { alpha = auxAlpha }
        .layout { measurable, constraints ->
            val placeable = measurable.measure(constraints)
            val currentHeight = (placeable.height * clamped).roundToInt()
            val slideY = -((placeable.height - currentHeight) * 0.22f).roundToInt()
            layout(placeable.width, currentHeight) {
                placeable.placeRelative(0, slideY)
            }
        }
}

private val savedDirectoryScroll = mutableMapOf<String, Pair<Int, Int>>()

@Composable
internal fun NativeDirectoryPage(page: NativePage, modifier: Modifier, action: PageAction) {
    val states = rememberSaveableStateHolder()
    val recent = rememberSaveable { mutableListOf<String>() }
    val stateKey = if (page.key.startsWith("library:unified:")) "library:unified" else page.key
    LaunchedEffect(stateKey) {
        recent.remove(stateKey)
        recent.add(stateKey)
        while (recent.size > 12) states.removeState(recent.removeAt(0))
    }
    states.SaveableStateProvider(stateKey) { NativeDirectoryContent(page, modifier, action) }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun NativeDirectoryContent(page: NativePage, modifier: Modifier, action: PageAction) {
    val reduced = LocalLiquidReduced.current
    val footprint = page.key.startsWith("library:footprint:")
    val library = page.key.startsWith("library:")
    val isUnifiedLibrary = page.key.startsWith("library:unified:")
    val isLocalLibrary = library && !footprint && !isUnifiedLibrary
    var pageOrigin by remember { mutableStateOf(Offset.Zero) }
    var fieldRect by remember { mutableStateOf<Rect?>(null) }
    var searchExpanded by remember(page.key) { mutableStateOf(false) }
    val searchSection = if (footprint) null else page.sections.firstOrNull { it.layout == "input" }
    val focusManager = LocalFocusManager.current

    BackHandler(enabled = !LocalWebOverlayActive.current && searchExpanded) {
        searchExpanded = false
        if (searchSection != null && searchSection.value.isNotEmpty()) {
            action(searchSection.action, "", 0.0)
        }
    }

    BoxWithConstraints(modifier.pageOrigin { pageOrigin = it }) {
        val width = maxWidth
        val wide = width >= 840.dp
        val start = if (wide) if (maxHeight <= 600.dp) 108.dp else 116.dp else UnifiedHeaderTokens.HorizontalPadding
        val end = if (wide) 32.dp else UnifiedHeaderTokens.HorizontalPadding
        val libraryColumns = if (wide) ((width - start - end + 10.dp).value / 152f).toInt().coerceIn(3, 5) else 3

        val rowSections = page.sections.filter { (it.layout == "rows" || it.layout == "cards") && it.id != "intro" }
        val caches = rowSections.associate { it.id to key(it.id) { rememberNativeRows(page.key, it) } }
        val scrollKey = if (isUnifiedLibrary) "library:unified" else page.key
        val initialScroll = remember(scrollKey) { savedDirectoryScroll[scrollKey] ?: (0 to 0) }
        val list = rememberLazyListState(
            initialFirstVisibleItemIndex = initialScroll.first,
            initialFirstVisibleItemScrollOffset = initialScroll.second
        )
        DisposableEffect(scrollKey) {
            onDispose {
                savedDirectoryScroll[scrollKey] = list.firstVisibleItemIndex to list.firstVisibleItemScrollOffset
            }
        }
        LaunchedEffect(list.firstVisibleItemIndex, list.firstVisibleItemScrollOffset) {
            savedDirectoryScroll[scrollKey] = list.firstVisibleItemIndex to list.firstVisibleItemScrollOffset
        }

        val colors = page.surfaceColors()
        val bottomClearance = maxOf((page.bottomClearance + page.safeBottom).dp, with(LocalDensity.current) { LocalNativePageBottomPx.current.toDp() })
        val collapseProgress by if (isUnifiedLibrary && !searchExpanded) {
            rememberCollapsingProgress(list, 72.dp, reduced)
        } else {
            remember { mutableFloatStateOf(if (searchExpanded) 1f else 0f) }
        }

        val platformSection = page.sections.firstOrNull { it.id == "library-sources" }
        val categoriesSection = page.sections.firstOrNull { it.id == "library-categories" }
        val sortSection = page.sections.firstOrNull { it.id == "sort" || it.id == "song-sort" }
        val viewSection = page.sections.firstOrNull { it.id == "library-view" }
        val shortcutsSection = page.sections.firstOrNull { it.id == "personal-shortcuts" }
        val footprintOverviewSection = page.sections.firstOrNull { it.id == "footprint-overview" }

        // 计算顶部栏实时高度以定位吸顶工具栏或 LazyColumn 内容起始位置
        val expandedHeaderDp = if (isUnifiedLibrary) 72f else if (isLocalLibrary) 240f else 52f
        val collapsedHeaderDp = if (isUnifiedLibrary) 56f else if (isLocalLibrary) 240f else 52f
        val currentHeaderDp = if (searchExpanded) 56f else lerp(expandedHeaderDp, collapsedHeaderDp, collapseProgress)

        val glass = rememberTyTopGlassState(estimateHeaderBottomDp = page.safeTop + currentHeaderDp)
        val localListTop by animateDpAsState(if (isLocalLibrary && searchExpanded) NativeSearchBarHeight + 16.dp else 0.dp, tween(if (reduced) 0 else 240), label = "dir-list-top")
        val contentTop = if (isUnifiedLibrary) (page.safeTop + expandedHeaderDp).dp else glass.contentTop + localListTop
        val localSongs = if (page.key.startsWith("library:local:")) rowSections.firstOrNull { it.id == "local-songs" } else null

        val accordionStates = remember(scrollKey) { mutableStateMapOf<String, GroupAccordionState>() }
        page.sections.filter { library && it.more.startsWith("toggle-group:") }.forEach { sec ->
            val remoteCollapsed = sec.text == "collapsed"
            val entry = accordionStates.getOrPut(sec.id) {
                GroupAccordionState(initialCollapsed = remoteCollapsed)
            }
            entry.syncRemote(remoteCollapsed)
            key(sec.id) {
                LaunchedEffect(entry.targetCollapsed, reduced) {
                    val goal = if (entry.targetCollapsed) 0f else 1f
                    if (reduced) {
                        entry.animatable.snapTo(goal)
                    } else {
                        val distance = abs(goal - entry.animatable.value)
                        if (distance > 0.0005f) {
                            val duration = (distance * LibraryAccordionMotion.DurationMs).roundToInt()
                                .coerceIn(LibraryAccordionMotion.MinReverseDurationMs, LibraryAccordionMotion.DurationMs)
                            entry.animatable.animateTo(
                                targetValue = goal,
                                animationSpec = tween(
                                    durationMillis = duration,
                                    easing = LibraryAccordionMotion.Easing,
                                ),
                            )
                        } else if (entry.animatable.value != goal) {
                            entry.animatable.snapTo(goal)
                        }
                    }
                }
            }
        }

        Box(Modifier.fillMaxSize()) {
            // 与 1.5.319 一致：内容层挂 hazeSource，顶栏走真模糊。
            // 1.5.325 曾改成 lightweight（静态渐隐底面），1.5.326 按基线回退。
            // 注：lightweight 只影响顶栏是否实时高斯模糊，与底栏点击/卡顿无关。
            TyTopGlassContentLayer(glass, colors, ambientImage = null, ambientViewportHeight = null, modifier = Modifier.fillMaxSize()) {
                val listContent: LazyListScope.() -> Unit = {
                    if (isUnifiedLibrary && !searchExpanded) {
                        if (platformSection != null) {
                            item(key = "library-sources", contentType = "library-sources") {
                                UnifiedPlatformFilterBar(platformSection, Modifier.padding(top = 8.dp), horizontalPadding = start, action = action)
                            }
                        }
                        if (shortcutsSection != null && shortcutsSection.items.isNotEmpty()) {
                            item(key = "personal-shortcuts", contentType = "personal-shortcuts") {
                                LibraryShortcutCards(
                                    shortcutsSection,
                                    Modifier.padding(start = start, end = end, top = 12.dp, bottom = 8.dp),
                                    action = action
                                )
                            }
                        }
                        if (footprintOverviewSection != null && footprintOverviewSection.items.isNotEmpty()) {
                            item(key = "footprint-overview", contentType = "footprint-overview") {
                                LibraryFootprintOverviewCard(
                                    footprintOverviewSection,
                                    Modifier.padding(start = start, end = end, top = 2.dp, bottom = 8.dp),
                                    action = action
                                )
                            }
                        }
                        if (categoriesSection != null) {
                            stickyHeader(key = "library-toolbar-sticky", contentType = "library-toolbar") {
                                val hasFootprint = footprintOverviewSection != null && footprintOverviewSection.items.isNotEmpty()
                                val toolbarPinned by remember(list, hasFootprint) {
                                    derivedStateOf { list.firstVisibleItemIndex >= (if (hasFootprint) 3 else 2) }
                                }
                                Column(
                                    Modifier
                                        .fillMaxWidth()
                                        .background(if (toolbarPinned) colors.first() else Color.Transparent)
                                ) {
                                    LibraryCategoryToolbar(
                                        categories = categoriesSection,
                                        sortSection = sortSection,
                                        viewSection = viewSection,
                                        compactWidth = width < 360.dp,
                                        horizontalPadding = start,
                                        action = action
                                    )
                                }
                            }
                        }
                    }

                    val skipIds = if (isUnifiedLibrary) {
                        setOf("library-sources", "personal-shortcuts", "footprint-overview", "library-categories", "sort", "song-sort", "library-view", "filter", "library-tools")
                    } else if (isLocalLibrary) {
                        setOf("library-tools", "filter", "sort", "song-sort")
                    } else {
                        emptySet()
                    }

                    page.sections.filter { it.id !in skipIds }.forEach { section ->
                        val isCollapsibleGroup = library && section.more.startsWith("toggle-group:")
                        val accordionEntry = if (isCollapsibleGroup) accordionStates[section.id] else null
                        val groupExpandProgress = when {
                            !isCollapsibleGroup -> 1f
                            accordionEntry != null -> accordionEntry.progress
                            section.text == "collapsed" -> 0f
                            else -> 1f
                        }
                        if (isCollapsibleGroup && section.title.isNotBlank()) {
                            item(key = "${section.id}:group-heading") {
                                val rotation = lerp(180f, 0f, groupExpandProgress)
                                val headingBottomPad = lerp(2f, 6f, groupExpandProgress).dp
                                val isOwnedGroup = section.id == "directory-group:owned"
                                val compactOwnedHeader = isOwnedGroup && (width < 360.dp || LocalDensity.current.fontScale > 1.15f)
                                var ownedMoreOpen by remember { mutableStateOf(false) }
                                val palette = LocalInterfacePalette.current
                                Row(
                                    Modifier
                                        .fillMaxWidth()
                                        .padding(top = 6.dp, bottom = headingBottomPad)
                                        .heightIn(min = 48.dp)
                                        .chromeClickable(corner = 10.dp) {
                                            accordionEntry?.toggleOptimistically()
                                            action(section.more, "", 0.0)
                                        }
                                        .padding(start = start, end = if (isOwnedGroup) (end - 10.dp).coerceAtLeast(8.dp) else end),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        section.title,
                                        color = PageInk,
                                        fontSize = 16.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f)
                                    )
                                    if (section.moreLabel.isNotBlank()) {
                                        Text(
                                            section.moreLabel,
                                            color = PageMuted,
                                            fontSize = 12.sp,
                                            maxLines = 1
                                        )
                                        Spacer(Modifier.width(4.dp))
                                    }
                                    if (isOwnedGroup && !compactOwnedHeader) {
                                        ChromeButton("新建歌单", size = 48.dp, onClick = { action("owned:create", "", 0.0) }) {
                                            PageIcon("plus", PageInk.copy(alpha = 0.85f), Modifier.size(21.dp))
                                        }
                                        ChromeButton("导入歌单", size = 48.dp, onClick = { action("owned:import", "", 0.0) }) {
                                            PageIcon("download", PageInk.copy(alpha = 0.85f), Modifier.size(20.dp))
                                        }
                                    } else if (isOwnedGroup) {
                                        Box {
                                            ChromeButton("更多操作", size = 48.dp, onClick = { ownedMoreOpen = true }) {
                                                PageIcon("ellipsis-vertical", PageInk.copy(alpha = 0.85f), Modifier.size(20.dp))
                                            }
                                            LiquidDropdown(expanded = ownedMoreOpen, onDismissRequest = { ownedMoreOpen = false }) {
                                                DropdownMenuItem(
                                                    text = { Text("新建歌单", color = palette.menuInk, fontSize = 14.sp) },
                                                    leadingIcon = { PageIcon("plus", palette.menuInk, Modifier.size(18.dp)) },
                                                    onClick = { ownedMoreOpen = false; action("owned:create", "", 0.0) }
                                                )
                                                DropdownMenuItem(
                                                    text = { Text("导入歌单", color = palette.menuInk, fontSize = 14.sp) },
                                                    leadingIcon = { PageIcon("download", palette.menuInk, Modifier.size(18.dp)) },
                                                    onClick = { ownedMoreOpen = false; action("owned:import", "", 0.0) }
                                                )
                                            }
                                        }
                                    }
                                    ChromeButton(
                                        if (groupExpandProgress < 0.5f) "展开分组" else "收起分组",
                                        size = if (isOwnedGroup) 48.dp else 28.dp,
                                        onClick = {
                                            accordionEntry?.toggleOptimistically()
                                            action(section.more, "", 0.0)
                                        }
                                    ) {
                                        PageIcon(
                                            "chevron-up",
                                            PageInk.copy(alpha = 0.72f),
                                            Modifier.size(20.dp).graphicsLayer { rotationZ = rotation }
                                        )
                                    }
                                }
                            }
                        } else if (library && section.title.isNotBlank() && (section.layout == "rows" || section.layout == "cards") && section.id != "directory") {
                            item(key = "${section.id}:heading") {
                                Box(Modifier.padding(start = start, end = end)) { PageSectionHeading(section, action = action) }
                            }
                        }
                        val isAccordionTransitioning = isCollapsibleGroup && groupExpandProgress > 0.001f && groupExpandProgress < 0.999f
                        if (isAccordionTransitioning) {
                            val sectionCache = caches[section.id]
                            if (sectionCache != null && section.total > 0) {
                                item(key = "${section.id}:accordion-transition") {
                                    Column(
                                        Modifier
                                            .fillMaxWidth()
                                            .libraryAccordionClip(groupExpandProgress)
                                    ) {
                                        if (section.layout == "rows") {
                                            val rowCount = minOf(section.total, LibraryAccordionMotion.MaxTransitionListRows)
                                            repeat(rowCount) { index ->
                                                val item = sectionCache.get(section, index)
                                                Box(Modifier.padding(horizontal = start)) {
                                                    if (item != null) {
                                                        NativePageRow(
                                                            item,
                                                            NativePageDesign.DirectoryRow.dp,
                                                            NativePageDesign.DirectoryArt.dp,
                                                            15,
                                                            12,
                                                            divider = false,
                                                            playing = section.playing,
                                                            alwaysArt = true,
                                                            pending = item.id == section.pendingKey,
                                                        ) { action(it, "", 0.0) }
                                                    } else {
                                                        Spacer(Modifier.height(NativePageDesign.DirectoryRow.dp))
                                                    }
                                                }
                                            }
                                        } else if (section.layout == "cards") {
                                            val totalGridRows = (section.total + libraryColumns - 1) / libraryColumns
                                            val gridRowCount = minOf(totalGridRows, LibraryAccordionMotion.MaxTransitionGridRows)
                                            repeat(gridRowCount) { row ->
                                                LibraryGridRowItem(page, section, sectionCache, row, libraryColumns, action, horizontalPadding = start)
                                            }
                                        }
                                    }
                                }
                            }
                        } else if (groupExpandProgress >= 0.999f) when {
                            section.id == "directory-group:owned" && section.total == 0 -> item(key = "${section.id}:empty") {
                                val palette = LocalInterfacePalette.current
                                val cardBg = palette.card
                                Row(
                                    Modifier
                                        .fillMaxWidth()
                                        .padding(start = start, end = end, top = 2.dp, bottom = 10.dp)
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(cardBg)
                                        .padding(horizontal = 14.dp, vertical = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    PageIcon("list-music", palette.ordinary.link, Modifier.size(20.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text("暂无自建歌单", color = PageInk, fontSize = 14.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text("支持新建或跨平台批量导入", color = PageMuted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                    PagePill("新建", { action("owned:create", "", 0.0) }, height = 34.dp, font = 12, leading = "plus", border = false)
                                    PagePill("导入", { action("owned:import", "", 0.0) }, selected = true, height = 34.dp, font = 12, leading = "download", border = false)
                                }
                            }
                            section.id == "intro" -> item(key = section.id) {
                                Column(Modifier.padding(start = start, end = end, top = 4.dp, bottom = 13.dp)) {
                                    Text(page.title, color = PageInk, fontSize = 27.sp, lineHeight = 34.sp, fontWeight = FontWeight.Bold)
                                    section.items.firstOrNull()?.let { item ->
                                        var expanded by remember(item.subtitle) { mutableStateOf(false) }
                                        val collapsible = item.subtitle.length > 90 || item.subtitle.contains('\n')
                                        Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                            PageArtwork(item.image, Modifier.size(88.dp), 12.dp)
                                            Column(Modifier.weight(1f).animateContentSize(tween(if (reduced) 0 else 220)).then(if (collapsible) Modifier.chromeClickable(corner = 10.dp) { expanded = !expanded } else Modifier)) {
                                                Text(item.subtitle, color = PageMuted, fontSize = 13.sp, lineHeight = 20.sp, maxLines = if (expanded || !collapsible) Int.MAX_VALUE else 3, overflow = TextOverflow.Ellipsis)
                                                if (collapsible) Text(if (expanded) "收起" else "展开简介", color = PageAccent, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
                                            }
                                        }
                                    }
                                }
                            }
                            section.layout == "rows" -> pagedNativeRows(page, section, caches.getValue(section.id), if (library) NativePageDesign.DirectoryRow else 62, action, art = if (library) NativePageDesign.DirectoryArt.dp else null, horizontalPadding = start)
                            library && section.layout == "cards" && section.total > 0 -> {
                                if (!isCollapsibleGroup) {
                                    item(key = "${section.id}:grid-pad") { Spacer(Modifier.height(8.dp)) }
                                }
                                libraryGridRows(page, section, caches.getValue(section.id), libraryColumns, action, horizontalPadding = start)
                            }
                            library && (section.layout == "textActions" || section.layout == "quickLinks") && section.items.isNotEmpty() -> item(key = section.id) {
                                Box(Modifier.padding(start = start, end = end)) { LibraryQuickActions(section, action) }
                            }
                            library && section.layout == "bars" -> item(key = section.id) {
                                Box(Modifier.padding(start = start, end = end)) { NativeListeningBars(section, action) }
                            }
                            !library && section.id == "play" && page.key.contains("artist:") -> item(key = section.id) {
                                Row(Modifier.fillMaxWidth().padding(start = start, end = end, bottom = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    section.items.forEachIndexed { index, item ->
                                        PagePill(
                                            item.title,
                                            { action(item.action, "", 0.0) },
                                            selected = index == 0,
                                            enabled = !item.disabled,
                                            height = 36.dp,
                                            font = 14,
                                            trailing = if (item.id == "shuffle") "shuffle" else "play",
                                        )
                                    }
                                }
                            }
                            (!library || (isLocalLibrary && section.id in setOf("groups", "local-sections")) || section.id == "groups") && section.layout == "chips" -> item(key = section.id) {
                                NativeSourceTabs(section, Modifier.padding(start = start, end = end, top = 6.dp, bottom = 8.dp), action = action)
                            }
                            (!library || footprint) && section.layout == "input" -> item(key = section.id) {
                                Box(Modifier.padding(start = start, end = end, bottom = 10.dp)) { NativePageInput(section, action) }
                            }
                            library && section.layout == "inlineNotice" && section.text.isNotBlank() -> item(key = section.id) {
                                PageInlineNotice(section, Modifier.padding(start = start, end = end), action)
                            }
                            section.layout == "message" && section.text.isNotBlank() -> item(key = section.id) {
                                PageNotice(section.text, Modifier.padding(start = start, end = end, top = 20.dp, bottom = 20.dp))
                            }
                        }
                        if (section.busy) item(key = "${section.id}:busy") {
                            Box(Modifier.padding(start = start, end = end)) { CircularProgressIndicator(Modifier.padding(12.dp).size(20.dp), color = PageAccent, strokeWidth = 2.dp) }
                        }
                        if (!isCollapsibleGroup && section.layout != "inlineNotice" && section.more.isNotBlank() && section.text.isNotBlank()) item(key = "${section.id}:retry") {
                            Box(Modifier.padding(start = start, end = end)) { PagePill(section.moreLabel, { action(section.more, "", 0.0) }) }
                        }
                    }
                }
                if (isUnifiedLibrary) {
                    Column(Modifier.fillMaxSize()) {
                        if (searchExpanded && searchSection != null) {
                            LibraryInlineSearchBar(
                                safeTopDp = page.safeTop.toFloat(),
                                section = searchSection,
                                horizontalPadding = start,
                                action = action,
                                onClose = {
                                    searchExpanded = false
                                    if (searchSection.value.isNotEmpty()) action(searchSection.action, "", 0.0)
                                }
                            )
                        } else {
                            UnifiedCollapsingHeader(
                                title = page.title,
                                safeTopDp = page.safeTop.toFloat(),
                                expandedHeightDp = expandedHeaderDp,
                                collapsedHeightDp = collapsedHeaderDp,
                                progress = collapseProgress,
                                horizontalPadding = start,
                                headerBackgroundColor = colors.first(),
                                platformSection = platformSection,
                                action = action,
                                trailingActions = {
                                    if (searchSection != null) {
                                        UnifiedHeaderIconButton("搜索我的资料库", "search", PageInk) {
                                            searchExpanded = true
                                        }
                                    }
                                    if (page.trailing.isNotBlank()) {
                                        UnifiedHeaderIconButton(
                                            description = page.trailingLabel.ifBlank { "资料库管理" },
                                            icon = page.trailingIcon.ifBlank { "folder-cog" },
                                            tint = PageInk
                                        ) { action(page.trailing, "", 0.0) }
                                    }
                                }
                            )
                        }
                        LazyColumn(
                            Modifier.weight(1f).fillMaxWidth(),
                            state = list,
                            contentPadding = PaddingValues(bottom = bottomClearance),
                            content = listContent
                        )
                    }
                } else {
                    LazyColumn(
                        Modifier.fillMaxSize(),
                        state = list,
                        contentPadding = PaddingValues(top = contentTop, bottom = bottomClearance),
                        content = listContent
                    )
                }
            }

            if (!isUnifiedLibrary && isLocalLibrary) {
                TyTopGlassSurface(glass, colors)
                TyTopGlassForeground {
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .padding(top = (page.safeTop + 36).dp)
                            .onGloballyPositioned { glass.reportHeader(it.positionInWindow().y, it.size.height) }
                    ) {
                        AnimatedVisibility(
                            visible = !searchExpanded,
                            enter = expandVertically(tween(if (reduced) 0 else 240)),
                            exit = shrinkVertically(tween(if (reduced) 0 else 240))
                        ) {
                            Column {
                                Row(Modifier.padding(start = start + 4.dp, end = end + 4.dp, bottom = 16.dp).heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
                                    PageHeading(page, Modifier.weight(1f), large = true, action = action)
                                    page.sections.firstOrNull { it.id == "library-tools" }?.let { tools ->
                                        ChromeButton(tools.title, size = 40.dp, onClick = { action(tools.action, "", 0.0) }) { PageIcon("ellipsis-vertical", PageInk, Modifier.size(19.dp)) }
                                    }
                                }
                                page.sections.filter { it.layout == "chips" && it.id !in setOf("sort", "song-sort", "groups", "local-sections") }.forEach { section ->
                                    NativeSourceTabs(section, Modifier.padding(start = start, end = end, bottom = 12.dp), action = action)
                                }
                                searchSection?.let { section ->
                                    val songSort = page.sections.firstOrNull { it.id == "song-sort" }
                                    Row(Modifier.padding(start = start, end = end, bottom = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Box(Modifier.weight(1f).pageAnchor(pageOrigin) { fieldRect = it }.chromeClickable(corner = 18.dp) { searchExpanded = true }) {
                                            NativePageInput(section, action, passive = true)
                                        }
                                        if (songSort != null && songSort.items.isNotEmpty()) LibrarySortMenu(songSort, action)
                                    }
                                }
                                val sort = page.sections.firstOrNull { it.id == "sort" }
                                if (sort != null) Row(Modifier.fillMaxWidth().padding(start = start, end = end, bottom = 8.dp).heightIn(min = 34.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text(sort.title, color = PageInk, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                    if (sort.items.isNotEmpty()) PageSort(sort, action)
                                }
                            }
                        }
                    }
                }
                if (searchSection != null) NativeSearchOverlay(
                    visible = searchExpanded,
                    section = searchSection,
                    action = action,
                    safeTop = page.safeTop,
                    origin = fieldRect,
                    onRequestClose = { searchExpanded = false }
                )
            } else if (!isUnifiedLibrary) {
                TyTopGlassSurface(glass, colors)
                TyTopGlassForeground {
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .padding(top = (page.safeTop + 8).dp)
                            .onGloballyPositioned { glass.reportHeader(it.positionInWindow().y, it.size.height) }
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(start = start - 8.dp, end = end - 8.dp).height(44.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            ChromeButton("返回", size = 42.dp, onClick = { action(page.leading, "", 0.0) }) { PageIcon("chevron-left", PageInk, Modifier.size(23.dp)) }
                            Spacer(Modifier.weight(1f))
                            if (page.trailing.isNotBlank()) ChromeButton("更多", size = 42.dp, onClick = { action(page.trailing, "", 0.0) }) { PageIcon("ellipsis-vertical", PageInk, Modifier.size(23.dp)) }
                        }
                    }
                }
            }
            if (localSongs != null) {
                // The local directory renders its category tabs, folder rows and songs heading before the tracks.
                val prefix = (if (page.sections.any { it.id == "local-sections" }) 1 else 0) +
                    (rowSections.firstOrNull { it.id == "directory" }?.total ?: 0) +
                    (if (localSongs.title.isNotBlank()) 1 else 0)
                NativeTrackLocateOverlay(page, localSongs, list, prefix, (glass.headerBottomDp + TyTopGlass.TailDp + 12).dp, action) {
                    if (localSongs.activeIndex < 0) {
                        focusManager.clearFocus()
                        searchExpanded = false
                    }
                }
            }
        }
    }
}

@Composable
private fun LibraryShortcutCards(section: NativePageSection, modifier: Modifier = Modifier, action: PageAction) {
    val palette = LocalInterfacePalette.current
    val compact = section.items.size > 2
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        section.items.forEach { item ->
            val paint = when (item.id) {
                "likes" -> palette.ordinary.function(PageFunctionColor.FAVORITE)
                "recent" -> palette.ordinary.function(PageFunctionColor.PLAYBACK)
                "local" -> palette.ordinary.function(PageFunctionColor.AUDIO)
                else -> null
            }
            val interaction = remember { MutableInteractionSource() }
            val pressed by interaction.collectIsPressedAsState()
            val scale by animateFloatAsState(if (pressed) 0.97f else 1f, tween(120), label = "lib-shortcut")
            Column(
                Modifier
                    .weight(1f)
                    .heightIn(min = 80.dp)
                    .graphicsLayer { scaleX = scale; scaleY = scale; alpha = if (item.disabled) 0.55f else if (pressed) 0.86f else 1f }
                    .clip(RoundedCornerShape(14.dp))
                    .background(if (pressed) paint?.pressed ?: palette.card else paint?.surface ?: palette.card)
                    .clickable(interactionSource = interaction, indication = null, enabled = !item.disabled) {
                        action(item.action, "", 0.0)
                    }
                    .padding(horizontal = 8.dp, vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                PageIcon(item.image.ifBlank { if (item.id == "recent") "clock" else "music2" },
                    paint?.ink ?: palette.ordinary.link, Modifier.size(InterfaceDesign.Icon.dp))
                Spacer(Modifier.height(4.dp))
                Text(
                    item.title, color = PageInk,
                    fontSize = if (compact) 12.sp else 14.sp,
                    lineHeight = if (compact) 16.sp else 18.sp,
                    fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                if (item.subtitle.isNotBlank()) {
                    Spacer(Modifier.height(2.dp))
                    Text(item.subtitle, color = paint?.ink ?: PageMuted, fontSize = InterfaceDesign.Supporting.sp,
                        fontWeight = FontWeight.Medium, lineHeight = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

private val footprintUnits = Regex("""[^\p{Nd}.,]+""")

@Composable
private fun LibraryFootprintOverviewCard(section: NativePageSection, modifier: Modifier = Modifier, action: PageAction) {
    val palette = LocalInterfacePalette.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) 0.985f else 1f, tween(120), label = "lib-footprint-card")
    val shape = RoundedCornerShape(14.dp)
    Column(
        modifier
            .fillMaxWidth()
            .testTag("library-footprint-overview-card")
            .graphicsLayer { scaleX = scale; scaleY = scale; alpha = if (pressed) 0.88f else 1f }
            .clip(shape)
            .background(palette.ordinary.function(PageFunctionColor.PLAYBACK).surface)
            .clickable(interactionSource = interaction, indication = null) {
                action(section.more.ifBlank { "footprint" }, "", 0.0)
            }
            .padding(horizontal = 14.dp, vertical = 12.dp),
    ) {
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                section.title.ifBlank { "听歌足迹" },
                color = PageInk,
                fontSize = 14.sp,
                lineHeight = 18.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                if (section.moreLabel.isNotBlank()) "${section.moreLabel} ›" else "查看报告 ›",
                color = palette.ordinary.link,
                fontSize = 12.sp,
                lineHeight = 16.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
            )
        }
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            section.items.take(3).forEach { item ->
                Column(
                    Modifier.weight(1f),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    val value = item.subtitle.ifBlank { "0分钟" }
                    val muted = PageMuted
                    val metric = remember(value, muted) {
                        buildAnnotatedString {
                            append(value)
                            footprintUnits.findAll(value).forEach { unit ->
                                addStyle(SpanStyle(color = muted, fontSize = 12.sp, fontWeight = FontWeight.Normal),
                                    unit.range.first, unit.range.last + 1)
                            }
                        }
                    }
                    Text(
                        metric,
                        color = palette.ordinary.function(PageFunctionColor.PLAYBACK).ink,
                        fontSize = 18.sp,
                        lineHeight = 23.sp,
                        fontWeight = FontWeight.SemiBold,
                        style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        item.title,
                        color = PageMuted,
                        fontSize = 12.sp,
                        lineHeight = 16.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Composable
private fun LibraryCategoryToolbar(
    categories: NativePageSection,
    sortSection: NativePageSection?,
    viewSection: NativePageSection?,
    compactWidth: Boolean,
    horizontalPadding: Dp,
    action: PageAction,
) {
    val palette = LocalInterfacePalette.current
    var sortOpen by remember { mutableStateOf(false) }
    var moreOpen by remember { mutableStateOf(false) }
    val layoutItem = viewSection?.items?.firstOrNull { it.id == "layout" }
    val refreshItem = viewSection?.items?.firstOrNull { it.id == "refresh" }

    Row(
        Modifier
            .fillMaxWidth()
            .height(48.dp)
            .padding(start = horizontalPadding, end = (horizontalPadding - 8.dp).coerceAtLeast(8.dp)),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(
            Modifier.weight(1f),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            categories.items.forEach { item ->
                Box(
                    Modifier
                        .height(NativePageDesign.FilterPillHeight.dp)
                        .clip(RoundedCornerShape(percent = 50))
                        .background(if (item.selected) palette.choiceSurface else Color.Transparent)
                        .clickable(role = Role.Tab) { action(item.action, "", 0.0) }
                        .padding(horizontal = 12.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        item.title,
                        color = if (item.selected) palette.choiceInk else PageMuted,
                        fontSize = 14.sp,
                        fontWeight = if (item.selected) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1
                    )
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (sortSection != null && sortSection.items.isNotEmpty()) {
                Box {
                    ChromeButton("排序", size = 48.dp, onClick = { sortOpen = true }) {
                        PageIcon("arrow-up-down", PageInk, Modifier.size(NativePageDesign.LibraryToolbarIcon.dp))
                    }
                    LiquidDropdown(expanded = sortOpen, onDismissRequest = { sortOpen = false }) {
                        val menuInk = palette.menuInk
                        val menuAccent = palette.accent
                        sortSection.items.forEach { item ->
                            DropdownMenuItem(
                                text = { Text(item.title, color = if (item.selected) menuAccent else menuInk, fontSize = 14.sp) },
                                trailingIcon = if (item.selected) { { PageIcon("check", menuAccent, Modifier.size(16.dp)) } } else null,
                                onClick = { sortOpen = false; action(item.action, "", 0.0) }
                            )
                        }
                    }
                }
            }
            if (!compactWidth && layoutItem != null) {
                ChromeButton(layoutItem.title, size = 48.dp, onClick = { action(layoutItem.action, "", 0.0) }) {
                    PageIcon(if (layoutItem.title.contains("列表")) "list" else "layout-grid", PageInk, Modifier.size(NativePageDesign.LibraryToolbarIcon.dp))
                }
            }
            Box {
                ChromeButton("更多", size = 48.dp, onClick = { moreOpen = true }) {
                    PageIcon("ellipsis-vertical", PageInk, Modifier.size(NativePageDesign.LibraryToolbarIcon.dp))
                }
                LiquidDropdown(expanded = moreOpen, onDismissRequest = { moreOpen = false }) {
                    val menuInk = palette.menuInk
                    if (compactWidth && layoutItem != null) {
                        DropdownMenuItem(
                            text = { Text(layoutItem.title, color = menuInk, fontSize = 14.sp) },
                            onClick = { moreOpen = false; action(layoutItem.action, "", 0.0) }
                        )
                    }
                    if (refreshItem != null) {
                        DropdownMenuItem(
                            text = { Text(refreshItem.title, color = menuInk, fontSize = 14.sp) },
                            onClick = { moreOpen = false; action(refreshItem.action, "", 0.0) }
                        )
                    }
                    DropdownMenuItem(
                        text = { Text("资料库管理", color = menuInk, fontSize = 14.sp) },
                        onClick = { moreOpen = false; action("manage", "", 0.0) }
                    )
                }
            }
        }
    }
}

@Composable
private fun LibraryInlineSearchBar(
    safeTopDp: Float,
    section: NativePageSection,
    horizontalPadding: Dp,
    action: PageAction,
    onClose: () -> Unit,
) {
    val palette = LocalInterfacePalette.current
    var draft by remember(section.id) { mutableStateOf(TextFieldValue(section.value)) }
    val focusRequester = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        withFrameNanos {}
        runCatching { focusRequester.requestFocus() }
    }
    Column(
        Modifier
            .fillMaxWidth()
            .background(palette.surface.copy(alpha = 0.94f))
    ) {
        Spacer(Modifier.height(safeTopDp.dp))
        Row(
            Modifier
                .fillMaxWidth()
                .height(56.dp)
                .padding(start = (horizontalPadding - 12.dp).coerceAtLeast(4.dp), end = horizontalPadding),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            ChromeButton("返回", size = 48.dp, onClick = onClose) {
                PageIcon("chevron-left", PageInk, Modifier.size(22.dp))
            }
            Row(
                Modifier
                    .weight(1f)
                    .height(40.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(palette.subtle)
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                BasicTextField(
                    value = draft,
                    onValueChange = {
                        draft = it
                        action(section.action, it.text, if (it.composition != null) 1.0 else 0.0)
                    },
                    modifier = Modifier.weight(1f).focusRequester(focusRequester),
                    textStyle = TextStyle(color = PageInk, fontSize = 14.sp, lineHeight = 20.sp),
                    cursorBrush = SolidColor(PageAccent),
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(onSearch = { action(section.action, draft.text, 0.0) }),
                    decorationBox = { inner ->
                        if (draft.text.isBlank()) {
                            Text("搜索我的资料库", color = PageMuted, fontSize = 14.sp, maxLines = 1)
                        }
                        inner()
                    }
                )
                if (draft.text.isNotEmpty()) {
                    ChromeButton("清空", size = 36.dp, onClick = {
                        draft = TextFieldValue("")
                        action(section.action, "", 0.0)
                    }) { PageIcon("x", PageMuted, Modifier.size(16.dp)) }
                }
            }
        }
    }
}

internal fun LazyListScope.pagedNativeRows(
    page: NativePage,
    section: NativePageSection,
    cache: NativeRowsCache,
    height: Int,
    action: PageAction,
    art: Dp? = null,
    horizontalPadding: Dp = 0.dp,
) {
    val plain = art == null
    val rowContentType = if (plain) "paged-plain-row" else "paged-art-row"
    items(section.total, key = { index -> "${section.id}:${section.dataKey}:$index" }, contentType = { rowContentType }) { index ->
        val item = cache.get(section, index)
        Box(Modifier.padding(horizontal = horizontalPadding)) {
            if (item != null) NativePageRow(
                when {
                    page.id == "search" && section.id == "songs" -> item.copy(selected = item.id == section.activeKey)
                    section.id == "local-songs" && page.key.startsWith("library:local:") -> item.copy(selected = index == section.activeIndex)
                    else -> item
                },
                height.dp, art ?: 40.dp, if (plain) 14 else 15, if (plain) 11 else 12,
                divider = plain, playing = section.playing, alwaysArt = !plain || section.id == "songs", pending = item.id == section.pendingKey
            ) { action(it, "", 0.0) }
            else {
                Spacer(Modifier.height(height.dp))
                if (section.request.isNotBlank()) LaunchedEffect(page.key, page.session, section.id, section.dataKey, index / 100) {
                    if (cache.request(index, page.session)) action(section.request, "", (index / 100 * 100).toDouble())
                }
            }
        }
    }
}

@Composable
internal fun LibrarySortMenu(section: NativePageSection, action: PageAction) {
    var open by remember { mutableStateOf(false) }
    val selected = section.items.firstOrNull { it.selected }
    Box {
        PagePill(selected?.title ?: section.title, { open = true }, height = 38.dp, font = 13, trailing = "chevron-down")
        LiquidDropdown(expanded = open, onDismissRequest = { open = false }) {
            val menuInk = LocalInterfacePalette.current.menuInk
            val menuAccent = LocalInterfacePalette.current.accent
            section.items.forEach { item ->
                DropdownMenuItem(
                    text = { Text(item.title, color = if (item.selected) menuAccent else menuInk, fontSize = 14.sp) },
                    onClick = { open = false; action(item.action, "", 0.0) },
                    trailingIcon = { if (item.selected) PageIcon("check", menuAccent, Modifier.size(16.dp)) else null }
                )
            }
        }
    }
}
