package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.animateColorAsState
import androidx.compose.ui.graphics.Color
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsPage.kt
// 设置页：统一可折叠顶部栏(72dp->56dp)、16dp圆角分组卡片、64dp最小行高及语义化图标。

internal val SettingIcons = mapOf(
    "playback-queue" to "list-music",
    "audio" to "sliders-horizontal",
    "lyrics-stage" to "captions",
    "appearance-interaction" to "palette",
    "sources-library" to "library",
    "storage-sync" to "database",
    "system-about" to "info",
    "system-support" to "settings2",
    "about-updates" to "info",
    "player-display" to "captions",
    "stage-behavior" to "sliders-horizontal",
    "video-layer" to "film",
    "playback-basics" to "play-circle",
    "playback-startup" to "play-circle",
    "playback-fade" to "audio-waveform",
    "queue-behavior" to "list-music",
    "queue-add" to "list-ordered",
    "queue-auto-skip" to "chevron-right",
    "simultaneous-playback" to "layers",
    "mixing" to "blend",
    "sleep" to "timer",
    "scrobble" to "radio",
    "quality" to "audio-lines",
    "effects" to "sliders-horizontal",
    "loudness" to "audio-waveform",
    "output" to "monitor",
    "lyric-match" to "captions",
    "best-lyric" to "sparkles",
    "simplified-lyric" to "languages",
    "local-lyric-priority" to "file-music",
    "lyric-formats" to "list-ordered",
    "lyric-source-priority" to "layers",
    "lyric-offset" to "clock",
    "lyric-filter" to "list-filter",
    "stage-editor" to "lyric-stage",
    "stage-renderer" to "lyric-stage",
    "transparent-stage-bg" to "layers",
    "random-stage-style" to "wand-sparkles",
    "video-layer" to "film",
    "minimal-lyrics" to "captions",
    "minimal-lyrics-keep-on" to "sun",
    "rear-entry" to "smartphone",
    "rear-awake" to "sun",
    "desktop-lyrics" to "monitor",
    "bluetooth-lyrics" to "car",
    "coloros" to "activity",
    "interface-theme" to "palette",
    "interface-layout" to "layout-grid",
    "motion" to "gauge",
    "stage-quality" to "monitor-cog",
    "reduce-motion" to "gauge",
    "theme-management" to "sparkles",
    "stage-theme-presets" to "palette",
    "ai-theme-provider" to "wand-sparkles",
    "appearance-import-export" to "download",
    "theme-editor" to "palette",
    "accounts" to "user-round",
    "navidrome" to "server",
    "local-scan" to "folder-search",
    "local-watch" to "folder-open",
    "library-display" to "layout-list",
    "library-suite" to "library",
    "bravais" to "layout-grid",
    "discovery" to "compass",
    "search-preferences" to "search",
    "advanced-source" to "blocks",
    "cache" to "database",
    "sync" to "cloud",
    "data-backup" to "archive",
    "language" to "languages",
    "compatibility" to "smartphone",
    "phone-fit" to "smartphone",
    "keep-screen-on" to "sun",
    "immersive" to "eye-off",
    "diagnostics" to "message-square-plus",
    "version" to "refresh-cw",
    "about" to "shield-check",
    "privacy" to "shield-check",
    "shortcut-playback" to "play-circle",
    "platform-accounts" to "user-round",
    "discovery-settings" to "compass",
    "search-settings" to "search",
    "appearance" to "sparkles",
    "general" to "languages",
    "playback" to "play-circle",
    "interaction" to "keyboard",
    "integration" to "server",
    "storage" to "database",
    "graphics" to "gauge",
    "lab" to "flask-conical",
    "developer" to "terminal",
    "adaptation" to "smartphone",
    "state" to "activity",
    "guide" to "info",
    "coffee" to "coffee",
    "community" to "messages-square",
    "announcements" to "info",
)

internal val SettingsGroupIcons = mapOf(
    "accounts-service" to "user-round",
    "lyrics-output" to "captions",
    "rear" to "captions",
    "discovery" to "compass",
    "appearance" to "sparkles",
    "controls" to "play-circle",
    "connections" to "database",
    "system" to "settings2",
    "support" to "heart",
)

@Composable
internal fun NativeSettingsPage(page: NativePage, modifier: Modifier, action: PageAction) {
    if (LocalPadWindow.current.settingsDualPane) {
        PadSettingsPage(page, modifier, action)
        return
    }
    val bottomClearance = with(LocalDensity.current) { LocalNativePageBottomPx.current.toDp() }
    val tablet = LocalPadWindow.current.tablet
    val reduced = LocalLiquidReduced.current
    val context = androidx.compose.ui.platform.LocalContext.current
    val rearSupported = remember(context) { cachedRearHardwareSupport(context) }
    val visibleSections = remember(page.sections, tablet, rearSupported) {
        filterSettingsSectionsForDevice(page.sections, tablet = tablet, rearHardwareSupported = rearSupported)
    }

    BoxWithConstraints(modifier) {
        val inset = UnifiedHeaderTokens.HorizontalPadding
        val colors = page.surfaceColors()
        val list = rememberLazyListState()
        val collapseProgress by rememberCollapsingProgress(list, 16.dp, reduced)
        val glass = rememberTyTopGlassState(estimateHeaderBottomDp = page.safeTop + 72f)
        // 顶栏玻璃只在内容真的滚上去之后才画：静止时页面顶部没有可采样内容，
        // 画出来就是一块与页面底色相同的纯色，反而把标题区盖成白板。
        val scrolled by remember(list) { derivedStateOf { list.firstVisibleItemIndex > 0 || list.firstVisibleItemScrollOffset > 0 } }

        Box(Modifier.fillMaxSize()) {
            // lightweight = true：内容层不挂 hazeSource。
            // 1.5.321 曾改成真模糊（hazeSource + 始终绘制 hazeEffect），整页内容被迫每帧
            // 渲染进离屏图层再跑 14dp 高斯模糊，与底栏自己的 layerBackdrop 叠加后帧耗时暴涨，
            // 真机表现为「全局掉帧、底栏点好几遍才有反应」。设置页顶栏回退为与首页同款的
            // 轻量渐变（滚动后才出现），零离屏层、零模糊开销。
            TyTopGlassContentLayer(glass, colors, ambientImage = null, ambientViewportHeight = null, modifier = Modifier.fillMaxSize(), lightweight = true) {
                LazyColumn(
                    Modifier.fillMaxSize(),
                    state = list,
                    contentPadding = PaddingValues(
                        start = inset,
                        end = inset,
                        top = (page.safeTop + 72f + 8f).dp,
                        bottom = maxOf((24 + page.safeBottom).dp, bottomClearance)
                    )
                ) {
                    visibleSections.forEach { section ->
                        item(key = section.id) {
                            Column(Modifier.padding(bottom = 20.dp)) {
                                if (section.title.isNotBlank()) {
                                    Row(
                                        Modifier.padding(start = 2.dp, end = 2.dp, bottom = 8.dp).heightIn(min = 20.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        PageIcon(
                                            SettingsGroupIcons[section.id] ?: "settings2",
                                            LocalInterfacePalette.current.settingsAccentSurface.copy(alpha = 0.88f),
                                            Modifier.size(16.dp),
                                        )
                                        Text(
                                            section.title,
                                            color = LocalInterfacePalette.current.settingsGroup,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            lineHeight = 18.sp
                                        )
                                    }
                                }
                                if (section.id == "rear") NativeRearSettings(section, action)
                                else if (section.layout == "rows") SettingsCard {
                                    section.items.forEachIndexed { index, item ->
                                        if (index > 0) {
                                            Box(
                                                Modifier
                                                    .fillMaxWidth()
                                                    .padding(start = NativePageDesign.SettingsRowTextInset.dp, end = 14.dp)
                                                    .height(0.8.dp)
                                                    .background(LocalInterfacePalette.current.controlDivider)
                                            )
                                        }
                                        NativeSettingsRow(
                                            item = item,
                                            semanticIconContainer = true,
                                            action = action,
                                        )
                                    }
                                    if (section.id == "system") {
                                        val annMgr = remember(context) { io.github.huleixin.tingyu.update.UpdateManager.getAnnouncementManager(context) }
                                        val annState by annMgr.state.collectAsState()
                                        Box(
                                            Modifier
                                                .fillMaxWidth()
                                                .padding(start = NativePageDesign.SettingsRowTextInset.dp, end = 14.dp)
                                                .height(0.8.dp)
                                                .background(LocalInterfacePalette.current.controlDivider)
                                        )
                                        val unreadCount = annState.unreadIds.size
                                        NativeSettingsRow(
                                            item = NativePageItem(
                                                id = "announcements",
                                                title = "公告中心",
                                                subtitle = if (unreadCount > 0) "有 $unreadCount 条未读公告" else "查看历史官方公告、活动说明与双节点状态",
                                                image = "",
                                                action = "open_announcement_center",
                                                secondary = "",
                                                secondaryLabel = "",
                                                disabled = false,
                                                selected = false,
                                            ),
                                            semanticIconContainer = true,
                                            action = { _, _, _ -> annMgr.openCenter() },
                                        )
                                    }
                                } else {
                                    Text(section.text, color = PageMuted, fontSize = 12.sp)
                                }
                            }
                        }
                    }
                }
            }
            if (scrolled) TyTopGlassSurface(glass, colors, lightweight = true)
            TyTopGlassForeground {
                Box(Modifier.onSizeChanged { glass.reportHeader(0f, it.height) }) {
                    UnifiedCollapsingHeader(
                        title = page.title,
                        safeTopDp = page.safeTop,
                        expandedHeightDp = 72f,
                        collapsedHeightDp = 56f,
                        progress = collapseProgress,
                        horizontalPadding = inset,
                        headerBackgroundColor = if (scrolled) colors.first() else androidx.compose.ui.graphics.Color.Transparent,
                        action = action
                    )
                }
            }
        }
    }
}

internal fun settingsFunction(id: String): PageFunctionColor? = when (id) {
    "playback-queue", "rear-entry", "sources-library" -> PageFunctionColor.PLAYBACK
    "stage-editor", "stage-renderer", "lyrics-stage", "appearance-interaction" -> PageFunctionColor.LYRICS
    "accounts", "platform-accounts", "audio", "effects", "storage-sync" -> PageFunctionColor.AUDIO
    "sleep", "entitlements" -> PageFunctionColor.UTILITY
    "system-about", "system-support", "about-updates", "guide", "community", "announcements" -> PageFunctionColor.TRENDING
    "coffee", "support" -> PageFunctionColor.UTILITY
    else -> null
}

@Composable
internal fun SettingsCard(background: Color = LocalInterfacePalette.current.card, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(InterfaceDesign.CardRadius.dp)
    Column(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(background),
        content = content
    )
}

@Composable
internal fun NativeSettingsRow(
    item: NativePageItem,
    modifier: Modifier = Modifier,
    inset: Dp = 14.dp,
    selectedAccent: Boolean = false,
    semanticIconContainer: Boolean = false,
    action: PageAction,
) {
    val palette = LocalInterfacePalette.current
    val dualPane = LocalPadWindow.current.settingsDualPane
    val selected = selectedAccent || item.selected
    val rowShape = RoundedCornerShape(10.dp)
    val unselectedIcon = settingsFunction(item.id)?.let { palette.ordinary.function(it).ink } ?: palette.settingsIcon
    val iconColor = if (dualPane) {
        animateColorAsState(
            targetValue = if (selected) palette.choiceInk else unselectedIcon,
            animationSpec = tween(durationMillis = 200),
            label = "settings-row-icon",
        ).value
    } else if (selected) palette.choiceInk else unselectedIcon
    val titleColor = if (dualPane) {
        animateColorAsState(
            targetValue = if (selected) palette.choiceInk else palette.settingsInk,
            animationSpec = tween(durationMillis = 200),
            label = "settings-row-title",
        ).value
    } else if (selected) palette.choiceInk else palette.settingsInk
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 54.dp)
            .clip(rowShape)
            .background(if (selected) palette.choiceSurface else androidx.compose.ui.graphics.Color.Transparent)
            .chromeClickable(enabled=item.action.isNotBlank()&&!item.disabled,corner=10.dp) { action(item.action, "", 0.0) }
            .padding(horizontal = inset, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(
            Modifier
                .width(3.dp)
                .height(28.dp)
                .clip(RoundedCornerShape(2.dp))
                .background(if (selected) palette.settingsAccentSurface else androidx.compose.ui.graphics.Color.Transparent),
        )
        Box(
            Modifier.size(if (semanticIconContainer) 30.dp else NativePageDesign.SettingsIcon.dp),
            contentAlignment = Alignment.Center
        ) {
            val iconPaint = settingsFunction(item.id)?.let { palette.ordinary.function(it) }
            SettingsEntryIcon(
                icon = SettingIcons[item.id] ?: "settings2",
                color = iconColor,
                containerColor = if (semanticIconContainer) iconPaint?.surface else null,
            )
        }
        Column(Modifier.weight(1f)) {
            Text(
                item.title,
                color = titleColor,
                fontSize = 15.sp,
                lineHeight = 20.sp,
                fontWeight = FontWeight.SemiBold
            )
            if (item.subtitle.isNotBlank()) {
                Text(
                    item.subtitle,
                color = if (item.disabled) palette.ordinary.weak else palette.settingsMuted,
                    fontSize = 12.sp,
                    lineHeight = 16.sp,
                    modifier = Modifier.padding(top = 2.dp)
                )
            }
        }
        if (item.secondary.isNotBlank()) {
            Text(
                item.secondaryLabel,
                color = LocalInterfacePalette.current.settingsAccentSurface,
                fontSize = 12.sp,
                modifier = Modifier.chromeClickable(corner = 8.dp) { action(item.secondary, "", 0.0) }.padding(vertical = 8.dp)
            )
        } else if (item.action.isNotBlank()) {
            PageIcon("chevron-right", palette.settingsChevron, Modifier.size(NativePageDesign.SettingsChevron.dp))
        }
    }
}

@Composable
internal fun SettingsEntryIcon(
    icon: String,
    color: androidx.compose.ui.graphics.Color,
    containerColor: androidx.compose.ui.graphics.Color? = null,
) {
    val content: @Composable () -> Unit = {
        val size = Modifier.size(if (containerColor == null) NativePageDesign.SettingsIcon.dp else 18.dp)
        if (icon == "lyric-stage") {
            io.github.huleixin.tingyu.minimal.ui.LyricStageIcon(color, size, settingsEntry = true)
        } else {
            PageIcon(icon, color, size)
        }
    }
    if (containerColor == null) {
        content()
    } else {
        Box(
            Modifier
                .size(30.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(containerColor),
            contentAlignment = Alignment.Center,
        ) { content() }
    }
}

internal fun cachedRearHardwareSupport(context: android.content.Context): Boolean =
    io.github.huleixin.tingyu.RearLyricsCoordinator.hasRearDisplayHardware(context.applicationContext)

@Composable
private fun NativeRearSettings(section: NativePageSection, action: PageAction) {
    val item = section.items.firstOrNull() ?: return
    SettingsCard {
        NativeSettingsRow(item, action = action)
    }
}
