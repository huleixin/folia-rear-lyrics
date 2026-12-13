package io.github.huleixin.tingyu.chrome

import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.abs

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/SceneRadioArtwork.kt
// 原生场景电台封面组件：按场景语义与主题（经典/冰川 + 深浅色）渲染层次感渐变、柔和光影与精致小图标。

internal data class SceneSpec(val icon: String, val paletteIndex: Int)

private data class SceneTone(
    val start: Color,
    val end: Color,
    val glow: Color,
    val iconColor: Color,
    val haloFill: Color,
    val ringColor: Color,
)

private val LIGHT_GLACIER_TONES = listOf(
    SceneTone(Color(0xFFD9E9F7), Color(0xFFB8D1EA), Color(0x66FFFFFF), Color(0xFF1F384D), Color(0x4DFFFFFF), Color(0x281F384D)),
    SceneTone(Color(0xFFD7ECEA), Color(0xFFB3DBD7), Color(0x66FFFFFF), Color(0xFF1C3C3B), Color(0x4DFFFFFF), Color(0x281C3C3B)),
    SceneTone(Color(0xFFE3DFF4), Color(0xFFC5BEE6), Color(0x66FFFFFF), Color(0xFF2D2752), Color(0x4DFFFFFF), Color(0x282D2752)),
    SceneTone(Color(0xFFF1E3D8), Color(0xFFE0C5B1), Color(0x66FFFFFF), Color(0xFF4A3022), Color(0x4DFFFFFF), Color(0x284A3022)),
    SceneTone(Color(0xFFDBEBE0), Color(0xFFBAD7C4), Color(0x66FFFFFF), Color(0xFF1F3D2B), Color(0x4DFFFFFF), Color(0x281F3D2B)),
    SceneTone(Color(0xFFF2DFE6), Color(0xFFE1BFD0), Color(0x66FFFFFF), Color(0xFF4C2538), Color(0x4DFFFFFF), Color(0x284C2538)),
)

private val LIGHT_CLASSIC_TONES = listOf(
    SceneTone(Color(0xFFE3ECF5), Color(0xFFC8D9EB), Color(0x73FFFFFF), Color(0xFF22374A), Color(0x55FFFFFF), Color(0x2422374A)),
    SceneTone(Color(0xFFE2EEEC), Color(0xFFC3DCDA), Color(0x73FFFFFF), Color(0xFF1F3C3B), Color(0x55FFFFFF), Color(0x241F3C3B)),
    SceneTone(Color(0xFFEAE5F4), Color(0xFFD0C7E6), Color(0x73FFFFFF), Color(0xFF312A52), Color(0x55FFFFFF), Color(0x24312A52)),
    SceneTone(Color(0xFFF4E8DE), Color(0xFFE4CCB9), Color(0x73FFFFFF), Color(0xFF4B3224), Color(0x55FFFFFF), Color(0x244B3224)),
    SceneTone(Color(0xFFE4EFE7), Color(0xFFC8DEC9), Color(0x73FFFFFF), Color(0xFF233E2C), Color(0x55FFFFFF), Color(0x24233E2C)),
    SceneTone(Color(0xFFF3E4EA), Color(0xFFE3C6D4), Color(0x73FFFFFF), Color(0xFF4C293B), Color(0x55FFFFFF), Color(0x244C293B)),
)

private val DARK_TONES = listOf(
    SceneTone(Color(0xFF233B52), Color(0xFF132230), Color(0x3D6BA8DC), Color(0xFFEAF3FC), Color(0x22FFFFFF), Color(0x1EFFFFFF)),
    SceneTone(Color(0xFF1D3B3F), Color(0xFF102226), Color(0x3D5EC2B8), Color(0xFFE8F7F5), Color(0x22FFFFFF), Color(0x1EFFFFFF)),
    SceneTone(Color(0xFF2E274B), Color(0xFF19142B), Color(0x3D9A84E3), Color(0xFFF0ECFC), Color(0x22FFFFFF), Color(0x1EFFFFFF)),
    SceneTone(Color(0xFF3E2A23), Color(0xFF231613), Color(0x3DD99066), Color(0xFFFAF0EA), Color(0x22FFFFFF), Color(0x1EFFFFFF)),
    SceneTone(Color(0xFF1F382C), Color(0xFF112119), Color(0x3D67BA8C), Color(0xFFE9F6EE), Color(0x22FFFFFF), Color(0x1EFFFFFF)),
    SceneTone(Color(0xFF3D2433), Color(0xFF23131E), Color(0x3DD47BA3), Color(0xFFFAECF2), Color(0x22FFFFFF), Color(0x1EFFFFFF)),
)

internal fun isSceneCoverUrl(url: String): Boolean = url.startsWith("tingyu://scene-cover")

internal fun resolveSceneSpec(id: String, name: String, group: String): SceneSpec {
    val label = "$name $group"
    val icon = when {
        listOf("驾车", "开车", "自驾", "车载", "驾驶").any { it in label } -> "car"
        listOf("通勤", "地铁", "公交", "路上", "出行", "散步").any { it in label } -> "compass"
        listOf("夜", "眠", "睡", "晚安", "EMO", "emo", "失眠", "孤独").any { it in label } -> "moon"
        listOf("图书", "学习", "专注", "工作", "办公", "阅读", "自习", "写字").any { it in label } -> "book-open"
        listOf("咖啡", "下午茶", "休闲", "放松", "慢", "治愈", "发呆", "周末").any { it in label } -> "coffee"
        listOf("运动", "跑步", "健身", "燃脂", "骑行", "力量", "汗").any { it in label } -> "flame"
        listOf("起床", "清晨", "早安", "阳光", "元气", "醒").any { it in label } -> "sun"
        listOf("游戏", "电竞", "派对", "蹦迪", "嗨", "电音", "狂欢").any { it in label } -> "zap"
        listOf("雨", "海", "风", "云", "旅行", "露营", "自然").any { it in label } -> "waves"
        listOf("心动", "恋爱", "甜", "浪漫", "约会", "喜欢").any { it in label } -> "heart"
        else -> "radio"
    }
    val hash = abs((id.ifBlank { name }).hashCode())
    return SceneSpec(icon = icon, paletteIndex = hash % DARK_TONES.size)
}

@Composable
internal fun SceneRadioArtwork(
    url: String,
    modifier: Modifier = Modifier,
    radius: Dp = 9.dp,
    sharedAction: String = "",
) {
    val parsed = remember(url) {
        val uri = runCatching { Uri.parse(url) }.getOrNull()
        val id = uri?.getQueryParameter("id").orEmpty()
        val name = uri?.getQueryParameter("name").orEmpty()
        val group = uri?.getQueryParameter("group").orEmpty()
        resolveSceneSpec(id, name, group)
    }
    val palette = LocalInterfacePalette.current
    val tone = remember(parsed.paletteIndex, palette.light, palette.style) {
        val list = when {
            !palette.light -> DARK_TONES
            palette.style == "glacier" -> LIGHT_GLACIER_TONES
            else -> LIGHT_CLASSIC_TONES
        }
        list[parsed.paletteIndex % list.size]
    }

    BoxWithConstraints(
        modifier
            .liquidCover(sharedAction, radius)
            .background(Brush.linearGradient(listOf(tone.start, tone.end))),
        contentAlignment = Alignment.Center,
    ) {
        val compact = maxWidth < 64.dp
        val haloSize = (maxWidth * 0.48f).coerceIn(24.dp, 68.dp)
        val iconSize = (maxWidth * 0.25f).coerceIn(14.dp, 36.dp)

        Canvas(Modifier.fillMaxSize()) {
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(tone.glow, Color.Transparent),
                    center = Offset(size.width * 0.22f, size.height * 0.20f),
                    radius = size.maxDimension * 0.72f,
                ),
            )
            if (!compact) {
                val center = Offset(size.width * 0.5f, size.height * 0.5f)
                drawCircle(
                    color = tone.ringColor,
                    radius = size.minDimension * 0.34f,
                    center = center,
                    style = Stroke(width = 1.dp.toPx()),
                )
                drawCircle(
                    color = tone.ringColor.copy(alpha = tone.ringColor.alpha * 0.55f),
                    radius = size.minDimension * 0.44f,
                    center = center,
                    style = Stroke(width = 1.dp.toPx()),
                )
            }
        }

        Box(
            Modifier
                .size(haloSize)
                .clip(CircleShape)
                .background(tone.haloFill)
                .border(1.dp, tone.ringColor, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            PageIcon(parsed.icon, tone.iconColor, Modifier.size(iconSize))
        }
    }
}
