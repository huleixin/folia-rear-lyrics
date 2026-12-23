package io.github.huleixin.tingyu.chrome

import android.graphics.Bitmap
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.*
import androidx.compose.ui.layout.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import io.github.huleixin.tingyu.minimal.MinimalArtwork

// A window-local anchor, separate from the mini-player expansion anchor. The same
// bitmap paints at both endpoints. Off-screen pager neighbours are never sources.
internal class StageCoverAnchor(val progress:State<Float>) {
    private var source:LayoutCoordinates?=null
    private var image:Bitmap?=null
    private var radius=0f
    var paired by mutableStateOf(false)
    fun source(node:LayoutCoordinates, bitmap:Bitmap?, corners:Float){
        source=node
        image=bitmap
        radius=corners
    }
    fun freeze(bitmap:Bitmap?, density:Float):Pair<Rect,Float>?{
        val node=source?.takeIf { it.isAttached } ?: return null
        if(bitmap==null || image!==bitmap || bitmap.isRecycled)return null
        val r=node.boundsInRoot()
        if(!canPairStageCover(r,node.size.width,density))return null
        return r to radius
    }
}

internal fun canPairStageCover(r:Rect, width:Int, density:Float)=
    r.width in 32f*density..96f*density && kotlin.math.abs(r.width-r.height)<2f &&
        kotlin.math.abs(r.width-width)<2f && r.left>=0f && r.top>=0f

internal val LocalStageCover=staticCompositionLocalOf<StageCoverAnchor?> { null }

internal fun Modifier.visitCover(anchor:StageCoverAnchor?,bitmap:Bitmap?,radius:Float):Modifier =
    if(anchor==null)this else onGloballyPositioned { anchor.source(it,bitmap,radius) }
        .graphicsLayer { alpha=if(anchor.paired && anchor.progress.value>0f)0f else 1f }

@Composable
internal fun StageHeader(
    s:ChromeSurface, art:MinimalArtwork, inset:Float, barWidth:Float, progress:State<Float>?, presence:State<Float>,
    fromLyrics:Boolean, action:(String,Double)->Unit
){
    val anchor=LocalStageCover.current
    val density=androidx.compose.ui.platform.LocalDensity.current.density
    val bitmap=art.bitmap?.takeIf { !it.isRecycled && s.trackKey.isNotBlank() && s.trackKey==art.songKey }
    val pair=remember(s.session,s.trackKey,anchor,bitmap,fromLyrics){
        if(anchor!=null && fromLyrics && anchor.progress.value<=.01f)anchor.freeze(bitmap,density) else null
    }
    val target=remember(anchor,s.session){ mutableStateOf<Rect?>(null) }
    DisposableEffect(anchor,pair) {
        if(anchor!=null)anchor.paired=pair!=null
        onDispose { if(anchor!=null)anchor.paired=false }
    }
    val glass = requireNotNull(LocalStageGlass.current)
    val palette = resolveStagePlayerPalette(s, StageRegion.Header)
    val material = rememberStageMaterial(palette, StageRegion.Header)
    val ink=palette.ink
    val controls=Modifier.graphicsLayer {
        alpha=presence.value*(progress?.let { stageControls(it.value) } ?: 1f)
    }
    val enabled=!s.controlsHidden && s.playerTransition=="idle"
    val liked=s.labels["liked"]=="1"
    val top = maxOf(inset, with(androidx.compose.ui.platform.LocalDensity.current) {
        WindowInsets.safeDrawing.getTop(this).toDp().value
    }) + 6f
    // Only the background is clipped. The shared cover must travel outside the pill.
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
        Box(Modifier.fillMaxWidth().height((top + 18f).dp).then(controls).background(
            Brush.verticalGradient(listOf((if (palette.light) Color.White else Color.Black).copy(alpha=.32f), Color.Transparent))))
        BoxWithConstraints(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
            .padding(horizontal=10.dp).padding(top=top.dp).width(barWidth.dp)) {
        val compact = maxWidth < 360.dp
        val side = if (compact) 44.dp else 48.dp
        Box(Modifier.matchParentSize().then(controls).stageGlass(glass.backdrop, palette, 32.dp, material))
        Row(Modifier.fillMaxWidth().heightIn(min= if (compact) 56.dp else 60.dp)
            .onSizeChanged { glass.headerBottom = top + it.height / density; glass.width = it.width / density }
            .onGloballyPositioned { if (s.playerTransition == "idle") glass.right = it.boundsInRoot().right / density }
            .padding(horizontal=if(compact) 2.dp else 5.dp, vertical=5.dp),
            horizontalArrangement=Arrangement.spacedBy(if(compact) 0.dp else 2.dp),verticalAlignment=Alignment.CenterVertically){
            ChromeButton(s.label("collapse","返回"),controls,enabled,44.dp,pressScale=material.press,onClick={action("collapseStage",0.0)}){
                PageIcon("chevron-down",ink,Modifier.size(23.dp))
            }
            Box(Modifier.size(if(compact)38.dp else 46.dp).onGloballyPositioned { target.value=it.boundsInRoot() }
                .graphicsLayer {
                    val p=progress?.value?.coerceIn(0f,1f) ?: 1f
                    val end=target.value
                    val start=pair?.first
                    val moving=start!=null && end!=null && end.width>0f
                    var radius=9f
                    if(moving && start!=null && end!=null){
                        transformOrigin=TransformOrigin(0f,0f)
                        scaleX=1+(start.width/end.width-1)*(1-p)
                        scaleY=scaleX
                        translationX=(start.left-end.left)*(1-p)
                        translationY=(start.top-end.top)*(1-p)
                        radius=(9f*p+pair.second*(1-p))/scaleX
                    }
                    clip=true
                    shape=RoundedCornerShape(radius.dp)
                    alpha=presence.value*if(moving && p>0f)1f else stageControls(p)
                }.background(ink.copy(alpha=.18f)),contentAlignment=Alignment.Center){
                when {
                    bitmap!=null -> Image(bitmap.asImageBitmap(),null,Modifier.fillMaxSize(),contentScale=ContentScale.Crop)
                    s.cover.isNotEmpty() -> AsyncImage(pageImage(s.cover,256),null,Modifier.fillMaxSize(),contentScale=ContentScale.Crop)
                    else -> PageIcon("music",ink,Modifier.size(22.dp))
                }
            }
            Column(controls.weight(1f).padding(horizontal=3.dp)){
                val shadow=Shadow((if(palette.light) Color.White else Color.Black).copy(alpha=.38f),blurRadius=5f)
                Text(s.title,style=androidx.compose.ui.text.TextStyle(shadow=shadow),color=ink,fontSize=15.sp,
                    fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
                Text(s.artist,style=androidx.compose.ui.text.TextStyle(shadow=shadow),color=ink.copy(alpha=.82f),
                    fontSize=12.sp,maxLines=1,overflow=TextOverflow.Ellipsis)
            }
            TvCastHeaderAction(ink, controls, enabled = enabled, size = side,
                activeInk = palette.accent, pressScale = material.press)
            ChromeButton(s.label("rotate","旋转"),controls,enabled && s.labels["pending"]!="1",side,
                onClick={action("stageRotate",0.0)}){
                val portraitTarget=s.labels["landscape"]=="1"
                Canvas(Modifier.size(21.dp)) {
                    val w=size.width * if(portraitTarget) .62f else .90f
                    val h=size.height * if(portraitTarget) .90f else .62f
                    drawRoundRect(ink, androidx.compose.ui.geometry.Offset((size.width-w)/2,(size.height-h)/2),
                        androidx.compose.ui.geometry.Size(w,h), androidx.compose.ui.geometry.CornerRadius(2.5.dp.toPx()),
                        style=androidx.compose.ui.graphics.drawscope.Stroke(1.8.dp.toPx()))
                }
            }
            ChromeButton(s.label("like","喜欢"),controls,enabled && s.labels["likeDisabled"]!="1",side,
                onClick={action("stageLike",0.0)}){
                Box(Modifier.fillMaxSize(),contentAlignment=Alignment.Center){
                    if(liked) Text("♥",color=Color(0xffff7182),fontSize=25.sp,style=androidx.compose.ui.text.TextStyle(shadow=Shadow(Color(0x442b1920),blurRadius=4f)))
                    else PageIcon("heart",ink,Modifier.size(21.dp))
                }
            }
            ChromeButton(s.label("more","更多"),controls,enabled,side,pressScale=material.press,onClick={action("stageMore",0.0)}){
                PageIcon("ellipsis",ink,Modifier.size(22.dp))
            }
        }
    }
    }
}
