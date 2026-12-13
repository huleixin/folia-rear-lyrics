package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.ui.unit.dp
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.Density

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageView.kt
// Each surface follows its existing web design; only its renderer changes.
internal typealias PageAction = (String, String, Double) -> Unit

/** 页面背景渐变色板的单一来源：NativePageView 画背景与沉浸式毛玻璃顶栏（TopGlassBar）取色共用。
 *  浅色优先于页面类型（与 1.3.182 基线行为一致），数值全部收编在 DarkInterfaceColors。 */
@Composable internal fun NativePage.surfaceColors(): List<Color> = when {
    LocalInterfacePalette.current.light -> LocalInterfacePalette.current.backgrounds
    id == "settings" -> LocalInterfacePalette.current.settingsBackgrounds
    id == "search" -> LocalInterfacePalette.current.searchBackgrounds
    home -> LocalInterfacePalette.current.homeBackgrounds
    else -> LocalInterfacePalette.current.backgrounds
}

// The model key contains source, provider, type and resource ID. Revisions,
// new sessions and cover/track updates must not restart the transition.
@Composable
private fun PadLibraryDetail(detail: NativePage?, modifier: Modifier, action: PageAction) {
    val back = LocalSettingsNavigationBack.current
    val reduced = LocalLiquidReduced.current
    val direction = nativeRouteDirection()
    val current = rememberUpdatedState(detail)
    val handler = rememberUpdatedState(action)
    AnimatedContent(
        targetState = detail?.key,
        modifier = modifier.clipToBounds(),
        transitionSpec = { settingsPageTransform(back, reduced, direction) },
        label = "pad-library-detail",
    ) { key ->
        // Live data bypasses the animation clock. Only the exiting slot retains
        // its last committed frame, and it cannot use the new session's actions.
        val retained = remember(key) { arrayOfNulls<NativePage>(1) }
        val active = key == current.value?.key
        val frame = if (active) current.value else retained[0]
        if (active) SideEffect { retained[0] = frame }
        val dispatch: PageAction = { id, text, value ->
            if (key == current.value?.key) handler.value(id, text, value)
        }
        val colors = frame?.surfaceColors() ?: if (LocalInterfacePalette.current.light) LocalInterfacePalette.current.backgrounds else LocalInterfacePalette.current.homeBackgrounds
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(colors)),
            contentAlignment = androidx.compose.ui.Alignment.Center) {
            when {
                frame == null -> Text("选择歌单、专辑或电台查看内容", color = PageMuted)
                frame.key == "collection:local-music" ->
                    NativeLocalMusicPage(frame, Modifier.fillMaxSize(), splitPane = true, action = dispatch)
                else -> MediaDetailScaffold(frame, Modifier.fillMaxSize(), splitPane = true, action = dispatch)
            }
        }
    }
}

@Composable fun NativePageView(page: NativePage, modifier: Modifier, cssScale: Float? = null, libraryPage:NativePage?=null, libraryAction:PageAction={_,_,_->}, settingsRootPage:NativePage?=null, settingsActiveAction:String="", splitLyricsMode:String?=null, onCloseSplitLyrics:()->Unit={}, onSettingsSelect:PageAction?=null, onAction: PageAction) {
    val density = LocalDensity.current
    val focus = LocalFocusManager.current
    val action: PageAction = { id, text, value ->
        if (!page.keepsEditing(id)) focus.clearFocus()
        onAction(id, text, value)
    }
    val settingsSelect: PageAction = onSettingsSelect ?: action
    val colors = (libraryPage ?: page).surfaceColors()
    Box(if(page.document!=null)modifier else modifier.background(Brush.verticalGradient(colors))) {
        // Match CSS viewport pixels, independent of Android system text magnification.
        val scheme = interfaceMaterialScheme(LocalInterfacePalette.current, MaterialTheme.colorScheme)
        MaterialTheme(colorScheme=scheme) {
        CompositionLocalProvider(LocalDensity provides Density(cssScale ?: density.density, if (page.isSettingsCatalogPage()) density.fontScale else 1f)) {
            val padWindow = LocalPadWindow.current
            val legacySettingsSplit = padWindow.settingsDualPane && settingsRootPage?.isSettingsCatalogPage() != true
            val libraryPaneWidth = when {
                padWindow.contentWidth >= 1200f -> 340.dp
                padWindow.contentWidth >= 960f -> 320.dp
                else -> 280.dp
            }
            when {
                padWindow.settingsDualPane && page.id == "settings" && settingsRootPage?.isSettingsCatalogPage() == true && !page.isFullscreenSettingsEditor() -> {
                    // Document pages paint only the detail pane; keep the directory and rail gutter
                    // opaque during window changes so backdrop layers cannot retain old rows.
                    Row(Modifier.fillMaxSize().background(Brush.verticalGradient(colors)).clipToBounds()
                        .padding(start = if (padWindow.expanded) 104.dp else 0.dp)) {
                        NativeSettingsCatalogPage(settingsRootPage, Modifier.width((padWindow.settingsDirectoryWidth + 24f).coerceIn(280f, 320f).dp).fillMaxHeight(),
                            splitPane = true, activeAction = settingsActiveAction, showBack = false, action = settingsSelect)
                        Box(Modifier.weight(1f).fillMaxHeight().background(Brush.verticalGradient(colors)), contentAlignment = androidx.compose.ui.Alignment.TopCenter) {
                            Box(Modifier.widthIn(max = padWindow.settingsDetailMaxWidth.dp).fillMaxWidth().fillMaxHeight()) {
                                when {
                                    splitLyricsMode != null -> (LocalContext.current as? android.app.Activity)?.let { activity ->
                                        LyricsSettingsSheet(activity = activity, mode = splitLyricsMode, splitPane = true, showBack = false, onClose = onCloseSplitLyrics)
                                    }
                                    page.document?.flow != null -> SettingsFlowPage(page.document.flow, page, Modifier.fillMaxSize(), splitPane = true, showBack = page.isDeeperSettingsSubpage(), action = action)
                                    page.document != null -> NativeSettingsDocumentView(page.document, Modifier.fillMaxSize(), action)
                                    page.key.startsWith("settings:rear:") -> NativeRearControlPage(page, Modifier.fillMaxSize(), density.fontScale, splitPane = true, showBack = page.isDeeperSettingsSubpage(), action = action)
                                    page.key != "settings:index" -> NativeSettingsCatalogPage(page, Modifier.fillMaxSize(), splitPane = true, action = action)
                                    else -> Text("从左侧选择设置分类", Modifier.align(androidx.compose.ui.Alignment.Center), color = PageMuted)
                                }
                            }
                        }
                    }
                }
                page.isSettingsCatalogPage() -> NativeSettingsCatalogPage(page, Modifier.fillMaxSize(), action = action)
                padWindow.splitPlayer && (page.key.startsWith("library:") || page.id == "collection" && !page.key.startsWith("collection:artist:") && libraryPage != null) -> {
                    val detail = page.takeIf { it.id == "collection" }
                    val directory = if (detail == null) page else requireNotNull(libraryPage)
                    Row(Modifier.fillMaxSize().padding(start = 104.dp)) {
                        NativeDirectoryPage(directory.copy(bottomClearance = 100f),
                            Modifier.width(libraryPaneWidth).fillMaxHeight(), if (detail == null) action else libraryAction)
                        PadLibraryDetail(detail, Modifier.weight(1f).fillMaxHeight(), action)
                    }
                }
                // Fullscreen stage / theme editors remain standalone exceptions on tablet.
                legacySettingsSplit && page.id == "settings" && page.isFullscreenSettingsEditor() -> {
                    when {
                        page.document?.flow != null -> SettingsFlowPage(page.document.flow, page, Modifier.fillMaxSize(), action = action)
                        page.document != null -> NativeSettingsDocumentView(page.document, Modifier.fillMaxSize(), action)
                        else -> NativeRearControlPage(page, Modifier.fillMaxSize(), density.fontScale, action = action)
                    }
                }
                legacySettingsSplit && page.id == "settings" && splitLyricsMode != null && settingsRootPage != null -> {
                    val activity = LocalContext.current as? android.app.Activity
                    PadSettingsPage(
                        settingsRootPage,
                        Modifier.fillMaxSize(),
                        settingsSelect,
                        activeAction = settingsActiveAction,
                        detailContent = {
                            if (activity != null) {
                                LyricsSettingsSheet(
                                    activity = activity,
                                    mode = splitLyricsMode,
                                    splitPane = true,
                                    showBack = false,
                                    onClose = onCloseSplitLyrics,
                                )
                            }
                        },
                    )
                }
                legacySettingsSplit && page.id == "settings" && settingsRootPage != null && (page.document != null || page.key.startsWith("settings:rear:")) -> {
                    val isDeeper = page.isDeeperSettingsSubpage()
                    PadSettingsPage(
                        settingsRootPage,
                        Modifier.fillMaxSize(),
                        settingsSelect,
                        activeAction = settingsActiveAction,
                        detailContent = {
                            when {
                                page.document?.flow != null ->
                                    SettingsFlowPage(page.document.flow, page, Modifier.fillMaxSize(), splitPane = true, showBack = isDeeper, action = action)
                                page.document != null ->
                                    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(colors))) {
                                        NativeSettingsDocumentView(page.document, Modifier.fillMaxSize(), action)
                                    }
                                else ->
                                    NativeRearControlPage(page, Modifier.fillMaxSize(), density.fontScale, splitPane = true, showBack = isDeeper, action = action)
                            }
                        },
                    )
                }
                legacySettingsSplit && page.id == "settings" ->
                    PadSettingsPage(
                        settingsRootPage ?: page,
                        Modifier.fillMaxSize(),
                        settingsSelect,
                        activeAction = settingsActiveAction,
                    )
                page.document?.flow!=null -> SettingsFlowPage(page.document.flow,page,Modifier.fillMaxSize(),action=action)
                page.document!=null -> NativeSettingsDocumentView(page.document,Modifier.fillMaxSize(),action)
                page.id=="settings"&&page.key.startsWith("settings:rear:")->NativeRearControlPage(page,Modifier.fillMaxSize(),density.fontScale,action=action)
                page.id == "settings" -> NativeSettingsPage(page, Modifier.fillMaxSize(), action)
                page.id == "search" -> NativeSearchPage(page, Modifier.fillMaxSize(), action)
                page.id == "home" && !page.key.startsWith("library:") -> NativeHomePage(page, Modifier.fillMaxSize(), action)
                // 集合详情按页面语义路由，不按 intro/playlistIntro 分流标记（阶段 E）：
                // 歌手保留独立结构（NativeDirectoryPage artist 分支），本地音乐使用独立二级页，其余集合走统一 MediaDetailScaffold。
                page.id == "collection" && page.key == "collection:local-music" -> NativeLocalMusicPage(page, Modifier.fillMaxSize().then(if(LocalPadWindow.current.expanded)Modifier.padding(start=104.dp)else Modifier), action = action)
                page.id == "collection"&&page.key.startsWith("collection:artist:") -> NativeDirectoryPage(page, Modifier.fillMaxSize(), action)
                page.id == "collection" -> MediaDetailScaffold(page,Modifier.fillMaxSize().then(if(LocalPadWindow.current.expanded)Modifier.padding(start=104.dp)else Modifier),action=action)
                else -> NativeDirectoryPage(page, Modifier.fillMaxSize(), action)
            }
        }
        }
    }
}
internal fun NativePage.isFullscreenSettingsEditor(): Boolean {
    if (key.startsWith("settings:document:rear-appearance-editor") ||
        key.startsWith("settings:document:rear-appearance-theme")) {
        return true
    }
    if (key.startsWith("settings:document:options:") || key.startsWith("settings:document:help:")) {
        val parts = key.removePrefix("settings:document:").split(':')
        val visPlayground = parts.getOrNull(2) == "true"
        val stageTheme = parts.getOrNull(3) == "true"
        val themePark = parts.getOrNull(4) == "true"
        return visPlayground || stageTheme || themePark
    }
    return false
}

internal fun NativePage.isDeeperSettingsSubpage(): Boolean {
    if (key.startsWith("settings:rear:") && key != "settings:rear:control") return true
    if (key.startsWith("settings:document:rear-")) return true
    if (key.startsWith("settings:document:accounts:")) return true
    if (key.startsWith("settings:document:localMusicScan")) return true
    if (document?.flow?.modal != null) return true
    if (key.startsWith("settings:document:options:") || key.startsWith("settings:document:help:")) {
        val parts = key.removePrefix("settings:document:").split(':')
        return parts.drop(2).any { it == "true" }
    }
    return false
}

internal fun NativePage.keepsEditing(action:String)=action.startsWith("scroll:")||action.startsWith("preview:")||action.startsWith("preview-tap:")||action.startsWith("submit:")||action.startsWith("focus:")||sections.any{it.action==action||it.request==action}
    ||document?.controls?.any{it.id==action&&it.kind!="click"}==true
