package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.PersistableBundle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.pro.canonicalRecoveryInput
import io.github.huleixin.tingyu.pro.recoveryErrorMessage
import io.github.huleixin.tingyu.pro.ProAuthStore
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import io.github.huleixin.tingyu.pro.SharedAiQuotaSnapshot
import io.github.huleixin.tingyu.pro.SharedAiQuotaStatus
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date

// EntitlementsSettingsPage.kt — account status, card redemption and recovery use the same native services.
private data class CardReceipt(val id: String, val time: Long, val type: String, val scope: String, val calls: Int,
    val membership: ProMembershipReceipt?) {
    val title: String get() = when {
        type == "ai_topup" -> "AI 通用次数补充"
        type == "internal_test" -> "内测权益"
        scope == "rear_quality" -> "背屏画质 Pro · 永久"
        scope == "full_pro" -> if (type == "full_yearly" || type == "full_lifetime") "全功能 Pro · 音效、Hi-Fi 与背屏画质" else "音效 Pro 和 Hi-Fi Pro"
        scope == "stage_pro" -> "舞台导演 · 测试权益"
        scope == "hifi_pro" -> "Hi-Fi Pro"
        else -> "音效 Pro"
    }
    companion object {
        fun read(raw: JSONObject?) = raw?.takeIf { it.optLong("redeemedAt") > 0L }?.let {
            CardReceipt(it.optString("id"), it.optLong("redeemedAt"), it.optString("cardType"),
                it.optString("entitlementScope"), it.optInt("aiCallsGranted"), ProMembershipReceipt.read(it))
        }
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
internal fun EntitlementsSettingsPage(onClose: () -> Unit, onRearQualityAcquired: (() -> Unit)? = null, managerOverride: ProAuthManager? = null, initialPurchaseId: String? = null,
    historyReader: (suspend (Long, String) -> JSONObject)? = null,
) {
    val context = LocalContext.current
    val palette = LocalInterfacePalette.current
    val theme = settingsFlowTheme()
    val manager = remember(context, managerOverride) { managerOverride ?: ProAuthManager(context.applicationContext) }
    val store = remember(context) { ProAuthStore(context.applicationContext) }
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val observedQuota by ProAuthManager.sharedAiState.collectAsState()
    var account by remember(manager) { mutableStateOf(store.loadEntitlement()) }
    // Resolve the same current actor from persistent storage before showing quota. A previous
    // account's in-memory result is never visible during activity recreation or owner changes.
    val quotaState = remember(manager, account.accountId, account.deviceToken, observedQuota) {
        manager.getCurrentSharedAiSnapshotSync()
    }
    val bundledCatalog = remember(context) { ProCatalog.bundled(context) }
    var catalog by remember(manager, bundledCatalog) { mutableStateOf(ProCatalog.parse(manager.cachedProducts(), bundledCatalog) ?: bundledCatalog) }
    var purchaseId by rememberSaveable(initialPurchaseId) {
        mutableStateOf(if (initialPurchaseId in setOf("stage-pro", "stage-life")) "full-life"
            else initialPurchaseId)
    }
    var redeemFocus by remember { mutableStateOf(false) }
    val redeemRequester = remember { FocusRequester() }
    val redeemPosition = remember { BringIntoViewRequester() }
    val currentEntitlement by ProAuthManager.entitlementState.collectAsState()
    LaunchedEffect(currentEntitlement) { account = store.loadEntitlement() }
    LaunchedEffect(redeemFocus) {
        if (redeemFocus) {
            withFrameNanos { }
            redeemPosition.bringIntoView()
            redeemRequester.requestFocus()
            keyboard?.show()
            redeemFocus = false
        }
    }
    var busy by remember { mutableStateOf(false) }
    var quotaRefreshing by remember { mutableStateOf(false) }
    var code by remember { mutableStateOf("") }
    var notice by remember { mutableStateOf("") }
    var isError by remember { mutableStateOf(false) }
    var rearQualityConfirmed by remember { mutableStateOf(false) }
    var recovery by remember { mutableStateOf("") }
    var recoveryAccount by remember { mutableStateOf("") }
    var recoveryRevision by remember { mutableLongStateOf(0L) }
    var recoveryVisible by remember { mutableStateOf(false) }
    var recoverySavedLocally by remember { mutableStateOf(false) }
    LaunchedEffect(account.accountId, account.recoveryRevision, account.deviceToken.isNotBlank()) {
        if (account.accountId != recoveryAccount || account.recoveryRevision != recoveryRevision || account.deviceToken.isBlank()) {
            recovery = store.loadSavedRecovery(account).orEmpty()
            recoverySavedLocally = recovery.isNotBlank()
            recoveryAccount = account.accountId
            recoveryRevision = account.recoveryRevision
            recoveryVisible = false
        }
    }
    var accountAction by remember { mutableStateOf("") }
    var historyBusy by remember { mutableStateOf(false) }
    var historyError by remember { mutableStateOf(false) }
    var receipts by remember { mutableStateOf(emptyList<CardReceipt>()) }
    var historyOwner by remember { mutableStateOf<Pair<String, String>?>(null) }
    val accountOwner = account.accountId to account.deviceToken
    val matchingReceipts = receipts.takeIf { historyOwner == accountOwner }.orEmpty()
    var membershipNow by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(account.unifiedProGrant) {
        membershipNow = System.currentTimeMillis()
        val grant = account.unifiedProGrant ?: return@LaunchedEffect
        if (grant.fresh(membershipNow)) {
            listOfNotNull(grant.expiresAtMs, grant.verifiedAtMs + io.github.huleixin.tingyu.pro.UnifiedProGrant.MAX_OFFLINE_MS)
                .distinct().sorted().filter { it > membershipNow }.forEach { deadline ->
                    kotlinx.coroutines.delay((deadline - System.currentTimeMillis()).coerceAtLeast(1L))
                    membershipNow = System.currentTimeMillis()
                }
        }
    }
    val membership = resolveProMembership(account, matchingReceipts.mapNotNull(CardReceipt::membership), membershipNow)
    var showMembershipDetails by rememberSaveable { mutableStateOf(false) }
    var more by remember { mutableStateOf(false) }
    var historyExpanded by rememberSaveable { mutableStateOf(false) }

    DisposableEffect(store) {
        val listener = store.observeEntitlement { account = store.loadEntitlement() }
        onDispose { store.stopObservingEntitlement(listener) }
    }

    suspend fun loadHistory(append: Boolean = false) {
        if (historyBusy) return
        val owner = account.accountId to account.deviceToken
        if (owner.second.isBlank()) {
            receipts = emptyList()
            historyOwner = null
            more = false
            historyError = false
            return
        }
        historyBusy = true
        try {
            val read = historyReader ?: manager::listRedemptions
            var continuePage = append && historyOwner == owner
            repeat(1) {
                val last = receipts.lastOrNull().takeIf { continuePage }
                val reply = read(last?.time ?: 0L, last?.id.orEmpty())
                // A network result from the previous account must never shape the new member card.
                if (owner != (account.accountId to account.deviceToken)) return
                val rows = reply.optJSONArray("receipts")
                historyError = !reply.optBoolean("ok") || rows == null
                if (historyError || rows == null) return
                val batch = (0 until rows.length()).mapNotNull { CardReceipt.read(rows.optJSONObject(it)) }
                receipts = if (continuePage) (receipts + batch).distinctBy { it.id } else batch
                historyOwner = owner
                more = reply.optBoolean("hasMore")
                val cursor = receipts.lastOrNull()
                if (cursor == null || cursor.id == last?.id) more = false
            }
        } finally {
            historyBusy = false
        }
    }

    suspend fun refreshQuota() {
        quotaRefreshing = true
        try {
            manager.sharedAiStatus()
        } finally {
            quotaRefreshing = false
        }
    }

    suspend fun syncAll(force: Boolean = false) {
        val (loaded, quota) = manager.loadInitialAuthoritativeState()
        account = loaded
        coroutineScope {
            if (loaded.deviceToken.isNotBlank()) {
                async {
                    val reply = manager.refreshStatus(force = force)
                    if (reply.optBoolean("ok")) {
                        account = manager.getEntitlementSnapshot()
                    }
                }
            }
            if (force || !manager.hasFreshCachedProducts()) async { ProCatalog.parse(manager.readProducts(), bundledCatalog)?.let { catalog = it } }
            val quotaFresh = (quota.hasConfirmedQuota || quota.status == SharedAiQuotaStatus.UNAVAILABLE) &&
                System.currentTimeMillis() - quota.verifiedAtMs in 0L until 5L * 60 * 1000
            if (force || !quotaFresh) async { refreshQuota() }
            if (historyExpanded) async { loadHistory() }
        }
    }

    LaunchedEffect(manager) {
        syncAll()
    }
    LaunchedEffect(historyExpanded || showMembershipDetails, accountOwner) {
        if ((historyExpanded || showMembershipDetails) && historyOwner != accountOwner) loadHistory()
    }

    fun perform(action: suspend () -> JSONObject, accountOperation: Boolean = false, onSuccess: suspend (JSONObject) -> Unit) {
        if (busy) return
        busy = true
        isError = false
        notice = ""
        scope.launch {
            try {
                val before = account.hasRearQuality()
                val reply = action()
                if (reply.optBoolean("ok")) {
                    val previousAccount = account.accountId
                    account = store.loadEntitlement()
                    val issuedRecovery = reply.optString("recoveryCode")
                    if (issuedRecovery.isNotBlank()) {
                        recovery = issuedRecovery
                        recoveryAccount = account.accountId
                        recoveryRevision = account.recoveryRevision
                        recoverySavedLocally = reply.optBoolean("recoverySavedLocally", false)
                        recoveryVisible = false
                    } else if (previousAccount != account.accountId || account.deviceToken.isBlank()) {
                        recovery = ""
                        recoveryVisible = false
                    }
                    if (!before && account.hasRearQuality() && onRearQualityAcquired != null &&
                        reply.has("entitlement") && reply.optString("cardType") in setOf("", "rear_quality_lifetime", "full_yearly", "full_lifetime")) {
                        if (recovery.isBlank()) {
                            onRearQualityAcquired()
                            return@launch
                        }
                        rearQualityConfirmed = true
                    }
                    onSuccess(reply)
                } else {
                    isError = true
                    notice = if (accountOperation && reply.optString("code")=="rate_limit" && reply.optInt("retryAfterSeconds")>0) "请在 ${reply.optInt("retryAfterSeconds")} 秒后再试。"
                    else if (accountOperation) recoveryErrorMessage(reply.optString("code"))
                    else reply.optString("message").ifBlank { "操作失败，请稍后重试" }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                isError = true
                notice = "连接未完成，请稍后重试"
            } finally {
                busy = false
            }
        }
    }
    var enableBindingOnRedeem by remember { mutableStateOf(true) }
    val redeem: () -> Unit = {
        if (code.isNotBlank()) {
            keyboard?.hide()
            val submitted = code
            perform({ manager.redeemCard(submitted, enableDeviceBinding = if(account.deviceToken.isBlank()) enableBindingOnRedeem else store.deviceBindingRequested()) }) { reply ->
                code = ""
                val receipt = CardReceipt.read(reply.optJSONObject("receipt"))
                if (receipt != null && account.deviceToken.isNotBlank()) {
                    val owner = account.accountId to account.deviceToken
                    val prior = receipts.takeIf { historyOwner == owner }.orEmpty()
                    receipts = (listOf(receipt) + prior).distinctBy { it.id }.sortedByDescending { it.time }
                    historyOwner = owner
                }
                notice = redemptionNotice(reply, receipt, account)
                // redeemCard publishes the canonical quota refresh; do not dispatch a second fetch.
                if (historyExpanded) loadHistory()
            }
        }
    }

    MaterialTheme(colorScheme = interfaceMaterialScheme(palette, MaterialTheme.colorScheme)) {
        SettingsFullScreenFrame(theme, "权益与兑换", "", onClose, contentTopPadding = 4.dp, resizeScrollForIme = true, actions = {
            TextButton(enabled = !busy && !historyBusy && !quotaRefreshing, onClick = {
                scope.launch { syncAll(force = true) }
            }) { Text(if (quotaRefreshing) "同步中…" else "刷新") }
        }) {
            BoxWithConstraints(Modifier.fillMaxWidth()) {
                val details: @Composable () -> Unit = {
                    TingyuProMembershipCard(membership, theme,
                        onDetails = { showMembershipDetails = true }, onPurchase = { purchaseId = "" })
                    SharedAiQuotaSummary(account = account, quotaState = quotaState, refreshing = quotaRefreshing, theme = theme,
                        onPurchase = { purchaseId = "ai-5" })
                }
                val tools: @Composable () -> Unit = {
                    EntitlementGroup("卡密兑换", theme) {
                        val inputFill = lerp(theme.surface, theme.accent, if (palette.light) .055f else .085f)
                        TextField(
                            value = code, onValueChange = { code = it.take(64) },
                            modifier = Modifier.fillMaxWidth().focusRequester(redeemRequester)
                                .bringIntoViewRequester(redeemPosition).testTag("entitlements-card-input")
                                .semantics { contentDescription = "输入卡密" },
                            enabled = !busy, singleLine = true, placeholder = { Text("输入卡密") },
                            shape = RoundedCornerShape(12.dp),
                            colors = TextFieldDefaults.colors(
                                focusedContainerColor = lerp(inputFill, theme.accent, .07f),
                                unfocusedContainerColor = inputFill, disabledContainerColor = inputFill,
                                focusedIndicatorColor = theme.accent,
                                unfocusedIndicatorColor = Color.Transparent,
                                disabledIndicatorColor = Color.Transparent,
                                focusedPlaceholderColor = theme.muted, unfocusedPlaceholderColor = theme.muted,
                                focusedTextColor = theme.text, unfocusedTextColor = theme.text,
                            ),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                            keyboardActions = KeyboardActions(onDone = { redeem() }),
                            trailingIcon = {
                                TextButton(enabled = !busy, onClick = { code = clipboard.getText()?.text.orEmpty().trim().take(64) },
                                    modifier = Modifier.heightIn(min = 48.dp).testTag("entitlements-card-paste")) { Text("粘贴") }
                            },
                        )
                        if (account.deviceToken.isBlank()) Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(checked = enableBindingOnRedeem, onCheckedChange = { enableBindingOnRedeem = it }, enabled = !busy)
                            Text("绑定本机，重装后可尝试恢复会员", color = theme.text, fontSize = 12.sp)
                        }
                        Text("使用应用签名与系统用户范围内的标识，不读取 IMEI。仅原设备可尝试恢复；换机、恢复出厂或解绑后请使用恢复码。", color = theme.muted, fontSize = 12.sp)
                        Button(onClick = redeem, enabled = code.isNotBlank() && !busy,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("entitlements-card-submit"),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.button, contentColor = palette.onAccent)) {
                            Text(if (busy) "处理中…" else "立即兑换")
                        }
                        if (notice.isNotBlank()) Text(notice, color = if (isError) theme.danger else theme.text, fontSize = 13.sp)
                        if (recovery.isNotBlank()) {
                            Text(if (recoverySavedLocally) "本设备最近保存的恢复码（其他设备重置后可能失效）" else "请立即保存新恢复码；暂未能安全保存在本机", color = theme.muted, fontSize = 12.sp)
                            Text(if (recoveryVisible) recovery else "••••••••••••••••", color = theme.text, fontSize = 15.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                TextButton(onClick = { recoveryVisible = !recoveryVisible }) { Text(if (recoveryVisible) "隐藏" else "显示") }
                                TextButton(onClick = { copyRecoveryCode(context, recovery) }) { Text("复制恢复码") }
                            }
                            if (rearQualityConfirmed && onRearQualityAcquired != null) {
                                TextButton(onClick = onRearQualityAcquired) { Text("已保存恢复码，使用背屏画质") }
                            }
                        }
                    }
                    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(theme.card)) {
                        EntitlementActionRow("设备管理与恢复码", "shield-check", theme, tag = "entitlements-manage-device", enabled = !busy) {
                            notice = ""
                            isError = false
                            accountAction = "manage"
                        }
                        Text(if (account.deviceToken.isBlank()) "重装后可尝试恢复已登记的本机授权" else if (account.deviceBindingEnabled) "本机重装恢复已开启" else "本机重装恢复未开启", modifier=Modifier.padding(horizontal=14.dp,vertical=4.dp), color=theme.muted, fontSize=12.sp)
                        if (account.convenienceRestored) Text("本机已恢复使用权益；重置恢复码、兑换新卡须先使用原恢复码验证。", modifier=Modifier.padding(horizontal=14.dp,vertical=4.dp),color=theme.muted,fontSize=12.sp)
                        HorizontalDivider(Modifier.padding(horizontal = 14.dp), color = theme.line)
                        EntitlementActionRow("兑换记录", "history", theme, tag = "entitlements-history", expanded = historyExpanded) {
                            historyExpanded = !historyExpanded
                        }
                        if (historyExpanded) Column(Modifier.padding(start = 14.dp, end = 14.dp, bottom = 8.dp)) {
                            if (matchingReceipts.isEmpty()) Text(when {
                                historyBusy -> "正在读取"
                                historyError -> "暂时无法读取兑换记录"
                                else -> "暂无兑换记录"
                            }, color = theme.muted, fontSize = 13.sp)
                            matchingReceipts.forEach { entry ->
                                EntitlementLine(entry.title, dateLabel(entry.time),
                                    if (entry.calls > 0) "已兑换 · +${entry.calls} 次" else "已兑换", theme)
                            }
                            if (historyError || more) {
                                TextButton(enabled = !historyBusy, onClick = { scope.launch { loadHistory(!historyError) } }) {
                                    Text(if (historyError) "重试" else "加载更多")
                                }
                            }
                        }
                    }
                }
                if (maxWidth >= 720.dp) {
                    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) { details() }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) { tools() }
                    }
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { details(); tools() }
                }
            }
        }
        if (showMembershipDetails) {
            ProMembershipDetailsDialog(membership, theme, onDismiss = { showMembershipDetails = false })
        }
        purchaseId?.let { id ->
            EntitlementProductsSheet(catalog, account, id, onDismiss = {
                purchaseId = null
                if (onRearQualityAcquired != null) onClose()
            }, onGoRedeem = { purchaseId = null; redeemFocus = true })
        }
        if (accountAction.isNotBlank()) {
            // Bind the user's saved-code acknowledgement to the revision shown when the dialog opens.
            val confirmedRecoveryRevision = remember(accountAction) { account.recoveryRevision }
            EntitlementAccountDialog(accountAction, account.deviceToken.isNotBlank(),
                busy = busy, error = notice.takeIf { isError }.orEmpty(), knownRecovery = recovery.isNotBlank(),
                bindingEnabled=account.deviceBindingEnabled, convenienceRestored=account.convenienceRestored,
                onCopyRecovery = { if (recovery.isNotBlank()) copyRecoveryCode(context, recovery) },
                onDismiss = { if (!busy) { accountAction = ""; notice = ""; isError = false } },
                onChoose = { accountAction = it; notice = ""; isError = false },
                onConfirm = { action, input ->
                    perform({
                        when (action) {
                            "restore-device" -> manager.restoreBoundDevice()
                            "enable-device" -> manager.enableDeviceBinding()
                            "disable-device" -> manager.disableDeviceBinding()
                            "reset" -> manager.resetRecoveryCode()
                            "unbind" -> manager.unbindCurrentDevice(expectedRecoveryRevision = confirmedRecoveryRevision)
                            else -> manager.recoverAccount(input)
                        }
                    }, accountOperation = true) { reply ->
                        accountAction = ""
                        notice = when (action) {
                            "restore-device" -> "已恢复本机授权，原恢复码保持有效"
                            "enable-device" -> "本机重装恢复已开启"
                            "disable-device" -> "已关闭本机重装恢复"
                            "reset" -> "已生成新的恢复码"
                            "unbind" -> "本设备已解绑"
                            else -> if (reply.optString("recoveryCode").isNotBlank()) "已恢复已有权益，请保存新的恢复码"
                                else "已恢复已有权益"
                        }
                        refreshQuota()
                        loadHistory()
                    }
                })
        }
    }
}

@Composable
private fun EntitlementGroup(title: String, theme: TyPanelTheme, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().background(theme.card, RoundedCornerShape(16.dp)).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, color = theme.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        content()
    }
}

@Composable
private fun EntitlementActionRow(
    title: String, icon: String, theme: TyPanelTheme, tag: String,
    enabled: Boolean = true, expanded: Boolean? = null, onClick: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag(tag)
            .chromeClickable(enabled = enabled, role = Role.Button, corner = 12.dp, onClick = onClick)
            .then(if (expanded != null) Modifier.semantics { stateDescription = if (expanded) "已展开" else "已收起" } else Modifier)
            .padding(horizontal = 14.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        PageIcon(icon, theme.muted, Modifier.size(19.dp))
        Text(title, Modifier.weight(1f), color = if (enabled) theme.text else theme.muted, fontSize = 14.sp)
        PageIcon(if (expanded == true) "chevron-down" else "chevron-right", theme.muted, Modifier.size(16.dp))
    }
}

@Composable
private fun EntitlementLine(title: String, subtitle: String, status: String, theme: TyPanelTheme, available: Boolean? = null, purchase: (@Composable () -> Unit)? = null) {
    val stateInk = when (available) {
        true -> LocalInterfacePalette.current.ordinary.success.ink
        false -> theme.muted
        null -> theme.accent
    }
    BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        val stacked = maxWidth < (290 * LocalDensity.current.fontScale).dp
        val description: @Composable () -> Unit = {
            Text(title, color = theme.text, fontSize = 14.sp)
            Text(subtitle, color = theme.muted, fontSize = 12.sp)
        }
        if (stacked) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Column { description() }
                if (purchase != null) purchase() else Text(status, color = stateInk, fontSize = 12.sp)
            }
        } else {
            val trailingWidth = maxWidth * .43f
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) { description() }
                if (purchase != null) purchase() else {
                    Text(status, Modifier.widthIn(max = trailingWidth), color = stateInk, fontSize = 12.sp, textAlign = TextAlign.End)
                }
            }
        }
    }
}

private fun copyRecoveryCode(context: Context, code: String) {
    if (code.isBlank()) return
    val clip = ClipData.newPlainText("听屿恢复码", code)
    if (android.os.Build.VERSION.SDK_INT >= 24) {
        clip.description.extras = PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
    }
    context.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(clip)
}

@Composable
internal fun EntitlementAccountDialog(action: String, bound: Boolean,
                                     busy: Boolean = false, error: String = "", knownRecovery: Boolean = false,
                                     bindingEnabled: Boolean = false, convenienceRestored: Boolean = false,
                                     onCopyRecovery: () -> Unit = {}, onDismiss: () -> Unit,
                                     onChoose: (String) -> Unit, onConfirm: (String, String) -> Unit) {
    var input by remember(action) { mutableStateOf("") }
    var visible by remember(action) { mutableStateOf(false) }
    var saved by remember(action) { mutableStateOf(false) }
    var submitting by remember(action) { mutableStateOf(false) }
    // Busy is set synchronously at the actual host entry; guard any repeated callback before recomposition.
    LaunchedEffect(busy, error) { if (!busy) submitting = false }
    if (action == "manage") {
        AlertDialog(onDismissRequest = onDismiss, title = { Text("设备及恢复码") }, text = {
            Column {
                Text("本机重装恢复使用应用范围内的设备标识，不是硬件安全凭证。建议保留恢复码。", fontSize=12.sp)
                if (bound) TextButton(onClick = { onChoose(if (bindingEnabled) "disable-device" else "enable-device") }) { Text(if (bindingEnabled) "关闭本机重装恢复" else "开启本机重装恢复") }
                else TextButton(onClick = { onChoose("restore-device") }) { Text("恢复本机授权") }
                TextButton(onClick = { onChoose("recover") }) { Text("使用恢复码") }
                if (bound && !convenienceRestored) TextButton(onClick = { onChoose("reset") }) { Text("重置恢复码") }
                if (bound) TextButton(onClick = { onChoose("unbind") }) { Text("解绑本设备") }
            }
        }, confirmButton = { TextButton(onClick = onDismiss) { Text("关闭") } })
        return
    }
    val mode = if (action == "manage") "recover" else action
    val title = when (mode) { "restore-device" -> "恢复本机授权"; "enable-device" -> "开启本机重装恢复"; "disable-device" -> "关闭本机重装恢复"; "reset" -> "重置恢复码"; "unbind" -> "解绑本设备"; else -> "使用恢复码找回权益" }
    val enabled = !busy && !submitting && when (mode) {
        "recover" -> canonicalRecoveryInput(input).length in 10..64
        "unbind" -> saved
        else -> true
    }
    val submit = {
        if (enabled && !submitting) {
            submitting = true
            onConfirm(mode, input.trim())
        }
    }
    AlertDialog(onDismissRequest = { if (!busy && !submitting) onDismiss() }, title = { Text(title) }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            when (mode) {
                "restore-device" -> Text("尝试恢复原来绑定在本机的会员授权，不需要重新输入卡密。")
                "enable-device" -> Text("绑定当前应用范围内的设备标识，允许同一设备重装恢复。请保管原恢复码。")
                "disable-device" -> Text("关闭后不影响当前授权，重装时需使用恢复码。")
                "reset" -> Text("生成新的恢复码后，旧恢复码将失效。请妥善保存新码。")
                "unbind" -> {
                    Text("解绑后，本设备需要有效恢复码才能重新使用已有权益。")
                    if (knownRecovery) TextButton(enabled = !busy, onClick = onCopyRecovery) { Text("复制本设备最近保存的恢复码") }
                    else Text("本机没有保存的恢复码。如果没有在别处保存最新恢复码，请先返回重置并复制。")
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = saved, onCheckedChange = { saved = it }, enabled = !busy)
                        Text("我已妥善保存当前有效恢复码")
                    }
                }
                else -> {
                    OutlinedTextField(input, { input = it.take(128) }, enabled = !busy && !submitting,
                        singleLine = true, label = { Text("恢复码") },
                        visualTransformation = if (visible) VisualTransformation.None else PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { submit() }),
                        trailingIcon = { TextButton(enabled = !busy, onClick = { visible = !visible }) { Text(if (visible) "隐藏" else "显示") } })
                }
            }
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
        }
    }, confirmButton = {
        Button(enabled = enabled, onClick = submit) { Text(if (busy || submitting) "处理中…" else "确认") }
    }, dismissButton = { TextButton(enabled = !busy && !submitting, onClick = onDismiss) { Text("取消") } })
}

@Composable
internal fun SharedAiQuotaSummary(
    account: ProEntitlementRecord,
    quotaState: SharedAiQuotaSnapshot,
    refreshing: Boolean,
    theme: TyPanelTheme,
    onPurchase: () -> Unit,
) {
    val effectivePromo = account.effectivePromoCallsRemaining()
    val accountTotal = if (account.deviceToken.isNotBlank()) account.effectiveAiCallsRemaining() else quotaState.accountTotalQuota
    val available = quotaState.availableQuota?.takeIf { quotaState.hasConfirmedQuota }
    val statusHint = when {
        available != null && quotaState.status == SharedAiQuotaStatus.STALE_SYNC_ERROR -> "上次确认"
        available != null -> null
        quotaState.status == SharedAiQuotaStatus.UNAVAILABLE ->
            if (!quotaState.remoteEnabled && quotaState.entitled) "云端服务暂未开放"
            else "暂未取得额度"
        refreshing -> "正在同步…"
        quotaState.syncError.isNotBlank() -> "暂未同步"
        else -> "正在确认…"
    }
    var details by rememberSaveable { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().background(theme.card, RoundedCornerShape(16.dp))
            .padding(start = 14.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Column(Modifier.weight(1f).padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text("AI 通用额度", color = theme.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            if (available != null) Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.Bottom) {
                Text(available.toString(), Modifier.weight(1f, fill = false).testTag("entitlements-quota-value"),
                    color = theme.text, fontSize = 24.sp, fontWeight = FontWeight.SemiBold, lineHeight = 29.sp)
                Text("次", Modifier.padding(bottom = 4.dp), color = theme.muted, fontSize = 12.sp)
            }
            if (statusHint != null) Text(statusHint, color = theme.muted, fontSize = 12.sp)
        }
        Column(horizontalAlignment = Alignment.End) {
            TextButton(onClick = onPurchase, modifier = Modifier.heightIn(min = 48.dp).testTag("entitlements-buy-ai")) { Text("购买次数 ›") }
            TextButton(onClick = { details = true }, modifier = Modifier.heightIn(min = 48.dp).testTag("entitlements-quota-details")) { Text("额度详情 ›") }
        }
    }
    if (details) AlertDialog(
        onDismissRequest = { details = false }, containerColor = theme.surface,
        title = { Text("额度详情", color = theme.text) },
        text = {
            Column(Modifier.heightIn(max = 360.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("AI 调音师与 AI 灵感配色共用", color = theme.text, fontSize = 14.sp)
                if (available != null) Text("账户总额度 $accountTotal 次 · 受每日/每月用量上限约束，当前实际可用 $available 次",
                    color = theme.muted, fontSize = 13.sp)
                else if (statusHint != null) Text(statusHint, color = theme.muted, fontSize = 13.sp)
                if (quotaState.dailyRemaining != null && quotaState.monthlyRemaining != null && quotaState.entitled && quotaState.remoteEnabled) {
                    Text("今日可用余 ${quotaState.dailyRemaining} 次 · 本月可用余 ${quotaState.monthlyRemaining} 次",
                        color = theme.muted, fontSize = 13.sp)
                }
                if (effectivePromo > 0) Text(
                    "含活动额度 $effectivePromo 次（计入账户总额度，仍受每日/每月可用上限约束）· ${dateLabel(account.promoExpiresAtMs)} 到期",
                    color = theme.muted, fontSize = 13.sp)
                if (quotaState.syncError.isNotBlank()) {
                    Text(if (quotaState.verifiedAtMs > 0L) "上次确认：${dateLabel(quotaState.verifiedAtMs)} · ${quotaState.syncError}"
                        else quotaState.syncError, color = theme.danger, fontSize = 13.sp)
                }
            }
        },
        confirmButton = { TextButton(onClick = { details = false }) { Text("完成") } },
    )
}

private fun dateLabel(time: Long): String =
    if (time > 0L) DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(time)) else "—"

private fun period(active: Boolean, lifetime: Boolean, ends: Long): String = when {
    !active -> "未解锁"
    lifetime || ends == 0L -> "已解锁 · 永久"
    else -> "有效至 ${dateLabel(ends)}"
}

private fun redemptionNotice(reply: JSONObject, receipt: CardReceipt?, account: ProEntitlementRecord): String {
    if (receipt == null) return "兑换成功，权益已更新"
    if (reply.optBoolean("replayed")) return "已确认本次兑换 · ${receipt.title}"
    return buildList {
        add("兑换成功 · ${receipt.title}")
        if (receipt.calls > 0) add("获得 AI 通用次数 ${receipt.calls} 次")
        if (receipt.scope == "stage_pro") {
            add("仅更新舞台导演测试资格，不会升级为永久听屿 Pro")
        } else if (receipt.scope == "full_pro" && account.hasStagePro()) {
            add("舞台导演 " + period(true, account.stageProExpiresAtMs == -1L, account.stageProExpiresAtMs))
        }
        if (receipt.type != "ai_topup" && receipt.scope != "stage_pro") {
            if (receipt.scope != "hifi_pro") add("音效 Pro ${period(account.isCurrentlyPro(), account.isLifetime, account.proExpiresAtMs)}")
            if (receipt.scope != "sound_pro") add("Hi-Fi Pro ${period(account.isCurrentlyHifiPro(), account.hifiIsLifetime, account.hifiExpiresAtMs)}")
        }
    }.joinToString(" · ")
}
