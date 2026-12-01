package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.pro.SharedAiQuotaStatus
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

// CustomThemeAiSheet.kt — shared signed AI transport; only a selected seed leaves the sheet.
private data class PaletteSuggestion(val name: String, val description: String, val seed: ThemeSeed)
private val inspirations = listOf("莫奈花园", "雨夜都市", "日系奶油", "复古胶片")

@Composable
internal fun CustomThemeAiSheet(onClose: () -> Unit, onOpenEntitlements: () -> Unit, onSelect: (ThemeSeed) -> Unit) {
    val context = LocalContext.current
    val manager = remember(context) { ProAuthManager(context.applicationContext) }
    val quotaState by ProAuthManager.sharedAiState.collectAsState()
    val scope = rememberCoroutineScope()
    val theme = settingsFlowTheme()
    var prompt by remember { mutableStateOf("") }
    var status by remember { mutableStateOf<JSONObject?>(null) }
    var syncing by remember { mutableStateOf(false) }
    var results by remember { mutableStateOf(emptyList<PaletteSuggestion>()) }
    var error by remember { mutableStateOf("") }
    var generating by remember { mutableStateOf(false) }

    suspend fun refresh() {
        syncing = true
        try {
            status = manager.sharedAiStatus()
        } finally {
            syncing = false
        }
    }
    LaunchedEffect(Unit) {
        manager.loadInitialAuthoritativeState()
        refresh()
    }
    val remaining = quotaState.availableQuota
    val supported = quotaState.paletteSupported && (status?.optBoolean("paletteSupported", true) ?: true)
    val remoteEnabled = status?.let { if (it.optBoolean("ok")) it.optBoolean("remoteEnabled") else quotaState.remoteEnabled }
        ?: quotaState.remoteEnabled
    val entitled = status?.let { if (it.optBoolean("ok")) it.optBoolean("entitled") else quotaState.entitled }
        ?: quotaState.entitled
    val enabled = supported && entitled && remoteEnabled && (remaining ?: 0) > 0
    val quotaLabel = when {
        !supported -> "云端配色暂不可用"
        quotaState.status == SharedAiQuotaStatus.UNAVAILABLE -> if (!remoteEnabled && entitled) "云端 AI 暂不可用" else "通用 AI 额度暂不可用"
        quotaState.hasConfirmedQuota && remaining != null ->
            if (quotaState.status == SharedAiQuotaStatus.STALE_SYNC_ERROR) "当前可用 $remaining 次（上次确认 · 同步失败）"
            else "当前可用 $remaining 次"
        syncing -> "正在读取通用 AI 额度"
        quotaState.syncError.isNotBlank() -> "可用次数暂未同步 · 请刷新重试"
        else -> "正在读取通用 AI 额度"
    }
    val canRetry = !generating && manager.hasPendingPaletteRequest(prompt.trim())
    TySheetFrame(theme, "AI 灵感配色", quotaLabel, .91f, onClose) {
        OutlinedTextField(prompt, { prompt = it.take(240) }, Modifier.fillMaxWidth(), minLines = 2, maxLines = 4,
            enabled = !generating, label = { Text("描述你想要的配色") }, placeholder = { Text("例如雨后的街灯和深蓝色天空") })
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            inspirations.take(2).forEach { item -> SuggestionChip(onClick = { prompt = item }, enabled = !generating, label = { Text(item) }) }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            inspirations.drop(2).forEach { item -> SuggestionChip(onClick = { prompt = item }, enabled = !generating, label = { Text(item) }) }
        }
        if ((quotaState.status != SharedAiQuotaStatus.UNCONFIRMED && !enabled) || quotaState.syncError.isNotBlank()) {
            val hintText = when {
                quotaState.status == SharedAiQuotaStatus.STALE_SYNC_ERROR -> quotaState.syncError
                !supported -> "云端配色暂不可用"
                remaining == 0 -> "通用 AI 额度已用完"
                quotaState.syncError.isNotBlank() -> quotaState.syncError
                else -> "当前设备暂无可用的云端 AI 权益"
            }
            Text(hintText, color = theme.muted, fontSize = 13.sp)
            TextButton(enabled = !syncing, onClick = { scope.launch { refresh() } }) { Text(if (syncing) "正在刷新…" else "刷新额度") }
        }
        if (quotaState.hasConfirmedQuota && remaining != null && quotaState.accountTotalQuota > remaining) {
            Text("账户总额度 ${quotaState.accountTotalQuota} 次 · 受每日/每月上限约束，当前可用 $remaining 次",
                color = theme.muted, fontSize = 12.sp)
        }
        TextButton(enabled = !generating, onClick = onOpenEntitlements) { Text("权益与兑换") }
        Button(enabled = (canRetry || enabled && (remaining ?: 0) > 0) && prompt.isNotBlank() && !generating, onClick = {
            if (generating) return@Button
            generating = true
            error = ""
            val description = prompt.trim()
            scope.launch {
                try {
                    val response = manager.generateThemePalettes(description)
                    val proposals = response.optJSONArray("palettes")
                    val parsed = (0 until (proposals?.length() ?: 0).coerceAtMost(3)).mapNotNull { index ->
                        val item = proposals?.optJSONObject(index) ?: return@mapNotNull null
                        val seed = ThemeSeed.parse(item) ?: return@mapNotNull null
                        PaletteSuggestion(item.optString("name").take(18), item.optString("description").take(52), seed)
                    }
                    if (response.optBoolean("ok") && parsed.size == 3) {
                        results = parsed
                    } else {
                        error = response.optString("message").ifBlank { "没有生成有效配色，请重试" }
                    }
                    refresh()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    error = "未收到生成结果。重试会继续使用原请求。"
                } finally {
                    generating = false
                }
            }
        }, modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
            Text(if (generating) "正在生成…" else if (results.isEmpty()) "生成配色" else "重新生成")
        }
        if (error.isNotBlank()) Text(error, color = theme.danger, fontSize = 13.sp)
        results.forEach { suggestion ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp).clip(RoundedCornerShape(12.dp))
                .background(theme.card).chromeClickable(enabled = !generating, role = Role.Button) { onSelect(suggestion.seed) }
                .padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.weight(1f)) {
                    Text(suggestion.name, color = theme.text, fontWeight = FontWeight.SemiBold)
                    Text(suggestion.description, color = theme.muted, fontSize = 12.sp)
                }
                listOf(suggestion.seed.primary, suggestion.seed.secondary, suggestion.seed.accent).filter(String::isNotEmpty).forEach { hex ->
                    Box(Modifier.size(18.dp).background(themeColor(hex), CircleShape))
                }
            }
        }
    }
}
