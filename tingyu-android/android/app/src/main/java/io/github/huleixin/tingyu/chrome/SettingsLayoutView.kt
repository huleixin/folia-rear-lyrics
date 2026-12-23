package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.TingYuMotion

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.Color
import kotlinx.coroutines.delay

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutView.kt
// Page-declared hierarchy replaces the flattened list. There are no inferred groups,
// automatic dividers or duplicated control labels: every row/card/grid belongs to its page.
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun SettingsLayoutView(node: SettingsLayoutNode, controls: Map<String,TySettingNode>, theme: TyPanelTheme,
    action: PageAction, modifier: Modifier = Modifier, compact: Boolean = false, insideSurface: Boolean = false,
    segmentOption: Boolean = false, cardOption: Boolean = false) {
    val s=node.style
    val palette = LocalInterfacePalette.current
    val density=LocalDensity.current
    val viewport=with(density){LocalSettingsPreviewViewport.current.width.toDp().value}
    val containerKind=if(s.stackBelow>0&&viewport<s.stackBelow)"column"else node.kind
    val isFocusedTarget=node.id.startsWith("focus:")
    val scrollState=LocalSettingsScrollState.current
    var outer=modifier.testTag("settings-layout:${node.id}").layoutEdges(s.margin)
    if (isFocusedTarget) {
        var focusPulse by remember(node.id) { mutableStateOf(true) }
        var scrolledToFocus by remember(node.id) { mutableStateOf(false) }
        var targetTopInRoot by remember(node.id) { mutableFloatStateOf(-1f) }
        LaunchedEffect(node.id, targetTopInRoot) {
            if (!scrolledToFocus && scrollState != null && targetTopInRoot >= 0f) {
                scrolledToFocus = true
                val headerAllowancePx = with(density) { 108.dp.toPx() }
                val desiredScroll = (scrollState.value + targetTopInRoot - headerAllowancePx).toInt().coerceAtLeast(0)
                scrollState.animateScrollTo(desiredScroll)
            }
            delay(1800)
            focusPulse = false
        }
        val highlightColor by animateColorAsState(
            targetValue = if (focusPulse) theme.accent.copy(alpha = 0.14f) else Color.Transparent,
            animationSpec = tween(durationMillis = TingYuMotion.FocusPulseMs),
            label = "settings-focus-bg",
        )
        val highlightBorder by animateColorAsState(
            targetValue = if (focusPulse) theme.accent.copy(alpha = 0.55f) else Color.Transparent,
            animationSpec = tween(durationMillis = TingYuMotion.FocusPulseMs),
            label = "settings-focus-border",
        )
        outer = outer
            .onGloballyPositioned { coords ->
                if (!scrolledToFocus) {
                    targetTopInRoot = coords.positionInRoot().y
                }
            }
            .clip(RoundedCornerShape(14.dp))
            .background(highlightColor, RoundedCornerShape(14.dp))
            .border(1.dp, highlightBorder, RoundedCornerShape(14.dp))
    }
    if(s.width>0)outer=outer.width(s.width.dp)
    if(s.height>0)outer=outer.height(s.height.dp)
    if(s.minHeight>0)outer=outer.heightIn(min=s.minHeight.dp)
    if(s.maxHeight>0)outer=outer.heightIn(max=s.maxHeight.dp)
    if(s.aspect>0)outer=outer.aspectRatio(s.aspect)
    val textStyle=LocalTextStyle.current.merge(TextStyle(
        color=when(s.tone){"text"->theme.text;"muted"->theme.muted;"accent"->theme.accent;"warning"->palette.warningInk;"primary"->palette.onAccent;"danger"->theme.danger;else->Color.Unspecified},
        fontSize=if(s.font>0)s.font.sp else androidx.compose.ui.unit.TextUnit.Unspecified,
        lineHeight=if(s.font>0)(s.font*1.45f).sp else androidx.compose.ui.unit.TextUnit.Unspecified,
        fontWeight=if(s.weight>0)FontWeight(s.weight) else null,textAlign=if(s.center)TextAlign.Center else TextAlign.Unspecified))
    CompositionLocalProvider(LocalTextStyle provides textStyle) {
        when(node.kind){
            "vector"->SettingsLayoutArt(node,theme,outer.fillMaxWidth())
            "break"->Spacer(outer.fillMaxWidth().height(0.dp))
            "text"->Text(node.text,modifier=outer.then(if(!compact&&s.width<=0&&(s.center||LocalTextStyle.current.textAlign==TextAlign.Center))Modifier.fillMaxWidth()else Modifier).layoutEdges(s.padding),
                maxLines=if(segmentOption)1 else Int.MAX_VALUE,overflow=if(segmentOption)TextOverflow.Ellipsis else TextOverflow.Clip)
            "icon"->PageIcon(node.icon,when(s.tone){"accent"->theme.accent;"warning"->palette.warningInk;"muted"->theme.muted;"text"->theme.text;else->LocalTextStyle.current.color.takeIf{it!=Color.Unspecified}?:theme.text},
                outer.size(if(s.width>0)s.width.dp else 16.dp,if(s.height>0)s.height.dp else 16.dp))
            "control"->controls[node.ref]?.let {
                if (cardOption) SettingsChoiceOption(node, it, controls, theme, action, outer)
                else SettingsLayoutControl(it,node,controls,theme,action,outer,compact,segmentOption)
            }
            "spacer"->if(s.progress>=0f)Canvas(outer.fillMaxWidth().clip(RoundedCornerShape(s.radius.dp))){
                drawRect(theme.line);drawRect(theme.accent,size=androidx.compose.ui.geometry.Size(size.width*s.progress,size.height))
            }else Spacer(outer.settingsSwatch(node.text,s.radius))
            else->{
                // Only explicitly declared single-value groups. Other pressed buttons
                // include tabs, swatches and multi-select controls.
                if (((s.tone == "choice" && !LocalPadWindow.current.tablet) || s.tone == "stage-grid") && node.children.isNotEmpty() &&
                    node.children.all { it.kind == "control" && controls[it.ref]?.kind == "action" }) {
                    val columns = when (node.kind) {
                        "grid" -> s.columns
                        "wrap" -> minOf(3, node.children.size)
                        else -> node.children.size
                    }
                    val group = if (compact && !s.grow) outer.widthIn(max = (if (viewport > 0) viewport * .58f else 216f).dp) else outer
                    PreferenceChoiceGrid(columns, group, fixedColumns = s.tone == "stage-grid", minimumHeightDp = if(s.tone == "stage-grid") 48 else 44) {
                        node.children.forEach { child ->
                            key(child.id) {
                                SettingsLayoutView(child, controls, theme, action, compact = true, cardOption = true)
                            }
                        }
                    }
                    return@CompositionLocalProvider
                }
                if(!compact&&s.width<=0)outer=outer.fillMaxWidth()
                val shape=RoundedCornerShape(if(s.radius>0)s.radius.dp else if(node.kind=="card")16.dp else if(node.kind=="segment")14.dp else 0.dp)
                val fill = when {
                    s.tone == "warning" && s.fill -> palette.warningSurface
                    node.kind == "segment" -> palette.subtle
                    !insideSurface && (node.kind == "card" || s.fill) -> theme.card
                    else -> null
                }
                if (fill != null) outer = outer.clip(shape).background(fill)
                val grouped = insideSurface || fill != null
                if(s.divider)outer=outer.drawBehind { drawLine(palette.controlDivider, androidx.compose.ui.geometry.Offset(0f,size.height), androidx.compose.ui.geometry.Offset(size.width,size.height), 0.75.dp.toPx()) }
                outer=outer.settingsSwatch(node.text,s.radius).layoutEdges(s.padding)
                when(containerKind){
                    "row","segment"->Row(outer,horizontalArrangement=if(s.align=="between"&&!node.children.any{it.style.grow})Arrangement.SpaceBetween else Arrangement.spacedBy(s.gap.dp,
                        if(s.center)Alignment.CenterHorizontally else if(s.align=="end")Alignment.End else Alignment.Start),
                        verticalAlignment=if(s.align=="start")Alignment.Top else Alignment.CenterVertically){
                        node.children.forEach { child->key(child.id){SettingsLayoutView(child,controls,theme,action,
                            if(child.style.grow||node.kind=="segment")Modifier.weight(1f) else Modifier,true,grouped,segmentOption=segmentOption||node.kind=="segment")} }
                    }
                    "wrap"->FlowRow(outer,horizontalArrangement=Arrangement.spacedBy(s.gap.dp,if(s.center)Alignment.CenterHorizontally else Alignment.Start),verticalArrangement=Arrangement.spacedBy(s.gap.dp)){
                        node.children.forEach { child->key(child.id){SettingsLayoutView(child,controls,theme,action,compact=true,insideSurface=grouped)} }
                    }
                    "grid"->BoxWithConstraints(outer){
                        val columns=if(s.wideColumns>0&&maxWidth>=s.breakpoint.dp)s.wideColumns else s.columns
                        Column(verticalArrangement=Arrangement.spacedBy(s.gap.dp)){
                            node.children.chunked(columns).forEach { row->Row(horizontalArrangement=Arrangement.spacedBy(s.gap.dp)){
                                row.forEach { child->key(child.id){SettingsLayoutView(child,controls,theme,action,Modifier.weight(1f),insideSurface=grouped)} }
                                if(row.size != 1 || !row.single().style.grow) repeat(columns-row.size){Spacer(Modifier.weight(1f))}
                            } }
                        }
                    }
                    else->Column(outer.then(if(s.scroll)Modifier.verticalScroll(rememberScrollState(),reverseScrolling=s.reverse)else Modifier),verticalArrangement=Arrangement.spacedBy(s.gap.dp),horizontalAlignment=if(s.center)Alignment.CenterHorizontally else Alignment.Start){
                        (if(s.reverse)node.children.reversed()else node.children).forEach { child->key(child.id){SettingsLayoutView(child,controls,theme,action,insideSurface=grouped)} }
                    }
                }
            }
        }
    }
}

internal fun Modifier.layoutEdges(edges:List<Float>):Modifier = if(edges.size==4)padding(start=edges[0].dp,top=edges[1].dp,end=edges[2].dp,bottom=edges[3].dp) else this
