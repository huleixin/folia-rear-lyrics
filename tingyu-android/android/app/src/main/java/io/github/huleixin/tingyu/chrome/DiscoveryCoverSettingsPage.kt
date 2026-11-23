package io.github.huleixin.tingyu.chrome

import android.app.Activity
import android.graphics.Bitmap
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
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

    BackHandler(enabled = pendingCropKind == null) { onClose() }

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
                    pendingCropKind = null
                    pendingCropUri = null
                }
            },
            onSave = { cx, cy, zoom ->
                if (busy) return@CoverCropPreviewDialog
                busy = true
                scope.launch {
                    val saved = withContext(Dispatchers.IO) {
                        DiscoveryCoverStorage.cropAndSave(context, cropSlot.kind, cropUri, cx, cy, zoom)
                    }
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
    onSave: (centerX: Float, centerY: Float, zoom: Float) -> Unit,
) {
    val context = LocalContext.current
    val palette = LocalInterfacePalette.current
    val aspect = DiscoveryCoverStorage.targetAspect(slot.kind)

    var previewBitmap by remember(uri) { mutableStateOf<Bitmap?>(null) }
    var loadFailed by remember(uri) { mutableStateOf(false) }
    var centerX by remember(uri) { mutableFloatStateOf(0.5f) }
    var centerY by remember(uri) { mutableFloatStateOf(0.5f) }
    var zoom by remember(uri) { mutableFloatStateOf(1f) }
    var boxSize by remember { mutableStateOf(IntSize.Zero) }

    LaunchedEffect(uri) {
        loadFailed = false
        val bmp = withContext(Dispatchers.IO) {
            DiscoveryCoverStorage.decodeOrientedBitmap(context, uri, maxEdge = 1280)
        }
        if (bmp == null) {
            loadFailed = true
        } else {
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
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(palette.surface)
                .border(1.dp, palette.border, RoundedCornerShape(20.dp))
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("裁剪与预览 · ${slot.title}", color = palette.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            Text("拖动图片调整构图，滑动下方滑块缩放", color = palette.muted, fontSize = 12.sp)

            Box(
                Modifier
                    .fillMaxWidth()
                    .aspectRatio(aspect)
                    .clip(RoundedCornerShape(if (slot.isBanner) 16.dp else 14.dp))
                    .background(palette.card)
                    .onSizeChanged { boxSize = it }
                    .pointerInput(previewBitmap, zoom) {
                        detectDragGestures { change, dragAmount ->
                            change.consume()
                            val w = boxSize.width.coerceAtLeast(1)
                            val h = boxSize.height.coerceAtLeast(1)
                            centerX = (centerX - dragAmount.x / (w * zoom)).coerceIn(0f, 1f)
                            centerY = (centerY - dragAmount.y / (h * zoom)).coerceIn(0f, 1f)
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                val bmp = previewBitmap
                if (loadFailed) {
                    Text("无法读取所选图片", color = palette.muted, fontSize = 13.sp)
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

            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("缩放", color = palette.muted, fontSize = 12.sp)
                Slider(
                    value = zoom,
                    onValueChange = { zoom = it },
                    valueRange = 1f..3.5f,
                    modifier = Modifier.weight(1f),
                    colors = SliderDefaults.colors(
                        thumbColor = palette.accent,
                        activeTrackColor = palette.accent,
                    ),
                )
                Text("${String.format("%.1f", zoom)}×", color = palette.muted, fontSize = 12.sp)
            }

            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(
                    Modifier
                        .weight(1f)
                        .height(42.dp)
                        .clip(RoundedCornerShape(11.dp))
                        .background(palette.card)
                        .border(1.dp, palette.border, RoundedCornerShape(11.dp))
                        .clickable(enabled = !busy, onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("取消", color = palette.ink, fontSize = 14.sp)
                }
                Box(
                    Modifier
                        .weight(1f)
                        .height(42.dp)
                        .clip(RoundedCornerShape(11.dp))
                        .background(if (!loadFailed && previewBitmap != null && !busy) palette.accent else palette.accent.copy(alpha = 0.4f))
                        .clickable(enabled = !loadFailed && previewBitmap != null && !busy) {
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
