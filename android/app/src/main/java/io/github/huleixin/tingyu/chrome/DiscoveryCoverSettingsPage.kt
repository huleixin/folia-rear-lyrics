package io.github.huleixin.tingyu.chrome

import android.app.Activity
import android.graphics.Bitmap
import android.net.Uri
import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import io.github.huleixin.tingyu.MainActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

private data class CoverSlotMeta(
    val kind: String,
    val title: String,
    val subtitle: String,
    val isBanner: Boolean,
)

private val COVER_SLOTS = listOf(
    CoverSlotMeta("roam", "听屿漫游顶部横幅", "推荐页顶部漫游卡片背景（建议横图）", true),
    CoverSlotMeta("style", "风格雷达封面", "你的专属雷达 · 风格雷达方形封面", false),
    CoverSlotMeta("time", "时光雷达封面", "你的专属雷达 · 时光雷达方形封面", false),
    CoverSlotMeta("explore", "探索雷达封面", "你的专属雷达 · 探索雷达方形封面", false),
)

@Composable
internal fun DiscoveryCoverSettingsPage(
    activity: Activity,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    val palette = LocalInterfacePalette.current
    val safe = LocalSettingsSafeInsets.current
    val scope = rememberCoroutineScope()
    val coverVersion = DiscoveryCoverStorage.version

    var pendingCropKind by remember { mutableStateOf<CoverSlotMeta?>(null) }
    var pendingCropUri by remember { mutableStateOf<Uri?>(null) }
    var statusMessage by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }

    SettingsBackHandler(enabled = pendingCropKind == null && !LocalWebOverlayActive.current) { onClose() }

    val topInset = (safe?.top ?: 0f).dp
    val bottomInset = (safe?.bottom ?: 0f).dp

    Column(
        Modifier
            .fillMaxSize()
            .background(palette.surface)
            .padding(top = topInset, bottom = bottomInset),
    ) {
        // 顶部栏
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(palette.card)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = onClose,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                PageIcon("chevron-left", palette.ink, Modifier.size(20.dp))
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("推荐页封面自定义", color = palette.ink, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                Text("独立更换横幅与雷达封面，仅保存在本机私有目录", color = palette.muted, fontSize = 12.sp)
            }
        }

        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (statusMessage.isNotBlank()) {
                Text(statusMessage, color = palette.accent, fontSize = 12.5.sp)
            }

            COVER_SLOTS.forEach { slot ->
                val isCustom = remember(coverVersion, slot.kind) {
                    DiscoveryCoverStorage.hasCustomCover(context, slot.kind)
                }
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(palette.card)
                        .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(slot.title, color = palette.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                            Text(slot.subtitle, color = palette.muted, fontSize = 11.5.sp)
                        }
                        Text(
                            if (isCustom) "已自定义" else "系统默认",
                            color = if (isCustom) palette.accent else palette.muted,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }

                    // 预览区域
                    if (slot.isBanner) {
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .height(112.dp)
                                .clip(RoundedCornerShape(14.dp)),
                        ) {
                            DiscoveryAssetImage(slot.kind, Modifier.fillMaxSize())
                            if (isCustom) {
                                Box(
                                    Modifier
                                        .fillMaxSize()
                                        .background(
                                            Brush.horizontalGradient(
                                                0.0f to Color(0x99FFFFFF),
                                                0.55f to Color(0x4DFFFFFF),
                                                0.85f to Color.Transparent,
                                            ),
                                        ),
                                )
                            }
                            Column(
                                Modifier
                                    .fillMaxSize()
                                    .padding(14.dp),
                                verticalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text("听屿漫游", color = Color(0xFF203747), fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                Box(
                                    Modifier
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(Color(0xFF203F59))
                                        .padding(horizontal = 10.dp, vertical = 4.dp),
                                ) {
                                    Text("立即漫游", color = Color.White, fontSize = 11.sp)
                                }
                            }
                        }
                    } else {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Box(
                                Modifier
                                    .size(84.dp)
                                    .clip(RoundedCornerShape(12.dp)),
                            ) {
                                DiscoveryAssetImage(slot.kind, Modifier.fillMaxSize())
                                Box(
                                    Modifier
                                        .align(Alignment.BottomEnd)
                                        .padding(6.dp)
                                        .size(22.dp)
                                        .clip(CircleShape)
                                        .background(Color(0xCC203747)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    PageIcon("play", Color.White, Modifier.size(10.dp))
                                }
                            }
                            Text(
                                "方形裁剪预览（1:1）\n保留圆角与播放按钮位置",
                                color = palette.muted,
                                fontSize = 12.sp,
                                lineHeight = 18.sp,
                            )
                        }
                    }

                    // 操作按钮行
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(
                            Modifier
                                .weight(1f)
                                .height(38.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.accent.copy(alpha = 0.14f))
                                .border(1.dp, palette.accent.copy(alpha = 0.45f), RoundedCornerShape(10.dp))
                                .clickable(enabled = !busy) {
                                    val host = activity as? MainActivity
                                    if (host == null) {
                                        statusMessage = "当前窗口不支持打开相册"
                                        return@clickable
                                    }
                                    host.pickDiscoveryCoverImage { uri ->
                                        if (uri != null) {
                                            pendingCropKind = slot
                                            pendingCropUri = uri
                                        }
                                    }
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("从相册选择", color = palette.accent, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }

                        if (isCustom) {
                            Box(
                                Modifier
                                    .height(38.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.card)
                                    .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                                    .clickable(enabled = !busy) {
                                        scope.launch {
                                            withContext(Dispatchers.IO) {
                                                DiscoveryCoverStorage.resetOne(context, slot.kind)
                                            }
                                            statusMessage = "已恢复「${slot.title}」为默认图片"
                                        }
                                    }
                                    .padding(horizontal = 14.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("恢复默认", color = palette.ink, fontSize = 13.sp)
                            }
                        }
                    }
                }
            }

            // 全部恢复默认
            val anyCustom = remember(coverVersion) {
                DiscoveryCoverStorage.ALL_KINDS.any { DiscoveryCoverStorage.hasCustomCover(context, it) }
            }
            Box(
                Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp, bottom = 20.dp)
                    .height(44.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (anyCustom) palette.card else palette.card.copy(alpha = 0.5f))
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                    .clickable(enabled = anyCustom && !busy) {
                        scope.launch {
                            withContext(Dispatchers.IO) { DiscoveryCoverStorage.resetAll(context) }
                            statusMessage = "已全部恢复为系统默认封面"
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    "全部恢复默认",
                    color = if (anyCustom) palette.ink else palette.muted,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                )
            }
        }
    }

    val cropSlot = pendingCropKind
    val cropUri = pendingCropUri
    if (cropSlot != null && cropUri != null) {
        CoverCropPreviewDialog(
            slot = cropSlot,
            uri = cropUri,
            busy = busy,
            onDismiss = {
                if (!busy) {
                    DiscoveryCoverStorage.cleanupStagedUri(cropUri)
                    pendingCropKind = null
                    pendingCropUri = null
                }
            },
            onRepick = {
                if (!busy) {
                    DiscoveryCoverStorage.cleanupStagedUri(cropUri)
                    pendingCropUri = null
                    val host = activity as? MainActivity
                    host?.pickDiscoveryCoverImage { uri ->
                        if (uri != null) {
                            pendingCropKind = cropSlot
                            pendingCropUri = uri
                        } else {
                            pendingCropKind = null
                        }
                    }
                }
            },
            onSave = { cx, cy, zoom ->
                if (busy) return@CoverCropPreviewDialog
                busy = true
                scope.launch {
                    val saved = withContext(Dispatchers.IO) {
                        DiscoveryCoverStorage.cropAndSave(context, cropSlot.kind, cropUri, cx, cy, zoom)
                    }
                    DiscoveryCoverStorage.cleanupStagedUri(cropUri)
                    busy = false
                    pendingCropKind = null
                    pendingCropUri = null
                    statusMessage = if (saved) "已保存「${cropSlot.title}」并立即生效" else "图片读取或裁剪失败，已保留原封面"
                }
            },
        )
    }
}

@Composable
private fun CoverCropPreviewDialog(
    slot: CoverSlotMeta,
    uri: Uri,
    busy: Boolean,
    onDismiss: () -> Unit,
    onRepick: () -> Unit,
    onSave: (centerX: Float, centerY: Float, zoom: Float) -> Unit,
) {
    val context = LocalContext.current
    val palette = LocalInterfacePalette.current
    val aspect = DiscoveryCoverStorage.targetAspect(slot.kind)

    var previewBitmap by remember(uri) { mutableStateOf<Bitmap?>(null) }
    var loadFailed by remember(uri) { mutableStateOf(false) }
    var reloadNonce by remember(uri) { mutableIntStateOf(0) }
    var centerX by remember(uri) { mutableFloatStateOf(0.5f) }
    var centerY by remember(uri) { mutableFloatStateOf(0.5f) }
    var zoom by remember(uri) { mutableFloatStateOf(1f) }
    var boxSize by remember { mutableStateOf(IntSize.Zero) }

    LaunchedEffect(uri, reloadNonce) {
        loadFailed = false
        val bmp = withContext(Dispatchers.IO) {
            DiscoveryCoverStorage.decodeOrientedBitmap(context, uri, maxEdge = 1280)
        }
        if (bmp == null) {
            loadFailed = true
        } else {
            previewBitmap?.recycle()
            previewBitmap = bmp
        }
    }

    DisposableEffect(uri) {
        onDispose {
            previewBitmap?.recycle()
            previewBitmap = null
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        Column(
            Modifier
                .fillMaxSize()
                .background(palette.surface)
                .systemBarsPadding()
                .imePadding()
                .padding(horizontal = 18.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // 顶部：返回按钮 + 标题「调整封面」
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(palette.card)
                        .border(1.dp, palette.border, CircleShape)
                        .clickable(enabled = !busy, onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    PageIcon("chevron-left", palette.ink, Modifier.size(20.dp))
                }
                Column(Modifier.weight(1f)) {
                    Text("调整封面", color = palette.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text(slot.title, color = palette.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }

            // 中间：大尺寸图片预览区域，居中显示裁剪比例与边界，支持拖动与双指缩放
            BoxWithConstraints(
                Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .clip(RoundedCornerShape(18.dp))
                    .background(palette.card.copy(alpha = 0.6f))
                    .border(1.dp, palette.border, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                contentAlignment = Alignment.Center,
            ) {
                val frameModifier = if (maxWidth / aspect <= maxHeight) {
                    Modifier.fillMaxWidth().aspectRatio(aspect)
                } else {
                    Modifier.fillMaxHeight().aspectRatio(aspect)
                }
                Box(
                    frameModifier
                        .clip(RoundedCornerShape(if (slot.isBanner) 16.dp else 14.dp))
                        .background(palette.surface)
                        .border(1.5.dp, palette.accent.copy(alpha = 0.7f), RoundedCornerShape(if (slot.isBanner) 16.dp else 14.dp))
                        .onSizeChanged { boxSize = it }
                        .pointerInput(previewBitmap) {
                            if (previewBitmap == null) return@pointerInput
                            detectTransformGestures { _, pan, gestureZoom, _ ->
                                val nextZoom = (zoom * gestureZoom).coerceIn(1f, 4f)
                                zoom = nextZoom
                                val w = boxSize.width.coerceAtLeast(1)
                                val h = boxSize.height.coerceAtLeast(1)
                                centerX = (centerX - pan.x / (w * nextZoom)).coerceIn(0f, 1f)
                                centerY = (centerY - pan.y / (h * nextZoom)).coerceIn(0f, 1f)
                            }
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    val bmp = previewBitmap
                    if (loadFailed) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.padding(16.dp),
                        ) {
                            Text("无法读取所选图片", color = palette.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                            Text("请重试读取或重新选择相册图片", color = palette.muted, fontSize = 12.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Box(
                                    Modifier
                                        .clip(RoundedCornerShape(9.dp))
                                        .background(palette.card)
                                        .border(1.dp, palette.border, RoundedCornerShape(9.dp))
                                        .clickable(enabled = !busy) { reloadNonce++ }
                                        .padding(horizontal = 14.dp, vertical = 8.dp),
                                ) {
                                    Text("重试", color = palette.ink, fontSize = 12.sp)
                                }
                                Box(
                                    Modifier
                                        .clip(RoundedCornerShape(9.dp))
                                        .background(palette.accent)
                                        .clickable(enabled = !busy, onClick = onRepick)
                                        .padding(horizontal = 14.dp, vertical = 8.dp),
                                ) {
                                    Text("重新选择", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                }
                            }
                        }
                    } else if (bmp == null) {
                        Text("正在加载图片…", color = palette.muted, fontSize = 13.sp)
                    } else {
                        val cropRect = remember(bmp, centerX, centerY, zoom, aspect) {
                            DiscoveryCoverStorage.computeCropRect(bmp.width, bmp.height, aspect, centerX, centerY, zoom)
                        }
                        Canvas(Modifier.fillMaxSize()) {
                            drawImage(
                                image = bmp.asImageBitmap(),
                                srcOffset = IntOffset(cropRect.left, cropRect.top),
                                srcSize = IntSize(cropRect.width().coerceAtLeast(1), cropRect.height().coerceAtLeast(1)),
                                dstOffset = IntOffset.Zero,
                                dstSize = IntSize(size.width.roundToInt().coerceAtLeast(1), size.height.roundToInt().coerceAtLeast(1)),
                            )
                        }
                        if (slot.isBanner) {
                            Box(
                                Modifier
                                    .fillMaxSize()
                                    .background(
                                        Brush.horizontalGradient(
                                            0.0f to Color(0x99FFFFFF),
                                            0.55f to Color(0x4DFFFFFF),
                                            0.85f to Color.Transparent,
                                        ),
                                    ),
                            )
                            Text(
                                "听屿漫游",
                                color = Color(0xFF203747),
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier
                                    .align(Alignment.TopStart)
                                    .padding(14.dp),
                            )
                        } else {
                            Box(
                                Modifier
                                    .align(Alignment.BottomEnd)
                                    .padding(10.dp)
                                    .size(28.dp)
                                    .clip(CircleShape)
                                    .background(Color(0xCC203747)),
                                contentAlignment = Alignment.Center,
                            ) {
                                PageIcon("play", Color.White, Modifier.size(12.dp))
                            }
                        }
                    }
                }
            }

            // 下方：缩放比例标题、当前倍率、重置按钮、缩小/滑块/放大
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(palette.card)
                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("缩放比例", color = palette.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text("${String.format("%.1f", zoom)}×", color = palette.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            "重置",
                            color = palette.muted,
                            fontSize = 12.sp,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable(enabled = !busy && previewBitmap != null) {
                                    centerX = 0.5f
                                    centerY = 0.5f
                                    zoom = 1f
                                }
                                .padding(horizontal = 6.dp, vertical = 2.dp),
                        )
                    }
                }
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Box(
                        Modifier
                            .size(32.dp)
                            .clip(CircleShape)
                            .background(palette.surface)
                            .border(1.dp, palette.border, CircleShape)
                            .clickable(enabled = !busy && previewBitmap != null && zoom > 1f) {
                                zoom = (zoom - 0.2f).coerceIn(1f, 4f)
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("−", color = palette.ink, fontSize = 16.sp, fontWeight = FontWeight.Medium)
                    }
                    Slider(
                        value = zoom,
                        onValueChange = { zoom = it },
                        valueRange = 1f..4f,
                        enabled = !busy && previewBitmap != null,
                        modifier = Modifier.weight(1f),
                        colors = SliderDefaults.colors(
                            thumbColor = palette.accent,
                            activeTrackColor = palette.accent,
                        ),
                    )
                    Box(
                        Modifier
                            .size(32.dp)
                            .clip(CircleShape)
                            .background(palette.surface)
                            .border(1.dp, palette.border, CircleShape)
                            .clickable(enabled = !busy && previewBitmap != null && zoom < 4f) {
                                zoom = (zoom + 0.2f).coerceIn(1f, 4f)
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("+", color = palette.ink, fontSize = 16.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }

            // 底部：取消 + 保存并生效
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(
                    Modifier
                        .weight(1f)
                        .height(44.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.card)
                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                        .clickable(enabled = !busy, onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("取消", color = palette.ink, fontSize = 14.sp)
                }
                val canSave = !loadFailed && previewBitmap != null && !busy
                Box(
                    Modifier
                        .weight(1f)
                        .height(44.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (canSave) palette.accent else palette.accent.copy(alpha = 0.4f))
                        .clickable(enabled = canSave) {
                            onSave(centerX, centerY, zoom)
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(if (busy) "保存中…" else "保存并生效", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}
