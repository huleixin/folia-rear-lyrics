package io.github.huleixin.tingyu.chrome

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.huleixin.tingyu.pro.ProEntitlementRecord

@OptIn(ExperimentalMaterial3Api::class, androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
internal fun EntitlementProductsSheet(
    catalog: ProCatalog,
    account: ProEntitlementRecord,
    initialId: String,
    onDismiss: () -> Unit,
    onGoRedeem: () -> Unit,
) {
    val theme = settingsFlowTheme()
    val palette = LocalInterfacePalette.current
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    val sections = remember(catalog, account, initialId) { catalog.sections(account, initialId) }
    val uriHandler = LocalUriHandler.current
    var selectedId by rememberSaveable(initialId) { mutableStateOf<String?>(null) }
    var contactKind by rememberSaveable(initialId) { mutableStateOf<String?>(null) }
    var contactOpen by rememberSaveable(initialId) { mutableStateOf(false) }
    val contactGroups = sections.available.filter { it.channel.enabled }
    val contactGroup = contactGroups.firstOrNull { it.kind == contactKind }
        ?: contactGroups.singleOrNull()
    val order = contactGroup?.options?.let { options ->
        options.singleOrNull() ?: options.firstOrNull { it.id == selectedId }
    }
    val productsScroll = rememberScrollState()
    val contactScroll = rememberScrollState()
    var ownedExpanded by rememberSaveable(initialId) { mutableStateOf(false) }
    val contactFocus = remember { BringIntoViewRequester() }

    LaunchedEffect(contactOpen, order?.id) {
        if (contactOpen && order != null && (contactGroup?.options?.size ?: 0) > 1) {
            withFrameNanos { }
            contactFocus.bringIntoView()
        }
    }

    LaunchedEffect(contactOpen, contactGroup?.kind) {
        if (contactOpen) contactScroll.scrollTo(0)
    }

    fun copy(text: String, message: String) {
        clipboard.setText(AnnotatedString(text))
        Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
    }

    val sheetHeight = (LocalConfiguration.current.screenHeightDp * .86f).dp
    val dialogSheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        modifier = Modifier.testTag("pro-purchase-sheet"),
        sheetState = dialogSheet,
        properties = androidx.compose.material3.ModalBottomSheetProperties(shouldDismissOnBackPress = false),
        sheetGesturesEnabled = false,
        dragHandle = null,
        containerColor = theme.surface.copy(alpha = 1f),
        contentColor = theme.text,
        contentWindowInsets = { WindowInsets.safeDrawing },
    ) {
        CommittedSheetBack(dialogSheet, onDismiss)
        Column(
            Modifier.widthIn(max = 700.dp).fillMaxWidth().heightIn(max = sheetHeight)
                .align(Alignment.CenterHorizontally)
                .padding(horizontal = 16.dp).padding(top = 8.dp, bottom = 8.dp),
        ) {
            Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag("pro-purchase-header"), verticalAlignment = Alignment.CenterVertically) {
                if (contactOpen) {
                    IconButton(
                        onClick = { contactOpen = false },
                        modifier = Modifier.size(44.dp).semantics { contentDescription = "返回商品列表" },
                    ) {
                        PageIcon("chevron-left", theme.text, Modifier.size(23.dp))
                    }
                }
                Text(
                    if (contactOpen) "通过 QQ 购买" else if (catalog.product(initialId)?.group == "ai") "补充 AI 次数" else "听屿 Pro",
                    Modifier.weight(1f),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.SemiBold,
                )
                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier.size(44.dp).semantics { contentDescription = "关闭" },
                ) {
                    PageIcon("x", theme.text, Modifier.size(22.dp))
                }
            }

            if (contactOpen) {
                Column(
                    Modifier.weight(1f, fill = false).verticalScroll(contactScroll)
                        .padding(top = 12.dp, bottom = 12.dp).fillMaxWidth(),
                ) {
                    ContactProductSelector(contactGroups, contactGroup, theme) {
                        contactKind = it
                        selectedId = null
                    }
                    if (contactGroup != null && contactGroup.options.size > 1) {
                        Spacer(Modifier.height(12.dp))
                        PurchaseOptions(contactGroup, order?.id, theme) { selectedId = it }
                        Spacer(Modifier.height(16.dp))
                    }
                    if (order != null) {
                        Box(Modifier.bringIntoViewRequester(contactFocus)) {
                            ContactPurchaseDetails(order, catalog.qq, theme) {
                                copy(order.applicationRemark, "已复制好友申请备注")
                            }
                        }
                    }
                }
                if (catalog.qq.isNotBlank()) {
                    PurchaseButton("复制 QQ 号", theme, palette.onAccent, enabled = order != null) {
                        copy(catalog.qq, "已复制 QQ 号")
                    }
                }
                RedeemLink(Modifier.fillMaxWidth(), theme, onGoRedeem)
            } else {
                Column(
                    Modifier.weight(1f, fill = false).fillMaxWidth()
                        .verticalScroll(productsScroll).testTag("pro-products-scroll")
                        .padding(top = 4.dp, bottom = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    sections.available.forEach { group ->
                        ProductPurchaseCard(group, theme) {
                            runCatching { uriHandler.openUri(group.channel.afdianUrl) }.onFailure {
                                Toast.makeText(context, "暂时无法打开爱发电", Toast.LENGTH_SHORT).show()
                            }
                        }
                    }
                    if (sections.owned.isNotEmpty()) {
                        OwnedPurchases(sections.owned, ownedExpanded, theme) { ownedExpanded = !ownedExpanded }
                    }
                }
                Column(Modifier.fillMaxWidth().testTag("pro-purchase-footer")) {
                    HorizontalDivider(color = theme.line)
                    Text(
                        "通过爱发电购买，收到卡密后返回兑换",
                        Modifier.fillMaxWidth().padding(top = 10.dp, bottom = 4.dp),
                        style = MaterialTheme.typography.bodySmall,
                        color = theme.muted,
                        textAlign = TextAlign.Center,
                    )
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        TextButton(
                            onClick = { contactOpen = true },
                            enabled = catalog.qq.isNotBlank() && contactGroups.isNotEmpty(),
                            modifier = Modifier.weight(1f).testTag("pro-open-contact"),
                            contentPadding = PaddingValues(horizontal = 4.dp),
                        ) { Text("联系作者", textAlign = TextAlign.Center) }
                        RedeemLink(Modifier.weight(1.3f), theme, onGoRedeem)
                    }
                }
            }
        }
    }
}

@Composable
private fun PurchaseButton(
    label: String,
    theme: TyPanelTheme,
    foreground: Color,
    enabled: Boolean = true,
    modifier: Modifier = Modifier.fillMaxWidth(),
    onClick: () -> Unit,
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = 50.dp),
        colors = ButtonDefaults.buttonColors(containerColor = theme.accent, contentColor = foreground),
    ) {
        Text(label, textAlign = TextAlign.Center, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun RedeemLink(modifier: Modifier, theme: TyPanelTheme, onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        modifier = modifier.testTag("pro-go-redeem"),
        contentPadding = PaddingValues(horizontal = 4.dp),
    ) { Text("已有卡密？去兑换", color = theme.accent, textAlign = TextAlign.Center) }
}

@Composable
private fun purchaseCardSurface(theme: TyPanelTheme): Color =
    theme.accent.copy(alpha = if (LocalInterfacePalette.current.light) .045f else .065f)
        .compositeOver(theme.surface.copy(alpha = 1f))

@Composable
private fun ProductPurchaseCard(group: ProPurchaseGroup, theme: TyPanelTheme, onBuy: () -> Unit) {
    val palette = LocalInterfacePalette.current
    val shape = RoundedCornerShape(16.dp)
    val cardSurface = purchaseCardSurface(theme)
    val priceSurface = theme.accent.copy(alpha = if (palette.light) .075f else .12f).compositeOver(cardSurface)
    val columns = when (group.kind) {
        "sound" -> 3
        "full", "ai" -> 2
        else -> 1
    }
    Column(
        Modifier.fillMaxWidth().testTag("pro-group-${group.kind}").clip(shape)
            .background(cardSurface).border(1.dp, theme.line, shape).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(group.title, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            if (group.channel.enabled) {
                Button(
                    onClick = onBuy,
                    enabled = group.channel.afdianUrl.isNotBlank(),
                    modifier = Modifier.heightIn(min = 36.dp).testTag("pro-buy-${group.kind}")
                        .semantics { contentDescription = "购买${group.title}，前往爱发电" },
                    colors = ButtonDefaults.buttonColors(containerColor = theme.accent, contentColor = palette.onAccent),
                    contentPadding = PaddingValues(horizontal = 11.dp, vertical = 5.dp),
                ) { Text("购买 ↗", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold) }
            } else {
                Text("暂未开放购买", style = MaterialTheme.typography.bodySmall, color = theme.muted)
            }
        }
        if (group.description.isNotBlank()) {
            Text(group.description, style = MaterialTheme.typography.bodySmall, color = theme.muted)
        }
        group.status?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = theme.muted) }
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val fontScale = LocalDensity.current.fontScale
            val count = columns.coerceAtMost((maxWidth.value / (75f * fontScale)).toInt().coerceAtLeast(1))
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                group.options.chunked(count).forEach { row ->
                    Row(
                        Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        row.forEach { option ->
                            PriceTile(option, theme, priceSurface, Modifier.weight(1f).fillMaxHeight())
                        }
                        repeat(count - row.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun PriceTile(product: ProProduct, theme: TyPanelTheme, background: Color, modifier: Modifier) {
    Column(
        modifier.testTag("pro-product-${product.id}").background(background, RoundedCornerShape(11.dp))
            .padding(horizontal = 9.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(product.spec, style = MaterialTheme.typography.bodySmall, color = theme.muted)
        Text(product.price, style = MaterialTheme.typography.titleMedium, color = theme.accent, fontWeight = FontWeight.Bold)
        if (product.group == "full" && product.aiCalls > 0) {
            Text("赠 ${product.aiCalls} 次 AI", style = MaterialTheme.typography.labelSmall, color = theme.muted)
        }
    }
}

@Composable
private fun ContactProductSelector(
    groups: List<ProPurchaseGroup>,
    selected: ProPurchaseGroup?,
    theme: TyPanelTheme,
    onSelect: (String) -> Unit,
) {
    if (groups.size <= 1) return
    var expanded by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth()) {
        OutlinedButton(
            onClick = { expanded = true },
            modifier = Modifier.fillMaxWidth().testTag("pro-contact-product-picker"),
        ) {
            Text(selected?.title ?: "选择商品", Modifier.weight(1f), color = theme.text)
            PageIcon("chevron-down", theme.muted, Modifier.size(18.dp))
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            groups.forEach { group ->
                DropdownMenuItem(
                    text = { Text(group.title) },
                    onClick = { expanded = false; onSelect(group.kind) },
                    modifier = Modifier.testTag("pro-contact-${group.kind}"),
                )
            }
        }
    }
}

@Composable
private fun PurchaseOptions(group: ProPurchaseGroup, selectedId: String?, theme: TyPanelTheme, onSelect: (String) -> Unit) {
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(group.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        val detail = if (group.kind == "ai") "AI 调音师与 AI 灵感配色共用" else group.description
        if (detail.isNotBlank()) Text(detail, style = MaterialTheme.typography.bodySmall, color = theme.muted)
        group.status?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = theme.accent) }
        if (group.kind == "ai") {
            BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 3.dp)) {
                val compact = maxWidth < (288 * LocalDensity.current.fontScale).dp
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    group.options.chunked(2).forEach { pair ->
                        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            pair.forEach { option ->
                                PurchaseOption(option, option.id == selectedId, theme, onSelect,
                                    Modifier.weight(1f).fillMaxHeight(), compact)
                            }
                            if (pair.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                }
            }
        } else {
            group.options.forEach { option ->
                PurchaseOption(option, option.id == selectedId, theme, onSelect, Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
private fun PurchaseOption(
    product: ProProduct,
    selected: Boolean,
    theme: TyPanelTheme,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
) {
    val palette = LocalInterfacePalette.current
    val shape = RoundedCornerShape(12.dp)
    Row(
        modifier.heightIn(min = 54.dp).clip(shape)
            .background(if (selected) palette.choiceSurface else Color.Transparent)
            .border(1.dp, if (selected) theme.accent else palette.inputBorder, shape)
            .testTag("pro-product-${product.id}")
            .selectable(selected, role = Role.RadioButton, onClick = { onSelect(product.id) })
            .padding(horizontal = if (compact) 8.dp else 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 8.dp),
    ) {
        if (selected && !compact) PageIcon("check", theme.accent, Modifier.size(17.dp))
        Column(Modifier.weight(1f)) {
            if (selected && compact) PageIcon("check", theme.accent, Modifier.size(14.dp))
            Text(product.spec, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
            if (product.group == "full" && product.aiCalls > 0) {
                Text("赠 ${product.aiCalls} 次 AI", color = theme.muted, style = MaterialTheme.typography.bodySmall)
            }
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(product.price, color = theme.accent, textAlign = TextAlign.End, style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium)
        }
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun OwnedPurchases(
    groups: List<ProPurchaseGroup>,
    expanded: Boolean,
    theme: TyPanelTheme,
    onToggle: () -> Unit,
) {
    val coverage = groups
    val shape = RoundedCornerShape(16.dp)
    Column(Modifier.fillMaxWidth().clip(shape).background(purchaseCardSurface(theme)).border(1.dp, theme.line, shape)) {
        Row(
            Modifier.fillMaxWidth()
                .clickable(role = Role.Button, onClickLabel = if (expanded) "收起" else "展开", onClick = onToggle)
                .testTag("pro-owned-entitlements").heightIn(min = 48.dp).padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("已解锁的权益", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                if (!expanded) Text(coverage.joinToString("、") { it.title },
                    color = theme.muted, style = MaterialTheme.typography.bodySmall)
            }
            PageIcon("chevron-down", theme.muted, Modifier.size(20.dp).rotate(if (expanded) 180f else 0f))
        }
        if (expanded) {
            groups.forEach { group ->
                Column(
                    Modifier.fillMaxWidth().testTag("pro-owned-${group.kind}").padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(group.title, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
                    if (group.kind != "full") {
                        group.status?.let { Text(it, color = theme.muted, style = MaterialTheme.typography.bodySmall) }
                        if (group.gifted) Text("音效 Pro 已赠送", color = theme.accent, style = MaterialTheme.typography.bodySmall)
                    } else if (group.description.isNotBlank()) {
                        Text(group.description, color = theme.muted, style = MaterialTheme.typography.bodySmall)
                    }
                    group.options.forEach { product ->
                        val bonus = if (product.aiCalls > 0) " · 赠 ${product.aiCalls} 次 AI" else ""
                        Text("${product.spec} ${product.price}$bonus", color = theme.muted, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

@Composable
private fun ContactPurchaseDetails(product: ProProduct, qq: String, theme: TyPanelTheme, onCopyRemark: () -> Unit) {
    val palette = LocalInterfacePalette.current
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(
            Modifier.fillMaxWidth().background(palette.choiceSurface, RoundedCornerShape(12.dp)).padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(product.orderTitle, Modifier.weight(1f), fontWeight = FontWeight.SemiBold,
                style = MaterialTheme.typography.bodyLarge)
            Text(product.price, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyLarge)
        }
        Text(if (qq.isBlank()) "暂未开放联系购买" else "添加好友时填入下方备注，收到卡密后回听屿兑换。",
            color = theme.muted, style = MaterialTheme.typography.bodyMedium)
        if (qq.isNotBlank()) {
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text("作者 QQ", color = theme.muted, style = MaterialTheme.typography.labelLarge)
                Text(qq, style = MaterialTheme.typography.bodyLarge)
            }
            HorizontalDivider(color = theme.line)
        }
        Column {
            Text("好友申请备注", color = theme.muted, style = MaterialTheme.typography.labelLarge)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(product.applicationRemark, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                TextButton(onClick = onCopyRemark, modifier = Modifier.semantics { contentDescription = "复制好友申请备注" }) {
                    Text("复制", color = theme.accent)
                }
            }
            HorizontalDivider(color = theme.line)
        }
    }
}
