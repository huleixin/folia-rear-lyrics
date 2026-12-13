package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex

// The benchmark still measures the actual reference renderer. Its UI never participates
// in the renderer's frame loop. Phase changes are the only updates while measuring.
@Composable internal fun StageBenchmarkStatus(panel:TyPanel,modifier:Modifier,close:()->Unit){
    CommittedBackHandler(enabled=true,onBack=close)
    val amount=(panel.blocks.firstOrNull() as? TyPanelBlock.Note)?.text?.toFloatOrNull()?.coerceIn(0f,1f) ?: 0f
    val progress=animateFloatAsState(amount,tween(if(LocalLiquidReduced.current)0 else 500),label="benchmark")
    Box(modifier.zIndex(10f).windowInsetsPadding(WindowInsets.safeDrawing).padding(horizontal=16.dp,vertical=8.dp)){
        Row(Modifier.widthIn(max=352.dp).fillMaxWidth().background(Color(0xff101010),RoundedCornerShape(16.dp))
            .padding(start=16.dp,top=12.dp,end=8.dp,bottom=12.dp),horizontalArrangement=Arrangement.spacedBy(10.dp)){
            PageIcon("gauge",Color.White,Modifier.size(18.dp))
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(6.dp)){
                Text(panel.title,color=Color.White,fontSize=15.sp,fontWeight=FontWeight.Medium)
                Text(panel.subtitle,color=Color.White.copy(alpha=.8f),fontSize=13.sp)
                if(panel.error.isEmpty())LinearProgressIndicator(progress={progress.value},modifier=Modifier.fillMaxWidth(),
                    color=Color.White,trackColor=Color.White.copy(alpha=.1f))
                else Text(panel.error,color=Color(0xffffbe99),fontSize=14.sp)
            }
            ChromeButton(panel.headerAction?.label?:"取消检测",size=40.dp,onClick=close){
                PageIcon("x",Color.White,Modifier.size(20.dp))
            }
        }
    }
}

@Composable internal fun StageBenchmarkReport(panel:TyPanel,action:PageAction,close:()->Unit){
    CommittedBackHandler(enabled=true,onBack=close)
    val theme=TyPanelTheme.from(LocalInterfacePalette.current)
    Column(Modifier.fillMaxSize().background(theme.surface).windowInsetsPadding(WindowInsets.safeDrawing)){
        Row(Modifier.fillMaxWidth().padding(horizontal=14.dp),verticalAlignment=Alignment.CenterVertically) {
            PageIcon("gauge",theme.accent,Modifier.size(24.dp))
            Text(panel.title,Modifier.weight(1f).padding(12.dp),color=theme.text,fontSize=19.sp,fontWeight=FontWeight.Bold)
            ChromeButton("关闭",onClick=close){PageIcon("x",theme.text,Modifier.size(22.dp))}
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
            Text(panel.subtitle,color=theme.muted,fontSize=14.sp)
            panel.blocks.forEach { block->
                if(block is TyPanelBlock.Actions && block.id=="steps"){
                    block.items.forEach { item->
                        Column(Modifier.fillMaxWidth().background(theme.card,RoundedCornerShape(16.dp))
                            .border(1.dp,if(item.selected)theme.accent else theme.line,RoundedCornerShape(16.dp))
                            .chromeClickable(corner=16.dp){action(TyPanelEvent.action(item.id),"",0.0)}.padding(16.dp),
                            verticalArrangement=Arrangement.spacedBy(6.dp)){
                            Text(item.label,color=theme.text,fontSize=15.sp,fontWeight=FontWeight.Medium)
                            Text(item.hint,color=theme.muted,fontSize=13.sp)
                            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                                Text(item.badge,Modifier.weight(1f),color=theme.accent,fontSize=13.sp)
                                item.secondary?.let { button->
                                    Text(button.label,Modifier.background(theme.accent.copy(alpha=.14f),RoundedCornerShape(16.dp))
                                        .chromeClickable(corner=16.dp){action(TyPanelEvent.action(button.id),"",0.0)}
                                        .padding(horizontal=14.dp,vertical=10.dp),color=theme.accent,fontSize=14.sp)
                                }
                            }
                        }
                    }
                }else TyPanelBlocks(theme,panel.copy(blocks=listOf(block)),action)
            }
        }
    }
}
