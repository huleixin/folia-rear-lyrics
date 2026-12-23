package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.text.DateFormat
import java.util.Date
import java.util.Locale

// ProMembershipCard.kt — one status on the membership surface; individual grants only in details.

private val featureIcons = listOf("sliders-horizontal", "audio-waveform", "monitor-play", "wand-sparkles")
private val featureCopy = listOf(
    "高级音效与个性化调音",
    "USB 独占、Bit-Perfect、原生采样率和硬件音量",
    "在支持的设备上选择背屏画质",
    "智能舞台、频谱联动、随机池＋、精调与预设",
)

internal fun ProMembershipView.displayStatus(): String = when (status) {
    ProMembershipStatus.PERMANENT -> "永久有效"
    ProMembershipStatus.ACTIVE_TERM -> "有效至 " + DateFormat.getDateInstance(DateFormat.LONG, Locale.SIMPLIFIED_CHINESE).format(Date(expiresAt))
    ProMembershipStatus.EXPIRED -> "已到期"
    ProMembershipStatus.PARTIAL -> "持有部分历史权益"
    ProMembershipStatus.NOT_OPEN -> "未开通"
    ProMembershipStatus.UNKNOWN -> "待确认"
}

@Composable
internal fun TingyuProMembershipCard(
    view: ProMembershipView,
    theme: TyPanelTheme,
    onDetails: () -> Unit,
    onPurchase: () -> Unit,
) {
    val palette = LocalInterfacePalette.current
    val hue = palette.ordinary.link
    val glacier = palette.style == "glacier"
    val violet = if (glacier) Color(if (palette.light) 0xFF9187E9 else 0xFF9D8AEA) else hue
    val upper = lerp(theme.card, hue, if (palette.light) .17f else .23f)
    val lower = lerp(theme.card, violet, if (palette.light) .19f else .21f)
    val permanent = view.status == ProMembershipStatus.PERMANENT
    val activeMembership = permanent || view.status == ProMembershipStatus.ACTIVE_TERM
    val partial = view.status == ProMembershipStatus.PARTIAL
    val statusColor = if (activeMembership) palette.ordinary.success.ink else theme.muted
    Column(
        Modifier.fillMaxWidth().testTag("pro-membership-card").clip(RoundedCornerShape(20.dp))
            .background(Brush.linearGradient(listOf(upper, lerp(upper, lower, .4f), lower)))
            .padding(start = 14.dp, top = 13.dp, end = 14.dp),
    ) {
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val scale = LocalDensity.current.fontScale
            val statusLong = view.status == ProMembershipStatus.ACTIVE_TERM || partial
            val stacked = maxWidth < ((if (statusLong) 218 else 174) * scale).dp
            val title: @Composable () -> Unit = {
                Text("听屿 Pro", color = theme.text, fontWeight = FontWeight.Bold, fontSize = 24.sp, lineHeight = 29.sp)
            }
            val status: @Composable () -> Unit = {
                Text(view.displayStatus(),
                    Modifier.testTag("pro-membership-status")
                        .background(theme.card.copy(alpha = if (palette.light) .72f else .61f), RoundedCornerShape(50))
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                    fontSize = 12.sp, lineHeight = 17.sp, fontWeight = FontWeight.SemiBold, color = statusColor)
            }
            if (stacked) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) { title(); status() }
            } else {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    title()
                    MembershipWave(Modifier.weight(1f).height(22.dp), hue, violet, palette.light)
                    status()
                }
            }
        }
        Column(Modifier.padding(top = 9.dp, bottom = 6.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            view.features.chunked(2).forEachIndexed { rowIndex, features ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    features.forEachIndexed { column, feature ->
                        val index = rowIndex * 2 + column
                        val iconColor = if (partial && !feature.active) theme.muted else {
                            val glacierAccent = when (index) {
                                0 -> hue
                                1 -> Color(if (palette.light) 0xFF187C86 else 0xFF71C6C9)
                                2 -> Color(if (palette.light) 0xFF5358AC else 0xFFA3A6F9)
                                else -> Color(if (palette.light) 0xFF764DAF else 0xFFC4A1F4)
                            }
                            if (glacier) glacierAccent else lerp(hue, theme.text, index * .09f)
                        }
                        Row(
                            Modifier.weight(1f).heightIn(min = 29.dp)
                                .testTag("pro-feature-$index")
                                .then(if (partial) Modifier.semantics {
                                    stateDescription = if (feature.active) "已拥有" else "未拥有"
                                } else Modifier)
                                .padding(vertical = 3.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            PageIcon(featureIcons[index], iconColor, Modifier.size(18.dp))
                            Text(feature.title, Modifier.weight(1f, fill = false), color = theme.text, fontSize = 13.sp,
                                lineHeight = 18.sp, fontWeight = FontWeight.Medium)
                            if (partial && feature.active) PageIcon("check", iconColor, Modifier.size(13.dp))
                        }
                    }
                }
            }
        }

        HorizontalDivider(color = hue.copy(alpha = if (palette.light) .16f else .27f))
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp)
                .testTag("pro-membership-details").chromeClickable(role = Role.Button, corner = 10.dp, onClick = onDetails),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("查看权益详情", Modifier.weight(1f), color = theme.text, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            PageIcon("chevron-right", hue, Modifier.size(16.dp))
        }
        if (!permanent && view.status != ProMembershipStatus.UNKNOWN) {
            Button(onClick = onPurchase, modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp)
                .testTag("pro-membership-purchase").heightIn(min = 48.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = palette.button, contentColor = palette.onAccent)) {
                Text("价格与购买", fontSize = 13.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}

// Keep static engraving wholly inside the measured whitespace between text and the status pill.
@Composable
private fun MembershipWave(modifier: Modifier, start: Color, end: Color, light: Boolean) {
    Canvas(modifier) {
        if (size.width < 29.dp.toPx()) return@Canvas
        val width = minOf(size.width, 82.dp.toPx())
        val left = size.width - width
        val alpha = if (light) .38f else .43f
        for (band in 0..3) {
            val y = (.20f + band * .14f) * size.height
            val path = Path().apply {
                moveTo(left + width * .04f, y + size.height * .18f)
                cubicTo(left + width * .20f, y + size.height * .23f, left + width * .29f, y - size.height * .14f, left + width * .48f, y)
                cubicTo(left + width * .62f, y + size.height * .10f, left + width * .72f, y + size.height * .18f, left + width * .96f, y - size.height * .03f)
            }
            drawPath(path, lerp(start, end, band / 3f).copy(alpha = alpha - band * .04f),
                style = Stroke(.8.dp.toPx()))
        }
    }
}

@Composable
internal fun ProMembershipDetailsDialog(view: ProMembershipView, theme: TyPanelTheme, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = theme.surface,
        title = { Text("权益详情", color = theme.text, fontSize = 20.sp, fontWeight = FontWeight.Bold) },
        text = {
            Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()).testTag("pro-grant-details"),
                verticalArrangement = Arrangement.spacedBy(11.dp)) {
                view.features.forEachIndexed { index, feature ->
                    if (index > 0) HorizontalDivider(color = theme.line)
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(feature.title, color = theme.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Text(featureCopy[index], color = theme.muted, fontSize = 13.sp, lineHeight = 18.sp)
                        val status = if (feature.active) feature.source.ifBlank { "当前可用" } else "未开通"
                        Text(status, color = if (feature.active) theme.accent else theme.muted, fontSize = 13.sp)
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("完成") } },
    )
}
