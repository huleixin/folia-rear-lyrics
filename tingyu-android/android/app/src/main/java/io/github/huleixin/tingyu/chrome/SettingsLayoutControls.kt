package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.*
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.font.FontWeight
import coil.compose.AsyncImage

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutControls.kt
// Inline controls occupy their declared position; they never add a second title or row.
@Composable
internal fun SettingsLayoutControl(node:TySettingNode,layout:SettingsLayoutNode,controls:Map<String,TySettingNode>,theme:TyPanelTheme,
    action:PageAction,modifier:Modifier,compact:Boolean,segmentOption:Boolean=false){
    val s=layout.style
    val enabled=!node.disabled
    val palette = LocalInterfacePalette.current
    val outer=modifier.alpha(if(enabled)1f else .78f)
    when(node.kind){
        "switch","checkbox"->if(node.inputType == "standard") {
            Box(outer.fillMaxWidth()) { SettingsSwitch(theme, node.title, node.hint, node.value == "1", enabled) {
                action(TySettingEvent.set(node.action), if(it)"1"else"0", 0.0)
            } }
        } else InlineSettingToggle(node,theme,outer,action)
        "action" -> if (node.inputType.startsWith("stage-row")) {
            Row(outer.fillMaxWidth().heightIn(min=54.dp)
                .semantics(mergeDescendants=true) {
                    contentDescription=node.title
                    if (node.inputType != "stage-row") stateDescription =
                        if (node.inputType == "stage-row-expanded") "已展开" else "已收起"
                }
                .chromeClickable(enabled=enabled){action(TySettingEvent.action(node.action),"",0.0)}
                .layoutEdges(s.padding),
                horizontalArrangement=Arrangement.spacedBy(8.dp),
                verticalAlignment=Alignment.CenterVertically) {
                    val content=layout.children.singleOrNull()?.children.orEmpty()
                    content.forEach { child ->
                        SettingsLayoutView(child,controls,theme,action,
                            if(child.style.grow) Modifier.weight(1f) else Modifier,compact=true)
                    }
                }
        } else SettingsLayoutAction(node,layout,controls,theme,action,outer,compact,segmentOption)
        "input"->SettingsLayoutInput(node,theme,outer,s,action)
        "select"->{
            if (node.inputType == "standard") {
                Box(outer.fillMaxWidth().padding(horizontal=14.dp,vertical=4.dp)) { SettingsSelect(theme,node.title,node.hint,node.value,node.options,enabled,sheet=true,
                    onOpen={action("open:${node.action}","",0.0)}) { value -> action(TySettingEvent.set(node.action),value,0.0) } }
                return
            }
            var expanded by remember(node.id){mutableStateOf(false)}
            Box(outer){
                Row(Modifier.then(if(!compact&&s.width<=0)Modifier.fillMaxWidth() else Modifier)
                    .heightIn(min=44.dp).clip(RoundedCornerShape(if(s.radius>0)s.radius.dp else 12.dp))
                    .background(palette.subtle)
                    .chromeClickable(enabled=enabled){action("open:${node.action}","",0.0);expanded=true}
                    .padding(horizontal=12.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically){
                    Text(node.options.firstOrNull{it.value==node.value}?.label?:node.placeholder.ifBlank{node.value},modifier=if(compact&&s.width<=0)Modifier.widthIn(max=160.dp)else Modifier.weight(1f))
                    PageIcon("chevron-down",theme.muted,Modifier.padding(start=8.dp).size(16.dp))
                }
                SettingsOptionPopup(theme,node.title,node.options,node.value,visible=expanded,onClose={expanded=false}){value->expanded=false;action(TySettingEvent.set(node.action),value,0.0)}
            }
        }
        "slider"->Box(outer){SettingsSlider(theme,node.title,value=node.value.toFloatOrNull()?:node.min,min=node.min,max=node.max,step=node.step,unit=node.unit,enabled=enabled,showLabel=false){value->action(TySettingEvent.slide(node.action),"",value.toDouble())}}
        "color"->SettingsColorPad(node,outer,action)
        "preview"->SettingsLayoutPreview(node,layout,controls,theme,outer,action)
        "image"->AsyncImage(model=pageImage(node.value),contentDescription=node.title.ifBlank{null},
            modifier=outer.then(if(s.width<=0)Modifier.fillMaxWidth()else Modifier).then(if(s.height<=0)Modifier.heightIn(min=24.dp,max=240.dp)else Modifier).clip(RoundedCornerShape(s.radius.dp)))
        "multiSelect"->Box(if(s.padding.isEmpty())outer.padding(horizontal=14.dp,vertical=4.dp)else outer.layoutEdges(s.padding)){SettingsMultiSelect(theme,node,action)}
        "reorder"->Box(if(node.inputType=="inline-order")outer else if(s.padding.isEmpty())outer.padding(horizontal=14.dp,vertical=4.dp)else outer.layoutEdges(s.padding)){SettingsOrder(theme,node,action,showTitle=false)}
        else->SettingsLayoutAction(node,layout,controls,theme,action,outer,compact,segmentOption)
    }
}

@Composable
private fun SettingsLayoutAction(node:TySettingNode,layout:SettingsLayoutNode,controls:Map<String,TySettingNode>,
    theme:TyPanelTheme,action:PageAction,outer:Modifier,compact:Boolean,segmentOption:Boolean) {
            val s=layout.style
            val enabled=!node.disabled
            val palette=LocalInterfacePalette.current
            val selected = node.detail == "✓"
            val choice = s.tone == "choice" || node.inputType == "choice"
            val primaryTone=s.tone=="primary"
            val stageGridChoice=s.tone=="stage-grid-choice"
            val shape=RoundedCornerShape(if(s.radius>0)s.radius.dp else 10.dp)
            var button=outer.then(if(!compact&&s.width<=0)Modifier.fillMaxWidth()else Modifier)
                .heightIn(min=if(s.height>0)s.height.dp else if(s.minHeight>0)s.minHeight.dp else if(compact&&s.padding.isEmpty()&&!s.fill&&!s.border)0.dp else 36.dp).clip(shape)
            val fill = when {
                primaryTone && enabled -> palette.button
                primaryTone -> palette.subtle
                selected -> palette.choiceSurface
                stageGridChoice -> theme.surface
                s.fill && !choice -> theme.card
                else -> Color.Transparent
            }
            button = button.background(fill)
            if(stageGridChoice) button=button.border(1.dp, if(selected) palette.choiceInk else palette.controlDivider,shape)
            button=button.settingsSwatch(layout.text,s.radius)
            button=button.semantics(mergeDescendants=true){contentDescription=node.title;this.selected=selected}
                .chromeClickable(enabled=enabled){action(TySettingEvent.action(node.action),"",0.0)}.layoutEdges(s.padding)
            Box(button,contentAlignment=if(s.center)Alignment.Center else Alignment.CenterStart){
                val labelColor = when {
                    !enabled -> theme.muted
                    primaryTone -> palette.onAccent
                    selected -> palette.choiceInk
                    else -> LocalTextStyle.current.color
                }
                val labelWeight = if (selected || primaryTone) FontWeight.SemiBold else LocalTextStyle.current.fontWeight
                CompositionLocalProvider(LocalTextStyle provides LocalTextStyle.current.copy(color=labelColor, fontWeight=labelWeight)){
                    Row(horizontalArrangement=Arrangement.spacedBy(6.dp),verticalAlignment=Alignment.CenterVertically){
                        if (selected && !segmentOption && !stageGridChoice) {
                            PageIcon("check", labelColor, Modifier.size(16.dp).clearAndSetSemantics {})
                        } else if (choice && !segmentOption && !stageGridChoice) {
                            Spacer(Modifier.size(16.dp))
                        }
                        Column(Modifier.weight(1f,fill=false),horizontalAlignment=if(stageGridChoice) Alignment.CenterHorizontally else Alignment.Start){
                            if(layout.children.isNotEmpty()){
                                layout.children.forEach { child->SettingsLayoutView(child,controls,theme,action,compact=true,segmentOption=segmentOption) }
                            }else if(layout.text.isBlank())Text(node.title)
                        }
                    }
                }
            }
}

@Composable
private fun InlineSettingToggle(node:TySettingNode,theme:TyPanelTheme,modifier:Modifier,action:PageAction){
    val checked=node.value=="1";val mixed=node.value=="mixed";val checkbox=node.kind=="checkbox"
    val interactive = modifier
        .semantics{contentDescription=node.title;role=if(checkbox)Role.Checkbox else Role.Switch;toggleableState=if(mixed)ToggleableState.Indeterminate else if(checked)ToggleableState.On else ToggleableState.Off}
        .chromeClickable(enabled=!node.disabled,role=if(checkbox)Role.Checkbox else Role.Switch){action(TySettingEvent.set(node.action),if(checked)"0"else"1",0.0)}
    if (!checkbox) {
        SettingsSwitchGlyph(theme, checked, !node.disabled, pressed = false, modifier = interactive)
        return
    }
    Canvas(interactive.size(20.dp)){
        val track = if (node.disabled) theme.muted.copy(alpha = .20f)
            else if (checked || mixed) theme.accent else theme.muted.copy(alpha = .55f)
        drawRoundRect(track,cornerRadius=CornerRadius(4.dp.toPx()),style=if(checked||mixed)androidx.compose.ui.graphics.drawscope.Fill else Stroke(1.5.dp.toPx()))
        if(mixed)drawLine(theme.surface,androidx.compose.ui.geometry.Offset(size.width*.25f,size.height*.5f),androidx.compose.ui.geometry.Offset(size.width*.75f,size.height*.5f),2.dp.toPx())
        if(checked){val path=androidx.compose.ui.graphics.Path().apply{moveTo(size.width*.23f,size.height*.5f);lineTo(size.width*.43f,size.height*.7f);lineTo(size.width*.78f,size.height*.3f)};drawPath(path,theme.surface,style=Stroke(2.dp.toPx()))}
    }
}
