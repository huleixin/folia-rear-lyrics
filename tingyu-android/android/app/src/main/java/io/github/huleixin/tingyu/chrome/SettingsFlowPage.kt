package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.ScrollState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsFlowPage.kt
//
// 设置二级页的原生外框（原生化专项·第 22 轮）。
//
// 背景：设置二级页此前由 NativeSettingsDocumentView 用「DOM 测量 + Canvas 复刻」绘制，
// 整页（含顶栏、分组卡、每一行文字）都是 WebView 里量出来的绝对坐标。语义化设置页
// （TySettingsPageView）只负责内容，页面级的三件事必须另有人管：
//
//   1. 顶部固定栏 —— 返回 + 标题，并让内容滚到玻璃后方（复用 TopGlassBar，与设置索引页、
//      集合详情页同一套沉浸式顶栏，不再各页手写模糊）；
//   2. 系统返回手势 —— BackHandler 先交给面板/弹层，再退设置分区；
//   3. 页面底色 —— 深色是三段墨绿渐变，浅色取界面浅色底（与设置索引页完全一致）。
//
// 于是所有设置二级页共享同一套：顶栏、底色、滚动、间距、深浅色、返回与动画。
// 本文件是这套外框的唯一实现，任何设置页都不允许再自己画一份标题栏。

/** 设置页表面色：取自设计系统既有 token（与 NativeSettingsPage 的 SettingsCard 一致）。 */
@Composable
internal fun settingsFlowTheme(): TyPanelTheme {
    val palette = LocalInterfacePalette.current
    return TyPanelTheme.from(palette).copy(
        surface = palette.sheet,
        card = palette.card,
        text = palette.settingsInk,
        muted = palette.settingsMuted,
        accent = palette.ordinary.link,
        line = palette.controlDivider,
    )
}

internal val LocalGlobalSettingsModalHostActive = androidx.compose.runtime.staticCompositionLocalOf { false }

/** The quality chooser is a phone sheet and a tablet dialog. Other settings retain their existing host contract. */
internal fun isStreamingQualityModal(modalKey: String?): Boolean =
    modalKey?.contains("streamingQualityProfiles") == true

internal fun settingsModalMotionKind(modalKey: String?, tablet: Boolean): String? =
    if (isStreamingQualityModal(modalKey)) {
        if (tablet) "dialog" else "sheet"
    } else null


/**
 * 统一的设置弹窗内容渲染：如果语义布局的末尾节点声明了 `divider = true`（如问题反馈的底部提交栏），
 * 则自动拆分至 `TyDialogFrame` 的固定底部操作区，中部表单独立滚动，顶部标题与关闭按钮固定。
 */
@Composable
internal fun SettingsModalDialogContent(
    modal: TySettingsPage,
    theme: TyPanelTheme,
    viewportWidth: Float,
    viewportHeight: Float,
    onAction: PageAction,
) {
    val rootLayout = modal.layout
    val hasPinnedFooter = rootLayout != null &&
        rootLayout.kind == "column" &&
        rootLayout.children.size >= 2 &&
        rootLayout.children.last().style.divider
    val bodyPage = if (hasPinnedFooter) {
        modal.copy(layout = rootLayout.copy(children = rootLayout.children.dropLast(1)))
    } else {
        modal
    }
    val footerPage = if (hasPinnedFooter) {
        val last = rootLayout.children.last()
        modal.copy(layout = last.copy(style = last.style.copy(divider = false)))
    } else {
        null
    }
    CompositionLocalProvider(LocalSettingsPreviewViewport provides Rect(0f, 0f, viewportWidth, viewportHeight)) {
        TyDialogFrame(
            theme = theme,
            title = modal.title,
            subtitle = modal.subtitle,
            onClose = { onAction("dismiss", "", 0.0) },
            settingsLayout = modal.layout != null,
            bottomAligned = settingsModalMotionKind(modal.key, LocalPadWindow.current.tablet) == "sheet",
            footer = footerPage?.let { pinned ->
                {
                    key("${modal.key}:footer") { TySettingsContent(pinned, theme, onAction) }
                }
            },
        ) {
            key(modal.key) { TySettingsContent(bodyPage, theme, onAction) }
        }
    }
}

/**
 * 一张语义化设置二级页的完整呈现：底色 + 毛玻璃固定顶栏（返回 / 标题）+ 原生内容。
 *
 * `action` 的动作命名与语义化节点一致（见 TySettingEvent）；返回统一发 `back`。
 */
@Composable
internal fun SettingsFlowPage(
    flow: TySettingsPage,
    page: NativePage,
    modifier: Modifier = Modifier,
    splitPane: Boolean = false,
    showBack: Boolean = true,
    action: PageAction,
) {
    val theme = settingsFlowTheme()
    val globalModalHosted = LocalGlobalSettingsModalHostActive.current
    val retainedModal = remember(flow.key) { androidx.compose.runtime.mutableStateOf(flow.modal) }
    val currentModal = androidx.compose.runtime.rememberUpdatedState(flow.modal)
    androidx.compose.runtime.SideEffect { if (flow.modal != null) retainedModal.value = flow.modal }
    val colors = page.surfaceColors()
    // 返回：更内层的面板/弹层各自有 BackHandler，会先吃掉；到这里才是退设置分区。
    // 当 WebView 覆盖层（如音乐平台账号页）处于前台时，不得拦截系统返回手势。
    SettingsBackHandler(enabled = !LocalWebOverlayActive.current && (!splitPane || (!globalModalHosted && flow.modal != null) || showBack)) {
        action(if (flow.modal != null) "dismiss" else "back", "", 0.0)
    }
    val density = LocalDensity.current
    val cutouts = remember(flow.key) { SettingsPreviewCutouts() }
    // The semantic tree can replace entire keyed form branches on a mode change.
    // Keep the AndroidView at page scope even when its layout slot changes.
    val editor = remember(flow.key) {
        androidx.compose.runtime.movableContentOf<TySettingNode> { node -> EditorStagePreview(node) }
    }
    val live = LocalSettingsTraceIdentity.current.liveEnabled
    BoxWithConstraints(modifier) {
        val viewportWidth = constraints.maxWidth.toFloat()
        val viewportHeight = constraints.maxHeight.toFloat()
        val inset = 22.dp
        val railInset = if (!splitPane && LocalPadWindow.current.expanded) 104.dp else 0.dp
        val safeTopPad = if (splitPane) (page.safeTop + if (LocalPadWindow.current.shortWindow) 14 else 20).dp else (page.safeTop + 24).dp
        val hostBottom = with(density) { LocalNativePageBottomPx.current.toDp() }
        val bottomPad = if (splitPane) maxOf(hostBottom, (page.safeBottom + if (LocalPadWindow.current.expanded) 96 else 36).dp) else maxOf(hostBottom, (24 + page.safeBottom).dp)
        val glass = rememberTyTopGlassState(estimateHeaderBottomDp = safeTopPad.value + 56f)
        val scrollState = key(flow.key) { rememberSaveable(saver = ScrollState.Saver) { ScrollState(0) } }
        val editorGate = remember(scrollState) { EditorInteraction(scrollState) }
        val hasStage = remember(flow.nodes) { flow.nodes.any { it.inputType == "editor-stage" } }
        val isScrolled by remember(scrollState) { derivedStateOf { scrollState.value > 0 } }
        val maxDetailWidthPx = with(density) { LocalPadWindow.current.settingsDetailMaxWidth.dp.toPx() }
        val effectiveViewportWidth = if (splitPane) minOf(viewportWidth, maxDetailWidthPx) else viewportWidth
        val contentTopPx = with(density) { glass.contentTop.toPx() }
        val localViewport = remember(contentTopPx, effectiveViewportWidth, viewportHeight) {
            Rect(0f, contentTopPx, effectiveViewportWidth, viewportHeight)
        }
        val readOrigin = remember(glass) {
            { androidx.compose.ui.geometry.Offset(glass.originLeftPx, glass.originTopPx.takeIf { it.isFinite() } ?: 0f) }
        }
        Box(Modifier.fillMaxSize()) {
            TyTopGlassContentLayer(
                glass, colors, ambientImage = null, ambientViewportHeight = null,
                modifier = Modifier.fillMaxSize(),
                backgroundCutout = if (live) {
                    { cutouts.path(glass.originLeftPx, glass.originTopPx.takeIf { it.isFinite() } ?: 0f, with(density) { 28.dp.toPx() }) }
                } else null,
                lightweight = true,
            ) {
                CompositionLocalProvider(
                    LocalEditorStageSlot provides editor,
                    LocalEditorInteraction provides editorGate,
                    LocalSettingsPreviewCutouts provides cutouts,
                    LocalSettingsPreviewViewport provides localViewport,
                    LocalSettingsPreviewOrigin provides readOrigin,
                ) {
                key(flow.key) { TySettingsPageView(
                    page = flow,
                    theme = theme,
                    modifier = Modifier.fillMaxSize().padding(start=railInset)
                        .then(if (hasStage) editorGate.observe else Modifier),
                    contentTop = glass.contentTop,
                    bottomPadding = bottomPad,
                    scrollState = scrollState,
                    onAction = action,
                ) } }
            }
            TyTopGlassSurface(glass, colors, blurAllowed = isScrolled, lightweight = true)
            // 顶栏清晰层：返回 + 标题。绘制在玻璃之上，只吃自己的点击。
            TyTopGlassForeground {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(start = inset + railInset, end = inset, top = safeTopPad, bottom = 16.dp)
                        .onGloballyPositioned { coords ->
                            glass.reportHeader(coords.positionInWindow().y, coords.size.height)
                        }
                        .heightIn(min = 40.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (showBack) {
                        Box(
                            Modifier
                                .size(44.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .semantics { contentDescription = "返回" }
                                .chromeClickable(role = Role.Button, scaleTo = .94f) { action("back", "", 0.0) },
                            contentAlignment = Alignment.Center,
                        ) {
                            PageIcon("chevron-left", topGlassForegroundColor(theme.text, LocalInterfacePalette.current.topInk), Modifier.size(22.dp))
                        }
                    }
                    Text(
                        flow.title.ifBlank { page.title },
                        color = topGlassForegroundColor(theme.text, LocalInterfacePalette.current.topInk),
                        fontSize = 22.sp,
                        lineHeight = 30.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(start = if (showBack) 8.dp else 0.dp).weight(1f),
                    )
                    flow.headerActions.forEach { id -> flow.nodes.firstOrNull { it.id == id }?.let { node ->
                        val headerActionInk = topGlassForegroundColor(theme.text, LocalInterfacePalette.current.topInk)
                        Box(Modifier.then(if(node.icon.isBlank())Modifier.widthIn(min=44.dp,max=112.dp).height(44.dp).padding(horizontal=8.dp)else Modifier.size(44.dp)).clip(RoundedCornerShape(999.dp))
                            .semantics { contentDescription = node.title }
                            .chromeClickable(enabled = !node.disabled) { action(TySettingEvent.action(node.action), "", 0.0) }, contentAlignment = Alignment.Center) {
                            if(node.icon.isNotBlank())PageIcon(node.icon,headerActionInk,Modifier.size(20.dp))
                            else Text(node.title,color=headerActionInk,fontSize=13.sp,fontWeight=FontWeight.Medium,maxLines=1)
                        }
                    } }
                }
            }
            if (!globalModalHosted) {
                TyPanelOverlay(
                    visible = flow.modal != null,
                    light = LocalInterfacePalette.current.light,
                    motionKind = settingsModalMotionKind((flow.modal ?: retainedModal.value)?.key, LocalPadWindow.current.tablet),
                    onClose = { if (currentModal.value != null) action("dismiss", "", 0.0) },
                ) {
                    (flow.modal ?: retainedModal.value)?.let { modal ->
                        // Retain pixels for exit, not authority to act on a closed/replaced form.
                        val modalAction: PageAction = { name, text, value ->
                            if (currentModal.value?.key == modal.key) action(name, text, value)
                        }
                        SettingsModalDialogContent(modal, theme, viewportWidth, viewportHeight, modalAction)
                    }
                }
            }
        }
    }
}
