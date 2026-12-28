package io.github.huleixin.tingyu.chrome

import android.text.format.Formatter
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.stagepro.StageProPackManager
import io.github.huleixin.tingyu.stagepro.StageProRuntime
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject

// Real built-in names used by the Pixi registry; no remote styles are accepted here.
internal val stageProBuiltinLabels = linkedMapOf(
    "classic" to "流光", "claddagh" to "回环", "monet" to "莫奈", "nebbia" to "雾笺", "still" to "静止",
    "cadenza" to "心象", "cappella" to "群唱", "diorama" to "镜台", "fume" to "浮名", "hanabi" to "花火",
    "lumiere" to "绘光", "machi" to "町景", "metaphor" to "隐喻", "partita" to "云阶", "pendolo" to "时计",
    "sonnet" to "商籁", "tempera" to "凝彩", "tilt" to "倾诉", "tune" to "调谐", "miro" to "米偌",
)
private val stageProWorkshopLabels=linkedMapOf("ext:cloudy.huanjing" to "换景 · 工坊","ext:zilux.pixel-journey" to "像素旅途 · 工坊","ext:folium.moonfall" to "月落星阶 · 工坊","ext:wjk.sweet-lyrics" to "甜甜歌词 · 工坊","ext:tingyu.hz52" to "52Hz · 工坊","ext:tingyu.iron-time" to "IronTime · 工坊","ext:tingyu.word-tide" to "字潮 · 工坊","ext:tingyu.vinyl" to "黑胶唱片 · 工坊")
private fun stageProOptions(labels: Map<String, String>) = labels.map { TySettingOption(it.key, it.value) }
private fun JSONArray?.stageProObjects(): List<JSONObject> =
    if (this == null) emptyList() else List(length(), ::optJSONObject).filterNotNull()
private fun JSONArray?.stageProStrings(): Set<String> =
    if (this == null) emptySet() else List(length()) { optString(it) }.filter(String::isNotBlank).toSet()
private data class StageDialog(
    val title: String,
    val mode: String,
    val id: String = "",
    val initialName: String = "",
    val styles: Set<String> = emptySet(),
    val excluded: Set<String> = emptySet(),
    val targetStyle: String = "",
)

@Composable
internal fun StageProSettingsPage(
    route: String,
    onClose: () -> Unit,
    onEntitlements: () -> Unit,
) {
    val theme = settingsFlowTheme()
    val context = LocalContext.current.applicationContext
    val grant by ProAuthManager.entitlementState.collectAsState()
    val args = remember(route) { runCatching { JSONObject(route) }.getOrDefault(JSONObject()) }
    val screen = if (args.optString("screen") == "rear") "rear" else "front"
    val section = args.optString("section", "resources")
    val resourceManager = remember(context) { StageProPackManager.get(context) }
    LaunchedEffect(context, grant.accountId) {
        if (!grant.hasStagePro() && grant.deviceToken.isNotBlank() && grant.isCurrentlyPro() && grant.isCurrentlyHifiPro()) {
            ProAuthManager(context).refreshLegacyStagePro()
        }
    }
    val title = when (section) {
        "pools" -> "自定义舞台池"
        "presets" -> "我的预设"
        else -> "舞台工坊"
    }
    if (section == "pools" || section == "presets") {
        SettingsFullScreenFrame(theme, title, "", onClose) {
            StageProControls(theme, screen, section, args.optString("style"), args.optJSONObject("baseParams"))
        }
        return
    }
    val entitled = grant.hasStagePro()
    LaunchedEffect(entitled) { if (entitled) resourceManager.loadLocal() }
    val workshop = remember(context) { io.github.huleixin.tingyu.workshop.WorkshopStore.get(context) }
    val workshopState by workshop.state.collectAsState()
    val maySelect = args.optJSONObject("baseParams")?.optInt("stageWorkshopManual") == 1
    val workshopScope = rememberCoroutineScope()
    val lifecycleState by LocalLifecycleOwner.current.lifecycle.currentStateFlow.collectAsState()
    val rendering = LocalChromeRendering.current && lifecycleState.isAtLeast(Lifecycle.State.RESUMED)
    var tab by rememberSaveable(screen) { mutableStateOf("discover") }
    var detailId by rememberSaveable(screen) { mutableStateOf<String?>(null) }
    val discoverScroll = rememberScrollState()
    val mineScroll = rememberScrollState()
    val detailScroll = rememberScrollState()
    LaunchedEffect(detailId) { if (detailId != null) detailScroll.scrollTo(0) }
    val configured = workshopState.optBoolean("configured")
    val refreshing = workshopState.optJSONArray("jobs").stageProObjects()
        .any { it.optString("id") == "@catalog" && it.optString("phase") == "checking" }
    val expiry = workshopState.optLong("catalogExpiresAt", 0L)
    // Re-entry and resume refresh only an expired or missing signed catalogue. A
    // failed refresh leaves the cached catalogue visible; no immediate retry loop.
    LaunchedEffect(rendering, configured) {
        if (rendering && configured && !refreshing &&
            (!workshopState.optBoolean("catalogFresh") || expiry <= System.currentTimeMillis())) {
            workshop.refresh()
        }
    }
    val back = { if (detailId != null) detailId = null else onClose() }
    SettingsFullScreenFrame(theme, if(detailId!=null) "舞台详情" else title, "", back,
        contentTopPadding = if(detailId!=null) 24.dp else 4.dp,
        providedScrollState = if(detailId != null) detailScroll else if(tab == "discover") discoverScroll else mineScroll,
        actions = {
            if (detailId == null) {
                if (refreshing) Box(Modifier.size(44.dp).semantics { contentDescription = "正在刷新舞台目录" },
                    contentAlignment = androidx.compose.ui.Alignment.Center) {
                    CircularProgressIndicator(Modifier.size(20.dp),color=theme.accent,strokeWidth=2.dp)
                } else ChromeButton("刷新舞台目录",enabled=configured,onClick={workshop.refresh(force = true)}) {
                    PageIcon("refresh-cw", theme.text, Modifier.size(21.dp))
                }
            }
        }) {
        StageWorkshopContent(theme, screen, maySelect, workshopState, tab, {tab=it}, detailId, {detailId=it},
            command = { op, id, key, value ->
                when(op) {
                    "refresh" -> workshop.refresh(force = true)
                    "install" -> workshop.install(id)
                    "cancel" -> workshop.cancel(id)
                    "remove" -> workshop.remove(id)
                    "select" -> if (maySelect) { workshopScope.launch { workshop.select(screen,id) }; Unit } else Unit
                    "clear" -> { workshopScope.launch { workshop.clear(screen) }; Unit }
                    "parameter" -> if (key != null && value != null) { workshopScope.launch { workshop.parameter(screen,id,key,value) }; Unit } else Unit
                    else -> Unit
                }
            }, onEntitlements = onEntitlements, builtInResources = {
                StageProResources(theme, entitled, resourceManager, onEntitlements)
            })
    }
}

@Composable
private fun StageProControls(
    theme: TyPanelTheme,
    screen: String,
    section: String,
    visibleStyle: String,
    baseParams: JSONObject?,
) {
    val context = LocalContext.current.applicationContext
    val manager = remember(context) { StageProPackManager.get(context) }
    val pack by manager.state.collectAsState()
    var state by remember(context) { mutableStateOf(StageProRuntime.snapshot(context)) }
    var dialog by remember { mutableStateOf<StageDialog?>(null) }
    var error by remember { mutableStateOf("") }
    var pending by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val updates = remember { Mutex() }
    val profile = state.optJSONObject("screens")?.optJSONObject(screen) ?: JSONObject()
    val output = state.optJSONObject("outputs")?.optJSONObject(screen) ?: JSONObject()
    val entitled = state.optBoolean("entitled")
    val enhanced = entitled && pack.installedRevision != null
    val currentStyle = visibleStyle.takeIf(stageProBuiltinLabels::containsKey)
        ?: output.optString("stage").ifBlank { profile.optString("style", "classic") }
    val pools = state.optJSONArray("pools").stageProObjects().filter { it.optString("screen", screen) == screen }
    val presets = state.optJSONArray("presets").stageProObjects().filter { it.optString("screen", screen) == screen }
    val supported = state.optJSONObject("supportedStyles")?.optJSONArray(screen)
    val allowedKeys = supported?.stageProStrings() ?: stageProBuiltinLabels.keys
    val availableStyles = stageProBuiltinLabels.filterKeys { it in allowedKeys }
    val workshopKeys=state.optJSONObject("workshopSupportedStyles")?.optJSONArray(screen).stageProStrings()
    val poolAvailableStyles=availableStyles+stageProWorkshopLabels.filterKeys{it in workshopKeys}
    val currentWorkshop=output.optString("workshopStageId").takeIf{it in stageProWorkshopLabels}
    val receivedRevision = remember { longArrayOf(-1L) }
    val receivedFingerprint = remember { arrayOf("") }
    fun receive(next: JSONObject) {
        val revision = next.optLong("revision", -1L)
        if (revision < receivedRevision[0]) return
        receivedRevision[0] = revision
        // Do not recompose the entire settings panel for live per-frame modulation values.
        val stamp = buildString {
            listOf("screens", "pools", "presets", "supportedStyles", "workshopSupportedStyles", "rearNativeModulationSupported", "entitled", "installed").forEach {
                append(next.opt(it)).append('|')
            }
            val outputs = next.optJSONObject("outputs")
            listOf("front", "rear").forEach { name ->
                val out = outputs?.optJSONObject(name)
                append(out?.optString("stage")).append('|').append(out?.optString("workshopStageId")).append('|').append(out?.optString("reason")).append('|')
            }
        }
        if (stamp != receivedFingerprint[0]) {
            receivedFingerprint[0] = stamp
            state = next
        }
    }
    DisposableEffect(context) {
        val observer = StageProRuntime.listen { next -> scope.launch { receive(next) } }
        receive(StageProRuntime.snapshot(context))
        onDispose { observer.close() }
    }
    LaunchedEffect(entitled) { if (entitled) manager.loadLocal() }
    LaunchedEffect(pack.phase, pack.installedRevision, pack.smartEnabled) {
        receive(StageProRuntime.snapshot(context))
    }

    fun submit(op: String, vararg entries: Pair<String, Any?>, onSuccess: (() -> Unit)? = null) {
        if (pending) return
        pending = true
        error = ""
        val request = JSONObject().put("op", op).put("screen", screen)
        entries.forEach { (key, value) -> request.put(key, value ?: JSONObject.NULL) }
        scope.launch {
            val result = withContext(Dispatchers.IO) {
                updates.withLock { runCatching { StageProRuntime.action(context, request) } }
            }
            pending = false
            val reply = result.getOrNull()
            error = when {
                result.isFailure -> "未能保存舞台设置，请重试。"
                reply == null -> "未能保存舞台设置，请重试。"
                else -> when (reply.optString("error")) {
        "not_entitled" -> "此功能需要舞台导演权益。"
                    "incompatible_preset", "unsupported_style" -> "当前屏幕不支持此舞台或预设。"
                    "name_required" -> "请填写名称。"
                    "duplicate_name" -> "同一屏幕已存在同名预设。"
                    "preset_limit" -> "每个屏幕最多保存 48 条预设。"
                    "name_too_long" -> "名称最长 64 个字符。"
                    "resources_unavailable" -> "舞台资源暂不可用，请确认下载状态。"
                    "unfinished_tuning" -> "请先完成或取消调整，再保存预设。"
                    "" -> ""
                    else -> "未能应用该设置，请检查名称、舞台范围和权益。"
                }
            }
            if (error.isBlank() && reply != null) {
                receive(reply)
                onSuccess?.invoke()
            }
        }
    }

    if (section == "pools" && enhanced) {
        SettingsGroup(theme, "舞台池") {
            SettingsAction(theme, "新建舞台池", icon = "plus") {
                dialog = StageDialog("新建舞台池", "pool", styles = availableStyles.keys.toSet())
            }
            pools.filter { it.optString("id") != "default" }.forEach { pool ->
                SettingsDivider(theme)
                SettingsAction(theme, pool.optString("name"), icon = "shuffle") {
                    dialog = StageDialog("编辑舞台池", "pool", pool.optString("id"),
                        pool.optString("name"), pool.optJSONArray("styles").stageProStrings()+pool.optJSONArray("workshopIds").stageProStrings(), pool.optJSONArray("excluded").stageProStrings()+pool.optJSONArray("workshopExcludedIds").stageProStrings())
                }
            }
        }
    }
    if (section == "presets" && enhanced) {
        SettingsGroup(theme, "我的预设") {
            if(currentWorkshop!=null)Text("当前为工坊舞台；请在舞台工坊管理其独立参数。",color=theme.muted,fontSize=13.sp)
            else SettingsAction(theme, "保存当前舞台和参数", icon = "plus") { dialog = StageDialog("新建预设", "preset", targetStyle = currentStyle) }
            presets.forEach { preset ->
                val id = preset.optString("id")
                val name = preset.optString("name")
                val stage = preset.optString("style")
                SettingsDivider(theme)
                SettingsAction(theme, name, hint = stageProBuiltinLabels[stage].orEmpty(),
                    detail = if (id == profile.optString("presetId") && stage == output.optString("stage").ifBlank { profile.optString("style") }) "当前预设" else "") {
                    dialog = StageDialog(name, "preset-actions", id, name)
                }
            }
            if (profile.optString("presetId").isNotBlank()) {
                SettingsDivider(theme)
                SettingsAction(theme, "清除当前舞台的导演参数") { dialog = StageDialog("清除导演参数？", "reset", targetStyle = currentStyle) }
            }
        }
    }
    if (!enhanced) Text("请先下载舞台资源。", color = theme.muted, fontSize = 13.sp)
    if (error.isNotBlank()) Text(error, color = theme.danger, fontSize = 12.sp, modifier = Modifier.padding(top = 12.dp))

    dialog?.let { edit ->
        when (edit.mode) {
            "pool", "preset", "rename" -> StageProEditDialog(edit, if(edit.mode=="pool")poolAvailableStyles else availableStyles, pending, error, screen, onDismiss = { if (!pending) { dialog = null; error = "" } },
                onSave = { name, styles, excluded ->
                    when (edit.mode) {
                        "pool" -> submit("pool-save", "id" to edit.id.takeIf(String::isNotBlank), "name" to name,
                            "styles" to JSONArray(styles.filter{it in stageProBuiltinLabels}), "excluded" to JSONArray(excluded.filter{it in stageProBuiltinLabels}),
                            "workshopIds" to JSONArray(styles.filter{it in stageProWorkshopLabels}),"workshopExcludedIds" to JSONArray(excluded.filter{it in stageProWorkshopLabels}), onSuccess = { dialog = null })
                        "rename" -> submit("preset-rename", "id" to edit.id, "name" to name, onSuccess = { dialog = null })
                        else -> submit("preset-save", "name" to name, "style" to edit.targetStyle,
                            "baseParams" to baseParams?.takeIf { edit.targetStyle == visibleStyle }, onSuccess = { dialog = null })
                    }
                }, onDelete = edit.id.takeIf { edit.mode == "pool" && it.isNotBlank() }?.let { id ->
                    { dialog = StageDialog("删除此舞台池？", "delete-pool", id) }
                })
            "preset-actions" -> AlertDialog(onDismissRequest = { dialog = null }, title = { Text(edit.title) },
                text = {
                    Column {
                        SettingsAction(theme, "应用预设") { submit("preset-apply", "id" to edit.id, onSuccess = { dialog = null }) }
                        SettingsAction(theme, "重命名") { dialog = edit.copy(title = "重命名预设", mode = "rename") }
                        SettingsAction(theme, "用当前舞台覆盖") { dialog = edit.copy(title = "覆盖此预设？", mode = "overwrite", targetStyle = currentStyle) }
                        SettingsAction(theme, "删除预设", danger = true) { dialog = edit.copy(title = "删除此预设？", mode = "delete-preset") }
                        if (error.isNotBlank()) Text(error, color = theme.danger)
                    }
                }, confirmButton = { TextButton(onClick = { dialog = null }) { Text("完成") } })
            else -> AlertDialog(onDismissRequest = { if (!pending) dialog = null }, title = { Text(edit.title) },
                text = { Column {
                    if (edit.targetStyle.isNotBlank()) {
                        Text((if (screen == "rear") "背屏" else "正屏") + " · " + stageProBuiltinLabels[edit.targetStyle].orEmpty())
                    }
                    if (error.isNotBlank()) Text(error, color = theme.danger)
                } },
                confirmButton = { TextButton(enabled = !pending, onClick = {
                    val done = { dialog = null }
                    when (edit.mode) {
                        "delete-pool" -> submit("pool-delete", "id" to edit.id, onSuccess = done)
                        "delete-preset" -> submit("preset-delete", "id" to edit.id, onSuccess = done)
                        "overwrite" -> submit("preset-save", "id" to edit.id, "name" to edit.initialName,
                            "style" to edit.targetStyle, "baseParams" to baseParams?.takeIf { edit.targetStyle == visibleStyle },
                            "overwrite" to true, onSuccess = done)
                        "reset" -> submit("reset-tuning", "style" to edit.targetStyle, onSuccess = done)
                    }
                }) { Text("确认") } },
                dismissButton = { TextButton(enabled = !pending, onClick = { dialog = null; error = "" }) { Text("取消") } })
        }
    }
}

@Composable
private fun StageProEditDialog(
    edit: StageDialog,
    available: Map<String, String>,
    pending: Boolean,
    error: String,
    screen: String,
    onDismiss: () -> Unit,
    onSave: (String, Set<String>, Set<String>) -> Unit,
    onDelete: (() -> Unit)?,
) {
    val theme = settingsFlowTheme()
    var name by remember(edit) { mutableStateOf(edit.initialName) }
    var picked by remember(edit) { mutableStateOf(edit.styles) }
    var excluded by remember(edit) { mutableStateOf(edit.excluded) }
    AlertDialog(onDismissRequest = onDismiss, title = { Text(edit.title) }, text = {
        Column(Modifier.heightIn(max = 380.dp).verticalScroll(rememberScrollState())) {
            if (edit.targetStyle.isNotBlank())
                Text((if (screen == "rear") "背屏" else "正屏") + " · " + stageProBuiltinLabels[edit.targetStyle].orEmpty())
            SettingsInput(theme, "名称", value = name, placeholder = "输入名称", immediate = true) { if (!pending) name = it.take(64) }
            if (error.isNotBlank()) Text(error, color = theme.danger)
            if (edit.mode == "pool") {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(onClick = { picked = available.keys.toSet(); excluded = emptySet() }) { Text("全选") }
                    TextButton(onClick = { picked = emptySet(); excluded = emptySet() }) { Text("取消全选") }
                    TextButton(onClick = { picked = available.keys.toSet(); excluded = emptySet() }) { Text("恢复默认") }
                }
                available.forEach { (style, label) ->
                    SettingsSelect(theme, label,
                        value = if (style in excluded) "excluded" else if (style in picked) "picked" else "off",
                        options = stageProOptions(mapOf("picked" to "参与", "off" to "不选", "excluded" to "排除"))) { choice ->
                        picked = if (choice == "picked") picked + style else picked - style
                        excluded = if (choice == "excluded") excluded + style else excluded - style
                    }
                }
            }
            if (onDelete != null) SettingsAction(theme, "删除此舞台池", danger = true, onClick = onDelete)
        }
    }, confirmButton = {
        TextButton(enabled = !pending && name.isNotBlank() && (edit.mode != "pool" || picked.isNotEmpty()),
            onClick = { onSave(name.trim(), picked, excluded) }) { Text("保存") }
    }, dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } })
}

@Composable
private fun StageProResources(theme: TyPanelTheme, entitled: Boolean, manager: StageProPackManager, onEntitlements: () -> Unit) {
    val context = LocalContext.current
    val state by manager.state.collectAsState()
    val installed = state.installedRevision != null
    val bytes = state.resourceBytes
    val size = bytes?.let { Formatter.formatFileSize(context, it) }
    val busy = state.phase in setOf("checking", "downloading", "verifying", "removing")
    var confirm by remember { mutableStateOf("") }
    SettingsGroup(theme, "资源管理") {
        val summary = when {
            !entitled -> "未解锁"
            state.phase == "checking" -> "正在检查资源"
            state.phase == "downloading" -> "正在下载"
            state.phase == "verifying" -> "安装校验中"
            state.phase == "removing" -> "正在删除"
            state.phase == "removed" -> "资源已删除，权益和预设仍保留"
            state.phase == "canceled" -> "下载已取消，可以继续"
            state.phase == "failed" -> when {
                installed -> "更新未完成，旧资源仍可用"
                state.errorCode == "host_incompatible" -> "此资源不适用于当前版本"
                state.errorCode == "no_space" -> "存储空间不足"
                state.errorCode == "manifest_http_404" -> "当前没有可下载的资源"
                else -> "下载或校验失败，请重试"
            }
            state.phase == "update_available" -> "已下载 · 可更新"
            installed -> "已下载 · 本机占用 " + Formatter.formatFileSize(context, state.localBytes)
            else -> "已解锁 · 未下载"
        }
        Text(summary, color = theme.text, fontSize = 14.sp, modifier = Modifier.padding(top = 12.dp, bottom = 8.dp))
        if (!entitled) SettingsAction(theme, "查看听屿 Pro",
            "听屿 Pro 包含舞台导演与舞台工坊。原有内置舞台、手动选择和随机切换不受影响。", onClick = onEntitlements)
        else {
            if (busy && bytes != null && bytes > 0L && state.phase == "downloading")
                LinearProgressIndicator(progress = { (state.transferredBytes.toFloat() / bytes).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
            else if (busy) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            if (state.phase == "downloading") SettingsAction(theme, "取消下载") { manager.cancel() }
            if (!busy) {
                SettingsAction(theme, if (installed) "检查资源更新" else "检查可下载资源") { manager.refresh() }
                if (size != null && (!installed || state.availableRevision != state.installedRevision)) {
                    SettingsAction(theme, if (installed) "更新资源 · $size" else "下载资源 · $size") { confirm = "download" }
                }
                if (installed) SettingsAction(theme, "删除资源", danger = true) { confirm = "delete" }
            }
        }
    }
    if (confirm.isNotBlank()) AlertDialog(onDismissRequest = { confirm = "" },
        title = { Text(if (confirm == "delete") "删除舞台资源？" else "下载舞台资源？") },
        text = { Text(if (confirm == "delete") "删除后智能舞台暂时不可用，已获得的权益及个人配置会保留。"
                    else "需要下载 ${size.orEmpty()}，只包含舞台匹配规则与资源，不包含可执行代码。") },
        confirmButton = { TextButton(onClick = { val removing = confirm == "delete"; confirm = ""; if (removing) manager.remove() else manager.download() }) {
            Text(if (confirm == "delete") "删除" else "开始下载")
        } },
        dismissButton = { TextButton(onClick = { confirm = "" }) { Text("取消") } })
}

