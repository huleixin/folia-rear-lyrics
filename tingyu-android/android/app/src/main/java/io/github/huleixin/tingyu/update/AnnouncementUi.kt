package io.github.huleixin.tingyu.update

import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.chrome.LocalInterfacePalette
import io.github.huleixin.tingyu.chrome.LocalLiquidReduced
import io.github.huleixin.tingyu.chrome.SettingsFullScreenFrame
import io.github.huleixin.tingyu.chrome.settingsFlowTheme
import io.github.huleixin.tingyu.chrome.settingsPageTransform
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementUi.kt
// 独立运营公告弹窗与软件内「公告中心」原生 Compose 界面：支持双节点指示、富文本阅读与捐赠/链接/页面跳转按钮。

@Composable
fun AnnouncementOverlayHost(
    manager: AnnouncementManager,
    safeTopDp: Float,
    safeBottomDp: Float,
    onActionRoute: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val state by manager.state.collectAsState()
    val context = LocalContext.current

    val popup = state.popupItem
    if (popup != null) {
        key(popup.id, popup.revision) {
            BackHandler(enabled = true) { manager.dismissPopup(popup) }
            AnnouncementPopupDialog(
                item = popup,
                nodeLabel = state.activeNodeLabel,
                safeTopDp = safeTopDp,
                safeBottomDp = safeBottomDp,
                onDismiss = { manager.dismissPopup(popup) },
                onButtonClick = { btn, primary ->
                    handleAnnouncementButton(context, manager, popup, btn, primary, onActionRoute, fromPopup = true)
                },
                modifier = modifier,
            )
        }
    }
}

private fun handleAnnouncementButton(
    context: android.content.Context,
    manager: AnnouncementManager,
    item: AnnouncementItem,
    btn: AnnouncementButton,
    isPrimary: Boolean,
    onActionRoute: (String) -> Unit,
    fromPopup: Boolean = false,
) {
    if (fromPopup) {
        val current = manager.state.value.popupItem
        if (current?.id != item.id || current.revision != item.revision) return
    }
    manager.recordButtonClick(item, isPrimary)
    when (btn.action) {
        "close" -> if (fromPopup) manager.dismissPopup(item) else manager.closeDetail()
        "open_donate" -> {
            manager.dismissPopup(item, advance = false)
            manager.closeCenter(resumePopups = false)
            onActionRoute("support_coffee")
        }
        "open_qr" -> {
            manager.dismissPopup(item, advance = false)
            manager.closeCenter(resumePopups = false)
            onActionRoute("support_coffee")
        }
        "open_url" -> openSafeHttpsUrl(context, btn.target)
        "open_center" -> {
            manager.dismissPopup(item, advance = false)
            manager.openCenter()
        }
        "open_route" -> {
            manager.dismissPopup(item, advance = false)
            manager.closeCenter(resumePopups = false)
            onActionRoute(btn.target)
        }
        else -> if (fromPopup) manager.dismissPopup(item) else manager.closeDetail()
    }
}

@Composable
internal fun AnnouncementPopupDialog(
    item: AnnouncementItem,
    nodeLabel: String,
    safeTopDp: Float,
    safeBottomDp: Float,
    onDismiss: () -> Unit,
    onButtonClick: (AnnouncementButton, Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = rememberUpdateDialogColors()

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.scrim)
            .clickable(onClick = onDismiss)
            .padding(
                start = 20.dp,
                end = 20.dp,
                top = (safeTopDp + 16f).dp,
                bottom = (safeBottomDp + 16f).dp,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 440.dp)
                .fillMaxWidth()
                .clip(RoundedCornerShape(22.dp))
                .background(colors.dialogBg)
                .border(1.dp, colors.border, RoundedCornerShape(22.dp))
                .clickable(enabled = false) {}
                .padding(20.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = kindBadgeLabel(item.kind),
                    color = colors.badgeNormalText,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(colors.badgeNormalBg)
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                )
                if (nodeLabel.isNotBlank()) {
                    Text(text = nodeLabel, color = colors.muted, fontSize = 11.sp)
                }
            }
            Spacer(Modifier.height(10.dp))
            Text(text = item.title, color = colors.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(12.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 380.dp)
                    .verticalScroll(rememberScrollState()),
            ) {
                AnnouncementRichTextView(
                    doc = item.richContent,
                    textColor = colors.ink,
                    mutedColor = colors.muted,
                    accentColor = colors.primaryBtnBg,
                    surfaceSubtle = colors.cardBg,
                    dividerColor = colors.border,
                )
            }
            Spacer(Modifier.height(16.dp))
            val btn1 = item.primaryButton ?: AnnouncementButton("我知道了", "close")
            val btn2 = item.secondaryButton
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (btn2 != null) {
                    OutlinedButton(
                        onClick = { onButtonClick(btn2, false) },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(12.dp),
                    ) {
                        Text(btn2.label, color = colors.ink, fontSize = 13.5.sp)
                    }
                }
                Button(
                    onClick = { onButtonClick(btn1, true) },
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = colors.primaryBtnBg,
                        contentColor = colors.primaryBtnText,
                    ),
                ) {
                    Text(btn1.label, color = colors.primaryBtnText, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
internal fun AnnouncementCenterPage(
    manager: AnnouncementManager,
    onActionRoute: (String) -> Unit,
) {
    val state by manager.state.collectAsState()
    val theme = settingsFlowTheme()
    val context = LocalContext.current
    val reduced = LocalLiquidReduced.current
    val routeDirection = io.github.huleixin.tingyu.chrome.nativeRouteDirection()
    AnimatedContent(
        targetState = state.selectedDetailItem,
        contentKey = { it?.id },
        modifier = Modifier.fillMaxSize(),
        transitionSpec = { settingsPageTransform(targetState == null, reduced, routeDirection) },
        label = "announcement-settings-detail",
    ) { detail ->
    val ownsBack = state.selectedDetailItem?.id == detail?.id
    SettingsFullScreenFrame(
        theme = theme,
        title = if (detail == null) "公告中心" else "公告详情",
        subtitle = state.activeNodeLabel.takeIf { it.isNotBlank() }?.let { "当前节点：$it" }.orEmpty(),
        onClose = { if (ownsBack) { if (detail == null) manager.closeCenter() else manager.closeDetail() } },
        predictiveBack = detail == null,
        ownsBack = ownsBack,
        actions = {
            if (state.loading) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = theme.accent)
            } else {
                TextButton(onClick = manager::refreshManual) { Text("刷新", color = theme.accent) }
            }
        },
    ) {
        if (detail != null) {
            Text(detail.title, color = theme.text, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(6.dp))
            Text(
                text = "${kindBadgeLabel(detail.kind)} · ${formatAnnouncementTime(detail.publishedAtEpochMs)}",
                color = theme.muted,
                fontSize = 12.sp,
            )
            Spacer(Modifier.height(16.dp))
            AnnouncementRichTextView(
                doc = detail.richContent,
                textColor = theme.text,
                mutedColor = theme.muted,
                accentColor = theme.accent,
                surfaceSubtle = theme.card,
                dividerColor = theme.line,
            )
            val primary = detail.primaryButton
            val secondary = detail.secondaryButton
            if (primary != null || secondary != null) {
                Spacer(Modifier.height(16.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (secondary != null) {
                        OutlinedButton(
                            onClick = { handleAnnouncementButton(context, manager, detail, secondary, false, onActionRoute) },
                            modifier = Modifier.weight(1f),
                        ) { Text(secondary.label, color = theme.text) }
                    }
                    if (primary != null) {
                        val onAccent = LocalInterfacePalette.current.onAccent
                        Button(
                            onClick = { handleAnnouncementButton(context, manager, detail, primary, true, onActionRoute) },
                            modifier = Modifier.weight(1f),
                            colors = ButtonDefaults.buttonColors(containerColor = theme.accent, contentColor = onAccent),
                        ) { Text(primary.label) }
                    }
                }
            }
        } else if (state.items.isEmpty()) {
            Box(Modifier.fillMaxWidth().padding(vertical = 40.dp), contentAlignment = Alignment.Center) {
                Text(state.statusMessage.ifBlank { "暂无公告" }, color = theme.muted, fontSize = 14.sp)
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                for (item in state.items) {
                    val unread = item.id in state.unreadIds
                    Column(
                        modifier = Modifier.fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(theme.card)
                            .border(1.dp, theme.line, RoundedCornerShape(16.dp))
                            .clickable { manager.selectDetail(item) }
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (unread) Box(Modifier.size(7.dp).clip(CircleShape).background(theme.accent))
                            Text(
                                text = item.title,
                                modifier = Modifier.weight(1f),
                                color = theme.text,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = kindBadgeLabel(item.kind),
                                color = theme.muted,
                                fontSize = 11.sp,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                        if (item.summary.isNotBlank()) {
                            Text(item.summary, color = theme.muted, fontSize = 13.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                        Text(formatAnnouncementTime(item.publishedAtEpochMs), color = theme.muted, fontSize = 11.sp)
                    }
                }
            }
        }
    }
    }
}

private fun kindBadgeLabel(kind: String): String = when (kind) {
    "donation" -> "支持听屿"
    "feature" -> "功能动态"
    "maintenance" -> "服务通知"
    else -> "官方公告"
}

private fun formatAnnouncementTime(epochMs: Long): String {
    if (epochMs <= 0L) return ""
    return SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.CHINA).format(Date(epochMs))
}
