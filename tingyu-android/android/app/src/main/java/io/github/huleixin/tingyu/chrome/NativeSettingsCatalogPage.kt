package io.github.huleixin.tingyu.chrome

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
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
    BackHandler(enabled = showBack && !LocalWebOverlayActive.current) { action(back, "", 0.0) }
    val bottom = with(LocalDensity.current) { LocalNativePageBottomPx.current.toDp() }
    val rail = if (!splitPane && LocalPadWindow.current.expanded) 104.dp else 0.dp
    Box(modifier.padding(start = rail).imePadding(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(top = page.safeTop.dp)) {
            Row(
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
                modifier = Modifier.fillMaxWidth().weight(1f),
                contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 4.dp, bottom = maxOf(bottom, (page.safeBottom + 16).dp)),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                page.sections.filterNot { it.id == "catalog-input" }.forEach { section ->
                    item(section.id) {
                        when {
                            section.layout == "input" -> Row(
                                Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(16.dp))
                                    .background(palette.card).chromeClickable(role = Role.Button) { action(section.action, "", 0.0) }
                                    .padding(horizontal = 14.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                PageIcon("search", palette.settingsIcon, Modifier.size(19.dp))
                                Text(section.placeholder, color = palette.settingsMuted, fontSize = 14.sp)
                            }
                            section.id == "catalog-shortcuts" || section.layout == "quickLinks" -> CatalogShortcutGridSection(section, action)
                            section.layout == "rows" -> Column {
                                if (section.title.isNotBlank()) {
                                    Text(section.title, Modifier.padding(start = 4.dp, bottom = 5.dp), color = palette.settingsGroup,
                                        fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                }
                                SettingsCard {
                                    section.items.forEachIndexed { index, item ->
                                        if (index > 0) Spacer(Modifier.fillMaxWidth().padding(start = 58.dp, end = 14.dp)
                                            .height(0.8.dp).background(palette.settingsDivider))
                                        val selected = activeAction.isNotBlank() && item.action == activeAction
                                        NativeSettingsRow(item, modifier = Modifier.clip(RoundedCornerShape(12.dp))
                                            .background(if (selected) palette.settingsAccentSurface.copy(alpha = .14f) else androidx.compose.ui.graphics.Color.Transparent),
                                            selectedAccent = selected, action = action)
                                    }
                                }
                            }
                            else -> Text(section.text, Modifier.padding(8.dp), color = palette.settingsMuted, fontSize = 14.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CatalogShortcutGridSection(section: NativePageSection, action: PageAction) {
    val palette = LocalInterfacePalette.current
    val reduced = LocalLiquidReduced.current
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
                        AnimatedContent(
                            targetState = item,
                            contentKey = { it.id },
                            modifier = Modifier.weight(1f).fillMaxHeight(),
                            transitionSpec = {
                                val enter = if (reduced) fadeIn(snap()) else fadeIn(tween(180))
                                val exit = if (reduced) fadeOut(snap()) else fadeOut(tween(140))
                                (enter togetherWith exit).using(SizeTransform(clip = false))
                            },
                            label = "shortcut-card-slot",
                        ) { current ->
                            CatalogShortcutCard(
                                item = current,
                                modifier = Modifier.fillMaxSize(),
                                action = action,
                            )
                        }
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
    val compactCard = LocalConfiguration.current.screenWidthDp < 350
    if (item.id == "stage-editor") {
        Row(modifier.heightIn(min = 88.dp).clip(RoundedCornerShape(16.dp)).background(palette.card)
            .chromeClickable(enabled = item.action.isNotBlank() && !item.disabled, corner = 16.dp, role = Role.Button) { action(item.action, "", 0.0) }
            .padding(horizontal = 10.dp, vertical = 13.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            PageIcon("lyric-stage", palette.settingsIcon, Modifier.size(28.dp))
            Text(item.title, color = palette.settingsInk, fontSize = if (compactCard) 13.sp else 14.sp,
                fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false)
        }
        return
    }
    Column(
        modifier
            .heightIn(min = 88.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(palette.card)
            .chromeClickable(
                enabled = item.action.isNotBlank() && !item.disabled,
                corner = 16.dp,
                role = Role.Button,
            ) { action(item.action, "", 0.0) }
            .padding(horizontal = 14.dp, vertical = 13.dp),
        verticalArrangement = Arrangement.SpaceBetween,
        horizontalAlignment = Alignment.Start,
    ) {
        Box(
            Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(palette.settingsIconSurface),
            contentAlignment = Alignment.Center,
        ) {
            PageIcon(SettingIcons[item.id] ?: "settings2", palette.settingsIcon, Modifier.size(19.dp))
        }
        Spacer(Modifier.height(10.dp))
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
private fun CatalogHeaderButton(icon: String, label: String, onClick: () -> Unit) {
    Box(Modifier.size(44.dp).semantics { contentDescription = label }
        .chromeClickable(role = Role.Button, onClick = onClick), contentAlignment = Alignment.Center) {
        PageIcon(icon, LocalInterfacePalette.current.settingsIcon, Modifier.size(22.dp))
    }
}

@Composable
private fun CatalogSearchInput(section: NativePageSection, modifier: Modifier, action: PageAction, onSubmit: () -> Unit) {
    var value by remember { mutableStateOf(section.value) }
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
    OutlinedTextField(
        value = value,
        onValueChange = { value = it.take(100); action(section.action, value, 0.0) },
        modifier = modifier.fillMaxWidth().focusRequester(focus),
        leadingIcon = { PageIcon("search", LocalInterfacePalette.current.settingsIcon, Modifier.size(19.dp)) },
        placeholder = { Text(section.placeholder) },
        singleLine = true,
        shape = RoundedCornerShape(16.dp),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        keyboardActions = KeyboardActions(onSearch = { keyboard?.hide(); onSubmit() }),
    )
}
