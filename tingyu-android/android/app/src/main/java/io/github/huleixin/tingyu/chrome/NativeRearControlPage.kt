package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

import io.github.huleixin.tingyu.ShizukuRearDisplaySettings
@Composable internal fun NativeRearControlPage(
    page:NativePage,
    modifier:Modifier,
    fontScale:Float,
    splitPane:Boolean=false,
    showBack:Boolean=!splitPane,
    action:PageAction,
){
    SettingsBackHandler(enabled = showBack && !LocalWebOverlayActive.current) { action(page.leading,"",0.0) }
    val density=LocalDensity.current
    val hostBottom=with(density){LocalNativePageBottomPx.current.toDp()}
    val context = LocalContext.current.applicationContext
    CompositionLocalProvider(LocalDensity provides Density(density.density,fontScale)){
        BoxWithConstraints(modifier){
            var editor by remember(page.key) { mutableStateOf<RearBrightnessEdit?>(null) }
            var retainedEditor by remember(page.key) { mutableStateOf<RearBrightnessEdit?>(null) }
            var confirmed by remember(page.key) { mutableStateOf<ShizukuRearDisplaySettings.Config?>(null) }
            val rowAction:PageAction={id,text,value->
                when(id){
                    "rear:brightness", "rear:idle" -> {
                        val next = RearBrightnessEdit(id == "rear:idle", ShizukuRearDisplaySettings.read(context))
                        retainedEditor = next
                        editor = next
                    }
                    else->action(id,text,value)
                }
            }
            val inset=if(maxWidth<374.dp)18.dp else 22.dp
            // 沉浸式毛玻璃顶栏（TopGlassBar）：背屏控制分组全幅滚动进入固定返回栏玻璃后方。
            val colors=page.surfaceColors()
            val topPad = if (splitPane) (page.safeTop + if (LocalPadWindow.current.shortWindow) 14 else 20).dp else (page.safeTop + 24).dp
            val bottomPad = if (splitPane) maxOf(hostBottom, (page.safeBottom + if (LocalPadWindow.current.expanded) 96 else 36).dp) else (24 + page.safeBottom).dp
            val glass = rememberTyTopGlassState(estimateHeaderBottomDp = topPad.value + 60f)
            Box(Modifier.fillMaxSize()){
                TyTopGlassContentLayer(glass,colors,ambientImage=null,ambientViewportHeight=null,modifier=Modifier.fillMaxSize(),lightweight=true){
                val list = rememberLazyListState()
                val maxDetailWidth = if (splitPane) LocalPadWindow.current.settingsDetailMaxWidth.dp else androidx.compose.ui.unit.Dp.Unspecified
                LazyColumn(Modifier.fillMaxSize(),state=list,contentPadding=PaddingValues(start=inset,end=inset,top=glass.contentTop,bottom=bottomPad),verticalArrangement=Arrangement.spacedBy(16.dp)){
                    page.sections.forEach{section->item(key=section.id){
                        Column(if (maxDetailWidth != androidx.compose.ui.unit.Dp.Unspecified) Modifier.fillMaxWidth().widthIn(max = maxDetailWidth) else Modifier.fillMaxWidth()){
                            if(section.title.isNotBlank())Text(section.title,color=PageMuted,fontSize=13.sp,lineHeight=20.sp,modifier=Modifier.padding(start=2.dp,bottom=8.dp))
                            when(section.layout){
                                "message"->Text(section.text,color=PageMuted,fontSize=12.sp,lineHeight=19.sp,modifier=Modifier.padding(horizontal=2.dp))
                                "chips"->RearChoices(section,rowAction)
                                else->Column(Modifier.fillMaxWidth().rearCard().then(if(section.id=="theme-aod-display")Modifier.selectableGroup()else Modifier)){
                                    section.items.forEachIndexed{index,item->
                                        if(index>0)Box(Modifier.fillMaxWidth().padding(horizontal=14.dp).height(1.dp).background(LocalInterfacePalette.current.rearDivider))
                                        val summary = confirmed?.let { saved ->
                                            when (item.action) {
                                                "rear:brightness" -> if (saved.brightness() < 0) "跟随系统" else "自定义亮度 · " + saved.brightness() + "%"
                                                "rear:idle" -> if (!saved.idleEnabled()) "关闭" else
                                                    saved.idleDelaySeconds().toString() + " 秒后降至 " + saved.dimBrightness() + "%"
                                                else -> null
                                            }
                                        }
                                        if(item.action=="rear:standby") RearStandbyRow() else RearControlRow(if (summary != null) item.copy(subtitle = summary) else item,rowAction,singleChoice=section.id=="theme-aod-display")
                                    }
                                }
                            }
                            if(section.layout!="message"&&section.text.isNotBlank())Text(section.text,color=PageMuted,fontSize=12.sp,lineHeight=19.sp,modifier=Modifier.padding(start=2.dp,end=2.dp,top=8.dp))
                        }
                    }}
                }
                }
                TyTopGlassSurface(glass,colors,lightweight=true)
                // 顶栏内容（清晰层）：返回按钮 + 标题，绘制在玻璃之上。
                TyTopGlassForeground {
                    Row(Modifier.fillMaxWidth().padding(start=inset,end=inset,top=topPad,bottom=20.dp)
                        .onGloballyPositioned { coords ->
                            glass.reportHeader(coords.positionInWindow().y, coords.size.height)
                        },verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                        if(showBack)Box(Modifier.size(40.dp).clip(RoundedCornerShape(999.dp)).semantics{contentDescription=page.trailingLabel}.chromeClickable(corner=999.dp){action(page.leading,"",0.0)},contentAlignment=Alignment.Center){PageIcon("chevron-left",PageInk,Modifier.size(24.dp))}
                        Text(page.title,color=PageInk,fontSize=22.sp,lineHeight=28.sp,fontWeight=FontWeight.Bold,modifier=Modifier.weight(1f))
                    }
                }
                val panel = editor ?: retainedEditor
                val close = { if (editor?.saving != true) editor = null }
                TyPanelOverlay(editor != null, LocalInterfacePalette.current.light, onClose = close) {
                    if (panel != null) key(panel) {
                        RearBrightnessSheet(panel, interactive = editor === panel, onClose = close) {
                            confirmed = ShizukuRearDisplaySettings.read(context)
                            editor = null
                            action("rear:refresh", "", 0.0)
                        }
                    }
                }
            }
        }
    }
}
@Composable private fun Modifier.rearCard()=clip(RoundedCornerShape(14.dp)).background(LocalInterfacePalette.current.card)
    .border(1.dp,LocalInterfacePalette.current.border,RoundedCornerShape(14.dp))
@Composable private fun RearChoices(section:NativePageSection,action:PageAction){
    RearSegments(section.items, action)
}
@Composable internal fun RearSegments(items:List<NativePageItem>, action:PageAction){
    if (!LocalPadWindow.current.tablet) {
        val theme = settingsFlowTheme()
        PreferenceChoiceGrid(items.size, Modifier.fillMaxWidth()) {
            items.forEach { item ->
                PreferenceChoiceCard(theme, item.selected, !item.disabled, onClick = { action(item.action, "", 0.0) }) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        if (item.locked) RearQualityLock()
                        Text(item.title, fontSize = 13.sp, lineHeight = 19.sp)
                    }
                }
            }
        }
        return
    }
    Row(Modifier.fillMaxWidth().rearCard().padding(4.dp),horizontalArrangement=Arrangement.spacedBy(4.dp)){
        items.forEach{item->
            Box(Modifier.weight(1f).heightIn(min=42.dp).clip(RoundedCornerShape(10.dp))
                .background(if(item.selected)LocalInterfacePalette.current.rearSelected else Color.Transparent)
                .border(1.dp,if(item.selected)LocalInterfacePalette.current.rearSelectedBorder else Color.Transparent,RoundedCornerShape(10.dp))
                .semantics{selected=item.selected;role=Role.RadioButton;if(item.disabled)disabled()}
                .chromeClickable(enabled=!item.disabled,corner=12.dp){action(item.action,"",0.0)}.padding(horizontal=6.dp,vertical=9.dp),contentAlignment=Alignment.Center){
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    if (item.locked) RearQualityLock()
                    Text(item.title,color=if(item.selected)LocalInterfacePalette.current.settingsAccent else PageInk,fontSize=13.sp,lineHeight=19.sp,fontWeight=if(item.selected)FontWeight.SemiBold else FontWeight.Normal,textAlign=androidx.compose.ui.text.style.TextAlign.Center)
                }
            }
        }
    }
}
@Composable private fun RearQualityLock() {
    val ink = PageMuted
    androidx.compose.foundation.Canvas(Modifier.size(13.dp).semantics { contentDescription = "会员档位" }) {
        val stroke = androidx.compose.ui.graphics.drawscope.Stroke(width = 1.2.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round)
        drawArc(ink, 180f, 180f, false, androidx.compose.ui.geometry.Offset(size.width * .28f, size.height * .09f),
            androidx.compose.ui.geometry.Size(size.width * .44f, size.height * .53f), style = stroke)
        drawRoundRect(ink, androidx.compose.ui.geometry.Offset(size.width * .15f, size.height * .37f),
            androidx.compose.ui.geometry.Size(size.width * .70f, size.height * .52f),
            androidx.compose.ui.geometry.CornerRadius(1.5.dp.toPx()), style = stroke)
    }
}

@Composable private fun RearControlRow(item:NativePageItem,action:PageAction,singleChoice:Boolean=false){
    val toggle=item.id in setOf("toggle","cover-sleep","aod","keep-awake","tap-controls","theme-diagnostics")
    Row(Modifier.fillMaxWidth().heightIn(min=52.dp).then(if(singleChoice)Modifier.semantics(mergeDescendants=true){selected=item.selected;role=Role.RadioButton;if(item.disabled)disabled()}else Modifier).then(if(!toggle&&item.action.isNotBlank())Modifier.chromeClickable(enabled=!item.disabled,corner=12.dp){action(item.action,"",0.0)}else Modifier)
        .padding(horizontal=14.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
        Column(Modifier.weight(1f)){
            Text(item.title,color=PageInk,fontSize=14.sp,lineHeight=21.sp,fontWeight=FontWeight.Medium)
            if((toggle||item.action.isNotBlank())&&item.subtitle.isNotBlank())Text(item.subtitle,color=PageMuted,fontSize=12.sp,lineHeight=18.sp,modifier=Modifier.padding(top=2.dp))
        }
        when{
            singleChoice->if(item.selected)PageIcon("check",LocalInterfacePalette.current.accent,Modifier.size(20.dp).testTag("rear-aod-selected-${item.id}"))else Spacer(Modifier.size(20.dp))
            toggle->RearSwitch(item.title, item.selected, !item.disabled) { action(item.action,"",0.0) }
            item.action.isNotBlank()->PageIcon("chevron-right",PageMuted,Modifier.size(18.dp))
            else->Text(item.subtitle,color=PageMuted,fontSize=13.sp,lineHeight=19.sp,textAlign=androidx.compose.ui.text.style.TextAlign.End,modifier=Modifier.weight(1f))
        }
    }
}

@Composable internal fun RearSwitch(title: String, checked: Boolean, enabled: Boolean, onChange: (Boolean) -> Unit) {
    val palette = LocalInterfacePalette.current
    Switch(checked = checked, onCheckedChange = onChange, enabled = enabled,
        modifier = Modifier.semantics { contentDescription = title },
        colors = SwitchDefaults.colors(checkedTrackColor = palette.settingsAccentSurface,
            checkedThumbColor = palette.switchThumb, uncheckedTrackColor = palette.switchTrack,
            uncheckedThumbColor = PageMuted, uncheckedBorderColor = PageMuted))
}
