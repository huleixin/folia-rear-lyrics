package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.BiasAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import java.io.File

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/DiscoveryCards.kt
// 听屿漫游与专属雷达正式艺术素材接入：本地 WebP 加载，严格保持原图配色与指定文字/按钮对比度。

private object DiscoveryCardColors {
    val RoamTitle = Color(0xFF203747)
    val RoamSubtitle = Color(0xFF49677D)
    val RoamButtonBg = Color(0xFF203F59)
    val RoamButtonFg = Color(0xFFFFFFFF)
    val RadarPlayBg = Color(0xCC203747) // #203747 @ 80%
}

private fun discoveryAssetFileName(kind: String): String = when (kind) {
    "roam" -> "roaming.webp"
    "style" -> "radar-style.webp"
    "time" -> "radar-time.webp"
    "explore" -> "radar-explore.webp"
    else -> "radar-explore.webp"
}

@Composable
internal fun DiscoveryAssetImage(
    kind: String,
    modifier: Modifier = Modifier,
    alignment: Alignment = Alignment.Center,
) {
    val context = LocalContext.current
    val coverVersion = DiscoveryCoverStorage.version
    val fileName = discoveryAssetFileName(kind)
    val customFile = remember(kind, coverVersion, context) {
        DiscoveryCoverStorage.resolveCustomFile(context, kind)
    }
    var customFailed by remember(customFile?.path, coverVersion) { mutableStateOf(false) }
    val activeCustom = if (!customFailed) customFile else null

    val request = remember(fileName, activeCustom?.path, coverVersion, context) {
        val data: Any
        val cacheKey: String
        if (activeCustom != null) {
            data = activeCustom
            cacheKey = "discovery:custom:$kind:$coverVersion:${activeCustom.lastModified()}"
        } else {
            val assetPath = "public/assets/discovery/$fileName"
            val hasAsset = runCatching { context.assets.open(assetPath).close(); true }.getOrDefault(false)
            data = if (hasAsset) {
                "file:///android_asset/$assetPath"
            } else {
                val local = File("public/assets/discovery/$fileName")
                if (local.exists()) local else "file:///android_asset/$assetPath"
            }
            cacheKey = "discovery:$fileName"
        }
        ImageRequest.Builder(context)
            .data(data)
            .memoryCacheKey(cacheKey)
            .crossfade(false)
            .build()
    }
    AsyncImage(
        model = request,
        contentDescription = null,
        modifier = modifier,
        alignment = alignment,
        contentScale = ContentScale.Crop,
        onError = {
            if (activeCustom != null) {
                customFailed = true
            }
        },
    )
}

@Composable
internal fun discoveryHeroHeight() = (188f + (LocalDensity.current.fontScale - 1f).coerceAtLeast(0f) * 92f).dp

@Composable
internal fun DiscoveryHero(section: NativePageSection, modifier: Modifier = Modifier, action: PageAction) {
    val item = section.items.firstOrNull() ?: return
    val strategies = if (item.selected) section.items.drop(1) else emptyList()
    val activeStrategy = strategies.firstOrNull { it.selected }
    val palette = LocalInterfacePalette.current
    val controlHeight = (44f * LocalDensity.current.fontScale.coerceAtLeast(1f)).dp
    val context = LocalContext.current
    val coverVersion = DiscoveryCoverStorage.version
    val hasCustomRoam = remember(coverVersion, context) {
        DiscoveryCoverStorage.hasCustomCover(context, "roam")
    }
    Box(
        modifier
            .fillMaxWidth()
            .height(discoveryHeroHeight())
            .testTag("discovery-hero")
            .clip(RoundedCornerShape(20.dp))
            .clickable(enabled = !item.disabled) { action(item.action, "", 0.0) }
    ) {
        DiscoveryAssetImage("roam", Modifier.matchParentSize())
        // 默认图保持原有轻渐变；自定义图片在左侧增加可读性渐变保护，确保不同明暗图片下文字清晰
        Box(
            Modifier
                .matchParentSize()
                .background(
                    Brush.horizontalGradient(
                        0.0f to Color(if (hasCustomRoam) 0xBAF2F8FC else 0x66F2F8FC),
                        0.45f to Color(if (hasCustomRoam) 0x78F2F8FC else 0x28F2F8FC),
                        0.78f to Color(if (hasCustomRoam) 0x1AF2F8FC else 0x00000000)
                    )
                )
        )
        Column(
            Modifier
                .fillMaxSize()
                .padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 14.dp),
        ) {
            if (item.selected) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        item.title,
                        color = DiscoveryCardColors.RoamTitle,
                        fontSize = 23.sp,
                        lineHeight = 29.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Row(
                        Modifier
                            .heightIn(min = 44.dp)
                            .testTag("discovery-roam-exit")
                            .clip(RoundedCornerShape(12.dp))
                            .chromeClickable(role = Role.Button, corner = 12.dp) { action(item.action, "", 0.0) }
                            .padding(start = 10.dp, end = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        PageIcon("log-out", DiscoveryCardColors.RoamSubtitle, Modifier.size(14.dp))
                        Text("退出漫游", color = DiscoveryCardColors.RoamSubtitle, fontSize = 12.sp,
                            fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(
                            Modifier.fillMaxWidth().heightIn(min = 16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Box(Modifier.size(5.dp).background(palette.choiceInk, CircleShape))
                            Text("正在漫游", color = DiscoveryCardColors.RoamSubtitle.copy(alpha = 0.82f), fontSize = 11.sp,
                                lineHeight = 15.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            if (section.footerAction.isNotBlank()) {
                                Spacer(Modifier.weight(1f))
                                Box(Modifier.heightIn(min = 44.dp).chromeClickable(role = Role.Button) { action(section.footerAction, "", 0.0) }
                                    .padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                                    Text(section.footerLabel, color = palette.choiceInk, fontSize = 11.sp, maxLines = 1)
                                }
                            }
                        }
                        Text(
                            activeStrategy?.subtitle ?: item.subtitle,
                            color = DiscoveryCardColors.RoamSubtitle,
                            fontSize = 13.sp,
                            lineHeight = 17.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.fillMaxWidth(0.80f).testTag("discovery-roam-description"),
                        )
                        if (section.text.isNotBlank()) {
                            Text(
                                section.text, color = DiscoveryCardColors.RoamSubtitle.copy(alpha = 0.78f), fontSize = 11.sp,
                                lineHeight = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.fillMaxWidth(0.80f),
                            )
                        }
                    }
                }
                Box(Modifier.fillMaxWidth().height(controlHeight)) {
                    if (strategies.isNotEmpty()) {
                        DiscoveryRoamStrategies(strategies, action)
                    }
                }
            } else {
                Box(
                    Modifier.weight(1f).fillMaxWidth(),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(
                        Modifier.fillMaxWidth().testTag("discovery-roam-idle-content"),
                        verticalArrangement = Arrangement.spacedBy(0.dp),
                    ) {
                        Text(
                            item.title,
                            color = DiscoveryCardColors.RoamTitle,
                            fontSize = 23.sp,
                            lineHeight = 29.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "根据你的听歌偏好，\n持续发现喜欢的音乐。",
                            color = DiscoveryCardColors.RoamSubtitle,
                            fontSize = 13.sp,
                            lineHeight = 17.sp,
                            softWrap = true,
                            modifier = Modifier.fillMaxWidth().testTag("discovery-roam-description"),
                        )
                        Spacer(Modifier.height(14.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                Modifier
                                    .heightIn(min = 40.dp)
                                    .testTag("discovery-roam-start")
                                    .clip(RoundedCornerShape(20.dp))
                                    .background(DiscoveryCardColors.RoamButtonBg.copy(alpha = if (item.disabled) 0.55f else 1f))
                                    .chromeClickable(enabled = !item.disabled, role = Role.Button, corner = 20.dp) { action(item.action, "", 0.0) }
                                    .padding(horizontal = 16.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(7.dp),
                            ) {
                                PageIcon("play", DiscoveryCardColors.RoamButtonFg, Modifier.size(16.dp))
                                Text(item.secondaryLabel, color = DiscoveryCardColors.RoamButtonFg, fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DiscoveryRoamStrategies(strategies: List<NativePageItem>, action: PageAction) {
    val palette = LocalInterfacePalette.current
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier.fillMaxSize().testTag("discovery-roam-strategies")
            .background(palette.choiceSurface.copy(alpha = 0.20f), shape).padding(horizontal = 3.dp).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        strategies.forEach { strategy ->
            Box(
                Modifier.weight(1f).fillMaxHeight().padding(vertical = 3.dp).clip(shape)
                    .background(if (strategy.selected) palette.choiceSurface else Color.Transparent)
                    .semantics { selected = strategy.selected }
                    .chromeClickable(role = Role.RadioButton, corner = 12.dp) {
                        if (!strategy.selected) action(strategy.action, "", 0.0)
                    }
                    .padding(horizontal = 3.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(strategy.title, color = if (strategy.selected) palette.choiceInk else palette.ink,
                    fontSize = 13.sp, fontWeight = if (strategy.selected) FontWeight.SemiBold else FontWeight.Normal,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
internal fun DiscoveryRadars(section: NativePageSection, modifier: Modifier = Modifier, action: PageAction) {
    val palette = LocalInterfacePalette.current
    val window = LocalPadWindow.current
    val wideRadar = window.tablet && window.landscape
    val cropAlignment = remember(wideRadar) {
        if (wideRadar) BiasAlignment(0f, 0.16f) else Alignment.Center
    }
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(if (window.tablet) 14.dp else 10.dp)) {
        section.items.forEach { item ->
            val canPlay = item.secondary.isNotBlank() && !item.disabled
            Column(
                Modifier
                    .weight(1f)
                    .testTag("discovery-radar:" + item.id)
                    .chromeClickable(enabled = !item.disabled, role = Role.Button, corner = 14.dp, scaleTo = 0.985f) { action(item.action, "", 0.0) }
            ) {
                // Compute explicit height before clipping so capped 2:1 / 1:1 covers never overflow onto text below.
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val coverHeight = when {
                        wideRadar -> minOf(maxWidth / 2f, 160.dp)
                        window.tablet -> minOf(maxWidth, 212.dp)
                        else -> maxWidth
                    }
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(coverHeight)
                            .testTag("discovery-radar-cover:" + item.id)
                            .clip(RoundedCornerShape(14.dp))
                    ) {
                        DiscoveryAssetImage(item.id, Modifier.fillMaxSize(), alignment = cropAlignment)
                        // 右下角 32dp 播放按钮（距右/底 8dp），触区 48dp；无全图蒙层，保持原图真实色彩与对比度
                        Box(
                            Modifier
                                .align(Alignment.BottomEnd)
                                .size(48.dp)
                                .then(
                                    if (canPlay) {
                                        Modifier
                                            .semantics { contentDescription = "播放" + item.title }
                                            .clickable(
                                                interactionSource = remember { MutableInteractionSource() },
                                                indication = null,
                                                role = Role.Button
                                            ) { action(item.secondary, "", 0.0) }
                                    } else Modifier
                                )
                                .padding(end = 8.dp, bottom = 8.dp),
                            contentAlignment = Alignment.BottomEnd
                        ) {
                            Box(
                                Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (canPlay) DiscoveryCardColors.RadarPlayBg
                                        else DiscoveryCardColors.RadarPlayBg.copy(alpha = 0.42f)
                                    ),
                                contentAlignment = Alignment.Center
                            ) {
                                PageIcon("play", Color.White.copy(alpha = if (canPlay) 1f else 0.55f), Modifier.size(14.dp))
                            }
                        }
                    }
                }
                Text(
                    item.title,
                    color = palette.ink,
                    fontSize = 14.sp,
                    lineHeight = 19.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 10.dp)
                )
                Text(
                    item.subtitle,
                    color = palette.muted,
                    fontSize = 12.sp,
                    lineHeight = 16.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 4.dp)
                )
            }
        }
    }
}

@Composable
internal fun DiscoveryTextActions(section: NativePageSection, modifier: Modifier = Modifier, action: PageAction) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
        section.items.forEach { item ->
            Row(
                Modifier
                    .heightIn(min = 48.dp)
                    .chromeClickable(enabled = !item.disabled) { action(item.action, "", 0.0) }
                    .padding(horizontal = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                if (item.image.isNotBlank()) PageIcon(item.image, PageMuted, Modifier.size(15.dp))
                Text(item.title, color = PageMuted, fontSize = 12.sp)
                PageIcon("chevron-right", PageMuted, Modifier.size(13.dp))
            }
        }
    }
}
