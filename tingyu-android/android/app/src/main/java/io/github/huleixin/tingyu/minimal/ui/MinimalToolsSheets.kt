package io.github.huleixin.tingyu.minimal.ui

import io.github.huleixin.tingyu.chrome.TingYuMotion

import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.runtime.collectAsState
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import io.github.huleixin.tingyu.minimal.MinimalAiTunerState
import io.github.huleixin.tingyu.minimal.MinimalPlayerCommands
import io.github.huleixin.tingyu.minimal.MinimalProEntitlementState
import io.github.huleixin.tingyu.minimal.MinimalPromoCampaignState
import io.github.huleixin.tingyu.minimal.MinimalQualityOption
import io.github.huleixin.tingyu.minimal.MinimalSourceChannel
import io.github.huleixin.tingyu.minimal.MinimalSourcePlatform
import io.github.huleixin.tingyu.minimal.MinimalToolActions
import io.github.huleixin.tingyu.minimal.MinimalTools
import io.github.huleixin.tingyu.chrome.PageIcon
import io.github.huleixin.tingyu.chrome.SettingsDialog
import io.github.huleixin.tingyu.chrome.settingsFlowTheme
import io.github.huleixin.tingyu.chrome.horizontalSettingSliderGesture
import io.github.huleixin.tingyu.chrome.liquidPanel
import kotlin.math.ln
import kotlin.math.roundToInt

// android/app/src/main/java/io/github/huleixin/tingyu/minimal/ui/MinimalToolsSheets.kt
//
// 原生工具页：音质 / 音频效果器 / 歌曲工具（歌曲·歌词·队列）/ 洛雪音源。第 11 轮。
//
// 与 MinimalQueueSheet 同一架构：状态是 JS store 的只读投影（minimalTools 快照），
// 动作经 `MinimalToolActions` 总线发回 JS 的既有处理器 —— 原生不复制任何业务规则。
//
// 交互约定：
//  · 滑块拖动中只更新本地视觉，拖动中按节流 + 松手终值提交（不打音频线程）；
//  · 拖动中的条目不消费快照更新（否则手指和快照打架）；
//  · 二级跳转（音质 → 效果器/洛雪、歌词工具 → 队列）全部是宿主本地切换，不过 WebView。

// ---- 主题（与队列抽屉同一套听屿墨绿表面色）----

/**
 * 工具页表面色（第 21 轮收编）：实现已上收到 chrome/TyPanelStyle.kt 的 TyPanelTheme，
 * 与二级操作面板、支持面板、队列共用同一份数值。这里保留 ToolsTheme 这个名字，
 * 因为它在极简页里有明确语义（"工具页与队列的表面"），换名只会增加 diff。
 */
internal typealias ToolsTheme = io.github.huleixin.tingyu.chrome.TyPanelTheme

@Composable
internal fun toolsTheme(light: Boolean): ToolsTheme {
    val style = io.github.huleixin.tingyu.chrome.LocalInterfacePalette.current.style
    return io.github.huleixin.tingyu.chrome.TyPanelTheme.of(light, style).copy(
        danger = io.github.huleixin.tingyu.chrome.InterfacePalette(light, style).toolDanger,
    )
}

// ---- 脚手架 ----

@Composable
internal fun ToolsSheetScaffold(
    title: String,
    subtitle: String,
    light: Boolean,
    /**
     * 弹窗最大高度占屏比。第 12 轮起按页面类型给：音质 0.45（内容自适应，通常 35–45%），
     * 歌词工具 0.85，长列表页（效果器 / 洛雪）0.92。内容不足时弹窗收短，超出才滚动 ——
     * 小屏、大字体、手势导航都走同一条约束，不再裁切内容。
     */
    heightFraction: Float,
    onClose: () -> Unit,
    headerExtra: @Composable () -> Unit = {},
    content: @Composable () -> Unit,
) {
    val theme = toolsTheme(light)
    BackHandler(enabled = true) { onClose() }
    // 遮罩已上收到宿主（MinimalSheetScrim，只渐显不滑移）；这里只画底部面板本体。
    //
    // 第 21 轮说明：此处**有意**不复用 chrome/TySheetFrame。工具页的四个页面自带
    // 横向内边距与密集布局，容器再补 20dp 会把卡片挤窄，破坏 MinimalParityTest 的
    // 像素基线。共用的是主题（TyPanelTheme）与运动（TyPanelMotion），容器本体保留。
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize()) {
        val maxSheetHeight = maxHeight * heightFraction
        Column(
            Modifier
                .fillMaxWidth()
                .heightIn(max = maxSheetHeight)
                .liquidPanel("sheet")
                .clip(RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp))
                .background(theme.surface)
                .align(Alignment.BottomCenter),
        ) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(start = 22.dp, end = 12.dp, top = 14.dp, bottom = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(title, color = theme.text, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                    if (subtitle.isNotBlank()) {
                        Spacer(Modifier.height(3.dp))
                        Text(subtitle, color = theme.muted, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
                headerExtra()
                Box(
                    Modifier
                        .size(40.dp)
                        .semantics { contentDescription = "关闭" }
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = onClose,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Canvas(Modifier.size(17.dp)) {
                        val u = size.minDimension / 17f
                        val w = 1.8f * u
                        drawLine(theme.text, Offset(3f * u, 3f * u), Offset(14f * u, 14f * u), w, StrokeCap.Round)
                        drawLine(theme.text, Offset(14f * u, 3f * u), Offset(3f * u, 14f * u), w, StrokeCap.Round)
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
            content()
        }
    }
}

// ---- 通用小组件 ----

@Composable
internal fun ToolsCard(theme: ToolsTheme, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(theme.card)
            .border(1.dp, theme.line, RoundedCornerShape(16.dp))
            .padding(horizontal = 16.dp, vertical = 13.dp),
    ) {
        content()
    }
}

@Composable
internal fun ToolsEntryRow(
    theme: ToolsTheme,
    title: String,
    hint: String,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                enabled = enabled,
                onClick = onClick,
            )
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, color = theme.text, fontSize = 14.5.sp, fontWeight = FontWeight.Medium)
            if (hint.isNotBlank()) {
                Spacer(Modifier.height(2.dp))
                Text(hint, color = theme.muted, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Text("›", color = theme.muted, fontSize = 18.sp)
    }
}

@Composable
internal fun CheckGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val u = size.minDimension / 14f
        val w = 1.9f * u
        drawLine(color, Offset(2.5f * u, 7.5f * u), Offset(5.5f * u, 10.5f * u), w, StrokeCap.Round)
        drawLine(color, Offset(5.5f * u, 10.5f * u), Offset(11.5f * u, 3.5f * u), w, StrokeCap.Round)
    }
}

// ---- 音质页 ----

private val QUALITY_SECTIONS = listOf(
    "conventional" to "常规音质",
    "lossless" to "无损与高解析度",
    "master" to "母带及特色音质",
    "spatial" to "空间音频",
)

private fun currentLabelOf(current: String): String = when (current) {
    "standard" -> "标准"
    "high" -> "高品质"
    "lossless" -> "无损"
    "flac24bit" -> "24bit 无损"
    "hires" -> "Hi-Res"
    "master" -> "母带"
    "jyeffect" -> "高清臻音"
    "atmos" -> "全景声"
    "atmos_plus" -> "全景声 2.0"
    "atmos_master" -> "臻品全景声"
    "sky" -> "沉浸环绕声"
    "vivid" -> "臻音全景声"
    "dolby" -> "杜比全景声"
    else -> ""
}

@Composable
private fun QualityOptionCard(
    option: MinimalQualityOption,
    selected: Boolean,
    enabled: Boolean,
    theme: ToolsTheme,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val active = enabled && option.selectable
    val titleColor = when {
        selected -> theme.accent
        active -> theme.text
        else -> theme.muted.copy(alpha = 0.65f)
    }
    Column(
        modifier
            .heightIn(min = 52.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (selected) theme.accent.copy(alpha = 0.12f) else theme.card)
            .border(
                1.dp,
                if (selected) theme.accent.copy(alpha = 0.55f) else theme.line,
                RoundedCornerShape(12.dp),
            )
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                enabled = active,
                onClick = onClick,
            )
            .padding(horizontal = 12.dp, vertical = 9.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                option.label,
                color = titleColor,
                fontSize = 13.5.sp,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (selected) {
                Spacer(Modifier.width(4.dp))
                CheckGlyph(theme.accent, Modifier.size(13.dp))
            }
        }
        val sub = if (option.availability != "available" && option.availabilityText.isNotBlank()) {
            option.availabilityText
        } else {
            option.subtitle
        }
        if (sub.isNotBlank()) {
            Spacer(Modifier.height(2.dp))
            Text(
                sub,
                color = theme.muted.copy(alpha = if (active) 0.85f else 0.6f),
                fontSize = 10.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun QualityDetailRow(label: String, value: String, theme: ToolsTheme, highlight: Color? = null) {
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            label,
            color = theme.muted,
            fontSize = 12.sp,
            modifier = Modifier.width(72.dp),
        )
        Text(
            value,
            color = highlight ?: theme.text,
            fontSize = 12.sp,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
fun MinimalQualitySheet(
    tools: MinimalTools,
    light: Boolean,
    actions: MinimalToolActions,
    onClose: () -> Unit,
    onOpenEffects: () -> Unit,
    onOpenUsbAudio: () -> Unit = {},
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val usbSnapshot by androidx.compose.runtime.remember(context) {
        io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).snapshot
    }.collectAsState()
    val theme = toolsTheme(light)
    val quality = tools.quality
    var selectedTab by remember { mutableStateOf("quality") }
    var pendingChoiceKey by remember(quality.songTitle, quality.activeChoiceKey) {
        mutableStateOf(quality.activeChoiceKey.ifBlank { "auto" })
    }
    val options = quality.options
    ToolsSheetScaffold(
        title = "音质与音源",
        subtitle = if (selectedTab == "source") {
            "仅对当前播放歌曲生效；切换失败时继续播放原音源"
        } else if (quality.local) {
            "本地或外部音频按原文件播放，不重新编码"
        } else {
            "切换后保留播放位置；可用音质由音源和账号决定"
        },
        light = light,
        heightFraction = if (quality.local && selectedTab == "quality") 0.58f else 0.82f,
        onClose = onClose,
    ) {
        Column(Modifier.fillMaxWidth()) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(theme.card)
                    .border(1.dp, theme.line, RoundedCornerShape(12.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                listOf("quality" to "音质选择", "source" to "音源切换").forEach { (id, label) ->
                    val selected = selectedTab == id
                    val pillBg by animateColorAsState(
                        targetValue = if (selected) theme.accent.copy(alpha = 0.14f) else Color.Transparent,
                        animationSpec = tween(TingYuMotion.ControlColorMs),
                        label = "quality-sheet-tab-bg",
                    )
                    val pillFg by animateColorAsState(
                        targetValue = if (selected) theme.accent else theme.muted,
                        animationSpec = tween(TingYuMotion.ControlColorMs),
                        label = "quality-sheet-tab-fg",
                    )
                    Box(
                        Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(9.dp))
                            .background(pillBg)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) { selectedTab = id }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            label,
                            color = pillFg,
                            fontSize = 13.sp,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                        )
                    }
                }
            }
            AnimatedContent(
                targetState = selectedTab,
                modifier = Modifier.weight(1f, fill = false),
                transitionSpec = {
                    val dir = if (targetState == "source") 1 else -1
                    (slideInHorizontally(TingYuMotion.MiuixSheetSlideOffsetSpring) { it * dir / 6 } + fadeIn(tween(TingYuMotion.ControlFadeMs))) togetherWith
                        (slideOutHorizontally(TingYuMotion.MiuixSheetSlideOffsetSpring) { -it * dir / 6 } + fadeOut(tween(TingYuMotion.ExitFadeMs)))
                },
                label = "quality-sheet-tab-content",
            ) { activeTab ->
                if (activeTab == "source") {
                    SourceSwitchTabContent(
                        quality = quality,
                        pendingChoiceKey = pendingChoiceKey,
                        onSelectChoice = { pendingChoiceKey = it },
                        onConfirm = { actions.sendText("sourceSwitchPick", pendingChoiceKey) },
                        theme = theme,
                    )
                } else {
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (!quality.local) {
                            if (options.isEmpty()) {
                                Text("当前音源没有可手动切换的档位", color = theme.muted, fontSize = 12.sp)
                            }
                            QUALITY_SECTIONS.forEach { (dimId, dimTitle) ->
                                val group = options.filter { it.dimension == dimId }
                                if (group.isNotEmpty()) {
                                    Text(
                                        dimTitle,
                                        color = theme.muted,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.Medium,
                                        modifier = Modifier.padding(top = 2.dp),
                                    )
                                    group.chunked(2).forEach { pair ->
                                        Row(
                                            Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            pair.forEach { option ->
                                                QualityOptionCard(
                                                    option = option,
                                                    selected = option.id == quality.current,
                                                    enabled = !quality.switching,
                                                    theme = theme,
                                                    modifier = Modifier.weight(1f),
                                                    onClick = { actions.sendText("qualityPickId", option.id) },
                                                )
                                            }
                                            if (pair.size == 1) {
                                                Spacer(Modifier.weight(1f))
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        ToolsCard(theme) {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                val preferredText = quality.preferredLabel.ifBlank {
                                    quality.currentLabel.ifBlank { currentLabelOf(quality.current).ifBlank { "未选择" } }
                                }
                                QualityDetailRow("首选档位", preferredText, theme)
                                QualityDetailRow("实际播放", quality.actual.ifBlank { "未知" }, theme)
                                if (quality.source.isNotBlank()) {
                                    val sourceText = if (quality.sourceKindLabel.isNotBlank()) {
                                        "${quality.source}（${quality.sourceKindLabel}）"
                                    } else {
                                        quality.source
                                    }
                                    QualityDetailRow("实际音源", sourceText, theme)
                                }
                                if (quality.originalSource.isNotBlank()) {
                                    QualityDetailRow("当前歌曲", quality.songTitle, theme)
                                    QualityDetailRow("原始来源", quality.originalSource, theme)
                                }
                                if (quality.reported.isNotBlank()) {
                                    QualityDetailRow("平台返回", quality.reported, theme)
                                }
                                if (quality.specs.isNotBlank()) {
                                    QualityDetailRow("源音轨", quality.specs, theme)
                                }
                                if (quality.outputRoute.isNotBlank()) {
                                    QualityDetailRow("设备输出路径", quality.outputRoute, theme)
                                }
                                if (quality.status.isNotBlank()) {
                                    QualityDetailRow(
                                        "状态",
                                        quality.status,
                                        theme,
                                        highlight = if (quality.downgraded) theme.accent else null,
                                    )
                                }
                            }
                        }
                        if (quality.notice.isNotBlank()) {
                            Text(quality.notice, color = theme.accent, fontSize = 12.sp)
                        }
                        if (quality.error.isNotBlank()) {
                            Text(quality.error, color = theme.danger, fontSize = 12.sp)
                        }
                        if (quality.switching) {
                            Text("正在准备新音质，原音频继续播放…", color = theme.muted, fontSize = 12.sp)
                        }
                        ToolsCard(theme) {
                            ToolsEntryRow(theme, "听屿音效", "声境、AI 调音与十段均衡", onClick = onOpenEffects)
                        }
                        ToolsCard(theme) {
                            val usbSubtitle = when {
                                usbSnapshot.interfaceClaimed && usbSnapshot.bitPerfectActive ->
                                    "USB 独占 · Bit-Perfect 直通中 (${usbSnapshot.deviceName})"
                                usbSnapshot.interfaceClaimed ->
                                    "USB 独占 · 音效增强 (${usbSnapshot.deviceName})"
                                usbSnapshot.deviceConnected ->
                                    "已连接 ${usbSnapshot.deviceName} · 当前：${usbSnapshot.outputMode.label}"
                                else ->
                                    "USB DAC 独占驱动、Bit-Perfect 直通（当前：${usbSnapshot.outputMode.label}）"
                            }
                            ToolsEntryRow(theme, "USB 音频输出", usbSubtitle, onClick = onOpenUsbAudio)
                        }
                        Spacer(Modifier.height(6.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun SourceSwitchTabContent(
    quality: io.github.huleixin.tingyu.minimal.MinimalQualityState,
    pendingChoiceKey: String,
    onSelectChoice: (String) -> Unit,
    onConfirm: () -> Unit,
    theme: ToolsTheme,
) {
    Column(Modifier.fillMaxWidth()) {
        Column(
            Modifier
                .fillMaxWidth()
                .weight(1f, fill = false)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            ToolsCard(theme) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val songSummary = buildString {
                        append(quality.songTitle.ifBlank { "未知歌曲" })
                        if (quality.artist.isNotBlank()) append(" · ${quality.artist}")
                    }
                    QualityDetailRow("当前歌曲", songSummary, theme)
                    val actualSourceValue = buildString {
                        append(quality.source.ifBlank { "未知" })
                        if (quality.sourceKindLabel.isNotBlank()) append(" · ${quality.sourceKindLabel}")
                    }
                    QualityDetailRow("实际音源", actualSourceValue, theme)
                    QualityDetailRow(
                        "当前音质",
                        quality.actualQualityLabel.ifBlank { quality.actual.ifBlank { "未知" } },
                        theme,
                    )
                    QualityDetailRow(
                        "当前策略",
                        if (quality.sourceMode == "manual") "手动锁定（${quality.activeChoiceLabel}）" else "自动选择",
                        theme,
                        highlight = if (quality.sourceMode == "manual") theme.accent else null,
                    )
                }
            }

            if (!quality.canSwitchSources) {
                ToolsCard(theme) {
                    Text(
                        quality.sourceDisabledReason.ifBlank { "当前音频暂不支持手动切换音源" },
                        color = theme.muted,
                        fontSize = 12.5.sp,
                    )
                }
            } else {
                Text(
                    "路由模式",
                    color = theme.muted,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                )
                SourceChoiceCard(
                    title = "自动选择",
                    subtitle = quality.autoSubtitle.ifBlank { "取消当前歌曲手动锁定，恢复默认自动换源策略" },
                    badge = if (quality.activeChoiceKey == "auto") "当前策略" else "",
                    selected = pendingChoiceKey == "auto",
                    enabled = !quality.switching,
                    theme = theme,
                    onClick = { onSelectChoice("auto") },
                )

                Text(
                    "音乐平台",
                    color = theme.muted,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.padding(top = 2.dp),
                )
                if (quality.platforms.isEmpty()) {
                    ToolsCard(theme) {
                        Text("暂无可用的在线音乐平台", color = theme.muted, fontSize = 12.sp)
                    }
                } else {
                    quality.platforms.forEach { platform ->
                        SourceChoiceCard(
                            title = platform.label,
                            subtitle = platform.subtitle,
                            badge = platform.badge,
                            selected = pendingChoiceKey == platform.key,
                            enabled = !quality.switching,
                            theme = theme,
                            onClick = { onSelectChoice(platform.key) },
                        )
                    }
                }

                Text(
                    "解析渠道",
                    color = theme.muted,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.padding(top = 2.dp),
                )
                if (quality.channels.isEmpty()) {
                    ToolsCard(theme) {
                        Text(
                            quality.channelsHint.ifBlank { "暂无已配置且可用的解析渠道" },
                            color = theme.muted,
                            fontSize = 12.sp,
                        )
                    }
                } else {
                    quality.channels.forEach { channel ->
                        SourceChoiceCard(
                            title = channel.label,
                            subtitle = channel.subtitle,
                            badge = channel.badge,
                            selected = pendingChoiceKey == channel.key,
                            enabled = !quality.switching,
                            theme = theme,
                            onClick = { onSelectChoice(channel.key) },
                        )
                    }
                }
            }
            Spacer(Modifier.height(4.dp))
        }

        if (quality.canSwitchSources) {
            val activeKey = quality.activeChoiceKey.ifBlank { "auto" }
            val hasSelectionChange = pendingChoiceKey.isNotBlank() && (pendingChoiceKey != activeKey || pendingChoiceKey != "auto")
            Column(
                Modifier
                    .fillMaxWidth()
                    .border(0.5.dp, theme.line)
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (quality.switching) {
                    Text("正在匹配并验证目标音源，原音频继续播放…", color = theme.muted, fontSize = 12.sp)
                } else if (quality.error.isNotBlank()) {
                    Text(quality.error, color = theme.danger, fontSize = 12.sp)
                } else if (quality.notice.isNotBlank()) {
                    Text(quality.notice, color = theme.accent, fontSize = 12.sp)
                }
                Box(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(
                            if (quality.switching || !hasSelectionChange) theme.card else theme.accent.copy(alpha = 0.16f)
                        )
                        .border(
                            1.dp,
                            if (quality.switching || !hasSelectionChange) theme.line else theme.accent,
                            RoundedCornerShape(12.dp),
                        )
                        .clickable(enabled = !quality.switching && hasSelectionChange) { onConfirm() }
                        .padding(vertical = 12.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        if (quality.switching) "正在切换…" else "确认切换",
                        color = if (quality.switching || !hasSelectionChange) theme.muted else theme.accent,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
private fun SourceChoiceCard(
    title: String,
    subtitle: String,
    badge: String,
    selected: Boolean,
    enabled: Boolean,
    theme: ToolsTheme,
    onClick: () -> Unit,
) {
    val bg = if (selected) theme.accent.copy(alpha = 0.14f) else theme.card
    val stroke = if (selected) theme.accent else theme.line
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(bg)
            .border(if (selected) 1.2.dp else 0.75.dp, stroke, RoundedCornerShape(12.dp))
            .clickable(enabled = enabled) { onClick() }
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                title,
                color = if (selected) theme.accent else theme.text,
                fontSize = 13.5.sp,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (badge.isNotBlank()) {
                Text(
                    badge,
                    color = if (badge == "当前播放" || badge == "当前策略") theme.accent else theme.muted,
                    fontSize = 10.5.sp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(theme.line.copy(alpha = 0.25f))
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                )
            }
            if (selected) {
                CheckGlyph(theme.accent, Modifier.size(14.dp))
            }
        }
        if (subtitle.isNotBlank()) {
            Spacer(Modifier.height(3.dp))
            Text(
                subtitle,
                color = theme.muted,
                fontSize = 11.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

// ---- 效果器页 ----

private val PRESET_LABELS = listOf("水平", "Lo-Fi", "收音机", "大厅", "人声", "低音增强", "自定义 1", "自定义 2")
private val EFFECT_LABELS = listOf(
    "低频截止", "高频截止", "饱和失真", "比特破碎", "抖晃", "噪声", "声场宽度", "空间感", "冲击力",
)
private val BAND_LABELS = listOf("31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k")

/** 与 JS `AUDIO_EFFECT_CONTROLS` 同一套取值域；norm 0..1 ↔ 实际值。 */
internal fun normToEffectValue(index: Int, norm: Float): Float = when (index) {
    0 -> 20f * Math.pow(2000.0 / 20.0, norm.toDouble()).toFloat()
    1 -> 500f * Math.pow(20000.0 / 500.0, norm.toDouble()).toFloat()
    6 -> norm * 2f
    else -> norm
}

internal fun effectValueToNorm(index: Int, value: Float): Float = when (index) {
    0 -> (ln(value.coerceAtLeast(20f).toDouble() / 20.0) / ln(2000.0 / 20.0)).toFloat().coerceIn(0f, 1f)
    1 -> (ln(value.coerceAtLeast(500f).toDouble() / 500.0) / ln(20000.0 / 500.0)).toFloat().coerceIn(0f, 1f)
    6 -> (value / 2f).coerceIn(0f, 1f)
    else -> value.coerceIn(0f, 1f)
}

internal fun formatEffectValue(index: Int, value: Float): String = when (index) {
    0, 1 -> if (value >= 1000f) String.format("%.1f kHz", value / 1000f) else "${value.roundToInt()} Hz"
    6 -> String.format("%.1f×", value)
    else -> "${(value * 100).roundToInt()}%"
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MinimalEffectsSheet(
    tools: MinimalTools,
    light: Boolean,
    actions: MinimalToolActions,
    onClose: () -> Unit,
    initialShowPromoDialog: Boolean = false,
    onPromoDialogConsumed: () -> Unit = {},
    onOpenEntitlements: (Boolean) -> Unit = {},
    initialShowAiTuner: Boolean = false,
    onAiTunerConsumed: () -> Unit = {},
) {
    val theme = toolsTheme(light)
    val effects = tools.effects
    // 拖动中的条目用本地值，不消费快照（快照和手指会打架）。
    val localGains = remember { mutableStateListOf<Int>().apply { addAll(effects.gains.take(10)) } }
    val localParams = remember { mutableStateListOf<Float>().apply { addAll(effects.effectValues.take(9)) } }
    var draggingBand by remember { mutableIntStateOf(-1) }
    var draggingParam by remember { mutableIntStateOf(-1) }
    var draggingIntensity by remember { mutableStateOf(false) }
    var localIntensity by remember { mutableFloatStateOf(effects.activeIntensity) }
    var showProControls by remember { mutableStateOf(false) }
    var showAiTuner by remember { mutableStateOf(initialShowAiTuner) }
    var showOfficialDetail by remember { mutableStateOf(false) }
    var showUserRecipes by remember { mutableStateOf(false) }
    val recipeContext = LocalContext.current
    val recipeScope = rememberCoroutineScope()
    var recipePreview by remember { mutableStateOf<SoundRecipeFile.Preview?>(null) }
    var recipeStatus by remember { mutableStateOf("") }
    var recipeBusy by remember { mutableStateOf(false) }
    var pendingRecipeExport by remember { mutableStateOf<String?>(null) }
    var importBeforeCount by remember { mutableIntStateOf(-1) }
    LaunchedEffect(effects.userRecipes.size) {
        if (importBeforeCount >= 0 && effects.userRecipes.size > importBeforeCount) {
            recipeStatus = "配方已导入，点击新配方即可使用。"
            importBeforeCount = -1
            recipeBusy = false
        }
    }
    val recipePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null && !recipeBusy) recipeScope.launch {
            showUserRecipes = true // reveal status only after a document was actually picked
            recipeBusy = true
            recipeStatus = ""
            try { recipePreview = SoundRecipeFile.read(recipeContext, uri) }
            catch (cancel: CancellationException) { throw cancel }
            catch (_: Exception) { recipeStatus = "无法读取音效配方：文件格式、版本或内容无效。" }
            finally { recipeBusy = false }
        }
    }
    val recipeExport = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(SoundRecipeFile.MIME)) { uri ->
        val payload = pendingRecipeExport
        pendingRecipeExport = null
        if (uri != null && payload != null) recipeScope.launch {
            recipeBusy = true
            try {
                SoundRecipeFile.write(recipeContext, uri, payload)
                recipeStatus = "配方已导出到文件。"
            } catch (cancel: CancellationException) { throw cancel }
            catch (_: Exception) { recipeStatus = "无法保存配方文件，请重试。" }
            finally { recipeBusy = false }
        }
    }
    var showPromoDialog by remember { mutableStateOf(initialShowPromoDialog) }
    var showProGuide by remember { mutableStateOf(false) }
    val vividAvailable = effects.pro.isPro || effects.pro.isInternalTester
    LaunchedEffect(vividAvailable) {
        if (vividAvailable) showProGuide = false
    }
    LaunchedEffect(Unit) {
        actions.send("effectsPromoRefresh", 0.0)
    }
    LaunchedEffect(initialShowAiTuner) {
        if (initialShowAiTuner) {
            showAiTuner = true
            onAiTunerConsumed()
        }
    }
    LaunchedEffect(initialShowPromoDialog) {
        if (initialShowPromoDialog) {
            showPromoDialog = true
            actions.send("effectsPromoRefresh", 0.0)
            onPromoDialogConsumed()
        }
    }
    // 快照 → 本地：只同步没有被拖的条目。version 相同时 gains 内容可能仍变（对比自身）。
    LaunchedEffect(tools) {
        effects.gains.forEachIndexed { index, gain -> if (index < 10 && index != draggingBand) localGains[index] = gain }
        effects.effectValues.forEachIndexed { index, value -> if (index < 9 && index != draggingParam) localParams[index] = value }
        if (!draggingIntensity) localIntensity = effects.activeIntensity
    }
    val activeOfficial = effects.officialSoundscapes.find { it.id == effects.activeRecipeId }
    ToolsSheetScaffold(
        title = "听屿音效",
        subtitle = "",
        light = light,
        heightFraction = 0.92f,
        onClose = onClose,
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // 1. 顶部操作区：固定三个统一样式并列按钮。
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val activeOn = effects.enabled && !effects.bypass
                Box(
                    Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (activeOn) theme.accent.copy(alpha = 0.14f) else theme.card)
                        .border(1.dp, if (activeOn) theme.accent.copy(alpha = 0.55f) else theme.line, RoundedCornerShape(999.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = { actions.send("effectsToggle", 0.0) },
                        )
                        .padding(horizontal = 8.dp, vertical = 9.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        if (effects.enabled) "听屿音效已开启" else "听屿音效已关闭",
                        color = if (activeOn) theme.accent else theme.muted,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Box(
                    Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (effects.bypass) theme.accent.copy(alpha = 0.14f) else theme.card)
                        .border(1.dp, if (effects.bypass) theme.accent.copy(alpha = 0.55f) else theme.line, RoundedCornerShape(999.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = { actions.send("effectsBypassToggle", 0.0) },
                        )
                        .padding(horizontal = 8.dp, vertical = 9.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        if (effects.bypass) "原声直通中" else "原声 A/B 对比",
                        color = if (effects.bypass) theme.accent else theme.text,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Box(
                    Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(999.dp))
                        .background(theme.card)
                        .border(1.dp, theme.line, RoundedCornerShape(999.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = { actions.send("effectsRestoreDefault", 0.0) },
                        )
                        .padding(horizontal = 8.dp, vertical = 9.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        "一键恢复",
                        color = theme.muted,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            // Official soundscapes use the existing effect-specific entitlement projection.
            if (effects.officialSoundscapes.isNotEmpty()) {
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val promoNotExpired = effects.promo.isPreview || effects.promo.endsAt == 0L || System.currentTimeMillis() < effects.promo.endsAt
                    val promoSoldOut = !effects.promo.isPreview && !effects.promo.claimed &&
                        (effects.promo.soldOut || (effects.promo.maxClaims > 0 && effects.promo.remainingClaims <= 0))
                    val showPromo = effects.promo.visible && promoNotExpired
                    val promotion: @Composable () -> Unit = {
                        val chipBg = when {
                            promoSoldOut -> theme.card
                            effects.promo.claimed -> theme.accent.copy(alpha = 0.10f)
                            else -> theme.accent.copy(alpha = 0.14f)
                        }
                        val chipBorder = when {
                            promoSoldOut -> theme.line
                            effects.promo.claimed -> theme.accent.copy(alpha = 0.32f)
                            else -> theme.accent.copy(alpha = 0.48f)
                        }
                        val chipLabel = when {
                            effects.promo.isPreview -> "限免预览"
                            promoSoldOut -> "限免·已领完"
                            else -> "限免体验"
                        }
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(chipBg)
                                .border(
                                    1.dp,
                                    chipBorder,
                                    RoundedCornerShape(999.dp),
                                )
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                ) {
                                    actions.send("effectsPromoRefresh", 0.0)
                                    showPromoDialog = true
                                }
                                .padding(horizontal = 9.dp, vertical = 3.dp),
                        ) {
                            Text(
                                chipLabel,
                                color = if (promoSoldOut) theme.muted else theme.accent,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                            )
                        }
                    }

                    val title: @Composable () -> Unit = {
                        Text("官方声境", color = theme.text, fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold, softWrap = false)
                    }
                    val styles: @Composable () -> Unit = {
                        SoundscapeStyles(
                            theme = theme,
                            mode = effects.styleMode,
                            vividAvailable = vividAvailable,
                            onSelect = { index ->
                                if (index == 1 && !vividAvailable) showProGuide = true
                                else actions.send("effectsStyleMode", index.toDouble())
                            },
                        )
                    }
                    val textScale = LocalDensity.current.fontScale.coerceAtLeast(1f)
                    val sideBySide = maxWidth >= ((if (showPromo) 224 else 157) * textScale + 22).dp
                    val heading: @Composable () -> Unit = {
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            title()
                            if (showPromo) promotion()
                        }
                    }
                    if (sideBySide) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.weight(1f)) { heading() }
                            Spacer(Modifier.width(8.dp))
                            styles()
                        }
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            heading()
                            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) { styles() }
                        }
                    }
                }
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    // With accessibility-size text, the two-column intrinsic measurement can
                    // squeeze a wrapped blurb below its full line height. Stack only in that case.
                    val fontScale = LocalDensity.current.fontScale.coerceAtLeast(1f)
                    val columns = if (maxWidth.value / fontScale < 240f) 1 else 2
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        effects.officialSoundscapes.chunked(columns).forEachIndexed { rowIdx, pair ->
                            Row(
                                Modifier.fillMaxWidth().then(if (columns == 2) Modifier.height(IntrinsicSize.Max) else Modifier),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                pair.forEachIndexed { colIdx, card ->
                                    val cardIndex = rowIdx * columns + colIdx
                                    val selected = effects.enabled && effects.activeRecipeId == card.id
                                    Column(
                                        Modifier
                                            .weight(1f)
                                            .then(if (columns == 2) Modifier.fillMaxHeight() else Modifier)
                                            .heightIn(min = 96.dp)
                                            .clip(RoundedCornerShape(16.dp))
                                            .background(if (selected) theme.accent.copy(alpha = 0.13f) else theme.card)
                                            .border(
                                                1.dp,
                                                if (selected) theme.accent.copy(alpha = 0.65f) else theme.line,
                                                RoundedCornerShape(16.dp),
                                            )
                                            .clickable(
                                                interactionSource = remember { MutableInteractionSource() },
                                                indication = null,
                                            ) { actions.send("effectsSelectOfficial", cardIndex.toDouble()) }
                                            .padding(14.dp),
                                        verticalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        FlowRow(
                                            Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                                        ) {
                                            Text(
                                                card.name,
                                                color = if (selected) theme.accent else theme.text,
                                                fontSize = 13.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                            )
                                            Text(card.englishName, color = theme.muted, fontSize = 10.5.sp)
                                        }
                                        Spacer(Modifier.height(4.dp))
                                        Text(
                                            card.accentHint,
                                            color = if (selected) theme.accent.copy(alpha = 0.9f) else theme.muted,
                                            fontSize = 10.5.sp,
                                        )
                                        Spacer(Modifier.height(4.dp))
                                        Text(
                                            when (card.id) {
                                                "official-galaxy" -> "适合器乐和现场录音"
                                                "official-pulse" -> "保留低频力度，减少轰头"
                                                "official-whisper" -> "柔化齿音，适合抒情和清唱"
                                                "official-vintage" -> "柔化高频，默认无底噪"
                                                else -> card.tagline
                                            },
                                            color = theme.muted,
                                            fontSize = 11.sp,
                                            lineHeight = 15.sp,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 选中官方声境详情：默认折叠，展开后显示强度滑杆 + 黄金年代底噪 + 另存为个人配方。
            if (activeOfficial != null && effects.enabled) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(theme.card)
                        .border(1.dp, if (showOfficialDetail) theme.accent.copy(alpha = 0.45f) else theme.line, RoundedCornerShape(14.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) { showOfficialDetail = !showOfficialDetail }
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val modeLabel = if (effects.styleMode == "vivid") "鲜明" else "自然"
                    Column(Modifier.weight(1f)) {
                        Text(
                            "${activeOfficial.name} · $modeLabel" + if (effects.bypass) "（原声旁路）" else "",
                            color = theme.text,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            "声境强度 ${(localIntensity * 100).roundToInt()}% · 点击${if (showOfficialDetail) "收起" else "展开"}微调",
                            color = theme.muted,
                            fontSize = 11.sp,
                        )
                    }
                    Text(if (showOfficialDetail) "收起 ▲" else "微调 ▼", color = theme.accent, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
                AnimatedVisibility(
                    visible = showOfficialDetail,
                    enter = expandVertically(tween(TingYuMotion.SizeMediumMs)) + fadeIn(tween(TingYuMotion.ControlFadeMs)),
                    exit = shrinkVertically(tween(TingYuMotion.SizeShortMs)) + fadeOut(tween(TingYuMotion.PageFadeMs)),
                ) {
                ToolsCard(theme) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            val modeLabel = if (effects.styleMode == "vivid") "鲜明" else "自然"
                            Text(
                                "${activeOfficial.name} · $modeLabel" + if (effects.bypass) "（原声对比旁路中）" else "",
                                color = theme.text,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(activeOfficial.tagline, color = theme.muted, fontSize = 11.sp)
                            if (effects.headroomDb < 0f) {
                                Text(
                                    "已保留 ${String.format("%.1f", effects.headroomDb)} dB 防削波余量（原声 A/B 为真实 0 dB 直通）",
                                    color = theme.muted.copy(alpha = 0.85f),
                                    fontSize = 10.5.sp,
                                )
                            }
                        }
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(theme.accent.copy(alpha = 0.12f))
                                .border(1.dp, theme.accent.copy(alpha = 0.45f), RoundedCornerShape(999.dp))
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                ) {
                                    actions.send("effectsSaveCustom", 0.0)
                                    showProControls = true
                                }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                        ) {
                            Text("另存为个人配方", color = theme.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    EffectParamSlider(
                        theme = theme,
                        label = "声境强度",
                        index = -1,
                        value = localIntensity,
                        dragging = draggingIntensity,
                        customReadout = "${(localIntensity * 100).roundToInt()}%",
                        onChangeNorm = { norm ->
                            localIntensity = norm
                            actions.send("effectsIntensity", (norm * 100).roundToInt().toDouble())
                        },
                        onDragStart = { draggingIntensity = true },
                        onDragEnd = {
                            draggingIntensity = false
                            actions.send("effectsIntensity", (localIntensity * 100).roundToInt().toDouble())
                        },
                    )
                    if (activeOfficial.id == "official-vintage") {
                        Spacer(Modifier.height(10.dp))
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (effects.vintageVinylNoise) theme.accent.copy(alpha = 0.10f) else theme.card)
                                .border(1.dp, if (effects.vintageVinylNoise) theme.accent.copy(alpha = 0.45f) else theme.line, RoundedCornerShape(10.dp))
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                ) { actions.send("effectsVintageNoise", 0.0) }
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("黑胶轻氛围底噪（默认关闭）", color = theme.text, fontSize = 11.5.sp, modifier = Modifier.weight(1f))
                            Text(
                                if (effects.vintageVinylNoise) "已开启" else "已关闭",
                                color = if (effects.vintageVinylNoise) theme.accent else theme.muted,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
                }
            }

            // 3. 我的音效配方（固定第 3 位，默认折叠；统一支持应用、重命名与删除确认，含迁移方案）。
            var renamingIdx by remember { mutableIntStateOf(-1) }
            var renameDraft by remember { mutableStateOf("") }
            var deletingIdx by remember { mutableIntStateOf(-1) }
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(theme.card)
                    .border(1.dp, if (showUserRecipes) theme.accent.copy(alpha = 0.45f) else theme.line, RoundedCornerShape(16.dp))
                    .padding(horizontal = 14.dp, vertical = 6.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                RecipeDisclosureHeader(
                    theme = theme,
                    title = "我的音效配方（${effects.userRecipes.size}）",
                    expanded = showUserRecipes,
                    importEnabled = !recipeBusy && actions.available,
                    onToggle = { showUserRecipes = !showUserRecipes },
                    onImport = {
                        recipeStatus = ""
                        try { recipePicker.launch(arrayOf("application/json", "application/octet-stream", "text/plain")) }
                        catch (_: Exception) {
                            showUserRecipes = true
                            recipeStatus = "无法打开系统文件选择器。"
                        }
                    },
                )
                AnimatedVisibility(
                    visible = showUserRecipes,
                    enter = expandVertically(tween(TingYuMotion.SizeMediumMs)) + fadeIn(tween(TingYuMotion.ControlFadeMs)),
                    exit = shrinkVertically(tween(TingYuMotion.SizeShortMs)) + fadeOut(tween(TingYuMotion.PageFadeMs)),
                ) {
                    Column(Modifier.fillMaxWidth()) {
                        if (recipeStatus.isNotEmpty()) Text(recipeStatus, color = theme.muted, fontSize = 11.5.sp, modifier = Modifier.padding(vertical = 4.dp))
                        if (effects.userRecipes.isEmpty()) {
                            Text("暂无已保存配方，可在 AI 调音师或声境微调中保存。", color = theme.muted, fontSize = 11.5.sp)
                        } else {
                            effects.userRecipes.forEachIndexed { userIdx, recipe ->
                                val selected = effects.enabled && effects.activeRecipeId == recipe.id
                                Column(
                                    Modifier.fillMaxWidth(),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    // 48dp independent hit targets; the painted row is only 40dp at normal text size.
                                    Box(Modifier.fillMaxWidth()) {
                                        val rowShape = RoundedCornerShape(12.dp)
                                        Box(
                                            Modifier.matchParentSize().padding(vertical = 4.dp)
                                                .clip(rowShape)
                                                .background(if (selected) theme.accent.copy(alpha = 0.12f) else theme.card.copy(alpha = 0.45f))
                                                .border(1.dp, if (selected) theme.accent.copy(alpha = 0.55f) else theme.line, rowShape)
                                                .testTag("recipe-row-${recipe.id}"),
                                        )
                                        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                                            Row(
                                                Modifier.weight(1f).heightIn(min = 48.dp)
                                                    .testTag("recipe-select-${recipe.id}")
                                                    .semantics { this.selected = selected }
                                                    .clickable(role = Role.Button, indication = null, interactionSource = remember { MutableInteractionSource() }) {
                                                        renamingIdx = -1
                                                        deletingIdx = -1
                                                        actions.send("effectsSelectUserRecipe", userIdx.toDouble())
                                                    }
                                                    .padding(start = 12.dp, end = 2.dp, top = 6.dp, bottom = 6.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Text(
                                                    recipe.name,
                                                    color = if (selected) theme.accent else theme.text,
                                                    fontSize = 12.5.sp,
                                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                                    modifier = Modifier.weight(1f),
                                                )
                                                if (selected) {
                                                    Text("使用中", color = theme.accent, fontSize = 10.5.sp, maxLines = 1, modifier = Modifier.padding(start = 6.dp))
                                                }
                                            }
                                            var menuOpen by remember(recipe.id) { mutableStateOf(false) }
                                            Box {
                                                Box(
                                                    Modifier.size(48.dp)
                                                        .testTag("recipe-more-${recipe.id}")
                                                        .clickable(role = Role.Button) { menuOpen = true }
                                                        .semantics { contentDescription = "配方更多操作" }
                                                        .padding(end = 10.dp),
                                                    contentAlignment = Alignment.CenterEnd,
                                                ) { PageIcon("ellipsis", theme.muted, Modifier.size(18.dp)) }
                                                DropdownMenu(
                                                    expanded = menuOpen,
                                                    onDismissRequest = { menuOpen = false },
                                                    containerColor = theme.card,
                                                    shape = RoundedCornerShape(12.dp),
                                                    border = androidx.compose.foundation.BorderStroke(1.dp, theme.line),
                                                    tonalElevation = 0.dp,
                                                ) {
                                                    DropdownMenuItem(
                                                        text = { Text("分享配方", color = if (recipe.sharePayload.isNotEmpty() && !recipeBusy) theme.text else theme.muted, fontSize = 13.sp) },
                                                        enabled = recipe.sharePayload.isNotEmpty() && !recipeBusy,
                                                        onClick = {
                                                            menuOpen = false
                                                            recipeScope.launch {
                                                                recipeBusy = true
                                                                recipeStatus = ""
                                                                try { SoundRecipeFile.share(recipeContext, recipe.sharePayload) }
                                                                catch (cancel: CancellationException) { throw cancel }
                                                                catch (_: Exception) { recipeStatus = "无法分享此配方，请重试。" }
                                                                finally { recipeBusy = false }
                                                            }
                                                        },
                                                    )
                                                    DropdownMenuItem(
                                                        text = { Text("导出到文件", color = if (recipe.sharePayload.isNotEmpty() && !recipeBusy) theme.text else theme.muted, fontSize = 13.sp) },
                                                        enabled = recipe.sharePayload.isNotEmpty() && !recipeBusy,
                                                        onClick = {
                                                            menuOpen = false
                                                            pendingRecipeExport = recipe.sharePayload
                                                            try { recipeExport.launch("听屿音效配方.json") }
                                                            catch (_: Exception) {
                                                                pendingRecipeExport = null
                                                                recipeStatus = "无法打开系统文件保存器。"
                                                            }
                                                        },
                                                    )
                                                    DropdownMenuItem(text = { Text("重命名", color = theme.text, fontSize = 13.sp) }, onClick = {
                                                        menuOpen = false
                                                        deletingIdx = -1
                                                        renamingIdx = userIdx
                                                        renameDraft = recipe.name
                                                    })
                                                    DropdownMenuItem(text = { Text("删除", color = theme.danger, fontSize = 13.sp) }, onClick = {
                                                        menuOpen = false
                                                        renamingIdx = -1
                                                        deletingIdx = userIdx
                                                    })
                                                }
                                            }
                                        }
                                    }
                                    if (renamingIdx == userIdx) {
                                        OutlinedTextField(
                                            value = renameDraft,
                                            onValueChange = { renameDraft = it.take(48) },
                                            singleLine = true,
                                            placeholder = { Text("输入新的配方名称", fontSize = 11.5.sp, color = theme.muted) },
                                            colors = OutlinedTextFieldDefaults.colors(
                                                focusedBorderColor = theme.accent,
                                                unfocusedBorderColor = theme.line,
                                                focusedTextColor = theme.text,
                                                unfocusedTextColor = theme.text,
                                            ),
                                            modifier = Modifier.fillMaxWidth(),
                                        )
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Box(
                                                Modifier
                                                    .clip(RoundedCornerShape(9.dp))
                                                    .background(theme.accent.copy(alpha = 0.16f))
                                                    .border(1.dp, theme.accent.copy(alpha = 0.5f), RoundedCornerShape(9.dp))
                                                    .clickable(
                                                        interactionSource = remember { MutableInteractionSource() },
                                                        indication = null,
                                                    ) {
                                                        val trimmedName = renameDraft.trim()
                                                        if (trimmedName.isNotEmpty()) {
                                                            actions.sendText("effectsRenameUserRecipe", "$userIdx|$trimmedName")
                                                            renamingIdx = -1
                                                        }
                                                    }
                                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                                            ) { Text("保存名称", color = theme.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold) }
                                            Box(
                                                Modifier
                                                    .clip(RoundedCornerShape(9.dp))
                                                    .border(1.dp, theme.line, RoundedCornerShape(9.dp))
                                                    .clickable(
                                                        interactionSource = remember { MutableInteractionSource() },
                                                        indication = null,
                                                    ) { renamingIdx = -1 }
                                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                                            ) { Text("取消", color = theme.muted, fontSize = 11.sp) }
                                        }
                                    }
                                    if (deletingIdx == userIdx) {
                                        Text(
                                            "确认删除「${recipe.name}」？删除后不会影响免费 EQ 预设槽位。",
                                            color = theme.muted,
                                            fontSize = 11.sp,
                                        )
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Box(
                                                Modifier
                                                    .clip(RoundedCornerShape(9.dp))
                                                    .background(Color(0x26E5534B))
                                                    .border(1.dp, Color(0x88E5534B), RoundedCornerShape(9.dp))
                                                    .clickable(
                                                        interactionSource = remember { MutableInteractionSource() },
                                                        indication = null,
                                                    ) {
                                                        deletingIdx = -1
                                                        actions.send("effectsDeleteUserRecipe", userIdx.toDouble())
                                                    }
                                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                                            ) { Text("确认删除", color = Color(0xFFE5534B), fontSize = 11.sp, fontWeight = FontWeight.SemiBold) }
                                            Box(
                                                Modifier
                                                    .clip(RoundedCornerShape(9.dp))
                                                    .border(1.dp, theme.line, RoundedCornerShape(9.dp))
                                                    .clickable(
                                                        interactionSource = remember { MutableInteractionSource() },
                                                        indication = null,
                                                    ) { deletingIdx = -1 }
                                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                                            ) { Text("取消", color = theme.muted, fontSize = 11.sp) }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 4. AI 调音师（固定第 4 位，默认收起）。
            AiTunerStudioBlock(
                theme = theme,
                ai = effects.aiTuner,
                bypass = effects.bypass,
                expanded = showAiTuner,
                onToggleExpand = { showAiTuner = !showAiTuner },
                actions = actions,
                onOpenEntitlements = { onOpenEntitlements(true) },
            )

            // 5. 专业调音（默认收起）。
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(theme.card)
                    .border(1.dp, if (showProControls) theme.accent.copy(alpha = 0.45f) else theme.line, RoundedCornerShape(16.dp))
                    .padding(horizontal = 14.dp, vertical = 6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                EffectsDisclosureHeader(
                    theme, "专业调音", showProControls, "6 种预设、十段均衡器与效果链",
                ) { showProControls = !showProControls }
            }

            AnimatedVisibility(
                visible = showProControls,
                enter = expandVertically(tween(TingYuMotion.SizeMediumMs)) + fadeIn(tween(TingYuMotion.ControlFadeMs)),
                exit = shrinkVertically(tween(TingYuMotion.SizeShortMs)) + fadeOut(tween(TingYuMotion.PageFadeMs)),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                // 原有免费预设与自定义槽位 chips。
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    listOf("flat", "lofi", "radio", "hall", "vocal", "bass", "custom1", "custom2").forEachIndexed { index, id ->
                        val selected = effects.preset == id && !effects.activeRecipeId.startsWith("official-")
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (selected) theme.accent.copy(alpha = 0.14f) else theme.card)
                                .border(1.dp, if (selected) theme.accent.copy(alpha = 0.5f) else theme.line, RoundedCornerShape(999.dp))
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                ) { actions.send("effectsPreset", index.toDouble()) }
                                .padding(horizontal = 13.dp, vertical = 7.dp),
                        ) {
                            Text(
                                PRESET_LABELS[index],
                                color = if (selected) theme.accent else theme.text,
                                fontSize = 12.5.sp,
                            )
                        }
                    }
                    // 重置自定义槽：清当前自定义槽（内置预设不可编辑）。
                    Box(
                        Modifier
                            .size(34.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(theme.card)
                            .border(1.dp, theme.line, RoundedCornerShape(999.dp))
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) { actions.send("effectsResetCustom", 0.0) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Canvas(Modifier.size(15.dp)) {
                            val u = size.minDimension / 15f
                            val w = 1.6f * u
                            drawArc(theme.muted, -70f, 290f, false, style = Stroke(w, cap = StrokeCap.Round))
                            drawLine(theme.muted, Offset(12.2f * u, 2.2f * u), Offset(12.2f * u, 6f * u), w, StrokeCap.Round)
                            drawLine(theme.muted, Offset(12.2f * u, 2.2f * u), Offset(8.6f * u, 2.2f * u), w, StrokeCap.Round)
                        }
                    }
                }
                // 频段增益：两行 × 五列的竖向 fader。
                ToolsCard(theme) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text("频段增益", color = theme.muted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.weight(1f))
                        Text("+12 dB · 0 · −12 dB", color = theme.muted, fontSize = 10.5.sp)
                    }
                    Spacer(Modifier.height(12.dp))
                    listOf(0 until 5, 5 until 10).forEach { range ->
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceEvenly,
                        ) {
                            range.forEach { index ->
                                BandFader(
                                    theme = theme,
                                    label = BAND_LABELS[index],
                                    gain = localGains[index],
                                    dragging = draggingBand == index,
                                    onChange = { gain ->
                                        localGains[index] = gain
                                        actions.send("effectsBand", (index * 100 + gain + 12).toDouble())
                                    },
                                    onDragStart = { draggingBand = index },
                                    onDragEnd = {
                                        draggingBand = -1
                                        actions.send("effectsBand", (index * 100 + localGains[index] + 12).toDouble())
                                    },
                                )
                            }
                        }
                        if (range.first == 0) Spacer(Modifier.height(16.dp))
                    }
                    Spacer(Modifier.height(2.dp))
                    Text("HZ", color = theme.muted.copy(alpha = 0.7f), fontSize = 9.5.sp, modifier = Modifier.align(Alignment.CenterHorizontally))
                }
                // 效果链。
                ToolsCard(theme) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text("效果链", color = theme.text, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        Spacer(Modifier.weight(1f))
                        Text("在频段之后处理", color = theme.muted, fontSize = 11.sp)
                    }
                    Spacer(Modifier.height(6.dp))
                    EFFECT_LABELS.forEachIndexed { index, label ->
                        EffectParamSlider(
                            theme = theme,
                            label = label,
                            index = index,
                            value = localParams[index],
                            dragging = draggingParam == index,
                            onChangeNorm = { norm ->
                                localParams[index] = normToEffectValue(index, norm)
                                actions.send("effectsParam", (index * 10000 + (norm * 1000).roundToInt()).toDouble())
                            },
                            onDragStart = { draggingParam = index },
                            onDragEnd = {
                                draggingParam = -1
                                actions.send("effectsParam", (index * 10000 + (effectValueToNorm(index, localParams[index]) * 1000).roundToInt()).toDouble())
                            },
                        )
                    }
                }
                }
            }
            Spacer(Modifier.height(16.dp))
        }
        recipePreview?.let { preview ->
            Dialog(onDismissRequest = { recipePreview = null }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
                SettingsDialog(
                    settingsFlowTheme(),
                    title = "导入音效配方",
                    message = "${preview.name}\n十段均衡器 · ${preview.effects} 项效果已配置\n为保护听感，超出导入安全范围的参数会自动调整。保存后不会立即应用。",
                    confirmLabel = "保存配方",
                    danger = false,
                    onConfirm = {
                        recipePreview = null
                        if (actions.sendText("effectsImportSharedRecipe", preview.payload)) {
                            importBeforeCount = effects.userRecipes.size
                            recipeBusy = true
                            recipeStatus = "正在保存配方…"
                            recipeScope.launch {
                                kotlinx.coroutines.delay(5000)
                                if (importBeforeCount >= 0) {
                                    importBeforeCount = -1
                                    recipeBusy = false
                                    recipeStatus = "未确认配方已保存，请检查列表后重试。"
                                }
                            }
                        } else recipeStatus = "无法导入配方，请重试。"
                    },
                    onDismiss = { recipePreview = null },
                )
            }
        }
        if (showProGuide && !vividAvailable) {
            Dialog(onDismissRequest = { showProGuide = false }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
                SettingsDialog(
                    settingsFlowTheme(),
                    title = "听屿 Pro",
                    message = "鲜明模式包含在听屿 Pro 中，自然模式可继续免费使用。",
                    confirmLabel = "权益与兑换",
                    danger = false,
                    onConfirm = {
                        showProGuide = false
                        onOpenEntitlements(false)
                    },
                    onDismiss = { showProGuide = false },
                )
            }
        }
        if (showPromoDialog) {
            PromoCampaignDialog(
                theme = theme,
                promo = effects.promo,
                pro = effects.pro,
                onClaim = {
                    if (!effects.promo.isPreview && !effects.promo.busy && effects.promo.active && !effects.promo.claimed) {
                        actions.sendText("effectsPromoClaim", effects.promo.campaignId)
                    }
                },
                onUseAiNow = {
                    showPromoDialog = false
                    showAiTuner = true
                },
                onDismiss = { showPromoDialog = false },
            )
        }
    }
}

/** 竖向 fader：点按/拖动按绝对位置映射增益（整数 dB），拖动累计不依赖闭包里的旧值。 */
@Composable
private fun BandFader(
    theme: ToolsTheme,
    label: String,
    gain: Int,
    dragging: Boolean,
    onChange: (Int) -> Unit,
    onDragStart: () -> Unit,
    onDragEnd: () -> Unit,
) {
    val density = androidx.compose.ui.platform.LocalDensity.current
    val trackHeight = 110.dp
    val trackPx = with(density) { trackHeight.toPx() }
    val thumbPx = with(density) { 14.dp.toPx() }
    var dragBaseGain by remember { mutableIntStateOf(0) }
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            if (gain > 0) "+$gain" else "$gain",
            color = if (gain == 0) theme.muted else theme.accent,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(Modifier.height(4.dp))
        Box(
            Modifier
                .width(30.dp)
                .height(trackHeight)
                .pointerInput(Unit) {
                    detectVerticalDragGestures(
                        onDragStart = { offset ->
                            onDragStart()
                            val fraction = 1f - (offset.y / trackPx).coerceIn(0f, 1f)
                            dragBaseGain = (fraction * 24f - 12f).roundToInt()
                            onChange(dragBaseGain)
                        },
                        onDragEnd = { onDragEnd() },
                        onDragCancel = { onDragEnd() },
                    ) { change, amount ->
                        change.consume()
                        dragBaseGain = (dragBaseGain - (amount / trackPx * 24f).roundToInt()).coerceIn(-12, 12)
                        onChange(dragBaseGain)
                    }
                }
                .semantics { contentDescription = "$label Hz 增益" },
        ) {
            Box(
                Modifier
                    .width(4.dp)
                    .height(trackHeight)
                    .background(theme.muted.copy(alpha = 0.28f), RoundedCornerShape(999.dp))
                    .align(Alignment.Center),
            )
            val fraction = (gain + 12) / 24f
            Box(
                Modifier
                    .size(14.dp)
                    .align(Alignment.TopCenter)
                    .offset {
                        IntOffset(0, (((1f - fraction) * (trackPx - thumbPx)).roundToInt()))
                    },
            ) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(if (dragging || gain != 0) theme.accent else theme.text.copy(alpha = 0.55f), RoundedCornerShape(999.dp)),
                )
            }
        }
        Spacer(Modifier.height(4.dp))
        Text(label, color = theme.muted, fontSize = 10.sp)
    }
}

// ---- 效果参数横向滑条 ----

@Composable
private fun EffectParamSlider(
    theme: ToolsTheme,
    label: String,
    index: Int,
    value: Float,
    dragging: Boolean,
    customReadout: String? = null,
    onChangeNorm: (Float) -> Unit,
    onDragStart: () -> Unit,
    onDragEnd: () -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, color = theme.text, fontSize = 12.5.sp)
            Spacer(Modifier.weight(1f))
            Text(customReadout ?: formatEffectValue(index, value), color = theme.muted, fontSize = 12.sp)
        }
        Spacer(Modifier.height(6.dp))
        val fraction = if (index < 0) value.coerceIn(0f, 1f) else effectValueToNorm(index, value)
        val density = androidx.compose.ui.platform.LocalDensity.current
        val edgeInsetPx = with(density) { 8.dp.toPx() }
        androidx.compose.foundation.layout.BoxWithConstraints(
            Modifier
                .fillMaxWidth()
                .height(38.dp)
                .horizontalSettingSliderGesture(
                    key = index,
                    enabled = true,
                    min = 0f,
                    max = 1f,
                    step = 0f,
                    edgeInsetPx = edgeInsetPx,
                    currentValue = fraction,
                    onDragStateChange = { active -> if (active) onDragStart() else onDragEnd() },
                    onDraftChange = onChangeNorm,
                    onCommit = onChangeNorm,
                    onCancel = onChangeNorm,
                )
                .semantics {
                    contentDescription = label
                    progressBarRangeInfo = ProgressBarRangeInfo(fraction, 0f..1f)
                    setProgress { target ->
                        onChangeNorm(target.coerceIn(0f, 1f))
                        onDragEnd()
                        true
                    }
                },
        ) {
            val trackWidthPx = with(density) { maxWidth.toPx() }
            val thumbSize = if (dragging) 18.dp else 15.dp
            val thumbPx = with(density) { thumbSize.toPx() }
            val activeAccent = dragging || fraction > 0.001f && index != 6 && index != 0 && index != 1
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .background(theme.muted.copy(alpha = 0.28f), RoundedCornerShape(999.dp))
                    .align(Alignment.CenterStart),
            )
            Box(
                Modifier
                    .fillMaxWidth(fraction.coerceIn(0f, 1f))
                    .height(4.dp)
                    .background(theme.accent.copy(alpha = if (activeAccent) 0.85f else 0.35f), RoundedCornerShape(999.dp))
                    .align(Alignment.CenterStart),
            )
            Box(
                Modifier
                    .size(thumbSize)
                    .offset { IntOffset(((fraction * (trackWidthPx - thumbPx).coerceAtLeast(0f)).roundToInt()), 0) }
                    .background(if (activeAccent) theme.accent else theme.text.copy(alpha = 0.65f), RoundedCornerShape(999.dp))
                    .align(Alignment.CenterStart),
            )
        }
    }
}

// ---- 歌曲工具页 ----

@Composable
fun MinimalLyricsToolsSheet(
    tools: MinimalTools,
    light: Boolean,
    actions: MinimalToolActions,
    transport: MinimalPlayerCommands,
    mode: String,
    playing: Boolean,
    onClose: () -> Unit,
    onOpenQueue: () -> Unit,
) {
    val theme = toolsTheme(light)
    val lyrics = tools.lyrics
    // 队列标签直接切到共享队列抽屉：这里不建第二套队列。
    var tab by remember { mutableStateOf("lyrics") }
    ToolsSheetScaffold(
        title = "歌曲工具",
        subtitle = listOf(lyrics.title, lyrics.artist).filter { it.isNotBlank() }.joinToString(" · "),
        light = light,
        heightFraction = 0.85f,
        onClose = onClose,
    ) {
        Column(Modifier.fillMaxWidth()) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(theme.card)
                    .border(1.dp, theme.line, RoundedCornerShape(12.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
            ) {
                listOf("song" to "歌曲", "lyrics" to "歌词", "queue" to "队列").forEach { (id, label) ->
                    val selected = tab == id
                    val pillBg by animateColorAsState(
                        targetValue = if (selected) theme.accent.copy(alpha = 0.12f) else Color.Transparent,
                        animationSpec = tween(TingYuMotion.ControlColorMs),
                        label = "lyrics-tools-tab-bg",
                    )
                    val pillFg by animateColorAsState(
                        targetValue = if (selected) theme.accent else theme.muted,
                        animationSpec = tween(TingYuMotion.ControlColorMs),
                        label = "lyrics-tools-tab-fg",
                    )
                    Box(
                        Modifier
                            .clip(RoundedCornerShape(9.dp))
                            .background(pillBg)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) {
                                if (id == "queue") onOpenQueue() else tab = id
                            }
                            .padding(horizontal = 18.dp, vertical = 8.dp),
                    ) {
                        Text(
                            label,
                            color = pillFg,
                            fontSize = 13.sp,
                            fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
                        )
                    }
                }
            }
            AnimatedContent(
                targetState = tab,
                transitionSpec = {
                    val dir = if (targetState == "lyrics") 1 else -1
                    (slideInHorizontally(TingYuMotion.MiuixSheetSlideOffsetSpring) { it * dir / 6 } + fadeIn(tween(TingYuMotion.ControlFadeMs))) togetherWith
                        (slideOutHorizontally(TingYuMotion.MiuixSheetSlideOffsetSpring) { -it * dir / 6 } + fadeOut(tween(TingYuMotion.ExitFadeMs)))
                },
                label = "lyrics-tools-tab-content",
            ) { activeTab ->
                Column(
                    Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    if (activeTab == "lyrics") {
                        LyricsTab(theme, lyrics, actions, onClose = onClose)
                    } else {
                        SongTab(theme, lyrics, transport, mode, playing, light, onClose = onClose)
                    }
                }
            }
        }
    }
}

@Composable
private fun LyricsTab(
    theme: ToolsTheme,
    lyrics: io.github.huleixin.tingyu.minimal.MinimalLyricsState,
    actions: MinimalToolActions,
    onClose: () -> Unit = {},
) {
    if (lyrics.sources.isNotEmpty()) {
        ToolsCard(theme) {
            Text("当前歌词来源", color = theme.text, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
            Spacer(Modifier.height(8.dp))
            lyrics.sources.forEachIndexed { index, (id, label) ->
                val selected = id == lyrics.selected
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(11.dp))
                        .background(if (selected) theme.accent.copy(alpha = 0.10f) else Color.Transparent)
                        .border(
                            1.dp,
                            if (selected) theme.accent.copy(alpha = 0.5f) else theme.line,
                            RoundedCornerShape(11.dp),
                        )
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            enabled = !lyrics.navi,
                        ) { actions.send("lyricsSource", index.toDouble()) }
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(label, color = if (selected) theme.accent else theme.text, fontSize = 13.sp)
                    Spacer(Modifier.weight(1f))
                    if (selected) CheckGlyph(theme.accent, Modifier.size(13.dp))
                }
                if (index != lyrics.sources.lastIndex) Spacer(Modifier.height(6.dp))
            }
        }
    }
    ToolsCard(theme) {
        ToolsEntryRow(theme, "重新匹配歌词", "歌词不对？按歌名和歌手重新选择。", onClick = { onClose(); actions.send("lyricsMatch", 0.0) })
        ToolsEntryRow(theme, "导入歌词文件", "支持 LRC、TTML、QRC、KRC 等歌词文件。", onClick = { actions.send("lyricsImport", 0.0) })
        if (lyrics.message.isNotBlank()) {
            Text(lyrics.message, color = theme.muted, fontSize = 11.5.sp)
        }
    }
    ToolsCard(theme) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("单曲时间校准", color = theme.text, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
            Spacer(Modifier.weight(1f))
            Text(
                "重置",
                color = if (lyrics.offsetMs != 0) theme.accent else theme.muted,
                fontSize = 12.sp,
                modifier = Modifier.clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    enabled = lyrics.offsetMs != 0,
                ) { actions.send("lyricsOffset", 0.0) },
            )
        }
        Spacer(Modifier.height(4.dp))
        Text("只调整当前歌曲，播放时可以边听边调。正值使歌词延后。", color = theme.muted, fontSize = 11.5.sp)
        Spacer(Modifier.height(10.dp))
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            OffsetButton(theme, "−", "0.25 s") { actions.send("lyricsOffset", (lyrics.offsetMs - 250).toDouble()) }
            val seconds = lyrics.offsetMs / 1000.0
            Text(
                text = (if (seconds > 0) "+" else "") + String.format("%.2f", seconds),
                color = theme.text,
                fontSize = 26.sp,
                fontWeight = FontWeight.SemiBold,
            )
            OffsetButton(theme, "+", "0.25 s") { actions.send("lyricsOffset", (lyrics.offsetMs + 250).toDouble()) }
        }
        Spacer(Modifier.height(10.dp))
        OffsetField(theme, lyrics.offsetMs) { ms -> actions.send("lyricsOffset", ms.toDouble()) }
    }
}

@Composable
private fun OffsetButton(theme: ToolsTheme, glyph: String, small: String, onClick: () -> Unit) {
    Column(
        Modifier
            .clip(RoundedCornerShape(12.dp))
            .background(theme.card)
            .border(1.dp, theme.line, RoundedCornerShape(12.dp))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick,
            )
            .padding(horizontal = 18.dp, vertical = 9.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(glyph, color = theme.text, fontSize = 20.sp, fontWeight = FontWeight.Medium)
        Text(small, color = theme.muted, fontSize = 10.sp)
    }
}

@Composable
private fun OffsetField(theme: ToolsTheme, offsetMs: Int, onCommit: (Int) -> Unit) {
    var text by remember(offsetMs) { mutableStateOf(offsetMs.toString()) }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text("精确调整（毫秒）", color = theme.muted, fontSize = 12.sp)
        Spacer(Modifier.weight(1f))
        androidx.compose.foundation.text.BasicTextField(
            value = text,
            onValueChange = { value -> text = value.filter { it.isDigit() || it == '-' } },
            textStyle = TextStyle(color = theme.text, fontSize = 13.sp),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            singleLine = true,
            modifier = Modifier
                .width(110.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(theme.card)
                .border(1.dp, theme.line, RoundedCornerShape(10.dp))
                .padding(horizontal = 12.dp, vertical = 8.dp),
        )
    }
    LaunchedEffect(text) {
        val parsed = text.toIntOrNull()
        if (parsed != null && parsed != offsetMs) onCommit(parsed.coerceIn(-60000, 60000))
    }
}

@Composable
private fun SongTab(
    theme: ToolsTheme,
    lyrics: io.github.huleixin.tingyu.minimal.MinimalLyricsState,
    transport: MinimalPlayerCommands,
    mode: String,
    playing: Boolean,
    light: Boolean,
    onClose: () -> Unit = {},
) {
    ToolsCard(theme) {
        Text(lyrics.title.ifBlank { "未知曲目" }, color = theme.text, fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold)
        if (lyrics.artist.isNotBlank()) {
            Spacer(Modifier.height(2.dp))
            Text(lyrics.artist, color = theme.muted, fontSize = 12.5.sp)
        }
    }
    ToolsCard(theme) {
        Text("播放控制", color = theme.text, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
        Spacer(Modifier.height(10.dp))
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // 图标与主播放器同一套听屿图标包几何（第 20 轮）：模式随当前状态显示，
            // 激活态薄荷绿；播放/暂停随实际播放态切换 —— 不再是占位圈。
            ToolIconButton(theme, "循环模式", { transport.cycleMode() }) {
                PlaybackModeIcon(mode, if (modeIsActive(mode)) mintActive(light) else theme.text, Modifier.size(21.dp))
            }
            ToolIconButton(theme, "上一首", { transport.previous() }) {
                PlayerControlIcon("skipBack", theme.text, Modifier.size(21.dp))
            }
            ToolIconButton(theme, if (playing) "暂停" else "播放", { transport.toggle() }) {
                PlayerControlIcon(if (playing) "pause" else "play", theme.text, Modifier.size(24.dp))
            }
            ToolIconButton(theme, "下一首", { transport.next() }) {
                PlayerControlIcon("skipForward", theme.text, Modifier.size(21.dp))
            }
        }
    }
    ToolsCard(theme) {
        ToolsEntryRow(theme, "播放设置", "启动播放、播放引擎、队列插入位置", onClick = { onClose(); transport.openPlaybackSettings() })
    }
}

@Composable
private fun ToolIconButton(theme: ToolsTheme, label: String, onClick: () -> Unit, content: @Composable () -> Unit) {
    Box(
        Modifier
            .size(48.dp)
            .semantics { contentDescription = label }
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) { content() }
}

private val DEFAULT_AI_FEELINGS = listOf(
    io.github.huleixin.tingyu.minimal.MinimalAiSimplePreset("more_impact", "更震撼一点", "鼓点与低音更有力量"),
    io.github.huleixin.tingyu.minimal.MinimalAiSimplePreset("live_concert", "像在演唱会", "空间开阔，更有现场氛围"),
    io.github.huleixin.tingyu.minimal.MinimalAiSimplePreset("vocal_front", "人声就在面前", "人声更贴近、咬字更清晰"),
    io.github.huleixin.tingyu.minimal.MinimalAiSimplePreset("warm_gentle", "温柔舒服一点", "久听不累，减少刺耳感"),
    io.github.huleixin.tingyu.minimal.MinimalAiSimplePreset("crisp_clear", "声音更清楚一点", "细节更通透，层次更分明"),
    io.github.huleixin.tingyu.minimal.MinimalAiSimplePreset("surprise_me", "帮我找找感觉", "智能探索适合当前的听感氛围"),
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AiTunerStudioBlock(
    theme: ToolsTheme,
    ai: MinimalAiTunerState,
    bypass: Boolean,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    actions: MinimalToolActions,
    onOpenEntitlements: () -> Unit,
) {
    val feelingPresets = ai.simplePresets.ifEmpty { DEFAULT_AI_FEELINGS }
    val selectedFeelingIds = remember { mutableStateListOf<String>() }
    var promptDraft by remember { mutableStateOf("") }
    var creatingNew by remember { mutableStateOf(false) }
    val selectedTweaks = remember { mutableStateListOf<String>() }
    var followUpDraft by remember { mutableStateOf("") }
    var localValidationError by remember { mutableStateOf("") }
    var savePromptVisible by remember { mutableStateOf(false) }
    var saveNameDraft by remember { mutableStateOf("") }
    var lastSeenEntryId by remember { mutableStateOf(ai.currentEntryId) }

    LaunchedEffect(ai.currentEntryId) {
        if (ai.currentEntryId.isNotEmpty() && ai.currentEntryId != lastSeenEntryId) {
            lastSeenEntryId = ai.currentEntryId
            creatingNew = false
            selectedFeelingIds.clear()
            promptDraft = ""
            selectedTweaks.clear()
            followUpDraft = ""
            localValidationError = ""
            savePromptVisible = false
        }
    }

    val hasConflictHint = remember(selectedFeelingIds.size, selectedFeelingIds.toList()) {
        val hasSurprise = selectedFeelingIds.contains("surprise_me") && selectedFeelingIds.size > 1
        val hasOpposite = selectedFeelingIds.contains("more_impact") && selectedFeelingIds.contains("warm_gentle")
        when {
            hasSurprise -> "已勾选具体听感，将优先按你的具体描述进行平衡生成。"
            hasOpposite -> "已同时选中强劲低频与柔和耐听，生成时会自动兼顾平衡防止轰头或沉闷。"
            selectedFeelingIds.size >= 4 -> "已选择多项偏好，生成时会自动融合平衡主次特征。"
            else -> ""
        }
    }

    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(theme.card)
            .border(1.dp, if (expanded) theme.accent.copy(alpha = 0.5f) else theme.line, RoundedCornerShape(16.dp))
            .padding(start = 14.dp, end = 14.dp, top = 6.dp, bottom = if (expanded) 14.dp else 6.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        EffectsDisclosureHeader(
            theme, "AI 调音师", expanded,
            if (expanded) null else "用自然语言描述想要的听感，也能在生成后继续微调。",
            onToggleExpand,
        )
        if (!expanded) return@Column

        val showInitialView = !ai.hasRecipe || creatingNew
        if (showInitialView) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("今天想听到什么感觉？", color = theme.text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.weight(1f))
                if (ai.hasRecipe && creatingNew) {
                    Text(
                        "返回当前配方",
                        color = theme.accent,
                        fontSize = 11.5.sp,
                        modifier = Modifier.clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) {
                            creatingNew = false
                            localValidationError = ""
                        },
                    )
                }
            }

            // 2×3 预选感觉卡片：点击仅修改本地需求草稿，不发起 AI 请求、不扣次数
            feelingPresets.chunked(2).forEach { pair ->
                Row(
                    Modifier.fillMaxWidth().height(IntrinsicSize.Max),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    pair.forEach { item ->
                        val selected = selectedFeelingIds.contains(item.id)
                        Column(
                            Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .heightIn(min = 64.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (selected) theme.accent.copy(alpha = 0.14f) else theme.card.copy(alpha = 0.38f))
                                .border(
                                    1.dp,
                                    if (selected) theme.accent.copy(alpha = 0.55f) else theme.line,
                                    RoundedCornerShape(12.dp),
                                )
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                ) {
                                    if (ai.busy) return@clickable
                                    localValidationError = ""
                                    if (selected) selectedFeelingIds.remove(item.id)
                                    else selectedFeelingIds.add(item.id)
                                }
                                .padding(10.dp),
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Text(
                                item.title,
                                color = if (selected) theme.accent else theme.text,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Spacer(Modifier.height(3.dp))
                            Text(
                                item.subtitle,
                                color = theme.muted,
                                fontSize = 10.5.sp,
                                lineHeight = 14.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }

            if (hasConflictHint.isNotEmpty()) {
                Text(hasConflictHint, color = theme.muted, fontSize = 11.sp, lineHeight = 15.sp)
            }

            OutlinedTextField(
                value = promptDraft,
                onValueChange = {
                    promptDraft = it.take(240)
                    localValidationError = ""
                },
                placeholder = { Text("也可以用自己的话补充描述（如：适合深夜听民谣，人声暖一点）", fontSize = 11.5.sp, color = theme.muted) },
                singleLine = false,
                maxLines = 3,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = theme.accent,
                    unfocusedBorderColor = theme.line,
                    focusedTextColor = theme.text,
                    unfocusedTextColor = theme.text,
                ),
                modifier = Modifier.fillMaxWidth(),
            )

            if (localValidationError.isNotEmpty()) {
                Text(localValidationError, color = Color(0xFFE5534B), fontSize = 11.5.sp)
            } else if (ai.error.isNotEmpty()) {
                Text(ai.error, color = Color(0xFFE5534B), fontSize = 11.5.sp, lineHeight = 16.sp)
            }

            val pickedTitles = feelingPresets.filter { selectedFeelingIds.contains(it.id) }.map { it.title }
            val canSubmitInitial = pickedTitles.isNotEmpty() || promptDraft.trim().isNotEmpty()
            Box(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (canSubmitInitial || ai.busy) theme.accent.copy(alpha = 0.16f) else theme.card.copy(alpha = 0.4f))
                    .border(
                        1.dp,
                        if (canSubmitInitial || ai.busy) theme.accent.copy(alpha = 0.55f) else theme.line,
                        RoundedCornerShape(12.dp),
                    )
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                    ) {
                        if (ai.busy) {
                            actions.send("effectsAiCancel", 0.0)
                            return@clickable
                        }
                        val trimmedInput = promptDraft.trim()
                        if (pickedTitles.isEmpty() && trimmedInput.isEmpty()) {
                            localValidationError = "请先选择感觉或输入想听的描述。"
                            return@clickable
                        }
                        val mergedPrompt = buildString {
                            if (pickedTitles.isNotEmpty()) append("期望听感：").append(pickedTitles.joinToString("、"))
                            if (pickedTitles.isNotEmpty() && trimmedInput.isNotEmpty()) append("；")
                            if (trimmedInput.isNotEmpty()) append("补充要求：").append(trimmedInput)
                        }
                        actions.sendText("effectsAiFreePrompt", mergedPrompt)
                    }
                    .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    if (ai.busy) "生成中 · 点击取消" else "生成音效",
                    color = if (canSubmitInitial || ai.busy) theme.accent else theme.muted,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }

            Text(
                when {
                    ai.aiCallsRemaining < 0 -> "正在确认当前可用 AI 额度，请稍候；点击预选卡片不扣次数。"
                    ai.cloudAvailable -> "点击「生成音效」将消耗 1 次 AI 额度（当前可用 ${ai.aiCallsRemaining} 次）；点击预选卡片不扣次数。"
                    else -> "当前可用 AI 额度 ${ai.aiCallsRemaining} 次，需有效 Pro 或测试额度后方可使用 AI 生成。"
                },
                color = theme.muted,
                fontSize = 10.5.sp,
                lineHeight = 14.sp,
            )
            TextButton(onClick = onOpenEntitlements) { Text("权益与兑换", color = theme.accent) }
        } else {
            // 连续创作状态（已生成配方后的渐进式界面）
            // 1. 当前生成的音效名称与简短说明
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(theme.card.copy(alpha = 0.45f))
                    .border(1.dp, theme.accent.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                    .padding(11.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    ai.recipeName.ifEmpty { "AI 定制音效" },
                    color = theme.accent,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    ai.notice.ifEmpty { ai.explanation.ifEmpty { "已生成专属听感方案，可继续微调或保存。" } },
                    color = theme.text,
                    fontSize = 11.5.sp,
                    lineHeight = 16.sp,
                )
            }

            // 2. 原声对比、A/B 盲听（纯本地零额度）
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (bypass) theme.accent.copy(alpha = 0.16f) else theme.card.copy(alpha = 0.45f))
                        .border(1.dp, if (bypass) theme.accent else theme.line, RoundedCornerShape(10.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) { actions.send("effectsBypassToggle", 0.0) }
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        if (bypass) "原声直通中（点击切回）" else "原声对比",
                        color = if (bypass) theme.accent else theme.text,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
                Box(
                    Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (ai.abActive) theme.accent.copy(alpha = 0.16f) else theme.card.copy(alpha = 0.45f))
                        .border(1.dp, if (ai.abActive) theme.accent else theme.line, RoundedCornerShape(10.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) { actions.send("effectsAiAbStart", 0.0) }
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        if (ai.abActive) "重新生成 A/B 盲听" else "A/B 盲听",
                        color = if (ai.abActive) theme.accent else theme.text,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }

            if (ai.abActive) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(theme.accent.copy(alpha = 0.08f))
                        .border(1.dp, theme.accent.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                        .padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text("A/B 双方案盲听（同首歌无缝切换）", color = theme.text, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("A" to "试听方案 A", "B" to "试听方案 B").forEachIndexed { idx, (slot, label) ->
                            val active = !bypass && ai.abSlot == slot
                            Box(
                                Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(if (active) theme.accent.copy(alpha = 0.2f) else theme.card)
                                    .border(1.dp, if (active) theme.accent else theme.line, RoundedCornerShape(9.dp))
                                    .clickable(
                                        interactionSource = remember { MutableInteractionSource() },
                                        indication = null,
                                    ) { actions.send("effectsAiAbSwitch", idx.toDouble()) }
                                    .padding(vertical = 8.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(label, color = if (active) theme.accent else theme.text, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                    Text(if (ai.abSlot == "B") ai.abSummaryB else ai.abSummaryA, color = theme.muted, fontSize = 11.sp)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("我更喜欢 A", "我更喜欢 B").forEachIndexed { idx, label ->
                            Box(
                                Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(theme.card)
                                    .border(1.dp, theme.accent.copy(alpha = 0.45f), RoundedCornerShape(9.dp))
                                    .clickable(
                                        interactionSource = remember { MutableInteractionSource() },
                                        indication = null,
                                    ) { actions.send("effectsAiAbPick", idx.toDouble()) }
                                    .padding(vertical = 7.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(label, color = theme.accent, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }

            // 3. 「还想怎么调整？」区域 + 4. 4~6 个动态微调建议 + 5. 追加输入框 + 6. 「继续调音」按钮
            val suggestions = ai.followUpSuggestions.ifEmpty {
                listOf("再温柔一点", "更有现场感", "声音再近一点", "不要那么吵", "再带劲一点", "换一种感觉")
            }
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(theme.card.copy(alpha = 0.36f))
                    .border(1.dp, theme.line, RoundedCornerShape(12.dp))
                    .padding(11.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("还想怎么调整？", color = theme.text, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                FlowRow(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    suggestions.take(6).forEach { tweak ->
                        val picked = selectedTweaks.contains(tweak)
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (picked) theme.accent.copy(alpha = 0.16f) else theme.card)
                                .border(1.dp, if (picked) theme.accent else theme.line, RoundedCornerShape(999.dp))
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                ) {
                                    if (ai.busy) return@clickable
                                    localValidationError = ""
                                    if (picked) selectedTweaks.remove(tweak)
                                    else selectedTweaks.add(tweak)
                                }
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                        ) {
                            Text(
                                tweak,
                                color = if (picked) theme.accent else theme.muted,
                                fontSize = 11.sp,
                                fontWeight = if (picked) FontWeight.SemiBold else FontWeight.Normal,
                            )
                        }
                    }
                }
                OutlinedTextField(
                    value = followUpDraft,
                    onValueChange = {
                        followUpDraft = it.take(160)
                        localValidationError = ""
                    },
                    placeholder = { Text("输入追加微调要求，可与上方建议组合使用", fontSize = 11.sp, color = theme.muted) },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = theme.accent,
                        unfocusedBorderColor = theme.line,
                        focusedTextColor = theme.text,
                        unfocusedTextColor = theme.text,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                if (localValidationError.isNotEmpty()) {
                    Text(localValidationError, color = Color(0xFFE5534B), fontSize = 11.sp)
                } else if (ai.error.isNotEmpty()) {
                    Text(ai.error, color = Color(0xFFE5534B), fontSize = 11.sp, lineHeight = 15.sp)
                }

                val canContinue = selectedTweaks.isNotEmpty() || followUpDraft.trim().isNotEmpty()
                Box(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (canContinue || ai.busy) theme.accent.copy(alpha = 0.16f) else theme.card)
                        .border(1.dp, if (canContinue || ai.busy) theme.accent.copy(alpha = 0.5f) else theme.line, RoundedCornerShape(10.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) {
                            if (ai.busy) {
                                actions.send("effectsAiCancel", 0.0)
                                return@clickable
                            }
                            val extra = followUpDraft.trim()
                            if (selectedTweaks.isEmpty() && extra.isEmpty()) {
                                localValidationError = "请先选择微调建议或输入追加描述。"
                                return@clickable
                            }
                            val mergedFollowUp = buildString {
                                if (selectedTweaks.isNotEmpty()) append(selectedTweaks.joinToString("、"))
                                if (selectedTweaks.isNotEmpty() && extra.isNotEmpty()) append("；")
                                if (extra.isNotEmpty()) append(extra)
                            }
                            actions.sendText("effectsAiContinue", mergedFollowUp)
                        }
                        .padding(vertical = 9.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        if (ai.busy) "正在调音 · 点击取消" else "继续调音",
                        color = if (canContinue || ai.busy) theme.accent else theme.muted,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                Text(
                    when {
                        ai.aiCallsRemaining < 0 -> "正在确认当前可用 AI 额度，请稍候；选择建议不扣次数。"
                        ai.cloudAvailable -> "点击「继续调音」消耗 1 次 AI 额度（当前可用 ${ai.aiCallsRemaining} 次）；选择建议不扣次数。"
                        else -> "当前可用 AI 额度 ${ai.aiCallsRemaining} 次，需有效 Pro 或测试额度后方可继续云端微调。"
                    },
                    color = theme.muted,
                    fontSize = 10.5.sp,
                )
            }

            // 7. 撤销、恢复、保存配方及重新开始入口
            TextButton(onClick = onOpenEntitlements) { Text("权益与兑换", color = theme.accent) }
            FlowRow(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (ai.canUndo) {
                    Box(
                        Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(theme.card.copy(alpha = 0.45f))
                            .border(1.dp, theme.line, RoundedCornerShape(999.dp))
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) { actions.send("effectsAiUndo", 0.0) }
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                    ) { Text("撤销", color = theme.text, fontSize = 11.5.sp) }
                }
                if (ai.canRedo) {
                    Box(
                        Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(theme.card.copy(alpha = 0.45f))
                            .border(1.dp, theme.line, RoundedCornerShape(999.dp))
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) { actions.send("effectsAiRedo", 0.0) }
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                    ) { Text("恢复", color = theme.text, fontSize = 11.5.sp) }
                }
                Box(
                    Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(theme.accent.copy(alpha = 0.16f))
                        .border(1.dp, theme.accent.copy(alpha = 0.5f), RoundedCornerShape(999.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) {
                            saveNameDraft = ai.recipeName
                            savePromptVisible = !savePromptVisible
                        }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) { Text("保存配方", color = theme.accent, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold) }
                Box(
                    Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(theme.card.copy(alpha = 0.45f))
                        .border(1.dp, theme.line, RoundedCornerShape(999.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) {
                            creatingNew = true
                            localValidationError = ""
                        }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) { Text("重新开始", color = theme.muted, fontSize = 11.5.sp) }
            }

            if (savePromptVisible) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = saveNameDraft,
                        onValueChange = { saveNameDraft = it.take(48) },
                        singleLine = true,
                        placeholder = { Text("输入要保存的配方名称", fontSize = 11.5.sp, color = theme.muted) },
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = theme.accent,
                            unfocusedBorderColor = theme.line,
                            focusedTextColor = theme.text,
                            unfocusedTextColor = theme.text,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(9.dp))
                                .background(theme.accent.copy(alpha = 0.16f))
                                .border(1.dp, theme.accent.copy(alpha = 0.5f), RoundedCornerShape(9.dp))
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                ) {
                                    actions.sendText("effectsAiSave", saveNameDraft.trim())
                                    savePromptVisible = false
                                    saveNameDraft = ""
                                }
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                        ) { Text("确认保存", color = theme.accent, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold) }
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(9.dp))
                                .border(1.dp, theme.line, RoundedCornerShape(9.dp))
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                ) { savePromptVisible = false }
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                        ) { Text("取消", color = theme.muted, fontSize = 11.5.sp) }
                    }
                }
            }
        }
    }
}

/** Keep independent accessible import and disclosure actions on the existing single header row. */
@Composable
private fun RecipeDisclosureHeader(
    theme: ToolsTheme,
    title: String,
    expanded: Boolean,
    importEnabled: Boolean,
    onToggle: () -> Unit,
    onImport: () -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val showImportText = maxWidth >= 280.dp && LocalDensity.current.fontScale <= 1.2f
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier.weight(1f).heightIn(min = 48.dp)
                    .clickable(role = Role.Button, onClick = onToggle)
                    .semantics { stateDescription = if (expanded) "已展开" else "已折叠" },
                contentAlignment = Alignment.CenterStart,
            ) { Text(title, color = theme.text, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold) }
            Row(
                Modifier.heightIn(min = 48.dp).widthIn(min = 48.dp)
                    .clickable(enabled = importEnabled, role = Role.Button, onClick = onImport)
                    .semantics { contentDescription = "导入配方" }
                    .padding(horizontal = 4.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val color = if (importEnabled) theme.accent else theme.muted
                PageIcon("download", color, Modifier.size(16.dp))
                if (showImportText) Text("导入", color = color, fontSize = 12.sp, modifier = Modifier.padding(start = 3.dp))
            }
            Box(
                Modifier.size(48.dp).clickable(role = Role.Button, onClick = onToggle)
                    .semantics { contentDescription = if (expanded) "折叠音效配方" else "展开音效配方" },
                contentAlignment = Alignment.CenterEnd,
            ) { PageIcon(if (expanded) "chevron-up" else "chevron-down", theme.accent, Modifier.size(16.dp)) }
        }
    }
}

@Composable
private fun EffectsDisclosureHeader(
    theme: ToolsTheme,
    title: String,
    expanded: Boolean,
    hint: String? = null,
    onClick: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { stateDescription = if (expanded) "已展开" else "已收起" }
            .padding(vertical = 5.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, color = theme.text, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
            if (hint != null) Text(hint, color = theme.muted, fontSize = 11.5.sp, lineHeight = 16.sp)
        }
        PageIcon(if (expanded) "chevron-up" else "chevron-down", theme.accent, Modifier.size(16.dp))
    }
}

@Composable
private fun SoundscapeStyles(
    theme: ToolsTheme,
    mode: String,
    vividAvailable: Boolean,
    onSelect: (Int) -> Unit,
) {
    val shape = RoundedCornerShape(999.dp)
    val visualInset = 9.dp
    Box(contentAlignment = Alignment.Center) {
        // Keep the visible capsule compact (48 - 2 × 9 = 30dp at normal text size).
        // Separate hit targets own the full height without stretching the painted background.
        Box(
            Modifier.matchParentSize().padding(vertical = visualInset)
                .clip(shape).background(theme.card).border(1.dp, theme.line, shape)
                .testTag("soundscape-style-track"),
        )
        Row(
            Modifier.padding(horizontal = 2.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            listOf("natural" to "自然", "vivid" to "鲜明").forEachIndexed { index, (key, name) ->
                val active = key == mode
                val color = if (active) theme.accent else theme.muted
                val interaction = remember { MutableInteractionSource() }
                val pressed by interaction.collectIsPressedAsState()
                val focused by interaction.collectIsFocusedAsState()
                val fill = when {
                    pressed -> theme.accent.copy(alpha = if (active) 0.26f else 0.14f)
                    active -> theme.accent.copy(alpha = 0.16f)
                    else -> Color.Transparent
                }
                Box(
                    Modifier.heightIn(min = 48.dp).widthIn(min = 48.dp)
                        .clickable(interactionSource = interaction, indication = null, role = Role.Tab) { onSelect(index) }
                        .semantics { selected = active }
                        .padding(vertical = visualInset + 2.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Row(
                        Modifier.heightIn(min = 26.dp).widthIn(min = 48.dp)
                            .clip(shape).background(fill)
                            .then(if (focused) Modifier.border(1.dp, theme.accent, shape) else Modifier)
                            .padding(horizontal = 10.dp, vertical = 2.dp),
                        horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(name, color = color, fontSize = 11.sp, softWrap = false, maxLines = 1,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal)
                        if (index == 1 && !vividAvailable) {
                            Text("Pro", modifier = Modifier
                                .background(theme.accent.copy(alpha = 0.11f), RoundedCornerShape(5.dp))
                                .padding(horizontal = 4.dp, vertical = 1.dp),
                                color = theme.accent, fontSize = 9.sp, softWrap = false, maxLines = 1,
                                fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PromoCampaignDialog(
    theme: ToolsTheme,
    promo: MinimalPromoCampaignState,
    pro: MinimalProEntitlementState,
    onClaim: () -> Unit,
    onUseAiNow: () -> Unit,
    onDismiss: () -> Unit,
) {
    val dateFmt = remember { java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.CHINA) }
    var previewTapNotice by remember(promo.campaignId, promo.isPreview) { mutableStateOf("") }
    val promoSoldOut = !promo.isPreview && !promo.claimed &&
        (promo.soldOut || (promo.maxClaims > 0 && promo.remainingClaims <= 0))
    val validText = remember(promo.startsAt, promo.endsAt) {
        val start = if (promo.startsAt > 0L) dateFmt.format(java.util.Date(promo.startsAt)) else "即日"
        val end = if (promo.endsAt > 0L) dateFmt.format(java.util.Date(promo.endsAt)) else "名额领完或活动结束"
        "$start ～ $end"
    }
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(theme.surface)
                .border(1.dp, theme.line, RoundedCornerShape(20.dp))
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            promo.name.ifBlank { "听屿音效 Pro · 限免体验活动" },
                            color = theme.text,
                            fontSize = 15.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 2,
                        )
                    }
                    if (promo.subtitle.isNotBlank()) {
                        Text(promo.subtitle, color = theme.muted, fontSize = 11.5.sp, lineHeight = 16.sp)
                    }
                }
                Box(
                    Modifier
                        .size(32.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = onDismiss,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("✕", color = theme.muted, fontSize = 14.sp)
                }
            }

            if (!promo.active) {
                Text(
                    "当前暂无开放中的限免体验活动，原有免费音效及已保存配方均可正常使用。",
                    color = theme.muted,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                )
            } else {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        "高级声境" to "${promo.trialDays} 天",
                        "赠送 AI" to "${promo.aiCallsPerClaim} 次",
                        "剩余名额" to "${promo.remainingClaims}/${promo.maxClaims}",
                    ).forEach { (k, v) ->
                        Column(
                            Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(12.dp))
                                .background(theme.card)
                                .border(1.dp, theme.line, RoundedCornerShape(12.dp))
                                .padding(horizontal = 8.dp, vertical = 9.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(k, color = theme.muted, fontSize = 10.5.sp, maxLines = 1)
                            Text(v, color = theme.accent, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                        }
                    }
                }

                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(theme.card)
                        .border(1.dp, theme.line, RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text("活动有效期：$validText", color = theme.text, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                    Text(
                        promo.description.ifBlank { "赠送 AI 次数不每日刷新；体验期满或活动结束后，已保存的个人音效配方永久免费可用。" },
                        color = theme.muted,
                        fontSize = 11.sp,
                        lineHeight = 16.sp,
                    )
                }

                if (promo.isPreview) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(11.dp))
                            .background(Color(0xFFF59E0B).copy(alpha = 0.12f))
                            .border(1.dp, Color(0xFFF59E0B).copy(alpha = 0.45f), RoundedCornerShape(11.dp))
                            .padding(horizontal = 11.dp, vertical = 8.dp),
                    ) {
                        Text(
                            "未发布预览模式 · 当前仅对管理员授权内部测试/指定内测设备可见，浏览或模拟点击均不占用领取名额、不发放实际权益、不消耗 AI 额度。",
                            color = theme.text,
                            fontSize = 11.sp,
                            lineHeight = 15.sp,
                        )
                    }
                }

                if (pro.isPro || pro.isInternalTester) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(11.dp))
                            .background(theme.accent.copy(alpha = 0.09f))
                            .border(1.dp, theme.accent.copy(alpha = 0.35f), RoundedCornerShape(11.dp))
                            .padding(horizontal = 11.dp, vertical = 8.dp),
                    ) {
                        val tierTag = when {
                            pro.isInternalTester -> "内部测试"
                            pro.isLifetime -> "永久 Pro"
                            pro.entitlementSource == "promo_trial" -> "活动体验"
                            else -> "正式 Pro"
                        }
                        val permanentNotice = if (promo.isPreview) {
                            "你当前已持有「$tierTag」权益，可以正常预览限免入口与活动弹窗，且不占用任何名额。"
                        } else {
                            "你当前已持有「$tierTag」权益，浏览或领取活动均不会降低或覆盖原有权益。"
                        }
                        Text(
                            permanentNotice,
                            color = theme.accent,
                            fontSize = 11.sp,
                            lineHeight = 15.sp,
                        )
                    }
                }

                if (promoSoldOut) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(11.dp))
                            .background(Color(0xFFE5534B).copy(alpha = 0.10f))
                            .border(1.dp, Color(0xFFE5534B).copy(alpha = 0.40f), RoundedCornerShape(11.dp))
                            .padding(horizontal = 11.dp, vertical = 8.dp),
                    ) {
                        Text(
                            "本期限免体验名额已全部领完，后续开放请关注应用内公告；活动结束后入口将自动隐藏。",
                            color = Color(0xFFE5534B),
                            fontSize = 11.sp,
                            lineHeight = 15.sp,
                        )
                    }
                }
            }

            if (promo.error.isNotEmpty()) {
                Text(promo.error, color = Color(0xFFE5534B), fontSize = 11.5.sp, lineHeight = 16.sp)
            } else if (previewTapNotice.isNotEmpty()) {
                Text(previewTapNotice, color = theme.accent, fontSize = 11.5.sp, lineHeight = 16.sp)
            } else if (promo.notice.isNotEmpty()) {
                Text(promo.notice, color = theme.accent, fontSize = 11.5.sp, lineHeight = 16.sp)
            }

            if (promo.active) {
                val canClaim = !promo.isPreview && !promo.claimed && !promo.busy && !promo.claimPaused && !promoSoldOut
                val ctaClickable = promo.isPreview || promo.claimed || canClaim
                val ctaLabel = when {
                    promo.isPreview -> "模拟点击领取（预览 · 不占名额）"
                    promo.claimed -> "已领取 · 立即前往 AI 调音师"
                    promo.busy -> "正在领取…"
                    promo.claimPaused -> "当前已暂停领取"
                    promoSoldOut -> "本期限免名额已领完"
                    else -> "立即领取"
                }
                Box(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (ctaClickable) theme.accent.copy(alpha = 0.16f) else theme.card)
                        .border(
                            1.dp,
                            if (ctaClickable) theme.accent.copy(alpha = 0.55f) else theme.line,
                            RoundedCornerShape(12.dp),
                        )
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            enabled = ctaClickable,
                        ) {
                            when {
                                promo.isPreview -> {
                                    previewTapNotice = "预览提示：正式上线后普通用户点击此处将立即激活限免权益；本次为预览操作，未占用名额、未发放权益、未消耗任何 AI 额度。"
                                }
                                promo.claimed -> onUseAiNow()
                                else -> onClaim()
                            }
                        }
                        .padding(vertical = 11.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        ctaLabel,
                        color = if (ctaClickable) theme.accent else theme.muted,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

// ---- 洛雪音源页 ----
