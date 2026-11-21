package io.github.huleixin.tingyu.update

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.widget.Toast
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.ClickableText
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementRichText.kt
// 原生 Compose 富文本公告渲染器：版本更新公告、独立运营弹窗与公告中心共用同一套安全排版组件，零 WebView。

@Composable
fun AnnouncementRichTextView(
    doc: RichTextDoc,
    textColor: Color,
    mutedColor: Color,
    accentColor: Color,
    surfaceSubtle: Color,
    dividerColor: Color,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val api = remember { AnnouncementApi() }
    var zoomedImage by remember { mutableStateOf<Pair<Bitmap, String>?>(null) }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        for (block in doc.blocks) {
            when (block) {
                is RichBlock.Heading -> {
                    val fontSize = if (block.level == 1) 17.sp else 15.sp
                    RichRunsText(
                        runs = block.runs,
                        baseStyle = TextStyle(
                            color = textColor,
                            fontSize = fontSize,
                            fontWeight = FontWeight.Bold,
                            lineHeight = (fontSize.value + 6).sp,
                        ),
                        mutedColor = mutedColor,
                        accentColor = accentColor,
                        onOpenUrl = { openSafeHttpsUrl(context, it) },
                    )
                }
                is RichBlock.Paragraph -> {
                    RichRunsText(
                        runs = block.runs,
                        baseStyle = TextStyle(
                            color = textColor,
                            fontSize = 13.5.sp,
                            lineHeight = 20.sp,
                        ),
                        mutedColor = mutedColor,
                        accentColor = accentColor,
                        onOpenUrl = { openSafeHttpsUrl(context, it) },
                    )
                }
                is RichBlock.Callout -> {
                    val toneColor = when (block.tone) {
                        "warn" -> Color(0xFFF59E0B)
                        else -> accentColor
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(toneColor.copy(alpha = 0.10f))
                            .border(1.dp, toneColor.copy(alpha = 0.30f), RoundedCornerShape(10.dp))
                            .padding(horizontal = 12.dp, vertical = 9.dp),
                    ) {
                        RichRunsText(
                            runs = block.runs,
                            baseStyle = TextStyle(color = textColor, fontSize = 13.sp, lineHeight = 19.sp),
                            mutedColor = mutedColor,
                            accentColor = accentColor,
                            onOpenUrl = { openSafeHttpsUrl(context, it) },
                        )
                    }
                }
                is RichBlock.ListBlock -> {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        block.items.forEachIndexed { idx, runs ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    text = if (block.ordered) "${idx + 1}." else "•",
                                    color = accentColor,
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                RichRunsText(
                                    runs = runs,
                                    baseStyle = TextStyle(color = textColor, fontSize = 13.5.sp, lineHeight = 20.sp),
                                    mutedColor = mutedColor,
                                    accentColor = accentColor,
                                    onOpenUrl = { openSafeHttpsUrl(context, it) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
                is RichBlock.Divider -> {
                    HorizontalDivider(color = dividerColor, thickness = 0.8.dp)
                }
                is RichBlock.Image -> {
                    RichImageBlock(
                        block = block,
                        api = api,
                        mutedColor = mutedColor,
                        surfaceSubtle = surfaceSubtle,
                        onZoom = { bmp -> zoomedImage = bmp to (block.caption.ifBlank { "听屿公告图片" }) },
                    )
                }
            }
        }
    }

    zoomedImage?.let { (bmp, caption) ->
        RichImageZoomDialog(
            bitmap = bmp,
            caption = caption,
            onDismiss = { zoomedImage = null },
        )
    }
}

@Suppress("DEPRECATION")
@Composable
private fun RichRunsText(
    runs: List<RichRun>,
    baseStyle: TextStyle,
    mutedColor: Color,
    accentColor: Color,
    onOpenUrl: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val annotated = remember(runs, baseStyle.color, mutedColor, accentColor) {
        buildAnnotatedString {
            for (r in runs) {
                val color = resolveRunColor(r.color, r.link, baseStyle.color, mutedColor, accentColor)
                val style = SpanStyle(
                    color = color,
                    fontWeight = if (r.bold) FontWeight.Bold else null,
                    fontStyle = if (r.italic) FontStyle.Italic else null,
                    textDecoration = if (r.underline || r.link.isNotEmpty()) TextDecoration.Underline else null,
                    background = if (r.highlight) Color(0x55FFD54F) else Color.Unspecified,
                )
                val start = length
                append(r.text)
                addStyle(style, start, length)
                if (r.link.startsWith("https://")) {
                    addStringAnnotation(tag = "URL", annotation = r.link, start = start, end = length)
                }
            }
        }
    }
    val hasLinks = remember(annotated) { annotated.getStringAnnotations("URL", 0, annotated.length).isNotEmpty() }
    if (hasLinks) {
        ClickableText(
            text = annotated,
            style = baseStyle,
            modifier = modifier,
            onClick = { offset ->
                annotated.getStringAnnotations("URL", offset, offset).firstOrNull()?.let { ann ->
                    onOpenUrl(ann.item)
                }
            },
        )
    } else {
        Text(text = annotated, style = baseStyle, modifier = modifier)
    }
}

private fun resolveRunColor(
    token: String,
    link: String,
    defaultColor: Color,
    mutedColor: Color,
    accentColor: Color,
): Color {
    if (link.isNotEmpty()) return accentColor
    return when (token) {
        "accent" -> accentColor
        "muted" -> mutedColor
        "danger" -> Color(0xFFEF5350)
        "success" -> Color(0xFF2EB872)
        "warn" -> Color(0xFFF59E0B)
        else -> if (token.startsWith("#") && token.length == 7) {
            runCatching { Color(android.graphics.Color.parseColor(token)) }.getOrDefault(defaultColor)
        } else {
            defaultColor
        }
    }
}

@Composable
private fun RichImageBlock(
    block: RichBlock.Image,
    api: AnnouncementApi,
    mutedColor: Color,
    surfaceSubtle: Color,
    onZoom: (Bitmap) -> Unit,
) {
    var bitmap by remember(block.cnbUrl, block.cfUrl, block.sha256) { mutableStateOf<Bitmap?>(null) }
    var failed by remember(block.cnbUrl, block.cfUrl) { mutableStateOf(false) }

    LaunchedEffect(block.cnbUrl, block.cfUrl, block.sha256) {
        failed = false
        val bytes = api.fetchVerifiedImageBytes(block.cnbUrl, block.cfUrl, block.sha256)
        val decoded = withContext(Dispatchers.Default) {
            bytes?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }
        }
        if (decoded != null) bitmap = decoded else failed = true
    }

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        val bmp = bitmap
        if (bmp != null) {
            val containerBg = if (block.isQr) Color.White else surfaceSubtle
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(containerBg)
                    .clickable { onZoom(bmp) }
                    .padding(if (block.isQr) 10.dp else 0.dp),
            ) {
                Image(
                    bitmap = bmp.asImageBitmap(),
                    contentDescription = block.caption.ifBlank { "公告图片" },
                    modifier = if (block.isQr) {
                        Modifier.widthIn(max = 210.dp).heightIn(max = 210.dp)
                    } else {
                        Modifier.fillMaxWidth().heightIn(max = 260.dp)
                    },
                    contentScale = ContentScale.Fit,
                )
            }
        } else {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(92.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(surfaceSubtle),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = if (failed) "图片加载失败" else "图片加载中…",
                    color = mutedColor,
                    fontSize = 12.sp,
                )
            }
        }
        if (block.caption.isNotBlank()) {
            Spacer(Modifier.height(4.dp))
            Text(text = block.caption, color = mutedColor, fontSize = 11.5.sp)
        }
    }
}

@Composable
private fun RichImageZoomDialog(
    bitmap: Bitmap,
    caption: String,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(20.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(Color.White)
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Image(
                bitmap = bitmap.asImageBitmap(),
                contentDescription = caption,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 420.dp)
                    .clickable { onDismiss() },
                contentScale = ContentScale.Fit,
            )
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Text(
                    text = "保存图片",
                    color = Color(0xFF1E5EA8),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier
                        .clickable {
                            scope.launch {
                                val ok = withContext(Dispatchers.IO) { saveBitmapToGallery(context, bitmap) }
                                Toast.makeText(
                                    context,
                                    if (ok) "已保存到相册「Pictures/听屿」" else "保存失败，请重试",
                                    Toast.LENGTH_SHORT,
                                ).show()
                            }
                        }
                        .padding(8.dp),
                )
                Text(
                    text = "关闭",
                    color = Color(0xFF555555),
                    fontSize = 14.sp,
                    modifier = Modifier.clickable { onDismiss() }.padding(8.dp),
                )
            }
        }
    }
}

internal fun openSafeHttpsUrl(context: Context, url: String) {
    if (!url.startsWith("https://")) return
    runCatching {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}

private fun saveBitmapToGallery(context: Context, bitmap: Bitmap): Boolean = runCatching {
    val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, "tingyu_ann_${System.currentTimeMillis()}.png")
        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
        if (Build.VERSION.SDK_INT >= 29) {
            put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/听屿")
        }
    }
    val uri = context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return false
    context.contentResolver.openOutputStream(uri)?.use { out ->
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
    } ?: return false
    true
}.getOrDefault(false)
