package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import org.json.JSONArray
import org.json.JSONObject

// Full-screen multiselect for secondary library destinations. React owns selections and mutations.
data class NativeSelectionRow(val item: NativePageItem, val detail: String, val suspected: Boolean)

data class NativeSelectionWindow(val total: Int, val offset: Int, val rows: List<NativeSelectionRow>) {
    companion object {
        fun parse(json: JSONObject): NativeSelectionWindow {
            val array = json.optJSONArray("rows")
            return NativeSelectionWindow(json.optInt("total").coerceIn(0, 1_000_000), json.optInt("offset").coerceAtLeast(0),
                List(minOf(array?.length() ?: 0, 100)) { index ->
                    val row = array!!.getJSONObject(index)
                    NativeSelectionRow(parseNativePageItem(row), row.optString("detail").take(1600), row.optBoolean("suspected"))
                })
        }
    }
}

data class NativeSelectionConfirmation(
    val title: String,
    val message: String,
    val label: String,
    val action: String,
    val danger: Boolean,
    val cancelLabel: String = "取消",
    val secondaryLabel: String = "",
    val secondaryAction: String = "",
    val secondaryDanger: Boolean = false,
)

data class NativeSelectionPage(
    val key: String, val query: String, val searchPlaceholder: String, val summary: String, val notice: String,
    val tools: List<TyPanelAction>, val toolsStatus: String, val footerText: String, val footer: List<TyPanelAction>,
    val footerSecondary: TyPanelAction?, val interceptBack: Boolean, val window: NativeSelectionWindow,
    val rowIds: List<String>, val emptyText: String, val checks: String, val confirm: NativeSelectionConfirmation?,
    val comparisonTitle: String, val comparison: NativeSelectionWindow?,
) {
    companion object {
        fun parse(json: JSONObject): NativeSelectionPage {
            val comparison = json.optJSONObject("comparison")
            val ids = json.optJSONArray("rowIds")
            return NativeSelectionPage(
                json.optString("key"), json.optString("query"), json.optString("searchPlaceholder"),
                json.optString("summary"), json.optString("notice"),
                with(TyPanel) { json.optJSONArray("tools").actions() }, json.optString("toolsStatus"), json.optString("footerText"),
                with(TyPanel) { json.optJSONArray("footer").actions() },
                json.optJSONObject("footerSecondary")?.let { with(TyPanel) { JSONArray().put(it).actions().firstOrNull() } },
                json.optBoolean("interceptBack"),
                NativeSelectionWindow.parse(json),
                List(minOf(ids?.length() ?: 0, 20_000)) { ids!!.getString(it) },
                json.optString("emptyText"), json.optString("checks"),
                json.optJSONObject("confirm")?.let {
                    NativeSelectionConfirmation(
                        it.optString("title"), it.optString("message"), it.optString("label"),
                        it.optString("action"), it.optBoolean("danger"),
                        it.optString("cancelLabel").ifEmpty { "取消" },
                        it.optString("secondaryLabel"),
                        it.optString("secondaryAction"),
                        it.optBoolean("secondaryDanger"),
                    )
                },
                comparison?.optString("title").orEmpty(), comparison?.let(NativeSelectionWindow::parse),
            )
        }
    }
}

@Composable
internal fun SelectionTextButton(label: String, color: Color, enabled: Boolean, onClick: () -> Unit) {
    Box(
        Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(10.dp))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium,
            color = if (enabled) color else LocalInterfacePalette.current.disabled)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun NativeSelectionPageView(theme: TyPanelTheme, panel: TyPanel, page: NativeSelectionPage, action: PageAction, onClose: () -> Unit) {
    val palette = LocalInterfacePalette.current
    val focus = LocalFocusManager.current
    val compare = page.comparison
    val confirmation = page.confirm
    val density = LocalDensity.current
    val hostInsets = LocalSettingsSafeInsets.current
    val imeInsets = WindowInsets.ime
    val imeVisible by remember(density, imeInsets) { derivedStateOf { imeInsets.getBottom(density) > 0 } }
    // The Compose host can consume the status and gesture insets before this overlay is measured.
    val safe = PaddingValues(
        top = maxOf(hostInsets?.top?.dp ?: 0.dp, with(density) { WindowInsets.safeDrawing.getTop(density).toDp() }),
        bottom = if (imeVisible) 0.dp else maxOf(hostInsets?.bottom?.dp ?: 0.dp,
            with(density) { WindowInsets.safeDrawing.getBottom(density).toDp() }),
    )
    fun send(id: String, text: String = "") = action(TyPanelEvent.select(id), text, 0.0)
    fun back() {
        when {
            panel.busy -> Unit
            confirmation != null -> send("cancel-confirm")
            compare != null -> send("close-compare")
            page.interceptBack -> send("request-close")
            else -> onClose()
        }
    }
    CommittedBackHandler { back() }
    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(palette.settingsBackgrounds))
        .pointerInput(Unit) { detectTapGestures(onTap = {}) }
        .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
        .imePadding().padding(safe).consumeWindowInsets(safe), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 1040.dp).fillMaxSize()) {
            NativeSecondaryPageHeader(theme, panel.title, panel.subtitle, ::back, modifier = Modifier.padding(top = 8.dp)) {
                if (page.checks == "leading") page.tools.lastOrNull()?.let { item ->
                    SelectionTextButton(item.label, theme.accent, !panel.busy && !item.disabled) {
                        focus.clearFocus(); send(item.id)
                    }
                }
            }
            Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                if (page.summary.isNotBlank()) Text(page.summary, color = theme.muted, fontSize = 13.sp)
                if (page.notice.isNotBlank()) PageNotice(page.notice)
                if (page.searchPlaceholder.isNotBlank()) NativePageInput(
                    NativePageSection("management-search", "", "input", emptyList(), "", page.query, page.searchPlaceholder,
                        "query", "", "", "", false, 0, 0, ""),
                    { name, text, _ -> send(name, text) }, search = true, passive = panel.busy,
                )
                val tools = if (page.checks == "leading") page.tools.dropLast(1) else page.tools
                if (tools.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp),
                    itemVerticalAlignment = Alignment.CenterVertically) {
                    tools.forEach { item ->
                        SelectionTextButton(item.label, theme.accent, !panel.busy && !item.disabled) {
                            focus.clearFocus(); send(item.id)
                        }
                    }
                    if (page.toolsStatus.isNotBlank()) Text(page.toolsStatus, color = theme.muted, fontSize = 13.sp,
                        modifier = Modifier.padding(vertical = 10.dp))
                }
            }
            Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 18.dp)) {
                key(page.key) {
                    SelectionList(page.window, page.rowIds, page.checks, page.emptyText, theme, panel.busy || compare != null,
                        { send("range", it.toString()) }, { focus.clearFocus(); send(it) })
                }
            }
            Box(Modifier.fillMaxWidth().height(1.dp).background(palette.controlDivider))
            Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (panel.error.isNotBlank()) PageNotice(panel.error, failed = true, icon = "circle-alert")
                if (page.footerText.isNotBlank()) Text(page.footerText, color = theme.muted, fontSize = 13.sp)
                when {
                    page.footer.size == 1 -> {
                        val item = page.footer.first()
                        TyPrimaryButton(theme, item.label, !panel.busy && !item.disabled, height = 50.dp) { send(item.id) }
                        page.footerSecondary?.let { secondary ->
                            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                SelectionTextButton(
                                    secondary.label,
                                    if (secondary.tone == "danger") theme.danger else theme.accent,
                                    !panel.busy && !secondary.disabled,
                                ) { focus.clearFocus(); send(secondary.id) }
                            }
                        }
                    }
                    page.footer.isNotEmpty() -> Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        page.footer.forEach { item ->
                            SelectionTextButton(item.label,
                                if (item.tone == "danger") theme.danger else theme.accent,
                                !panel.busy && !item.disabled) { focus.clearFocus(); send(item.id) }
                        }
                    }
                }
            }
        }
        if (compare != null) Column(Modifier.widthIn(max = 1040.dp).fillMaxSize()
            .background(Brush.verticalGradient(palette.settingsBackgrounds))) {
            NativeSecondaryPageHeader(theme, "版本对比", page.comparisonTitle, ::back, modifier = Modifier.padding(top = 8.dp))
            Box(Modifier.weight(1f).padding(horizontal = 18.dp)) {
                SelectionList(compare, emptyList(), "", "没有可比较的版本", theme, false,
                    { send("compare-range", it.toString()) }, {})
            }
        }
        if (confirmation != null) Box(Modifier.fillMaxSize().zIndex(1f)) {
            TyPanelScrim(visible = true, light = palette.light, onClose = ::back)
            TyDialogFrame(theme, confirmation.title, "", ::back) {
                Text(confirmation.message, color = theme.muted, fontSize = 14.sp, lineHeight = 21.sp)
                Spacer(Modifier.height(16.dp))
                TyPrimaryButton(theme, confirmation.label, !panel.busy, danger = confirmation.danger, height = 48.dp) {
                    send(confirmation.action)
                }
                if (confirmation.secondaryLabel.isNotBlank() && confirmation.secondaryAction.isNotBlank()) {
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        SelectionTextButton(confirmation.cancelLabel, theme.accent, !panel.busy, ::back)
                    }
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        SelectionTextButton(
                            confirmation.secondaryLabel,
                            if (confirmation.secondaryDanger) theme.danger else theme.accent,
                            !panel.busy,
                        ) { send(confirmation.secondaryAction) }
                    }
                } else {
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        SelectionTextButton(confirmation.cancelLabel, theme.muted, !panel.busy, ::back)
                    }
                }
            }
        }
    }
}

@Composable
private fun SelectionList(
    window: NativeSelectionWindow, rowIds: List<String>, checks: String, emptyText: String, theme: TyPanelTheme,
    busy: Boolean, request: (Int) -> Unit, onAction: (String) -> Unit,
) {
    val list = rememberLazyListState()
    PreserveNativeTrackAnchor(list, checks, rowIds)
    val latestRequest by rememberUpdatedState(request)
    val currentWindow by rememberUpdatedState(window)
    val loaded = remember(window) { window.rows.withIndex().associate { (index, row) -> window.offset + index to row } }
    // Ask for the visible window only. IDs are stable across deletions and keep the current song anchored.
    LaunchedEffect(list, window.total) {
        snapshotFlow {
            val current = currentWindow
            val first = list.firstVisibleItemIndex.coerceAtMost((current.total - 1).coerceAtLeast(0))
            val preferred = (first / 60 * 60 - 20).coerceAtLeast(0)
            first.takeIf { current.total > 0 && preferred != current.offset }
        }.collect { index -> if (index != null) latestRequest(index) }
    }
    if (window.total == 0) {
        Text(emptyText, color = theme.muted, fontSize = 14.sp, modifier = Modifier.padding(top = 18.dp))
    }
    LazyColumn(Modifier.fillMaxSize(), state = list, contentPadding = PaddingValues(vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)) {
        items(window.total, key = { rowIds.getOrNull(it) ?: it }) { index ->
            val row = loaded[index]
            val height = if (checks == "leading") 60.dp else if (checks == "trailing") 92.dp else 110.dp
            if (row == null) Spacer(Modifier.height(height))
            else {
                val selected = row.item.selected
                val check: @Composable () -> Unit = {
                    Checkbox(selected, onCheckedChange = null, enabled = !busy,
                        colors = CheckboxDefaults.colors(checkedColor = theme.accent, uncheckedColor = theme.muted,
                            checkmarkColor = theme.surface), modifier = Modifier.size(28.dp))
                }
                NativePageRow(row.item.copy(selected = false, disabled = row.item.disabled || busy, secondary = ""),
                    height = height, art = 44.dp, alwaysArt = true,
                    checked = selected.takeIf { checks.isNotEmpty() },
                    leadingContent = check.takeIf { checks == "leading" },
                    trailingContent = check.takeIf { checks == "trailing" },
                    supportingContent = {
                        if (row.detail.isNotBlank()) Text(row.detail,
                            color = if (row.suspected) LocalInterfacePalette.current.ordinary.warning.ink else theme.muted,
                            fontSize = 12.sp, lineHeight = 17.sp)
                        if (row.item.secondary.isNotBlank()) SelectionTextButton(row.item.secondaryLabel, theme.accent, !busy) {
                            onAction(row.item.secondary)
                        }
                    }, action = onAction)
            }
        }
    }
}
