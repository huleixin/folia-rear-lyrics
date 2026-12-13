package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.android.awaitFrame

internal fun NativePage.isSettingsCatalogPage(): Boolean =
    id == "settings" && (key.startsWith("settings:catalog:") || sections.any { it.id == "catalog-search-entry" })

@Composable
internal fun NativeSettingsCatalogPage(page: NativePage, modifier: Modifier, splitPane: Boolean = false, activeAction: String = "", showBack: Boolean = true, action: PageAction) {
    val palette = LocalInterfacePalette.current
    val root = page.key == "settings:index"
    val back = if (root) "close" else "back"
    SettingsBackHandler(enabled = showBack && !LocalWebOverlayActive.current) { action(back, "", 0.0) }
    val bottom = with(LocalDensity.current) { LocalNativePageBottomPx.current.toDp() }
    val rail = if (!splitPane && LocalPadWindow.current.expanded) 104.dp else 0.dp
    val collapsing = root && !splitPane && !LocalPadWindow.current.tablet
    val list = rememberLazyListState()
    // The first searchable row moves only with the list. Measure the space above
    // it as the scroll anchor, reserving room for the actual scaled title.
    val line = with(LocalDensity.current) { (UnifiedHeaderTokens.TitleExpandedSp * 1.2f).sp.toDp() }
    val compact = maxOf(56.dp, line * (UnifiedHeaderTokens.TitleCollapsedSp / UnifiedHeaderTokens.TitleExpandedSp) + 8.dp)
    val expanded = maxOf(72.dp, UnifiedHeaderTokens.ExpandedTopPadding + line + 12.dp)
    Box(modifier.padding(start = rail).imePadding(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(top = page.safeTop.dp)) {
            if (collapsing) Spacer(Modifier.height(compact)) else Row(
                Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 18.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (!root && showBack) CatalogHeaderButton("chevron-left", page.leading.ifBlank { "返回" }) { action("back", "", 0.0) }
                Text(page.title, Modifier.weight(1f).padding(start = if (root) 2.dp else 8.dp), color = palette.settingsInk,
                    fontSize = 23.sp, fontWeight = FontWeight.Bold)
                if (root && !splitPane) CatalogHeaderButton("x", page.trailingLabel.ifBlank { "关闭" }) { action("close", "", 0.0) }
            }
            page.sections.firstOrNull { it.id == "catalog-input" }?.let { input ->
                key(page.key) { CatalogSearchInput(input, Modifier.padding(horizontal = 18.dp, vertical = 6.dp), action) {
                    page.sections.firstOrNull { it.id == "catalog-results" }?.items?.firstOrNull()?.let {
                        action(it.action, "", 0.0)
                    }
                } }
            }
            LazyColumn(
                state = list,
                modifier = Modifier.fillMaxWidth().weight(1f),
                contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 4.dp, bottom = maxOf(bottom, (page.safeBottom + 16).dp)),
                verticalArrangement = Arrangement.spacedBy(if (collapsing) 0.dp else 10.dp),
            ) {
                if (collapsing) {
                    item("catalog-title-gap") {
                        Spacer(Modifier.height(expanded - compact))
                    }
                }
                page.sections.filterNot { it.id == "catalog-input" }.forEach { section ->
                    item(section.id) {
                        if (collapsing && section.id != "catalog-search-entry") Spacer(Modifier.height(10.dp))
                        when {
                            section.layout == "input" -> Row(
                                Modifier.fillMaxWidth().heightIn(min = NativePageDesign.SearchField.dp)
                                    .pageSearchField(palette)
                                    .chromeClickable(corner = NativePageDesign.SearchFieldRadius.dp, role = Role.Button) { action(section.action, "", 0.0) }
                                    .padding(horizontal = NativePageDesign.SearchFieldInset.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(NativePageDesign.SearchFieldIconGap.dp),
                            ) {
                                PageIcon("search", palette.icon, Modifier.size(NativePageDesign.SearchFieldIcon.dp))
                                Text(section.placeholder, color = PageMuted, fontSize = 14.sp)
                            }
                            section.id == "catalog-shortcuts" || section.layout == "quickLinks" -> CatalogShortcutGridSection(section, action)
                            section.layout == "rows" -> Column {
                                if (section.title.isNotBlank()) {
                                    Text(section.title, Modifier.padding(start = 4.dp, bottom = 5.dp), color = palette.settingsGroup,
                                        fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                }
                                val groupSurface = if (section.id == "catalog-entitlements")
                                    palette.ordinary.function(PageFunctionColor.UTILITY).surface else palette.card
                                SettingsCard(background = groupSurface) {
                                    section.items.forEachIndexed { index, item ->
                                        if (index > 0) Spacer(Modifier.fillMaxWidth().padding(start = NativePageDesign.SettingsRowTextInset.dp, end = 14.dp)
                                            .height(0.8.dp).background(palette.controlDivider))
                                        val selected = activeAction.isNotBlank() && item.action == activeAction
                                        NativeSettingsRow(item, selectedAccent = selected, action = action)
                                    }
                                }
                            }
                            else -> Text(section.text, Modifier.padding(8.dp), color = palette.settingsMuted, fontSize = 14.sp)
                        }
                    }
                }
            }
        }
        if (collapsing) {
            UnifiedCollapsingHeader(
                title = page.title,
                safeTopDp = page.safeTop,
                expandedHeightDp = expanded.value,
                collapsedHeightDp = compact.value,
                progress = rememberPlatformHeaderProgress(list, "catalog-title-gap"),
                horizontalPadding = UnifiedHeaderTokens.HorizontalPadding,
                headerBackgroundColor = palette.backgrounds.first(),
                platformSection = null,
                action = action,
                trailingActions = {},
            )
        }
    }
}

@Composable
private fun CatalogShortcutGridSection(section: NativePageSection, action: PageAction) {
    val palette = LocalInterfacePalette.current
    Column(Modifier.fillMaxWidth()) {
        if (section.title.isNotBlank()) {
            Text(
                section.title,
                Modifier.padding(start = 4.dp, bottom = 6.dp),
                color = palette.settingsGroup,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Column(
            Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            section.items.chunked(2).forEach { rowItems ->
                Row(
                    Modifier.fillMaxWidth().height(IntrinsicSize.Max),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    rowItems.forEach { item ->
                        CatalogShortcutCard(
                            item = item,
                            modifier = Modifier.weight(1f).fillMaxHeight(),
                            action = action,
                        )
                    }
                    if (rowItems.size == 1) {
                        Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun CatalogShortcutCard(item: NativePageItem, modifier: Modifier = Modifier, action: PageAction) {
    val palette = LocalInterfacePalette.current
    val paint = settingsFunction(item.id)?.let { palette.ordinary.function(it) }
    val compactCard = LocalConfiguration.current.screenWidthDp < 350
    Column(
        modifier
            .heightIn(min = 78.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(paint?.surface ?: palette.card)
            .chromeClickable(
                enabled = item.action.isNotBlank() && !item.disabled,
                corner = 12.dp,
                role = Role.Button,
            ) { action(item.action, "", 0.0) }
            .padding(horizontal = 14.dp, vertical = 11.dp),
        verticalArrangement = Arrangement.SpaceBetween,
        horizontalAlignment = Alignment.Start,
    ) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = NativePageDesign.SettingsIcon.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            val icon = SettingIcons[item.id] ?: "settings2"
            val color = paint?.ink ?: palette.settingsIcon
            SettingsEntryIcon(icon, color)
            if (item.id == "sleep") {
                SleepShortcutStatus(Modifier.weight(1f))
            }
        }
        Spacer(Modifier.height(6.dp))
        Text(
            text = item.title,
            color = palette.settingsInk,
            fontSize = if (compactCard) 13.sp else 14.sp,
            lineHeight = if (compactCard) 17.sp else 18.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun SleepShortcutStatus(modifier: Modifier) {
    val snapshot = LocalMiniSleepUi.current?.snapshot ?: return
    val now = sleepDisplayNow(snapshot, LocalChromeRendering.current)
    val status = snapshot.statusAt(now) ?: return
    Text(
        status,
        modifier = modifier,
        color = LocalInterfacePalette.current.ordinary.function(PageFunctionColor.UTILITY).ink,
        fontSize = 12.sp,
        lineHeight = 15.sp,
        textAlign = androidx.compose.ui.text.style.TextAlign.End,
        maxLines = 2,
    )
}

@Composable
private fun CatalogHeaderButton(icon: String, label: String, onClick: () -> Unit) {
    Box(Modifier.size(44.dp).semantics { contentDescription = label }
        .chromeClickable(role = Role.Button, onClick = onClick), contentAlignment = Alignment.Center) {
        PageIcon(icon, LocalInterfacePalette.current.settingsIcon, Modifier.size(22.dp))
    }
}

@Composable
private fun CatalogSearchInput(section: NativePageSection, modifier: Modifier, action: PageAction, onSubmit: () -> Unit) {
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    // Returning from an editor restores the query without forcing the keyboard to reopen.
    LaunchedEffect(focus) {
        if (section.value.isEmpty()) {
            awaitFrame()
            focus.requestFocus()
            keyboard?.show()
        }
    }
    NativePageInput(
        section = section,
        action = { id, value, _ -> action(id, value, 0.0) },
        search = true,
        focusRequester = focus,
        modifier = modifier,
        maxLength = 100,
        onSubmit = { keyboard?.hide(); onSubmit() },
    )
}
