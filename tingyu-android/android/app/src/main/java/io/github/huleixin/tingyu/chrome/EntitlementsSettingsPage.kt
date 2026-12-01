package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.pro.ProAuthManager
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
        scope == "full_pro" -> "音效 Pro 和 Hi-Fi Pro"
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

@Composable
internal fun EntitlementsSettingsPage(onClose: () -> Unit) {
    val context = LocalContext.current
    val palette = LocalInterfacePalette.current
    val theme = settingsFlowTheme()
    val manager = remember(context) { ProAuthManager(context.applicationContext) }
    val store = remember(context) { ProAuthStore(context.applicationContext) }
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val quotaState by ProAuthManager.sharedAiState.collectAsState()
    var account by remember { mutableStateOf(ProAuthManager.entitlementState.value) }
    var busy by remember { mutableStateOf(false) }
    var quotaRefreshing by remember { mutableStateOf(true) }
    var code by remember { mutableStateOf("") }
    var notice by remember { mutableStateOf("") }
    var isError by remember { mutableStateOf(false) }
    var recovery by remember { mutableStateOf("") }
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
                    if (reply.optBoolean("ok")) account = manager.getEntitlementSnapshot()
                }
            }
            async { refreshQuota() }
            async { loadHistory() }
        }
    }

    LaunchedEffect(manager) {
        syncAll()
    }

    fun perform(action: suspend () -> JSONObject, onSuccess: suspend (JSONObject) -> Unit) {
        if (busy) return
        busy = true
        isError = false
        notice = ""
        scope.launch {
            try {
                val reply = action()
                if (reply.optBoolean("ok")) {
                    account = store.loadEntitlement()
                    recovery = reply.optString("recoveryCode")
                    onSuccess(reply)
                } else {
                    isError = true
                    notice = reply.optString("message").ifBlank { "操作失败，请稍后重试" }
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
                    EntitlementGroup("我的权益", theme) {
                        val proActive = account.isCurrentlyPro()
                        EntitlementLine("音效 Pro", "官方声境鲜明模式", period(proActive, account.isLifetime, account.proExpiresAtMs), theme, available = proActive)
                        HorizontalDivider(color = theme.line)
                        val hifiActive = account.isCurrentlyHifiPro()
                        EntitlementLine("Hi-Fi Pro", "USB 独占、Bit-Perfect、原生采样率和硬件音量", period(hifiActive, account.hifiIsLifetime || account.isInternalTester, account.hifiExpiresAtMs), theme, available = hifiActive)
                    }
                    EntitlementGroup("AI 通用权益", theme) {
                        SharedAiQuotaSummary(account = account, quotaState = quotaState, refreshing = quotaRefreshing, theme = theme)
                    }
                }
                val tools: @Composable () -> Unit = {
                    EntitlementGroup("卡密兑换", theme) {
                        OutlinedTextField(code, { code = it.take(64) }, Modifier.fillMaxWidth(), enabled = !busy,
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
                            Text("请保存换机恢复码", color = theme.muted, fontSize = 12.sp)
                            Text(recovery, color = theme.text, fontSize = 15.sp)
                            TextButton(onClick = { clipboard.setText(AnnotatedString(recovery)) }) { Text("复制恢复码") }
                        }
                        TextButton(enabled = !busy, onClick = { accountAction = "manage" }) {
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
        if (accountAction.isNotBlank()) {
            EntitlementAccountDialog(accountAction, account.deviceToken.isNotBlank(),
                onDismiss = { accountAction = "" }, onChoose = { accountAction = it },
                onConfirm = { action, input ->
                    accountAction = ""
                    perform({
                        when (action) {
                            "reset" -> manager.resetRecoveryCode()
                            "unbind" -> manager.unbindCurrentDevice()
                            else -> manager.recoverAccount(input)
                        }
                    }) {
                        notice = when (action) {
                            "reset" -> "已生成新的恢复码"
                            "unbind" -> "本设备已解绑"
                            else -> "已恢复已有权益"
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
    Column(Modifier.fillMaxWidth().background(theme.card, RoundedCornerShape(16.dp)).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, color = theme.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        content()
    }
}

@Composable
private fun EntitlementLine(title: String, subtitle: String, status: String, theme: TyPanelTheme, available: Boolean? = null) {
    val stateInk = when (available) {
        true -> LocalInterfacePalette.current.ordinary.success.ink
        false -> theme.muted
        null -> theme.accent
    }
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
            Text(title, color = theme.text, fontSize = 14.sp)
            Text(subtitle, color = theme.muted, fontSize = 12.sp)
        }
        Text(status, color = stateInk, fontSize = 12.sp)
    }
}

@Composable
private fun EntitlementAccountDialog(action: String, bound: Boolean, onDismiss: () -> Unit,
                                     onChoose: (String) -> Unit, onConfirm: (String, String) -> Unit) {
    var input by remember(action) { mutableStateOf("") }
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
    AlertDialog(onDismissRequest = onDismiss, title = { Text(title) }, text = {
        when (mode) {
            "reset" -> Text("生成新的恢复码后，旧恢复码将失效。")
            "unbind" -> Text("解绑后，本设备需要恢复码才能重新使用已有权益。")
            else -> OutlinedTextField(input, { input = it.take(64) }, singleLine = true, label = { Text("恢复码") })
        }
    }, confirmButton = {
        Button(enabled = mode != "recover" || input.trim().length >= 10, onClick = { onConfirm(mode, input.trim()) }) { Text("确认") }
    }, dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } })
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
    if (quotaState.hasConfirmedQuota && available != null && accountTotal > available) {
        Text(
            "账户总额度 $accountTotal 次 · 受每日/每月用量上限约束，当前实际可用 $available 次",
            color = theme.muted,
            fontSize = 12.sp,
        )
    }
    if (quotaState.dailyRemaining != null && quotaState.monthlyRemaining != null && quotaState.entitled && quotaState.remoteEnabled) {
        Text(
            "今日可用余 ${quotaState.dailyRemaining} 次 · 本月可用余 ${quotaState.monthlyRemaining} 次",
            color = theme.muted,
            fontSize = 12.sp,
        )
    }
    Text("AI 调音师与 AI 灵感配色共用", color = theme.muted, fontSize = 13.sp)
    if (effectivePromo > 0) {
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
    else -> "至 ${dateLabel(ends)}"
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
