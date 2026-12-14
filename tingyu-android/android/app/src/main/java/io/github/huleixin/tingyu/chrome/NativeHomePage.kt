package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.TingYuMotion

import android.view.HapticFeedbackConstants
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.Dp
import kotlinx.coroutines.delay
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import kotlinx.coroutines.launch

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeHomePage.kt
// Mirrors mobileLibrary.css + mobileRecommendations.css: fixed heading, snapping hero,
// horizontal square recent artwork, and compact two-column playlist rows.
@Composable internal fun NativeHomePage(page:NativePage,modifier:Modifier,action:PageAction) {
    if(LocalPadWindow.current.expanded){PadHomePage(page,modifier,action);return}
    val tablet=LocalPadWindow.current.tablet
    val discovery=page.key.startsWith("home:discovery:")
    // Full summaries feed Pad; the phone retains its existing four-card overview.
    val sections=if(tablet||page.key=="home:local")page.sections else page.sections.map{if(it.id=="playlists")it.copy(items=it.items.take(4))else it}
    BoxWithConstraints(modifier){
        val wide=maxWidth>=840.dp;val short=wide&&maxHeight<=600.dp
        val start=if(wide)if(short)108.dp else 116.dp else if(discovery)UnifiedHeaderTokens.HorizontalPadding else 22.dp
        val end=if(wide)32.dp else if(discovery)UnifiedHeaderTokens.HorizontalPadding else 22.dp
        val viewport=if(wide)maxWidth.value-start.value-end.value else maxWidth.value
        val colors=page.surfaceColors()
        val headerTop=if(short)8 else if(discovery)12 else 36
        val list = rememberLazyListState()
        val collapseProgress = rememberPlatformHeaderProgress(list, "discovery-sources")
        val glass=rememberTyTopGlassState(estimateHeaderBottomDp=page.safeTop+(if(discovery)88f else headerTop+(if(short)60 else 72)+6f))
        val platformSection = if (discovery) sections.firstOrNull { it.id == "discovery-sources" } else null
        val contentTopPadding = if (discovery) (page.safeTop + 88f).dp else glass.contentTop
        val padWindow = LocalPadWindow.current
        val hostBottom = with(LocalDensity.current) { LocalNativePageBottomPx.current.toDp() }
        val bottomPadding = maxOf((page.bottomClearance + page.safeBottom + 12f).dp, hostBottom + 12.dp)
        Box(Modifier.fillMaxSize()) {
            TyTopGlassContentLayer(glass,colors,ambientImage=null,ambientViewportHeight=null,modifier=Modifier.fillMaxSize()) {
            HomePullToRefresh(
                enabled=page.refreshAction.isNotBlank(),
                refreshing=page.refreshing,
                indicatorTopPadding=contentTopPadding+4.dp,
                onRefresh={action(page.refreshAction,"",0.0)},
                modifier=Modifier.fillMaxSize().testTag("home-pull-refresh-box"),
            ) { pullOffsetPx ->
            LazyColumn(
                Modifier.fillMaxSize().padding(top = if (discovery) (page.safeTop + 56f).dp else 0.dp)
                    .graphicsLayer { translationY = pullOffsetPx }.testTag("native-home-list"),
                state = list,
                contentPadding = PaddingValues(top = if (discovery) 0.dp else contentTopPadding, bottom = bottomPadding)
            ) {
                if (discovery) {
                    item(key = "discovery-sources") {
                        Column {
                            Spacer(Modifier.height(32.dp))
                            HomeUpdateBanner(Modifier.padding(start=start,end=end))
                            if (platformSection != null && platformSection.items.isNotEmpty()) {
                                UnifiedPlatformFilterBar(platformSection, Modifier.padding(top = 8.dp),
                                    horizontalPadding = start, progress = collapseProgress, action = action)
                            }
                        }
                    }
                } else item(key="optional-update"){ HomeUpdateBanner(Modifier.padding(start=start,end=end)) }
                sections.forEach { section ->
                    when {
                        section.layout=="discoveryHero" && section.items.isNotEmpty() -> item(key=section.id){DiscoveryHero(section,Modifier.padding(start=start,end=end,top=12.dp,bottom=4.dp),action)}
                        section.layout=="radarCards" && section.items.isNotEmpty() -> item(key=section.id){Column(Modifier.padding(start=start,end=end,top=14.dp)){
                            PageSectionHeading(section,Modifier.padding(bottom=8.dp),action)
                            DiscoveryRadars(section,action=action)
                        }}
                        section.layout=="textActions" && section.items.isNotEmpty() -> item(key=section.id){DiscoveryTextActions(section,Modifier.padding(start=start,end=end),action)}
                        section.layout=="hero" && section.items.isNotEmpty() -> item(key=section.id){NativeHeroRail(section,viewport,start,end,wide,short,action)}
                        discovery && section.id=="discovery-sources" -> Unit // part of measured header
                        section.layout=="chips" -> item(key=section.id){
                            NativeSourceTabs(section,Modifier.padding(start=start,end=end,bottom=8.dp),action=action)
                        }
                        // 方形封面横滑 rail：在线首页的「最近播放」与本地首页的「最近播放 / 常听专辑」共用一套。
                        section.layout=="cards" && section.id in setOf("recent","localAlbums") && section.items.isNotEmpty() -> item(key=section.id){
                            Column(Modifier.padding(top=if(discovery)24.dp else 4.dp)) {
                                PageSectionHeading(section,Modifier.padding(start=start,end=end,bottom=if(discovery)12.dp else 4.dp),action)
                                LazyRow(contentPadding=PaddingValues(start=start,end=end),horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                                    items(section.items,key={it.id},contentType={"${section.id}:card"}) { item ->
                                        val cover=NativePageDesign.recentWidth(viewport,wide).dp
                                        val source=rememberCoverSource(item.action,9.dp)
                                        Column(Modifier.width(cover)) {
                                            Box(Modifier.chromeClickable(enabled=!item.disabled,corner=12.dp){source.select();action(item.action,"",0.0)}){PageArtwork(item.image,Modifier.fillMaxWidth().aspectRatio(1f),sharedAction=source.key,resourceKey=item.id,maxSizePx=with(androidx.compose.ui.platform.LocalDensity.current){cover.roundToPx()})}
                                            Row(Modifier.fillMaxWidth().padding(top=4.dp),verticalAlignment=Alignment.CenterVertically) {
                                                Column(Modifier.weight(1f).chromeClickable(enabled=!item.disabled,corner=10.dp){source.select();action(item.action,"",0.0)}){
                                                    Text(item.title,color=PageInk,fontSize=13.sp,lineHeight=18.sp,fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
                                                    Text(item.subtitle,color=PageMuted,fontSize=12.sp,lineHeight=18.sp,maxLines=1,overflow=TextOverflow.Ellipsis,modifier=Modifier.padding(top=2.dp))
                                                }
                                                if(item.secondary.isNotBlank())Box(Modifier.width(24.dp).height(36.dp).chromeClickable(corner=12.dp){action(item.secondary,"",0.0)},contentAlignment=Alignment.Center){PageIcon("ellipsis-vertical",PageMuted,Modifier.size(16.dp))}
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        // Real recommendation collections: square artwork rail, same caption rhythm as recent.
                        section.layout=="cards" && section.id!="playlists" && section.items.isNotEmpty() -> item(key=section.id){
                            Column(Modifier.padding(top=if(discovery)24.dp else 4.dp)) {
                                PageSectionHeading(section,Modifier.padding(start=start,end=end,bottom=if(discovery)12.dp else 4.dp),action)
                                LazyRow(contentPadding=PaddingValues(start=start,end=end),horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                                    items(section.items,key={it.id},contentType={"${section.id}:card"}) { item ->
                                        val cover=NativePageDesign.recentWidth(viewport,wide).dp
                                        val source=rememberCoverSource(item.action,9.dp)
                                        Column(Modifier.width(cover)) {
                                            Box(Modifier.chromeClickable(enabled=!item.disabled,corner=12.dp){source.select();action(item.action,"",0.0)}){PageArtwork(item.image,Modifier.fillMaxWidth().aspectRatio(1f),sharedAction=source.key,resourceKey=item.id,maxSizePx=with(androidx.compose.ui.platform.LocalDensity.current){cover.roundToPx()})}
                                            Text(item.title,color=PageInk,fontSize=13.sp,lineHeight=18.sp,fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis,modifier=Modifier.padding(top=4.dp))
                                            if(item.subtitle.isNotBlank())Text(item.subtitle,color=PageMuted,fontSize=12.sp,lineHeight=18.sp,maxLines=1,overflow=TextOverflow.Ellipsis,modifier=Modifier.padding(top=2.dp))
                                        }
                                    }
                                }
                            }
                        }
                        // 快捷入口使用主题派生的功能色。图标在上 / 名称居中，无竖线分隔；
                        // 按压沿用 ChromeMaterial 的缩放+透明度反馈。导航与计数逻辑不变。
                        section.layout=="quickLinks" && discovery && section.items.isNotEmpty() -> item(key=section.id){
                            Row(Modifier.padding(start=start,end=end,top=12.dp),horizontalArrangement=Arrangement.spacedBy(10.dp)) {
                                section.items.forEachIndexed { idx, item ->
                                    val paint = LocalInterfacePalette.current.ordinary.function(homeFunction(item, idx))
                                    val interaction=remember { MutableInteractionSource() }
                                    val pressed by interaction.collectIsPressedAsState()
                                    val scale by animateFloatAsState(if(pressed)0.97f else 1f,TingYuMotion.FastSpring,label="quick-press")
                                    Column(Modifier.weight(1f).height(76.dp)
                                        .graphicsLayer{scaleX=scale;scaleY=scale;alpha=if(item.disabled)0.48f else if(pressed)0.85f else 1f}
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(if (pressed) paint.selected else paint.surface)
                                        .clickable(interactionSource=interaction,indication=null,enabled=!item.disabled&&item.action.isNotBlank()){action(item.action,"",0.0)},
                                        horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.Center) {
                                        HomeQuickLinkIcon(item, paint)
                                        Spacer(Modifier.height(6.dp))
                                        Text(item.title,color=PageInk,fontSize=12.sp,lineHeight=15.sp,fontWeight=FontWeight.Medium,maxLines=1,overflow=TextOverflow.Ellipsis)
                                    }
                                }
                            }
                        }
                        section.layout=="quickLinks" -> item(key=section.id){
                            HomeQuickLinks(section, availableWidth = viewport.dp, modifier = Modifier.padding(start=start,end=end,top=6.dp), action = action)
                        }
                        // 本地首页的「为你发现」：两张深色柔和渐变卡（左：久未播放·深青蓝；
                        // 右：随机探索·深紫），柔光纹理同语言不同朝向，播放按钮收进右下角
                        // 小圆钮。底色固定深色 + 白字，深浅色模式都可读（与 hero 卡同一策略）。
                        section.layout=="discoverCards" -> item(key=section.id){
                            Column(Modifier.padding(top=4.dp)) {
                                PageSectionHeading(section,Modifier.padding(start=start,end=end,bottom=6.dp),action)
                                section.items.chunked(if(section.items.size==3)3 else 2).forEachIndexed { rowIndex, rowItems ->
                                Row(Modifier.padding(start=start,end=end,top=if(rowIndex==0)0.dp else 8.dp),horizontalArrangement=Arrangement.spacedBy(10.dp)) {
                                    rowItems.forEachIndexed { column, item ->
                                        val index=rowIndex*3+column
                                        val interaction=remember { MutableInteractionSource() }
                                        val pressed by interaction.collectIsPressedAsState()
                                        val scale by animateFloatAsState(if(pressed)0.97f else 1f,label="discover-press")
                                        val deep=if(index==0)Color(0xFF16303C) else Color(0xFF231B33)
                                        val deepEnd=if(index==0)Color(0xFF0F212B) else Color(0xFF15101F)
                                        val sheen=if(index==0)Color(0x2E5FA8C0) else Color(0x2E8F72C9)
                                        val bgBrush = remember(deep, deepEnd) { Brush.linearGradient(0f to deep, 1f to deepEnd) }
                                        Box(Modifier.weight(1f).heightIn(min=86.dp)
                                            .graphicsLayer{scaleX=scale;scaleY=scale;alpha=if(pressed)0.9f else 1f}
                                            .clip(RoundedCornerShape(14.dp))
                                            .background(bgBrush)
                                            .drawWithCache {
                                                // 轻微流光：柔光从左上（左卡）/右上（右卡）淡出；
                                                // 再叠一层对角微光做抽象纹理，统一但不完全相同。
                                                val radial = Brush.radialGradient(colors=listOf(sheen,Color(0x00000000)),
                                                    center=Offset(if(index==0)0f else size.width,0f),radius=size.width*1.15f)
                                                val linear = Brush.linearGradient(colors=listOf(Color(0x0FFFFFFF),Color(0x00000000)),
                                                    start=Offset(0f,size.height),end=Offset(size.width*.6f,0f))
                                                onDrawBehind {
                                                    drawRect(radial)
                                                    drawRect(linear)
                                                }
                                            }
                                            .clickable(interactionSource=interaction,indication=null,enabled=!item.disabled&&item.action.isNotBlank()){action(item.action,"",0.0)}) {
                                            Column(Modifier.fillMaxWidth().padding(start=14.dp,end=50.dp,top=12.dp,bottom=10.dp)) {
                                                Text(item.title,color=Color(0xF2FFFFFF),fontSize=14.sp,lineHeight=19.sp,fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
                                                Text(item.subtitle,color=Color(0xB8FFFFFF),fontSize=11.sp,lineHeight=15.sp,maxLines=1,overflow=TextOverflow.Ellipsis,modifier=Modifier.padding(top=3.dp))
                                            }
                                            Box(Modifier.align(Alignment.BottomEnd).padding(end=12.dp,bottom=10.dp).size(28.dp)
                                                .clip(RoundedCornerShape(999.dp)).background(Color(0x2EFFFFFF)).border(1.dp,Color(0x24FFFFFF),RoundedCornerShape(999.dp))
                                                .clickable(enabled=!item.disabled&&item.action.isNotBlank()){action(item.action,"",0.0)},
                                                contentAlignment=Alignment.Center){ChromeGlyph("play",Color.White,Modifier.size(13.dp))}
                                        }
                                    }
                                    repeat((if(section.items.size==3)3 else 2)-rowItems.size){Spacer(Modifier.weight(1f))}
                                }
                                }
                            }
                        }
                        section.id=="playlists"&&tablet -> {
                            val plCols = padWindow.adaptiveColumns(viewport, minItemWidth = 156f, gap = 12f, minColumns = 2, maxColumns = 6)
                            val plItems = if (discovery) section.items.take(plCols * 2) else section.items
                            item(key="${section.id}:heading"){PageSectionHeading(section,Modifier.padding(start=start,end=end,top=24.dp,bottom=12.dp),action)}
                            items(plItems.chunked(plCols),key={"${section.id}:${it.first().id}"},contentType={"${section.id}:grid-row"}){row->
                                Row(Modifier.fillMaxWidth().padding(start=start,end=end,bottom=12.dp),horizontalArrangement=Arrangement.spacedBy(12.dp)){
                                    row.forEach{NativeHomePlaylist(it,Modifier.weight(1f),action)}
                                    repeat((plCols-row.size).coerceAtLeast(0)){Spacer(Modifier.weight(1f))}
                                }
                            }
                        }
                        section.id=="playlists" -> item(key=section.id){
                            Column(Modifier.padding(start=start,end=end,top=24.dp)){
                                PageSectionHeading(section,Modifier.padding(bottom=12.dp),action)
                                section.items.chunked(2).forEachIndexed { index,row ->
                                    Row(Modifier.fillMaxWidth().padding(top=if(index==0)0.dp else 12.dp),horizontalArrangement=Arrangement.spacedBy(12.dp)){
                                        row.forEach { item -> NativeHomePlaylist(item,Modifier.weight(1f),action) }
                                        if(row.size<2)Spacer(Modifier.weight(1f))
                                    }
                                }
                            }
                        }
                        section.layout=="rows" -> {
                            item(key="${section.id}:heading"){PageSectionHeading(section,Modifier.padding(start=start,end=end,top=if(discovery)24.dp else 0.dp,bottom=if(discovery)12.dp else 4.dp),action)}
                            items(section.items,key={it.id},contentType={"${section.id}:row"}) { item -> Box(Modifier.padding(start=start,end=end)){NativePageRow(item,62.dp,46.dp,14,12,divider=true){action(it,"",0.0)}} }
                            if(section.footerAction.isNotBlank()){
                                item(key="${section.id}:footer"){
                                    Row(Modifier.fillMaxWidth().padding(start=start,end=end,top=4.dp),horizontalArrangement=Arrangement.End){
                                        Row(
                                            Modifier.heightIn(min=44.dp).chromeClickable(corner=10.dp){action(section.footerAction,"",0.0)}.padding(horizontal=6.dp),
                                            verticalAlignment=Alignment.CenterVertically,
                                            horizontalArrangement=Arrangement.spacedBy(4.dp)
                                        ){
                                            Text(section.footerLabel.ifBlank{"全部"},color=PageMuted,fontSize=13.sp,lineHeight=18.sp)
                                            PageIcon("chevron-right",PageMuted,Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }
                        section.text.isNotBlank() -> item(key=section.id){Text(section.text,color=PageMuted,fontSize=13.sp,modifier=Modifier.padding(start=start,end=end,top=18.dp,bottom=18.dp))}
                    }
                }
            }
            }
            }
            if (discovery) {
                TyTopGlassForeground {
                    Box(Modifier.onGloballyPositioned{glass.reportHeader(it.positionInWindow().y,it.size.height)}) {
                        UnifiedCollapsingHeader(
                            title = page.title,
                            subtitle = page.subtitle,
                            safeTopDp = page.safeTop.toFloat(),
                            expandedHeightDp = 88f,
                            collapsedHeightDp = 56f,
                            progress = collapseProgress,
                            horizontalPadding = start,
                            headerBackgroundColor = colors.first(),
                            platformSection = platformSection,
                            action = action,
                            trailingActions = {
                                if (page.trailing.isNotBlank()) {
                                    UnifiedHeaderIconButton(
                                        description = page.trailingLabel.ifBlank { "推荐设置" },
                                        icon = page.trailingIcon.ifBlank { "settings" },
                                        tint = PageInk,
                                        onClick = { action(page.trailing, "", 0.0) }
                                    )
                                }
                            }
                        )
                    }
                }
            } else {
                TyTopGlassSurface(glass,colors)
                TyTopGlassForeground {
                    Column(Modifier.fillMaxWidth().padding(top=(page.safeTop+headerTop).dp)
                        .onGloballyPositioned{glass.reportHeader(it.positionInWindow().y,it.size.height)}) {
                        PageHeading(page,Modifier.padding(start=start,end=end).heightIn(min=if(short)60.dp else 72.dp),large=true,action=action)
                        Spacer(Modifier.height(6.dp))
                    }
                }
            }
        }
    }
}
private val LocalHeroCardScrim = Brush.verticalGradient(0f to Color(0x00000000), 0.55f to Color(0x00000000), 1f to Color(0x29000000))

@Composable internal fun NativeHeroRail(section:NativePageSection,viewport:Float,start:androidx.compose.ui.unit.Dp,end:androidx.compose.ui.unit.Dp,wide:Boolean,short:Boolean,action:PageAction) {
    val state=rememberLazyListState();val scope=rememberCoroutineScope()
    val width=NativePageDesign.heroWidth(viewport,wide,short).dp
    val height=NativePageDesign.heroHeight(width.value,short).dp
    val title=(if(short)30f else (viewport*.09f).coerceIn(31f,40f)).sp
    LazyRow(state=state,flingBehavior=rememberSnapFlingBehavior(state,snapPosition=SnapPosition.Start),
        contentPadding=PaddingValues(start=start,end=end,bottom=4.dp),horizontalArrangement=Arrangement.spacedBy(11.dp)){
        items(section.items,key={it.id},contentType={"hero-card"}) { item ->
            // 眉题：在线首页第一张卡是 TINGYU，本地首页第一张是 TINGYU · LOCAL（对应设计图）。
            val eyebrow=when(item.id) { "guess-you-like"->"TINGYU"; "local-most-played"->"TINGYU · LOCAL"; else->"" }
            // 本地三张卡用的成品背景图底部偏亮，白色副标题/按钮对比度不足；
            // 只对 local-* 加一层非常轻的底部渐变遮罩（≤16% 黑），标题与操作区另按文字实际范围保护。
            val localScrim=item.id.startsWith("local-")
            Box(Modifier.width(width).height(height).clip(RoundedCornerShape(15.dp)).background(Color(0xFF172320))
                .clickable(enabled=!item.disabled && item.action.isNotBlank()){action(item.action,"",0.0)}) {
                AsyncImage(pageImage(item.image),null,Modifier.fillMaxSize(),contentScale=ContentScale.Crop)
                if(localScrim)Box(Modifier.fillMaxSize().background(LocalHeroCardScrim))
                if(eyebrow.isNotBlank())Text(eyebrow,color=Color.White.copy(alpha=.92f),fontSize=10.sp,letterSpacing=3.sp,modifier=Modifier.offset(18.dp,18.dp).posterBacking())
                Text(item.title,color=Color.White,fontSize=title,lineHeight=title*1.14f,fontWeight=FontWeight(780),letterSpacing=(-1.1).sp,
                    modifier=Modifier.padding(start=18.dp,top=if(short)40.dp else 50.dp).width(width*.8f).wrapContentWidth(Alignment.Start).posterBacking())
                if(eyebrow.isNotBlank())Box(Modifier.offset(18.dp,(50+title.value*2.28f+10).dp).size(16.dp,2.dp).background(Color(0x99FFFFFF),RoundedCornerShape(2.dp)))
                Text(item.subtitle,color=Color(0xFFFFFDF2),fontSize=12.sp,lineHeight=18.sp,maxLines=2,modifier=Modifier.align(Alignment.BottomStart).padding(start=18.dp,bottom=64.dp).posterBacking())
                Row(Modifier.align(Alignment.BottomStart).padding(start=18.dp,bottom=12.dp).height(40.dp).posterBacking()
                    .chromeClickable(enabled=!item.disabled,corner=8.dp){action(item.action,"",0.0)},verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(5.dp)) {
                    Text(item.secondaryLabel.ifBlank{if(item.disabled)"暂不可用"else"查看歌曲"},color=Color.White,fontSize=13.sp,fontWeight=FontWeight.Medium)
                    if(!item.disabled)PageIcon("chevron-right",Color.White,Modifier.size(14.dp))
                }
            }
        }
    }
    Row(Modifier.fillMaxWidth().padding(top=4.dp,bottom=6.dp).height(15.dp),horizontalArrangement=Arrangement.spacedBy(7.dp,Alignment.CenterHorizontally),verticalAlignment=Alignment.CenterVertically){
        val activeHeroIndex by remember(state) { derivedStateOf { state.firstVisibleItemIndex } }
        section.items.forEachIndexed { index,_ -> Box(Modifier.size(14.dp,3.dp).clip(RoundedCornerShape(4.dp))
            .background(if(activeHeroIndex==index)LocalInterfacePalette.current.homeDotActive else LocalInterfacePalette.current.homeDotIdle).clickable{scope.launch{state.animateScrollToItem(index)}}) }
    }
}
@Composable private fun NativeHomePlaylist(item:NativePageItem,modifier:Modifier,action:PageAction){
    val source=rememberCoverSource(item.action,10.dp)
    val palette=LocalInterfacePalette.current
    Row(
        modifier
            .heightIn(min=56.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(palette.homeQuickCard),
        verticalAlignment=Alignment.CenterVertically
    ){
        Row(
            Modifier
                .weight(1f)
                .chromeClickable(corner=14.dp){source.select();action(item.action,"",0.0)}
                .padding(horizontal=8.dp,vertical=7.dp),
            verticalAlignment=Alignment.CenterVertically,
            horizontalArrangement=Arrangement.spacedBy(10.dp)
        ){
            val lowTier = io.github.huleixin.tingyu.LocalPerformanceTier.current == io.github.huleixin.tingyu.DevicePerformanceTier.LOW
            val density = androidx.compose.ui.platform.LocalDensity.current.density
            PageArtwork(item.image,Modifier.size(42.dp),10.dp,sharedAction=source.key,allowRgb565=lowTier, maxSizePx = (42f * density * 1.5f).toInt().coerceAtLeast(140))
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.Center){
                Text(item.title,color=PageInk,fontSize=13.sp,lineHeight=17.sp,fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
                if(item.subtitle.isNotBlank()){
                    Text(item.subtitle,color=PageMuted,fontSize=11.sp,lineHeight=14.sp,maxLines=1,overflow=TextOverflow.Ellipsis,modifier=Modifier.padding(top=2.dp))
                }
            }
        }
        if(item.secondary.isNotBlank()){
            Box(Modifier.padding(end=4.dp).width(24.dp).height(36.dp).chromeClickable(corner=10.dp){action(item.secondary,"",0.0)},contentAlignment=Alignment.Center){
                PageIcon("ellipsis-vertical",PageMuted,Modifier.size(16.dp))
            }
        }
    }
}

private val homeFunctionColors = listOf(
    PageFunctionColor.PLAYBACK,
    PageFunctionColor.FAVORITE,
    PageFunctionColor.AUDIO,
    PageFunctionColor.TRENDING,
)

private fun homeFunction(item: NativePageItem, index: Int) = when (item.image) {
    "calendar" -> PageFunctionColor.PLAYBACK
    "heart" -> PageFunctionColor.FAVORITE
    "radio" -> PageFunctionColor.AUDIO
    "chart-no-axes-column" -> PageFunctionColor.TRENDING
    else -> homeFunctionColors[index % homeFunctionColors.size]
}

@Composable
private fun HomeQuickLinkIcon(item: NativePageItem, paint: FunctionPaint) {
    Box(
        Modifier.size(36.dp).background(paint.highlight, RoundedCornerShape(percent = 50)),
        contentAlignment = Alignment.Center,
    ) {
        PageIcon(item.image.ifBlank { "music2" }, paint.ink, Modifier.size(InterfaceDesign.Icon.dp))
    }
}

@Composable
internal fun HomeQuickLinks(
    section: NativePageSection,
    availableWidth: Dp,
    modifier: Modifier = Modifier,
    action: PageAction,
) {
    if (section.items.isEmpty()) return
    val palette = LocalInterfacePalette.current
    val perRow = when {
        availableWidth >= 380.dp -> section.items.size.coerceAtMost(6)
        section.items.size == 4 -> 2
        else -> section.items.size.coerceAtMost(3)
    }.coerceAtLeast(1)
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        section.items.chunked(perRow).forEachIndexed { rowIdx, row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                row.forEachIndexed { colIdx, item ->
                    val idx = rowIdx * perRow + colIdx
                    val paint = palette.ordinary.function(homeFunction(item, idx))
                    val interaction = remember { MutableInteractionSource() }
                    val pressed by interaction.collectIsPressedAsState()
                    val scale by animateFloatAsState(if (pressed) 0.97f else 1f, TingYuMotion.FastSpring, label = "quick-press")
                    Column(
                        Modifier
                            .weight(1f)
                            .height(68.dp)
                            .graphicsLayer {
                                scaleX = scale
                                scaleY = scale
                                alpha = if (item.disabled) 0.48f else if (pressed) 0.85f else 1f
                            }
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (pressed) paint.selected else paint.surface)
                            .clickable(
                                interactionSource = interaction,
                                indication = null,
                                enabled = !item.disabled && item.action.isNotBlank(),
                            ) { action(item.action, "", 0.0) },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        HomeQuickLinkIcon(item, paint)
                        Spacer(Modifier.height(5.dp))
                        Text(
                            item.title,
                            color = PageInk,
                            fontSize = 12.sp,
                            lineHeight = 15.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                repeat((perRow - row.size).coerceAtLeast(0)) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HomePullToRefresh(
    enabled: Boolean,
    refreshing: Boolean,
    indicatorTopPadding: Dp,
    onRefresh: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable (contentOffsetPx: Float) -> Unit,
) {
    if (!enabled) {
        Box(modifier) { content(0f) }
        return
    }
    val state = rememberPullToRefreshState()
    val palette = LocalInterfacePalette.current
    val view = LocalView.current
    val density = LocalDensity.current
    var localRefreshing by remember { mutableStateOf(false) }
    var thresholdHapticFired by remember { mutableStateOf(false) }
    val isRefreshing = refreshing || localRefreshing

    LaunchedEffect(refreshing) {
        if (refreshing) localRefreshing = false
    }
    LaunchedEffect(localRefreshing) {
        if (localRefreshing) {
            delay(1800)
            localRefreshing = false
        }
    }
    LaunchedEffect(state) {
        snapshotFlow { state.distanceFraction }
            .collect { fraction ->
                if (fraction >= 1f && !thresholdHapticFired && !isRefreshing) {
                    thresholdHapticFired = true
                    view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                } else if (fraction < 0.75f) {
                    thresholdHapticFired = false
                }
            }
    }

    val refreshHoldProgress by animateFloatAsState(
        targetValue = if (isRefreshing) 1f else 0f,
        animationSpec = tween(durationMillis = 220),
        label = "home-refresh-hold",
    )
    val pullProgress = state.distanceFraction.coerceIn(0f, 1.15f)
    val effectiveProgress = maxOf(pullProgress, refreshHoldProgress)
    val pullOffsetPx = with(density) {
        val pullDp = (pullProgress * 44f).coerceAtMost(46f)
        val holdDp = refreshHoldProgress * 38f
        maxOf(pullDp, holdDp).dp.toPx()
    }

    PullToRefreshBox(
        isRefreshing = isRefreshing,
        onRefresh = {
            if (!isRefreshing) {
                localRefreshing = true
                onRefresh()
            }
        },
        state = state,
        modifier = modifier,
        indicator = {
            if (isRefreshing || effectiveProgress > 0.02f) {
                val indicatorAlpha = if (isRefreshing) refreshHoldProgress else (pullProgress * 1.35f).coerceIn(0f, 1f)
                val accent = palette.settingsAccentSurface
                val ringColor = if (isRefreshing || pullProgress >= 1f) accent else palette.ink.copy(alpha = 0.72f)
                Box(
                    Modifier
                        .align(Alignment.TopCenter)
                        .padding(top = indicatorTopPadding + 4.dp)
                        .size(22.dp)
                        .graphicsLayer {
                            alpha = indicatorAlpha
                            val scale = (0.72f + 0.28f * effectiveProgress.coerceAtMost(1f))
                            scaleX = scale
                            scaleY = scale
                        }
                        .testTag("home-pull-refresh-indicator"),
                    contentAlignment = Alignment.Center,
                ) {
                    if (isRefreshing) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(20.dp),
                            color = accent,
                            trackColor = accent.copy(alpha = 0.16f),
                            strokeWidth = 2.dp,
                            strokeCap = StrokeCap.Round,
                        )
                    } else {
                        Canvas(Modifier.size(20.dp)) {
                            val strokePx = 2.dp.toPx()
                            drawArc(
                                color = ringColor.copy(alpha = 0.16f),
                                startAngle = 0f,
                                sweepAngle = 360f,
                                useCenter = false,
                                style = Stroke(width = strokePx, cap = StrokeCap.Round),
                            )
                            val sweep = (pullProgress.coerceIn(0f, 1f) * 290f).coerceAtLeast(18f)
                            val startAngle = -90f + pullProgress * 180f
                            drawArc(
                                color = ringColor,
                                startAngle = startAngle,
                                sweepAngle = sweep,
                                useCenter = false,
                                style = Stroke(width = strokePx, cap = StrokeCap.Round),
                            )
                        }
                    }
                }
            }
        },
    ) {
        content(pullOffsetPx)
    }
}

@Composable
internal fun HomeUpdateBanner(modifier: Modifier = Modifier) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val manager = remember(context) { io.github.huleixin.tingyu.update.UpdateManager.getInstance(context) }
    val state by manager.state.collectAsState()
    val revision by manager.bannerRevision.collectAsState()
    val manifest = remember(state.decision, revision) { manager.visibleBanner(state) }
    // Keep the measured row until shrink-out finishes, including an asynchronous dismissal.
    androidx.compose.animation.AnimatedVisibility(visible = manifest != null) {
        val version = manifest?.latestVersionName.orEmpty()
        val last = remember { mutableStateOf(version) }
        if (manifest != null) SideEffect { last.value = version }
        OptionalUpdateBannerRow(manifest?.latestVersionName ?: last.value, modifier,
            onOpen = { if (manifest != null) manager.openDialogIfUpdateAvailable() },
            onClose = { if (manifest != null) manager.dismissBanner(manifest) })
    }
}

@Composable
internal fun OptionalUpdateBannerRow(version: String, modifier: Modifier = Modifier, onOpen: () -> Unit, onClose: () -> Unit) {
    Row(modifier.fillMaxWidth().padding(vertical = 4.dp)
        .clip(RoundedCornerShape(12.dp)).background(PageInk.copy(alpha = .06f)),
        verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.weight(1f).clickable(onClick = onOpen)
            .heightIn(min = 48.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("发现新版本 $version", Modifier.weight(1f), color = PageInk, fontSize = 14.sp)
            Text("查看更新", color = PageInk, fontSize = 14.sp)
        }
        UnifiedHeaderIconButton("关闭此版本提醒", "x", PageInk, onClick = onClose)
    }
}
