package io.github.huleixin.tingyu.chrome

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.playback.usb.AudioOutputManager
import io.github.huleixin.tingyu.playback.usb.AudioOutputManager.FallbackPolicy
import io.github.huleixin.tingyu.playback.usb.AudioOutputManager.LivePipelineSnapshot
import io.github.huleixin.tingyu.playback.usb.AudioOutputManager.OutputMode
import io.github.huleixin.tingyu.playback.usb.AudioOutputManager.PlugAttachPolicy
import io.github.huleixin.tingyu.playback.usb.AudioOutputManager.PlugDetachPolicy
import io.github.huleixin.tingyu.playback.usb.AudioOutputManager.ProcessingMode
import io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.pro.ProAuthStore
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun UsbAudioSettingsPage(onBack: () -> Unit) {
    val context = LocalContext.current
    val palette = LocalInterfacePalette.current
    val insets = LocalSettingsSafeInsets.current
    val scope = rememberCoroutineScope()

    val outputManager = remember(context) { AudioOutputManager.get(context) }
    val proStore = remember(context) { ProAuthStore(context) }
    val proAuthManager = remember(context) { ProAuthManager(context) }
    val snapshot by outputManager.snapshot.collectAsState()

    var proRecord by remember { mutableStateOf(proStore.loadEntitlement()) }
    var lastRecoveryCode by remember { mutableStateOf("") }
    var cardCodeInput by remember { mutableStateOf("") }
    var recoveryCodeInput by remember { mutableStateOf("") }
    var showRecoverySection by remember { mutableStateOf(false) }
    var redeeming by remember { mutableStateOf(false) }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var statusIsError by remember { mutableStateOf(false) }
    var showCapabilityDetails by remember { mutableStateOf(false) }
    var showDiagnosticsDetails by remember { mutableStateOf(false) }
    var diagnosticsRefreshTick by remember { mutableIntStateOf(0) }

    BackHandler(onBack = onBack)

    LaunchedEffect(Unit) {
        outputManager.refreshSnapshot()
        proRecord = proStore.loadEntitlement()
        if (proRecord.deviceToken.isNotBlank()) {
            proAuthManager.refreshStatus()
            proRecord = proStore.loadEntitlement()
            outputManager.refreshSnapshot()
        }
    }

    val cardColor = if (palette.light) Color.White.copy(alpha = 0.84f) else Color(0xFF151C20).copy(alpha = 0.90f)
    val cardBorder = if (palette.light) palette.ink.copy(alpha = 0.08f) else Color.White.copy(alpha = 0.09f)
    val subCardColor = if (palette.light) palette.ink.copy(alpha = 0.035f) else Color.White.copy(alpha = 0.045f)
    val accentBg = palette.accent.copy(alpha = if (palette.light) 0.12f else 0.18f)
    val greenColor = if (palette.light) Color(0xFF0D7A5F) else Color(0xFF34D399)
    val amberColor = if (palette.light) Color(0xFFB45309) else Color(0xFFFBBF24)
    val redColor = if (palette.light) Color(0xFFB91C1C) else Color(0xFFF87171)

    val topSafeDp = insets?.top ?: 0f
    val bottomSafeDp = insets?.bottom ?: 0f

    Box(
        Modifier
            .fillMaxSize()
            .testTag("usb-audio-settings-page")
            .background(palette.surface)
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = 20.dp,
                end = 20.dp,
                top = (topSafeDp + 16f).dp,
                bottom = (bottomSafeDp + 44f).dp,
            ),
            verticalArrangement = Arrangement.spacedBy(14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // Top bar
            item {
                Row(
                    Modifier
                        .widthIn(max = 760.dp)
                        .fillMaxWidth()
                        .padding(bottom = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            Modifier
                                .size(36.dp)
                                .clip(CircleShape)
                                .background(palette.card)
                                .border(0.75.dp, palette.border, CircleShape)
                                .clickable(onClick = onBack),
                            contentAlignment = Alignment.Center,
                        ) {
                            UsbBackChevron(palette.ink)
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                "USB 音频输出",
                                color = palette.ink,
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                "USB DAC 独占驱动 · Bit-Perfect 原始直通 · Hi-Fi Pro",
                                color = palette.muted,
                                fontSize = 12.sp,
                            )
                        }
                    }
                    StatusPill(
                        label = when {
                            snapshot.interfaceClaimed && snapshot.bitPerfectActive -> "Bit-Perfect 直通中"
                            snapshot.effectiveRouteId == "usb_exclusive_dac" && snapshot.dspActive -> "USB 独占 · DSP"
                            snapshot.effectiveRouteId == "usb_exclusive_dac" -> "USB 独占传输 · 待核验直通"
                            snapshot.interfaceClaimed -> "接口已占用 · 待播放"
                            snapshot.deviceConnected -> "USB DAC 已就绪"
                            else -> "系统音频输出"
                        },
                        tint = when {
                            snapshot.interfaceClaimed && snapshot.bitPerfectActive -> greenColor
                            snapshot.interfaceClaimed -> palette.accent
                            snapshot.deviceConnected -> amberColor
                            else -> palette.muted
                        },
                        light = palette.light,
                    )
                }
            }

            // 1. 当前音频设备
            item {
                UsbSectionCard(
                    title = "当前音频设备",
                    subtitle = if (snapshot.deviceConnected) "已识别外接 USB 音频硬件与 UAC 描述符" else "实时监测 Type-C / OTG 外接 USB 解码耳放",
                    cardColor = cardColor,
                    cardBorder = cardBorder,
                    palette = palette,
                ) {
                    if (!snapshot.deviceConnected) {
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(subCardColor)
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box(
                                    Modifier
                                        .size(8.dp)
                                        .clip(CircleShape)
                                        .background(palette.muted.copy(alpha = 0.6f))
                                )
                                Text(
                                    "当前未检测到外接 USB DAC",
                                    color = palette.ink,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Text(
                                "当前使用系统默认输出通道（扬声器 / 蓝牙 / 系统耳机）。您可预先配置输出模式、独占策略或激活 Hi-Fi Pro 权益，插入 USB 小尾巴或桌面 DAC 后将自动识别并按策略接管。",
                                color = palette.muted,
                                fontSize = 12.sp,
                                lineHeight = 18.sp,
                            )
                        }
                    } else {
                        val vidPidText = if (snapshot.vendorId > 0 || snapshot.productId > 0) {
                            String.format(Locale.US, "%04X:%04X", snapshot.vendorId, snapshot.productId)
                        } else {
                            "系统 USB"
                        }
                        val maxRate = snapshot.supportedSampleRates.maxOrNull() ?: 0
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(subCardColor)
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Top,
                            ) {
                                Column(
                                    Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(3.dp),
                                ) {
                                    Text(
                                        snapshot.deviceName,
                                        color = palette.ink,
                                        fontSize = 16.sp,
                                        fontWeight = FontWeight.Bold,
                                    )
                                    Text(
                                        "VID:PID $vidPidText · 通道：${snapshot.effectiveRouteLabel}",
                                        color = palette.muted,
                                        fontSize = 12.sp,
                                        fontFamily = FontFamily.Monospace,
                                    )
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    if (snapshot.uacVersion > 0) {
                                        StatusPill(
                                            label = "UAC ${snapshot.uacVersion}.0",
                                            tint = palette.accent,
                                            light = palette.light,
                                        )
                                    }
                                    StatusPill(
                                        label = when {
                                            snapshot.interfaceClaimed -> "已独占接管"
                                            snapshot.hasUsbPermission -> "已授权"
                                            else -> "待授权"
                                        },
                                        tint = when {
                                            snapshot.interfaceClaimed -> greenColor
                                            snapshot.hasUsbPermission -> amberColor
                                            else -> redColor
                                        },
                                        light = palette.light,
                                    )
                                }
                            }

                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                MetricChip(
                                    label = "最高采样率",
                                    value = if (maxRate > 0) formatHz(maxRate) else "自适应",
                                    palette = palette,
                                )
                                MetricChip(
                                    label = "支持位深",
                                    value = if (snapshot.supportedBitDepths.isNotEmpty()) {
                                        snapshot.supportedBitDepths.joinToString("/") { "${it}-bit" }
                                    } else "自适应",
                                    palette = palette,
                                )
                                MetricChip(
                                    label = "声道规格",
                                    value = "${snapshot.supportedChannels}ch",
                                    palette = palette,
                                )
                                MetricChip(
                                    label = "时钟同步",
                                    value = snapshot.syncTypeLabel.ifBlank { "未确认" },
                                    palette = palette,
                                )
                            }

                            if (snapshot.supportedSampleRates.isNotEmpty()) {
                                Text(
                                    "支持采样率：${snapshot.supportedSampleRates.joinToString(" / ") { formatHz(it) }}",
                                    color = palette.muted,
                                    fontSize = 11.5.sp,
                                    lineHeight = 16.sp,
                                )
                            }

                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                if (!snapshot.hasUsbPermission) {
                                    ActionChipButton(
                                        label = "申请 USB 权限",
                                        primary = true,
                                        palette = palette,
                                        onClick = { outputManager.requestUsbPermissionForCurrentDevice() },
                                    )
                                } else if (!snapshot.interfaceClaimed && snapshot.hifiProEntitled) {
                                    ActionChipButton(
                                        label = "立即激活 USB 独占",
                                        primary = true,
                                        palette = palette,
                                        onClick = { outputManager.setOutputMode(OutputMode.USB_EXCLUSIVE) },
                                    )
                                }
                                ActionChipButton(
                                    label = "刷新设备状态",
                                    primary = false,
                                    palette = palette,
                                    onClick = { outputManager.refreshSnapshot() },
                                )
                            }
                        }
                    }

                    if (snapshot.fallbackReason.isNotBlank()) {
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(amberColor.copy(alpha = 0.12f))
                                .border(0.75.dp, amberColor.copy(alpha = 0.30f), RoundedCornerShape(12.dp))
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                snapshot.fallbackReason,
                                color = amberColor,
                                fontSize = 12.sp,
                                lineHeight = 17.sp,
                            )
                        }
                    }
                }
            }

            // 2. 音频输出模式
            item {
                UsbSectionCard(
                    title = "音频输出模式",
                    subtitle = "普通系统输出与 USB 高保真永久免费；USB 独占直通需激活 Hi-Fi Pro",
                    cardColor = cardColor,
                    cardBorder = cardBorder,
                    palette = palette,
                ) {
                    ModeSelectionCard(
                        title = "自动输出",
                        badge = "免费",
                        badgeTint = palette.muted,
                        description = "使用 Android 标准音频路由，自动在扬声器、蓝牙耳机与外接耳机之间无缝切换。",
                        selected = snapshot.outputMode == OutputMode.AUTO,
                        palette = palette,
                        onClick = { outputManager.setOutputMode(OutputMode.AUTO) },
                    )
                    ModeSelectionCard(
                        title = "USB 高保真",
                        badge = "免费",
                        badgeTint = greenColor,
                        description = "走 Android 系统 USB 音频路径，无需独占硬件权限，兼容后台多应用混音。实际输出格式由系统决定，此模式不保证 Bit-Perfect。",
                        selected = snapshot.outputMode == OutputMode.USB_HIFI,
                        palette = palette,
                        onClick = { outputManager.setOutputMode(OutputMode.USB_HIFI) },
                    )
                    ModeSelectionCard(
                        title = "USB 独占",
                        badge = if (snapshot.hifiProEntitled) "Hi-Fi Pro 已解锁" else "需 Hi-Fi Pro",
                        badgeTint = if (snapshot.hifiProEntitled) palette.accent else amberColor,
                        description = "通过听屿底层 USB 独占驱动直接接管 UAC 1.0/2.0/3.0 解码器，绕过 Android AudioFlinger 系统混音器与固定 48kHz 重采样。",
                        selected = snapshot.outputMode == OutputMode.USB_EXCLUSIVE,
                        palette = palette,
                        onClick = {
                            if (!snapshot.hifiProEntitled) {
                                statusIsError = false
                                statusMessage = "USB 独占与 Bit-Perfect 直通属于 Hi-Fi Pro 专属能力，请在下方输入 Hi-Fi Pro 或全功能 Pro 卡密激活。"
                                Toast.makeText(
                                    context,
                                    "请先在下方「Hi-Fi Pro 权益」卡片激活 Hi-Fi Pro 卡密",
                                    Toast.LENGTH_SHORT
                                ).show()
                            } else {
                                outputManager.setOutputMode(OutputMode.USB_EXCLUSIVE)
                            }
                        },
                    )
                }
            }

            // 3. 实时音频链路
            item {
                UsbSectionCard(
                    title = "实时音频链路",
                    subtitle = "全程监测音源规格、解码 PCM、内部处理精度与最终硬件输出规格",
                    cardColor = cardColor,
                    cardBorder = cardBorder,
                    palette = palette,
                ) {
                    val verdictColor = if (snapshot.bitPerfectActive) greenColor else amberColor
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(verdictColor.copy(alpha = if (palette.light) 0.10f else 0.15f))
                            .border(0.75.dp, verdictColor.copy(alpha = 0.32f), RoundedCornerShape(14.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                if (snapshot.bitPerfectActive) "Bit-Perfect 原始直通已生效" else "当前非 Bit-Perfect 输出",
                                color = verdictColor,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                            )
                            StatusPill(
                                label = snapshot.effectiveRouteLabel,
                                tint = verdictColor,
                                light = palette.light,
                            )
                        }
                        Text(
                            snapshot.bitPerfectReason,
                            color = palette.ink.copy(alpha = 0.85f),
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                        )
                    }

                    // 4-stage pipeline cards
                    val src = snapshot.sourceFormat
                    val dec = snapshot.decodedFormat
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(subCardColor)
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        SignalStageRow(
                            step = "01",
                            title = "音源文件 / 流规格",
                            value = if (src.confirmed || src.sampleRateHz > 0) {
                                buildString {
                                    val fmtTag = listOf(src.container, src.codec).filter { it.isNotBlank() }.joinToString("/")
                                    append(fmtTag.ifBlank { "音频流" })
                                    if (src.sampleRateHz > 0) append(" · ${formatHz(src.sampleRateHz)}")
                                    if (src.bitDepth > 0) append(" / ${src.bitDepth}-bit")
                                    if (src.channels > 0) append(" / ${src.channels}ch")
                                }
                            } else {
                                "等待音轨元数据确认"
                            },
                            palette = palette,
                        )
                        SignalStageRow(
                            step = "02",
                            title = "解码 PCM 规格",
                            value = if (dec.sampleRateHz > 0) {
                                "${formatHz(dec.sampleRateHz)} / ${dec.bitDepth}-bit / ${dec.channels}ch"
                            } else {
                                "等待原生解码器输出"
                            },
                            palette = palette,
                        )
                        SignalStageRow(
                            step = "03",
                            title = "内部处理链路",
                            value = when {
                                snapshot.bitPerfectActive -> "${snapshot.processingBitDepth}-bit 原始直通（零增益 · 零 DSP · 零重采样）"
                                snapshot.effectiveRouteId == "usb_exclusive_dac" && snapshot.dspActive -> "${snapshot.processingBitDepth}-bit 高精度 DSP（听屿音效增强）"
                                snapshot.interfaceClaimed -> "接口已占用，等待传输与格式核验"
                                else -> "${snapshot.processingBitDepth}-bit 标准链路"
                            },
                            palette = palette,
                        )
                        SignalStageRow(
                            step = "04",
                            title = "最终硬件输出",
                            value = if (snapshot.finalOutputSampleRateHz > 0) {
                                "${snapshot.effectiveRouteLabel} · ${formatHz(snapshot.finalOutputSampleRateHz)} / ${snapshot.finalOutputBitDepth}-bit / ${snapshot.finalOutputChannels}ch"
                            } else {
                                "${snapshot.effectiveRouteLabel} · 自适应系统时钟"
                            },
                            palette = palette,
                        )
                    }

                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        ChainBadge(
                            title = "DSP / 均衡器",
                            status = if (!snapshot.dspActive) "已旁路" else "已开启",
                            clean = !snapshot.dspActive,
                            palette = palette,
                            greenColor = greenColor,
                            amberColor = amberColor,
                        )
                        ChainBadge(
                            title = "采样率转换",
                            status = if (!snapshot.resamplingActive) "无重采样" else "重采样开启",
                            clean = !snapshot.resamplingActive,
                            palette = palette,
                            greenColor = greenColor,
                            amberColor = amberColor,
                        )
                        ChainBadge(
                            title = "软件音量 / ReplayGain",
                            status = if (!snapshot.softwareGainActive) "1.0x 原始电平" else "软件增益开启",
                            clean = !snapshot.softwareGainActive,
                            palette = palette,
                            greenColor = greenColor,
                            amberColor = amberColor,
                        )
                        ChainBadge(
                            title = "系统混音器",
                            status = if (!snapshot.systemMixerActive) "已绕过 AudioFlinger" else "经过系统混音",
                            clean = !snapshot.systemMixerActive,
                            palette = palette,
                            greenColor = greenColor,
                            amberColor = amberColor,
                        )
                        ChainBadge(
                            title = "自动混音过渡",
                            status = if (!snapshot.automixActive) "单轨播放" else "双播放器交叠",
                            clean = !snapshot.automixActive,
                            palette = palette,
                            greenColor = greenColor,
                            amberColor = amberColor,
                        )
                    }
                }
            }

            // 4. 独占设置
            item {
                UsbSectionCard(
                    title = "独占设置与硬件控制",
                    subtitle = "Bit-Perfect 直通策略、UAC 硬件音量、插拔行为与专项诊断",
                    cardColor = cardColor,
                    cardBorder = cardBorder,
                    palette = palette,
                ) {
                    Text(
                        "独占信号处理策略",
                        color = palette.ink,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    ProcessingModePair { cell ->
                        ProcessingModeOption(
                            modifier = cell,
                            title = "Bit-Perfect 原始直通",
                            subtitle = "自动旁路 EQ、声境、AI 调音、ReplayGain 与软件音量，采样点 1:1 透传，退出后自动恢复原音效。",
                            selected = snapshot.processingMode == ProcessingMode.BIT_PERFECT,
                            palette = palette,
                            onClick = { outputManager.setProcessingMode(ProcessingMode.BIT_PERFECT) },
                        )
                        ProcessingModeOption(
                            modifier = cell,
                            title = "音效增强输出",
                            subtitle = "在 USB 独占高采样率/24-32bit 链路上运行听屿 EQ 与音效（明确标识为非 Bit-Perfect）。",
                            selected = snapshot.processingMode == ProcessingMode.DSP_ENHANCED,
                            palette = palette,
                            onClick = { outputManager.setProcessingMode(ProcessingMode.DSP_ENHANCED) },
                        )
                    }

                    SettingSwitchRow(
                        title = "自动匹配音源采样率",
                        subtitle = "开启时匹配音源时钟；关闭时仅直通与 DAC 当前时钟一致的曲目，其余按异常回退策略处理，不进行独占重采样",
                        checked = snapshot.autoMatchSampleRate,
                        palette = palette,
                        onCheckedChange = { outputManager.setAutoMatchSampleRate(it) },
                    )

                    val currentDb = snapshot.hardwareVolumeDb ?: 0
                    val minDb = snapshot.hardwareVolumeRangeDb?.first ?: -60
                    val maxDb = snapshot.hardwareVolumeRangeDb?.second ?: 0

                    SettingSwitchRow(
                        title = "UAC 硬件音量控制",
                        subtitle = if (snapshot.hardwareVolumeSupported) {
                            "当前 DAC 支持 UAC Feature Unit 硬件衰减器（${formatDb(currentDb)}），调节音量不破坏 PCM 样本精度"
                        } else {
                            "优先使用 USB DAC 内部硬件音量寄存器；若设备无硬件音量单元则保持 0 dB 满幅直通"
                        },
                        checked = snapshot.hardwareVolumeEnabled,
                        palette = palette,
                        onCheckedChange = { outputManager.setHardwareVolumeEnabled(it) },
                    )

                    if (snapshot.hardwareVolumeSupported && snapshot.hardwareVolumeEnabled) {
                        var sliderDb by remember(currentDb) {
                            mutableFloatStateOf(currentDb.toFloat())
                        }
                        val rangeMin = minDb.toFloat()
                        val rangeMax = maxDb.coerceAtLeast(minDb + 1).toFloat()
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(subCardColor)
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "DAC 硬件衰减器音量",
                                    color = palette.ink,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    if (snapshot.hardwareMuted) "已静音" else formatDb(sliderDb.toInt()),
                                    color = palette.accent,
                                    fontSize = 12.sp,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Slider(
                                value = sliderDb.coerceIn(rangeMin, rangeMax),
                                onValueChange = {
                                    sliderDb = it
                                    outputManager.setHardwareVolumeDb(it.toInt())
                                },
                                valueRange = rangeMin..rangeMax,
                                colors = SliderDefaults.colors(
                                    thumbColor = palette.accent,
                                    activeTrackColor = palette.accent,
                                    inactiveTrackColor = palette.ink.copy(alpha = 0.14f),
                                ),
                            )
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "量程：${formatDb(minDb)} ~ ${formatDb(maxDb)}（安全上限 ${snapshot.maxVolumePercent}%）",
                                    color = palette.muted,
                                    fontSize = 11.sp,
                                )
                                ActionChipButton(
                                    label = if (snapshot.hardwareMuted) "取消硬件静音" else "硬件静音",
                                    primary = false,
                                    palette = palette,
                                    onClick = { outputManager.setHardwareMuted(!snapshot.hardwareMuted) },
                                )
                            }
                        }
                    }

                    PolicyChoiceRow(
                        title = "USB DAC 插入策略",
                        options = listOf(
                            PlugAttachPolicy.PROMPT to "插入时提示切换",
                            PlugAttachPolicy.AUTO_SWITCH to "自动进入上次模式",
                            PlugAttachPolicy.MANUAL to "仅手动切换",
                        ),
                        selected = snapshot.attachPolicy,
                        palette = palette,
                        onSelect = { outputManager.setAttachPolicy(it) },
                    )
                    PolicyChoiceRow(
                        title = "USB DAC 拔出策略",
                        options = listOf(
                            PlugDetachPolicy.PAUSE to "立即暂停（防外放）",
                            PlugDetachPolicy.FALLBACK_SYSTEM to "回退系统扬声器",
                        ),
                        selected = snapshot.detachPolicy,
                        palette = palette,
                        onSelect = { outputManager.setDetachPolicy(it) },
                    )
                    PolicyChoiceRow(
                        title = "独占异常回退策略",
                        options = listOf(
                            FallbackPolicy.PAUSE_AND_NOTIFY to "暂停并提示",
                            FallbackPolicy.AUTO_FALLBACK to "自动回退系统输出",
                        ),
                        selected = snapshot.fallbackPolicy,
                        palette = palette,
                        onSelect = { outputManager.setFallbackPolicy(it) },
                    )

                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        ActionChipButton(
                            label = if (showCapabilityDetails) "收起设备能力详情" else "查看设备能力详情",
                            primary = false,
                            palette = palette,
                            onClick = { showCapabilityDetails = !showCapabilityDetails },
                        )
                        ActionChipButton(
                            label = if (showDiagnosticsDetails) "收起 USB 专项诊断" else "查看 USB 专项诊断",
                            primary = false,
                            palette = palette,
                            onClick = {
                                diagnosticsRefreshTick++
                                showDiagnosticsDetails = !showDiagnosticsDetails
                            },
                        )
                    }

                    AnimatedVisibility(visible = showCapabilityDetails) {
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(subCardColor)
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                "UAC 音频拓扑与接口能力",
                                color = palette.ink,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                buildCapabilitySummaryText(snapshot),
                                color = palette.muted,
                                fontSize = 11.5.sp,
                                fontFamily = FontFamily.Monospace,
                                lineHeight = 17.sp,
                            )
                        }
                    }

                    AnimatedVisibility(visible = showDiagnosticsDetails) {
                        val entries = remember(diagnosticsRefreshTick, snapshot) {
                            UsbDiagnosticsLedger.snapshotEntries()
                        }
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(subCardColor)
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "USB 专项诊断账本（随用户反馈自动上报）",
                                    color = palette.ink,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                ActionChipButton(
                                    label = "复制诊断日志",
                                    primary = false,
                                    palette = palette,
                                    onClick = {
                                        copyUsbDiagnosticsToClipboard(context, snapshot)
                                    },
                                )
                            }
                            if (entries.isEmpty()) {
                                Text(
                                    "暂无 USB 异常或事件记录",
                                    color = palette.muted,
                                    fontSize = 11.5.sp,
                                )
                            } else {
                                entries.takeLast(10).reversed().forEach { entry ->
                                    Text(
                                        "[${formatTimeOnly(entry.atMs)}] ${entry.category}/${entry.level}: ${entry.message}",
                                        color = palette.muted,
                                        fontSize = 11.sp,
                                        fontFamily = FontFamily.Monospace,
                                        lineHeight = 15.sp,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // 5. Hi-Fi Pro 权益
            item {
                UsbSectionCard(
                    title = "Hi-Fi Pro 权益与卡密激活",
                    subtitle = "独立于听屿音效 Pro，支持 Hi-Fi Pro 专属卡密或听屿全功能组合卡密",
                    cardColor = cardColor,
                    cardBorder = cardBorder,
                    palette = palette,
                ) {
                    val hifiActive = proRecord.isCurrentlyHifiPro()
                    val soundActive = proRecord.isCurrentlyPro()
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (hifiActive) accentBg else subCardColor)
                            .border(
                                0.75.dp,
                                if (hifiActive) palette.accent.copy(alpha = 0.35f) else cardBorder,
                                RoundedCornerShape(14.dp),
                            )
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(
                                Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    when {
                                        hifiActive && soundActive -> "听屿全功能 Pro（音效 Pro + Hi-Fi Pro）"
                                        hifiActive -> "听屿 Hi-Fi Pro 已激活"
                                        soundActive -> "当前已激活音效 Pro · 未激活 Hi-Fi Pro"
                                        else -> "Hi-Fi Pro 未激活"
                                    },
                                    color = palette.ink,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                                Text(
                                    if (hifiActive) {
                                        if (proRecord.hifiIsLifetime || proRecord.hifiExpiresAtMs == 0L) {
                                            "有效期：永久有效 · 支持最多 ${proRecord.maxDevices} 台设备同时绑定"
                                        } else {
                                            "有效期至：${formatDateTime(proRecord.hifiExpiresAtMs)}"
                                        }
                                    } else {
                                        "激活后解锁：USB 独占驱动、Bit-Perfect 原始直通、原生采样率自动切换、UAC 硬件音量"
                                    },
                                    color = palette.muted,
                                    fontSize = 12.sp,
                                    lineHeight = 17.sp,
                                )
                            }
                            StatusPill(
                                label = if (hifiActive) "已激活" else "未解锁",
                                tint = if (hifiActive) greenColor else amberColor,
                                light = palette.light,
                            )
                        }

                        if (lastRecoveryCode.isNotBlank()) {
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "跨设备恢复码：$lastRecoveryCode",
                                    color = palette.ink.copy(alpha = 0.85f),
                                    fontSize = 11.5.sp,
                                    fontFamily = FontFamily.Monospace,
                                )
                                ActionChipButton(
                                    label = "复制恢复码",
                                    primary = false,
                                    palette = palette,
                                    onClick = {
                                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                        cm?.setPrimaryClip(ClipData.newPlainText("听屿 Pro 恢复码", lastRecoveryCode))
                                        Toast.makeText(context, "已复制恢复码，请妥善保管", Toast.LENGTH_SHORT).show()
                                    },
                                )
                            }
                        }
                    }

                    // Card key input
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            if (hifiActive) "叠加或续期卡密（支持 Hi-Fi Pro / 音效 Pro / 全功能组合卡密，互不覆盖降级）"
                            else "输入 Hi-Fi Pro 卡密或全功能组合卡密",
                            color = palette.ink,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                Modifier
                                    .weight(1f)
                                    .height(42.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(subCardColor)
                                    .border(0.75.dp, cardBorder, RoundedCornerShape(12.dp))
                                    .padding(horizontal = 12.dp),
                                contentAlignment = Alignment.CenterStart,
                            ) {
                                if (cardCodeInput.isEmpty()) {
                                    Text(
                                        "例如 TYPRO-XXXX-XXXX-XXXX",
                                        color = palette.muted.copy(alpha = 0.6f),
                                        fontSize = 13.sp,
                                        fontFamily = FontFamily.Monospace,
                                    )
                                }
                                BasicTextField(
                                    value = cardCodeInput,
                                    onValueChange = { cardCodeInput = it.uppercase(Locale.ROOT) },
                                    singleLine = true,
                                    textStyle = TextStyle(
                                        color = palette.ink,
                                        fontSize = 13.sp,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.SemiBold,
                                    ),
                                    cursorBrush = SolidColor(palette.accent),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("usb-hifi-pro-card-input"),
                                )
                            }
                            ActionChipButton(
                                label = if (redeeming) "验证中…" else "立即激活",
                                primary = true,
                                enabled = !redeeming && cardCodeInput.trim().length >= 8,
                                palette = palette,
                                onClick = {
                                    val code = cardCodeInput.trim()
                                    if (code.isEmpty()) return@ActionChipButton
                                    redeeming = true
                                    statusMessage = null
                                    scope.launch {
                                        val res = proAuthManager.redeemCard(code)
                                        redeeming = false
                                        proRecord = proStore.loadEntitlement()
                                        outputManager.refreshSnapshot()
                                        if (res.optBoolean("ok", false)) {
                                            cardCodeInput = ""
                                            val issuedRecovery = res.optString("recoveryCode", "").trim()
                                            if (issuedRecovery.isNotEmpty()) {
                                                lastRecoveryCode = issuedRecovery
                                            }
                                            statusIsError = false
                                            statusMessage = buildString {
                                                append("激活成功：")
                                                when {
                                                    proRecord.isCurrentlyHifiPro() && proRecord.isCurrentlyPro() ->
                                                        append("已解锁听屿全功能 Pro（音效 Pro + Hi-Fi Pro）")
                                                    proRecord.isCurrentlyHifiPro() ->
                                                        append("已解锁听屿 Hi-Fi Pro（USB 独占与 Bit-Perfect 直通）")
                                                    proRecord.isCurrentlyPro() ->
                                                        append("已激活听屿音效 Pro（注：该卡密为音效专项卡密，不含 Hi-Fi Pro USB 独占权益）")
                                                    else ->
                                                        append("权益已更新")
                                                }
                                                if (issuedRecovery.isNotEmpty()) {
                                                    append("。请复制保存您的跨设备恢复码：$issuedRecovery")
                                                }
                                            }
                                        } else {
                                            statusIsError = true
                                            statusMessage = res.optString("message", "").ifBlank { "卡密兑换失败，请核对卡密是否正确" }
                                        }
                                    }
                                },
                            )
                        }
                    }

                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        ActionChipButton(
                            label = if (showRecoverySection) "收起恢复码找回" else "使用恢复码跨设备找回",
                            primary = false,
                            palette = palette,
                            onClick = { showRecoverySection = !showRecoverySection },
                        )
                        ActionChipButton(
                            label = "同步云端权益",
                            primary = false,
                            palette = palette,
                            onClick = {
                                scope.launch {
                                    redeeming = true
                                    val res = proAuthManager.refreshStatus()
                                    redeeming = false
                                    proRecord = proStore.loadEntitlement()
                                    outputManager.refreshSnapshot()
                                    val ok = res.optBoolean("ok", false)
                                    statusIsError = !ok
                                    statusMessage = if (ok) "已同步最新云端权益状态" else res.optString("message", "同步失败")
                                }
                            },
                        )
                    }

                    AnimatedVisibility(visible = showRecoverySection) {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                Modifier
                                    .weight(1f)
                                    .height(42.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(subCardColor)
                                    .border(0.75.dp, cardBorder, RoundedCornerShape(12.dp))
                                    .padding(horizontal = 12.dp),
                                contentAlignment = Alignment.CenterStart,
                            ) {
                                if (recoveryCodeInput.isEmpty()) {
                                    Text(
                                        "输入恢复码 TYREC-XXXX-XXXX-XXXX",
                                        color = palette.muted.copy(alpha = 0.6f),
                                        fontSize = 13.sp,
                                        fontFamily = FontFamily.Monospace,
                                    )
                                }
                                BasicTextField(
                                    value = recoveryCodeInput,
                                    onValueChange = { recoveryCodeInput = it.uppercase(Locale.ROOT) },
                                    singleLine = true,
                                    textStyle = TextStyle(
                                        color = palette.ink,
                                        fontSize = 13.sp,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.SemiBold,
                                    ),
                                    cursorBrush = SolidColor(palette.accent),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            ActionChipButton(
                                label = "恢复绑定",
                                primary = true,
                                enabled = !redeeming && recoveryCodeInput.trim().length >= 8,
                                palette = palette,
                                onClick = {
                                    val recCode = recoveryCodeInput.trim()
                                    if (recCode.isEmpty()) return@ActionChipButton
                                    redeeming = true
                                    scope.launch {
                                        val res = proAuthManager.recoverAccount(recCode)
                                        redeeming = false
                                        proRecord = proStore.loadEntitlement()
                                        outputManager.refreshSnapshot()
                                        if (res.optBoolean("ok", false)) {
                                            recoveryCodeInput = ""
                                            statusIsError = false
                                            statusMessage = "已成功恢复该账号下的 Pro 权益绑定"
                                        } else {
                                            statusIsError = true
                                            statusMessage = res.optString("message", "").ifBlank { "恢复失败，请检查恢复码或设备数量限制" }
                                        }
                                    }
                                },
                            )
                        }
                    }

                    if (!statusMessage.isNullOrBlank()) {
                        val msgColor = if (statusIsError) redColor else greenColor
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(msgColor.copy(alpha = 0.12f))
                                .border(0.75.dp, msgColor.copy(alpha = 0.30f), RoundedCornerShape(12.dp))
                                .padding(12.dp)
                        ) {
                            Text(
                                statusMessage ?: "",
                                color = msgColor,
                                fontSize = 12.sp,
                                lineHeight = 17.sp,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun UsbBackChevron(tint: Color) {
    Canvas(Modifier.size(16.dp)) {
        val stroke = 2.dp.toPx()
        val x1 = size.width * 0.64f
        val x2 = size.width * 0.34f
        val cy = size.height * 0.50f
        val dy = size.height * 0.28f
        drawLine(tint, Offset(x1, cy - dy), Offset(x2, cy), strokeWidth = stroke, cap = StrokeCap.Round)
        drawLine(tint, Offset(x2, cy), Offset(x1, cy + dy), strokeWidth = stroke, cap = StrokeCap.Round)
    }
}

@Composable
private fun UsbSectionCard(
    title: String,
    subtitle: String,
    cardColor: Color,
    cardBorder: Color,
    palette: InterfacePalette,
    content: @Composable () -> Unit,
) {
    Column(
        Modifier
            .widthIn(max = 760.dp)
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(cardColor)
            .border(0.75.dp, cardBorder, RoundedCornerShape(20.dp))
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                title,
                color = palette.ink,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
            )
            Text(
                subtitle,
                color = palette.muted,
                fontSize = 12.sp,
                lineHeight = 17.sp,
            )
        }
        content()
    }
}

@Composable
private fun StatusPill(
    label: String,
    tint: Color,
    light: Boolean,
) {
    Box(
        Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(tint.copy(alpha = if (light) 0.13f else 0.20f))
            .border(0.75.dp, tint.copy(alpha = 0.35f), RoundedCornerShape(999.dp))
            .padding(horizontal = 10.dp, vertical = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = tint,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
        )
    }
}

@Composable
private fun MetricChip(
    label: String,
    value: String,
    palette: InterfacePalette,
) {
    Column(
        Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (palette.light) palette.ink.copy(alpha = 0.04f) else Color.White.copy(alpha = 0.06f))
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            label,
            color = palette.muted,
            fontSize = 10.5.sp,
        )
        Text(
            value,
            color = palette.ink,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            fontFamily = FontFamily.Monospace,
        )
    }
}

@Composable
private fun ActionChipButton(
    label: String,
    primary: Boolean,
    palette: InterfacePalette,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val bg = when {
        !enabled -> palette.ink.copy(alpha = 0.06f)
        primary -> palette.accent
        else -> if (palette.light) palette.ink.copy(alpha = 0.06f) else Color.White.copy(alpha = 0.08f)
    }
    val fg = when {
        !enabled -> palette.muted.copy(alpha = 0.5f)
        primary -> if (palette.light) Color.White else Color(0xFF071318)
        else -> palette.ink
    }
    Box(
        Modifier
            .clip(RoundedCornerShape(11.dp))
            .background(bg)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 13.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = fg,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun ModeSelectionCard(
    title: String,
    badge: String,
    badgeTint: Color,
    description: String,
    selected: Boolean,
    palette: InterfacePalette,
    onClick: () -> Unit,
) {
    if (!LocalPadWindow.current.tablet) {
        val theme = settingsFlowTheme()
        PreferenceChoiceCard(theme, selected, true, modifier, onClick) {
            Text(title, fontSize = 13.sp, fontWeight = FontWeight.Bold)
            Text(subtitle, color = theme.muted, fontSize = 11.sp, lineHeight = 16.sp, fontWeight = FontWeight.Normal)
        }
        return
    }
    val borderColor = if (selected) palette.accent else if (palette.light) palette.ink.copy(alpha = 0.09f) else Color.White.copy(alpha = 0.09f)
    val bgColor = if (selected) {
        palette.accent.copy(alpha = if (palette.light) 0.11f else 0.18f)
    } else {
        if (palette.light) palette.ink.copy(alpha = 0.03f) else Color.White.copy(alpha = 0.04f)
    }
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(bgColor)
            .border(if (selected) 1.3.dp else 0.75.dp, borderColor, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    Modifier
                        .size(16.dp)
                        .clip(CircleShape)
                        .border(
                            width = if (selected) 5.dp else 1.5.dp,
                            color = if (selected) palette.accent else palette.muted.copy(alpha = 0.5f),
                            shape = CircleShape,
                        )
                )
                Text(
                    title,
                    color = palette.ink,
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
            StatusPill(
                label = badge,
                tint = badgeTint,
                light = palette.light,
            )
        }
        Text(
            description,
            color = palette.muted,
            fontSize = 12.sp,
            lineHeight = 17.sp,
        )
    }
}

@Composable
private fun SignalStageRow(
    step: String,
    title: String,
    value: String,
    palette: InterfacePalette,
) {
    Row(
        Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            Modifier
                .size(24.dp)
                .clip(RoundedCornerShape(7.dp))
                .background(palette.accent.copy(alpha = if (palette.light) 0.12f else 0.22f)),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                step,
                color = palette.accent,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Bold,
                fontFamily = FontFamily.Monospace,
            )
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(
                title,
                color = palette.muted,
                fontSize = 11.sp,
            )
            Text(
                value,
                color = palette.ink,
                fontSize = 12.5.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun ChainBadge(
    title: String,
    status: String,
    clean: Boolean,
    palette: InterfacePalette,
    greenColor: Color,
    amberColor: Color,
) {
    val tint = if (clean) greenColor else amberColor
    Column(
        Modifier
            .clip(RoundedCornerShape(11.dp))
            .background(if (palette.light) palette.ink.copy(alpha = 0.035f) else Color.White.copy(alpha = 0.05f))
            .border(0.75.dp, tint.copy(alpha = 0.28f), RoundedCornerShape(11.dp))
            .padding(horizontal = 10.dp, vertical = 7.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            title,
            color = palette.muted,
            fontSize = 10.5.sp,
        )
        Text(
            status,
            color = tint,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun ProcessingModePair(content: @Composable (Modifier) -> Unit) {
    if (LocalPadWindow.current.tablet) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            content(Modifier.weight(1f))
        }
    } else {
        PreferenceChoiceGrid(2, Modifier.fillMaxWidth()) { content(Modifier) }
    }
}

@Composable
private fun ProcessingModeOption(
    modifier: Modifier = Modifier,
    title: String,
    subtitle: String,
    selected: Boolean,
    palette: InterfacePalette,
    onClick: () -> Unit,
) {
    val borderColor = if (selected) palette.accent else if (palette.light) palette.ink.copy(alpha = 0.09f) else Color.White.copy(alpha = 0.09f)
    val bgColor = if (selected) {
        palette.accent.copy(alpha = if (palette.light) 0.11f else 0.18f)
    } else {
        if (palette.light) palette.ink.copy(alpha = 0.03f) else Color.White.copy(alpha = 0.04f)
    }
    Column(
        modifier
            .clip(RoundedCornerShape(13.dp))
            .background(bgColor)
            .border(if (selected) 1.3.dp else 0.75.dp, borderColor, RoundedCornerShape(13.dp))
            .clickable(onClick = onClick)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            title,
            color = if (selected) palette.accent else palette.ink,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
        )
        Text(
            subtitle,
            color = palette.muted,
            fontSize = 11.sp,
            lineHeight = 16.sp,
        )
    }
}

@Composable
private fun SettingSwitchRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    palette: InterfacePalette,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(13.dp))
            .background(if (palette.light) palette.ink.copy(alpha = 0.03f) else Color.White.copy(alpha = 0.04f))
            .clickable { onCheckedChange(!checked) }
            .padding(12.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            Modifier
                .weight(1f)
                .padding(end = 12.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                title,
                color = palette.ink,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                subtitle,
                color = palette.muted,
                fontSize = 11.5.sp,
                lineHeight = 16.sp,
            )
        }
        Box(
            Modifier
                .width(46.dp)
                .height(26.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(if (checked) palette.accent else palette.ink.copy(alpha = 0.18f))
                .padding(3.dp),
            contentAlignment = if (checked) Alignment.CenterEnd else Alignment.CenterStart,
        ) {
            Box(
                Modifier
                    .size(20.dp)
                    .clip(CircleShape)
                    .background(if (checked && !palette.light) Color(0xFF071318) else Color.White)
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun <T> PolicyChoiceRow(
    title: String,
    options: List<Pair<T, String>>,
    selected: T,
    palette: InterfacePalette,
    onSelect: (T) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            title,
            color = palette.ink,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
        )
        if (!LocalPadWindow.current.tablet) {
            val theme = settingsFlowTheme()
            PreferenceChoiceGrid(minOf(options.size, 3), Modifier.fillMaxWidth()) {
                options.forEach { (value, label) ->
                    PreferenceChoiceCard(theme, value == selected, true, onClick = { onSelect(value) }) {
                        Text(label, fontSize = 12.sp, lineHeight = 17.sp)
                    }
                }
            }
            return@Column
        }
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            options.forEach { (value, label) ->
                val isSelected = value == selected
                Box(
                    Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(
                            if (isSelected) palette.accent.copy(alpha = if (palette.light) 0.14f else 0.22f)
                            else if (palette.light) palette.ink.copy(alpha = 0.04f) else Color.White.copy(alpha = 0.05f)
                        )
                        .border(
                            width = if (isSelected) 1.2.dp else 0.75.dp,
                            color = if (isSelected) palette.accent else palette.ink.copy(alpha = 0.09f),
                            shape = RoundedCornerShape(10.dp),
                        )
                        .clickable { onSelect(value) }
                        .padding(horizontal = 12.dp, vertical = 7.dp)
                ) {
                    Text(
                        label,
                        color = if (isSelected) palette.accent else palette.ink,
                        fontSize = 12.sp,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                    )
                }
            }
        }
    }
}

private fun formatHz(hz: Int): String {
    if (hz <= 0) return "未知"
    return if (hz % 1000 == 0) {
        "${hz / 1000} kHz"
    } else {
        String.format(Locale.US, "%.1f kHz", hz / 1000.0)
    }
}

private fun formatDb(db: Int): String = String.format(Locale.US, "%+d dB", db)

private fun formatDateTime(epochMs: Long): String {
    return runCatching {
        SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.getDefault()).format(Date(epochMs))
    }.getOrDefault(epochMs.toString())
}

private fun formatTimeOnly(epochMs: Long): String {
    return runCatching {
        SimpleDateFormat("HH:mm:ss.SSS", Locale.getDefault()).format(Date(epochMs))
    }.getOrDefault(epochMs.toString())
}

private fun buildCapabilitySummaryText(snapshot: LivePipelineSnapshot): String {
    if (!snapshot.deviceConnected) {
        return "当前未连接 USB DAC 设备。\n支持规范：USB Audio Class 1.0 / 2.0 / 3.0\n支持采样率：44.1 kHz ~ 384 kHz\n支持位深：16-bit / 24-bit (3-byte & 4-byte padded) / 32-bit PCM\n同步模式：Asynchronous (异步反馈时钟) / Adaptive / Synchronous"
    }
    val vidPidText = if (snapshot.vendorId > 0 || snapshot.productId > 0) {
        String.format(Locale.US, "%04X:%04X", snapshot.vendorId, snapshot.productId)
    } else "系统 USB"
    val minDb = snapshot.hardwareVolumeRangeDb?.first ?: 0
    val maxDb = snapshot.hardwareVolumeRangeDb?.second ?: 0
    return buildString {
        appendLine("设备名称: ${snapshot.deviceName}")
        appendLine("VID:PID: $vidPidText")
        appendLine("UAC 协议版本: ${if (snapshot.uacVersion > 0) "UAC ${snapshot.uacVersion}.0" else "系统 USB"}")
        appendLine("USB 权限状态: ${if (snapshot.hasUsbPermission) "已授权" else "未授权"}")
        appendLine("独占会话状态: ${if (snapshot.interfaceClaimed) "已独占接管" else "未接管"}")
        appendLine("支持采样率: ${snapshot.supportedSampleRates.joinToString(", ") { formatHz(it) }.ifBlank { "自适应" }}")
        appendLine("支持位深: ${snapshot.supportedBitDepths.joinToString(", ") { "${it}-bit" }.ifBlank { "自适应" }}")
        appendLine("支持声道: ${snapshot.supportedChannels}ch")
        appendLine("时钟同步模式: ${snapshot.syncTypeLabel.ifBlank { "未确认" }}")
        append("UAC 硬件音量: ${if (snapshot.hardwareVolumeSupported) "支持 (${formatDb(minDb)} ~ ${formatDb(maxDb)})" else "固定满幅输出 (无硬件音量寄存器)"}")
    }
}

private fun copyUsbDiagnosticsToClipboard(context: Context, snapshot: LivePipelineSnapshot) {
    val payload = JSONObject().apply {
        put("snapshot", snapshot.toJson())
        put("events", UsbDiagnosticsLedger.snapshotJsonArray())
    }.toString(2)
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
    cm?.setPrimaryClip(ClipData.newPlainText("听屿 USB 音频专项诊断", payload))
    Toast.makeText(context, "已复制 USB 专项诊断报告到剪贴板", Toast.LENGTH_SHORT).show()
}
