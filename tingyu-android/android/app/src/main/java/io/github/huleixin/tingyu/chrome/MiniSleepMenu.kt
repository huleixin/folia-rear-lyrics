package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/MiniSleepMenu.kt
internal class SleepMenuColors(private val palette:InterfacePalette) {
    constructor(light:Boolean):this(InterfacePalette(light))
    val ink get()=palette.ink
    val muted get()=palette.muted
    val accent get()=palette.accent
}
@Composable internal fun SleepAlarm(color:Color,modifier:Modifier=Modifier) {
    Canvas(modifier.size(22.dp)) {
        val u=size.minDimension/24f
        val stroke=Stroke(1.8f*u,cap=StrokeCap.Round)
        drawCircle(color,8f*u,Offset(12f*u,13f*u),style=stroke)
        val path=Path().apply {
            moveTo(12f*u,8f*u);lineTo(12f*u,13f*u);lineTo(15f*u,15f*u)
            moveTo(3f*u,5f*u);lineTo(6f*u,2f*u)
            moveTo(18f*u,2f*u);lineTo(21f*u,5f*u)
            moveTo(6f*u,20f*u);lineTo(4f*u,22f*u)
            moveTo(18f*u,20f*u);lineTo(20f*u,22f*u)
        }
        drawPath(path,color,style=stroke)
    }
}
@Composable internal fun MiniSleepButton(ui:MiniSleepUi,light:Boolean,width:Float,reduced:Boolean,action:()->Unit,modifier:Modifier=Modifier) {
    val snapshot=ui.snapshot
    val now=sleepDisplayNow(snapshot, LocalChromeRendering.current)
    val palette=LocalInterfacePalette.current
    val colors=remember(palette){SleepMenuColors(palette)}
    val color=if(snapshot.active)colors.accent else colors.ink.copy(alpha=.85f)
    val label=if(snapshot.active)"定时关闭：${if(snapshot.waiting)"本曲结束"else snapshot.clockAt(now)}，点击修改或取消"else"定时关闭"
    ChromeButton(label,modifier=modifier,size=width.dp,reduced=reduced,onClick=action) {
        Column(Modifier.background(if(snapshot.active)colors.accent.copy(alpha=.10f)else Color.Transparent,RoundedCornerShape(14.dp))
            .padding(horizontal=4.dp,vertical=2.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.Center) {
            SleepAlarm(color,Modifier.size(if(snapshot.active&&!snapshot.waiting)17.dp else 21.dp))
            if(snapshot.active&&!snapshot.waiting)Text(snapshot.minutesAt(now),color=color,fontSize=8.sp,lineHeight=10.sp,maxLines=1)
        }
    }
}

/** Sleep options hosted by the shared settings sheet. The native timer owns every action. */
@Composable
internal fun MiniSleepMenu(ui: MiniSleepUi, preferredMinutes: Int = 30, reduced: Boolean = false, onDismiss: () -> Unit) {
    val palette = LocalInterfacePalette.current
    val theme = TyPanelTheme.from(palette)
    val snapshot = ui.snapshot
    val now = sleepDisplayNow(snapshot, LocalChromeRendering.current)
    val status = snapshot.statusAt(now)
    val subtitle = when {
        status == null -> "当前未开启"
        snapshot.pausePending || status == "定时已到" -> status
        else -> "当前已开启：$status"
    }
    var advanced by rememberSaveable { mutableStateOf(false) }
    var mode by rememberSaveable { mutableStateOf(snapshot.mode) }
    val initial = if (snapshot.active && snapshot.duration > 0) (snapshot.duration / 60_000).toInt()
        else preferredMinutes.takeIf { it in 1..1440 } ?: 30
    var hours by rememberSaveable { mutableIntStateOf(initial / 60) }
    var minutes by rememberSaveable { mutableIntStateOf(initial % 60) }
    val scroll = rememberScrollState()
    LaunchedEffect(ui.error) {
        if (ui.error.isNotBlank()) {
            withFrameNanos {}
            if (reduced) scroll.scrollTo(scroll.maxValue) else scroll.animateScrollTo(scroll.maxValue)
        }
    }
    DisposableEffect(ui) {
        ui.clearError()
        onDispose { ui.clearError() }
    }
    fun start(nextMode: String, duration: Long) {
        if (ui.start(nextMode, duration)) onDismiss()
    }
    fun showAdvanced() {
        advanced = true
        ui.clearError()
    }

    TySheetFrame(
        theme = theme,
        title = "定时关闭",
        subtitle = subtitle,
        heightFraction = TyPanelDims.DefaultHeightFraction,
        onClose = onDismiss,
        scrollContent = false,
        dragToDismiss = true,
    ) {
        Column(Modifier.fillMaxWidth().verticalScroll(scroll), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (snapshot.active && snapshot.mode == "deadline_track" && !snapshot.waiting && !snapshot.pausePending) {
                Text("时间结束后播完当前歌曲再暂停", color = theme.muted, fontSize = 12.sp, lineHeight = 17.sp)
            }

            Row(Modifier.fillMaxWidth().heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
                if (advanced) {
                    ChromeButton("返回快捷定时", size = 44.dp, onClick = { advanced = false; ui.clearError() }) {
                        PageIcon("chevron-left", theme.muted, Modifier.size(18.dp))
                    }
                }
                SleepSectionLabel(if (advanced) "停止方式" else "快捷定时", Modifier.weight(1f))
                if (!advanced) SleepTextAction("更多选项", trailing = "chevron-right", onClick = ::showAdvanced)
            }

            if (!advanced) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    sleepPresetMinutes.forEach { value ->
                        val duration = value * 60_000L
                        SleepPreset(
                            "$value 分钟",
                            Modifier.weight(1f),
                            selected = snapshot.active && !snapshot.pausePending &&
                                snapshot.mode == "deadline" && snapshot.duration == duration,
                        ) { start("deadline", duration) }
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SleepPreset("本曲结束", Modifier.weight(1f),
                        selected = snapshot.active && !snapshot.pausePending && snapshot.mode == "track") { start("track", 0) }
                    SleepPreset("自定义", Modifier.weight(1f),
                        selected = snapshot.active && !snapshot.pausePending && snapshot.mode != "track" &&
                            (snapshot.mode != "deadline" || sleepPresetMinutes.none { it * 60_000L == snapshot.duration })) {
                        if (mode == "track") mode = "deadline"
                        showAdvanced()
                    }
                }
            } else {
                Column(Modifier.fillMaxWidth()) {
                    sleepStopModes.forEachIndexed { index, (id, label) ->
                        if (index > 0) Spacer(Modifier.fillMaxWidth().height(0.75.dp).background(palette.controlDivider))
                        val isSelected = mode == id
                        Row(
                            Modifier.fillMaxWidth().heightIn(min = TyPanelDims.ActionRowMinHeight.dp)
                                .background(if (isSelected) palette.choiceSurface else Color.Transparent, RoundedCornerShape(12.dp))
                                .semantics { selected = isSelected }
                                .chromeClickable(role = Role.RadioButton, corner = 12.dp) { mode = id; ui.clearError() }
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            val color = if (isSelected) palette.choiceInk else theme.text
                            Box(Modifier.size(16.dp)) {
                                if (isSelected) PageIcon("check", color, Modifier.fillMaxSize())
                            }
                            Text(label, color = color, fontSize = 13.sp, lineHeight = 18.sp,
                                fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal)
                        }
                    }
                }
                if (mode != "track") {
                    SleepSectionLabel("自定义时长", Modifier.padding(top = 4.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SleepDurationPart("小时", hours, 0, 24, Modifier.weight(1f)) {
                            hours = it
                            if (hours == 24) minutes = 0
                        }
                        SleepDurationPart("分钟", minutes, 0, if (hours == 24) 0 else 59, Modifier.weight(1f)) { minutes = it }
                    }
                }
                val duration = (hours * 60 + minutes) * 60_000L
                TyPrimaryButton(theme, "开始定时", enabled = mode == "track" || duration > 0) { start(mode, duration) }
            }

            if (snapshot.active) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    if (!advanced) SleepTextAction("修改", onClick = ::showAdvanced)
                    SleepTextAction("取消定时") { if (ui.cancel()) onDismiss() }
                }
            }
            if (ui.error.isNotBlank()) {
                Text(ui.error, color = palette.sleepError, fontSize = 12.sp, lineHeight = 18.sp,
                    modifier = Modifier.semantics { contentDescription = "定时设置失败：${ui.error}" })
            }
        }
    }
}

private val sleepPresetMinutes = listOf(15, 30, 60)

private val sleepStopModes = listOf(
    "deadline" to "时间结束立即暂停",
    "track" to "当前歌曲播放完暂停",
    "deadline_track" to "时间结束后播完当前歌曲再暂停",
)

@Composable
private fun SleepSectionLabel(label: String, modifier: Modifier = Modifier) {
    Text(label, modifier, color = LocalInterfacePalette.current.settingsGroup, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
}

@Composable
private fun SleepTextAction(label: String, trailing: String = "", onClick: () -> Unit) {
    val palette = LocalInterfacePalette.current
    Row(
        Modifier.heightIn(min = 44.dp).chromeClickable(role = Role.Button, corner = 10.dp, onClick = onClick)
            .padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(label, color = palette.choiceInk, fontSize = 13.sp)
        if (trailing.isNotBlank()) PageIcon(trailing, palette.choiceInk, Modifier.size(14.dp))
    }
}

@Composable
private fun SleepPreset(label: String, modifier: Modifier, selected: Boolean = false, onClick: () -> Unit) {
    val palette = LocalInterfacePalette.current
    val paint = palette.ordinary.function(PageFunctionColor.UTILITY)
    Box(
        modifier.heightIn(min = 46.dp)
            .background(if (selected) paint.selected else paint.surface, RoundedCornerShape(InterfaceDesign.CardRadius.dp))
            .semantics { this.selected = selected }
            .chromeClickable(role = Role.Button, corner = 12.dp, onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = if (selected) paint.ink else palette.ink, fontSize = 14.sp,
            lineHeight = 18.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}

@Composable
private fun SleepDurationPart(unit: String, value: Int, min: Int, max: Int, modifier: Modifier, onValue: (Int) -> Unit) {
    val palette = LocalInterfacePalette.current
    Row(
        modifier.heightIn(min = 46.dp).background(palette.subtle, RoundedCornerShape(12.dp)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SleepDurationButton("减少$unit", "minus", value > min) { onValue(value - 1) }
        Text("$value $unit", color = palette.ink, fontSize = 13.sp, modifier = Modifier.weight(1f),
            textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        SleepDurationButton("增加$unit", "plus", value < max) { onValue(value + 1) }
    }
}

@Composable
private fun SleepDurationButton(label: String, icon: String, enabled: Boolean, onClick: () -> Unit) {
    val palette = LocalInterfacePalette.current
    Box(
        Modifier.width(40.dp).height(46.dp).semantics { contentDescription = label }
            .chromeClickable(enabled = enabled, role = Role.Button, corner = 10.dp, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        PageIcon(icon, if (enabled) palette.choiceInk else palette.muted.copy(alpha = .42f), Modifier.size(16.dp))
    }
}
