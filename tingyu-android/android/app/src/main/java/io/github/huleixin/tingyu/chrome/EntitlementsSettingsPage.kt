package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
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
private data class CardReceipt(val id: String, val time: Long, val type: String, val scope: String, val calls: Int) {
    val title: String get() = when {
        type == "ai_topup" -> "AI 通用次数补充"
        type == "internal_test" -> "内测权益"
        scope == "rear_quality" -> "背屏画质 Pro · 永久"
        scope == "full_pro" -> if (type == "full_yearly" || type == "full_lifetime") "全功能 Pro · 音效、Hi-Fi 与背屏画质" else "音效 Pro 和 Hi-Fi Pro"
        scope == "hifi_pro" -> "Hi-Fi Pro"
        else -> "音效 Pro"
    }
    companion object {
        fun read(raw: JSONObject?) = raw?.takeIf { it.optLong("redeemedAt") > 0L }?.let {
            CardReceipt(it.optString("id"), it.optLong("redeemedAt"), it.optString("cardType"),
                it.optString("entitlementScope"), it.optInt("aiCallsGranted"))
        }
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
internal fun EntitlementsSettingsPage(onClose: () -> Unit, onRearQualityAcquired: (() -> Unit)? = null, managerOverride: ProAuthManager? = null, initialPurchaseId: String? = null) {
    val context = LocalContext.current
    val palette = LocalInterfacePalette.current
    val theme = settingsFlowTheme()
    val manager = remember(context, managerOverride) { managerOverride ?: ProAuthManager(context.applicationContext) }
    val store = remember(context) { ProAuthStore(context.applicationContext) }
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val quotaState by ProAuthManager.sharedAiState.collectAsState()
    var account by remember { mutableStateOf(ProAuthManager.entitlementState.value) }
    val bundledCatalog = remember(context) { ProCatalog.bundled(context) }
    var catalog by remember(manager, bundledCatalog) { mutableStateOf(ProCatalog.parse(manager.cachedProducts(), bundledCatalog) ?: bundledCatalog) }
    var purchaseId by rememberSaveable(initialPurchaseId) { mutableStateOf(initialPurchaseId ?: if (onRearQualityAcquired != null) "rear-life" else null) }
    var redeemFocus by remember { mutableStateOf(false) }
    val redeemRequester = remember { FocusRequester() }
    val redeemPosition = remember { BringIntoViewRequester() }
    val currentEntitlement by ProAuthManager.entitlementState.collectAsState()
    LaunchedEffect(currentEntitlement) { account = currentEntitlement }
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
    var quotaRefreshing by remember { mutableStateOf(true) }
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
    var more by remember { mutableStateOf(false) }

    DisposableEffect(store) {
        val listener = store.observeEntitlement { account = store.loadEntitlement() }
        onDispose { store.stopObservingEntitlement(listener) }
    }

    suspend fun loadHistory(append: Boolean = false) {
        if (account.deviceToken.isBlank()) {
            receipts = emptyList()
            more = false
            historyError = false
            return
        }
        historyBusy = true
        try {
            val last = receipts.lastOrNull().takeIf { append }
            val reply = manager.listRedemptions(last?.time ?: 0L, last?.id.orEmpty())
            historyError = !reply.optBoolean("ok")
            val rows = reply.optJSONArray("receipts")
            if (!historyError && rows != null) {
                val batch = (0 until rows.length()).mapNotNull { CardReceipt.read(rows.optJSONObject(it)) }
                receipts = if (append) (receipts + batch).distinctBy { it.id } else batch
                more = reply.optBoolean("hasMore")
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

    suspend fun syncAll() {
        val (loaded, _) = manager.loadInitialAuthoritativeState()
        account = loaded
        coroutineScope {
            if (loaded.deviceToken.isNotBlank()) {
                async {
                    val reply = manager.refreshStatus()
                    if (reply.optBoolean("ok")) {
                        account = manager.getEntitlementSnapshot()
                    }
                }
            }
            async { ProCatalog.parse(manager.readProducts(), bundledCatalog)?.let { catalog = it } }
            async { refreshQuota() }
            async { loadHistory() }
        }
    }

    LaunchedEffect(manager) {
        syncAll()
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
                    notice = if (accountOperation) recoveryErrorMessage(reply.optString("code"))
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
    val redeem: () -> Unit = {
        if (code.isNotBlank()) {
            keyboard?.hide()
            val submitted = code
            perform({ manager.redeemCard(submitted) }) { reply ->
                code = ""
                val receipt = CardReceipt.read(reply.optJSONObject("receipt"))
                if (receipt != null) receipts = (listOf(receipt) + receipts).distinctBy { it.id }.sortedByDescending { it.time }
                notice = redemptionNotice(reply, receipt, account)
                refreshQuota()
                loadHistory()
            }
        }
    }

    MaterialTheme(colorScheme = interfaceMaterialScheme(palette, MaterialTheme.colorScheme)) {
        SettingsFullScreenFrame(theme, "权益与兑换", "", onClose, actions = {
            TextButton(enabled = !busy && !historyBusy && !quotaRefreshing, onClick = {
                scope.launch { syncAll() }
            }) { Text(if (quotaRefreshing) "同步中…" else "刷新") }
        }) {
            BoxWithConstraints(Modifier.fillMaxWidth()) {
                val details: @Composable () -> Unit = {
                    EntitlementGroup("我的权益", theme, trailing = {
                        TextButton(onClick = { purchaseId = "" }) {
                            Text("价格与购买 ›")
                        }
                    }) {
                        val proActive = account.isCurrentlyPro()
                        EntitlementLine("音效 Pro", "高级音效与个性化调音", period(proActive, account.isLifetime, account.proExpiresAtMs), theme, available = proActive)
                        HorizontalDivider(color = theme.line)
                        val hifiActive = account.isCurrentlyHifiPro()
                        EntitlementLine("Hi-Fi Pro", "USB 独占、Bit-Perfect、原生采样率和硬件音量", period(hifiActive, account.hifiIsLifetime || account.isInternalTester, account.hifiExpiresAtMs), theme, available = hifiActive)
                        HorizontalDivider(color = theme.line)
                        val rearActive = account.hasRearQuality()
                        val rearStatus = if (account.rearQualitySource.startsWith("legacy") && rearActive) "已获赠 · 永久"
                            else period(rearActive, account.hasPermanentRearQuality(), account.rearQualityExpiresAtMs)
                        EntitlementLine("背屏画质 Pro", "手动锁定原画或省电", rearStatus, theme, available = rearActive,
                            purchase = if (rearActive || catalog.channels["rear"]?.enabled == false) null else catalog.product("rear-life")?.let { product ->
                                { TextButton(onClick = { purchaseId = product.id }) { Text("${product.price} 永久 ›") } }
                            })
                    }
                    EntitlementGroup("AI 通用权益", theme, trailing = {
                        TextButton(onClick = { purchaseId = "ai-5" }) { Text("购买次数 ›") }
                    }) {
                        SharedAiQuotaSummary(account = account, quotaState = quotaState, refreshing = quotaRefreshing, theme = theme)
                    }
                }
                val tools: @Composable () -> Unit = {
                    EntitlementGroup("卡密兑换", theme) {
                        OutlinedTextField(code, { code = it.take(64) }, Modifier.fillMaxWidth().focusRequester(redeemRequester).bringIntoViewRequester(redeemPosition), enabled = !busy,
                            singleLine = true, label = { Text("输入卡密") }, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                            keyboardActions = KeyboardActions(onDone = { redeem() }))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(enabled = !busy, onClick = { code = clipboard.getText()?.text.orEmpty().trim().take(64) }) { Text("粘贴") }
                            Button(onClick = redeem, enabled = code.isNotBlank() && !busy, modifier = Modifier.weight(1f)) {
                                Text(if (busy) "处理中…" else "立即兑换")
                            }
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
                        TextButton(enabled = !busy, onClick = { notice = ""; isError = false; accountAction = "manage" }) {
                            Text(if (account.deviceToken.isBlank()) "使用恢复码找回权益" else "管理设备及恢复码")
                        }
                    }
                    EntitlementGroup("兑换记录", theme) {
                        if (receipts.isEmpty()) Text(when {
                            historyBusy -> "正在读取"
                            historyError -> "暂时无法读取兑换记录"
                            else -> "暂无兑换记录"
                        }, color = theme.muted, fontSize = 13.sp)
                        receipts.forEach { entry ->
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
                if (maxWidth >= 720.dp) {
                    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) { details() }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) { tools() }
                    }
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) { details(); tools() }
                }
            }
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
                onCopyRecovery = { if (recovery.isNotBlank()) copyRecoveryCode(context, recovery) },
                onDismiss = { if (!busy) { accountAction = ""; notice = ""; isError = false } },
                onChoose = { accountAction = it; notice = ""; isError = false },
                onConfirm = { action, input ->
                    perform({
                        when (action) {
                            "reset" -> manager.resetRecoveryCode()
                            "unbind" -> manager.unbindCurrentDevice(expectedRecoveryRevision = confirmedRecoveryRevision)
                            else -> manager.recoverAccount(input)
                        }
                    }, accountOperation = true) { reply ->
                        accountAction = ""
                        notice = when (action) {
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
private fun EntitlementGroup(title: String, theme: TyPanelTheme, trailing: (@Composable () -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().background(theme.card, RoundedCornerShape(16.dp)).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(title, Modifier.weight(1f), color = theme.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            trailing?.invoke()
        }
        content()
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
                                     onCopyRecovery: () -> Unit = {}, onDismiss: () -> Unit,
                                     onChoose: (String) -> Unit, onConfirm: (String, String) -> Unit) {
    var input by remember(action) { mutableStateOf("") }
    var visible by remember(action) { mutableStateOf(false) }
    var saved by remember(action) { mutableStateOf(false) }
    var submitting by remember(action) { mutableStateOf(false) }
    // Busy is set synchronously at the actual host entry; guard any repeated callback before recomposition.
    LaunchedEffect(busy, error) { if (!busy) submitting = false }
    if (action == "manage" && bound) {
        AlertDialog(onDismissRequest = onDismiss, title = { Text("设备及恢复码") }, text = {
            Column {
                TextButton(onClick = { onChoose("recover") }) { Text("使用恢复码") }
                TextButton(onClick = { onChoose("reset") }) { Text("重置恢复码") }
                TextButton(onClick = { onChoose("unbind") }) { Text("解绑本设备") }
            }
        }, confirmButton = { TextButton(onClick = onDismiss) { Text("关闭") } })
        return
    }
    val mode = if (action == "manage") "recover" else action
    val title = when (mode) { "reset" -> "重置恢复码"; "unbind" -> "解绑本设备"; else -> "使用恢复码找回权益" }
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
private fun SharedAiQuotaSummary(
    account: ProEntitlementRecord,
    quotaState: SharedAiQuotaSnapshot,
    refreshing: Boolean,
    theme: TyPanelTheme,
) {
    val effectivePromo = account.effectivePromoCallsRemaining()
    val accountTotal = if (account.deviceToken.isNotBlank()) account.effectiveAiCallsRemaining() else quotaState.accountTotalQuota
    val available = quotaState.availableQuota
    val primaryText = when {
        quotaState.hasConfirmedQuota && available != null -> "当前可用 $available 次"
        quotaState.status == SharedAiQuotaStatus.UNAVAILABLE ->
            if (!quotaState.remoteEnabled && quotaState.entitled) "云端 AI 服务暂未开放"
            else if (quotaState.entitled) "当前可用 0 次"
            else "暂未取得额度"
        refreshing -> "正在确认当前可用次数…"
        quotaState.syncError.isNotBlank() -> "可用次数暂未同步 · 请点击右上角刷新"
        else -> "正在确认当前可用次数…"
    }
    Text(primaryText, color = theme.text, fontSize = 15.sp)
    Text("AI 调音师与 AI 灵感配色共用", color = theme.muted, fontSize = 13.sp)
    var details by remember { mutableStateOf(false) }
    if (quotaState.hasConfirmedQuota) TextButton(onClick = { details = !details }) { Text(if (details) "收起额度详情" else "查看额度详情") }
    if (details) {
        Text(
            "账户总额度 $accountTotal 次 · 受每日/每月用量上限约束，当前实际可用 $available 次",
            color = theme.muted,
            fontSize = 12.sp,
        )
    }
    if (details && quotaState.dailyRemaining != null && quotaState.monthlyRemaining != null && quotaState.entitled && quotaState.remoteEnabled) {
        Text(
            "今日可用余 ${quotaState.dailyRemaining} 次 · 本月可用余 ${quotaState.monthlyRemaining} 次",
            color = theme.muted,
            fontSize = 12.sp,
        )
    }
    if (details && effectivePromo > 0) {
        Text(
            "含活动额度 $effectivePromo 次（计入账户总额度，仍受每日/每月可用上限约束）· ${dateLabel(account.promoExpiresAtMs)} 到期",
            color = theme.muted,
            fontSize = 12.sp,
        )
    }
    if (quotaState.status == SharedAiQuotaStatus.STALE_SYNC_ERROR && quotaState.syncError.isNotBlank()) {
        Text(
            "上次确认：${dateLabel(quotaState.verifiedAtMs)} · ${quotaState.syncError}",
            color = theme.danger,
            fontSize = 12.sp,
        )
    }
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
        if (receipt.type != "ai_topup") {
            if (receipt.scope != "hifi_pro") add("音效 Pro ${period(account.isCurrentlyPro(), account.isLifetime, account.proExpiresAtMs)}")
            if (receipt.scope != "sound_pro") add("Hi-Fi Pro ${period(account.isCurrentlyHifiPro(), account.hifiIsLifetime, account.hifiExpiresAtMs)}")
        }
    }.joinToString(" · ")
}
