package io.github.huleixin.tingyu.chrome

import android.net.Uri
import io.github.huleixin.tingyu.playback.ArtworkRenditionFallback
import androidx.compose.ui.layout.onSizeChanged
import android.graphics.drawable.BitmapDrawable
import coil.memory.MemoryCache
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import androidx.compose.ui.platform.LocalContext

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageWidgets.kt
internal val PageInk:Color @Composable get()=topGlassForegroundColor(LocalInterfacePalette.current.ink,LocalInterfacePalette.current.topInk)
internal val PageMuted:Color @Composable get()=topGlassForegroundColor(LocalInterfacePalette.current.muted,LocalInterfacePalette.current.topMuted)
internal val PageAccent:Color @Composable get()=topGlassForegroundColor(LocalInterfacePalette.current.accent,LocalInterfacePalette.current.topAccent)
internal fun compactDataCacheKey(url: String, maxSizePx: Int, allowRgb565: Boolean): String {
    var hash = -3750763034362895579L // FNV-1a 64-bit offset basis
    for (i in 0 until url.length) {
        hash = (hash xor url[i].code.toLong()) * 1099511628211L
    }
    return buildString(40) {
        append("data:")
        append(url.length)
        append(':')
        append(java.lang.Long.toHexString(hash))
        if (maxSizePx > 0) {
            append("#px=")
            append(maxSizePx)
        }
        if (allowRgb565) append("#565")
    }
}

private fun scopedImageCacheKey(url: String, maxSizePx: Int, allowRgb565: Boolean): String =
    if (maxSizePx <= 0 && !allowRgb565) url
    else buildString(url.length + 16) {
        append(url)
        if (maxSizePx > 0) {
            append("#px=")
            append(maxSizePx)
        }
        if (allowRgb565) append("#565")
    }

private fun pageRemoteArtworkSource(url: String): String {
    val uri = runCatching { Uri.parse(url) }.getOrNull()
    return if (uri?.host in setOf("localhost", "rear.folia.local") && uri?.path == "/api/lyric-proxy")
        uri.getQueryParameter("url") ?: url else url
}

internal fun pageArtworkMemoryKey(url: String, maxSizePx: Int, allowRgb565: Boolean, fallback: ArtworkRenditionFallback.Mode): String {
    val primary = scopedImageCacheKey(url, maxSizePx, allowRgb565)
    return if (fallback == ArtworkRenditionFallback.Mode.NONE) primary
        else "source-fallback:${primary.length}:$primary"
}

@Composable internal fun pageImage(url: String, maxSizePx: Int = 0, allowRgb565: Boolean = false,
    fallback: ArtworkRenditionFallback.Mode = ArtworkRenditionFallback.Mode.NONE): Any? {
    val context=LocalContext.current
    return remember(url, context, maxSizePx, allowRgb565, fallback) {
    if (url.startsWith("data:image") && url.contains(',')) runCatching {
        val key = compactDataCacheKey(url, maxSizePx, allowRgb565)
        val payload = Uri.parse(url)
        ImageRequest.Builder(context).data(payload)
            .fetcherFactory(NativeArtworkCache.DataUriFetcherFactory(context.applicationContext))
            .memoryCacheKey(key)
            .apply {
                if (maxSizePx > 0) size(maxSizePx)
                if (allowRgb565) allowRgb565(true)
            }
            .crossfade(false).build()
    }.getOrNull()
    else {
        val uri = runCatching { Uri.parse(url) }.getOrNull()
        if (uri?.host in setOf("localhost", "rear.folia.local") && uri?.path?.startsWith("/assets/") == true)
            NativeHomeArtworkAsset.localPath("file:///android_asset/public${uri.path}")
        else if(uri?.host in setOf("localhost","rear.folia.local")&&uri?.path=="/api/lyric-proxy") {
            val remote=pageRemoteArtworkSource(url)
            if(io.github.huleixin.tingyu.playback.SharedArtworkAccess.imageRequestUrl(remote))
                ImageRequest.Builder(context).data(if (fallback == ArtworkRenditionFallback.Mode.NONE)
                    io.github.huleixin.tingyu.playback.SharedArtworkAccess.contentUri(context,remote,maxSizePx)
                    else io.github.huleixin.tingyu.playback.SharedArtworkAccess.originalContentUri(context,remote,maxSizePx,fallback == ArtworkRenditionFallback.Mode.CACHE_ONLY))
                    .memoryCacheKey(pageArtworkMemoryKey(remote, maxSizePx, allowRgb565, fallback))
                    .apply {
                        if (maxSizePx > 0) size(maxSizePx)
                        if (allowRgb565) allowRgb565(true)
                    }
                    .diskCachePolicy(coil.request.CachePolicy.DISABLED).crossfade(false).build()
            else remote
        }
        else if(io.github.huleixin.tingyu.playback.SharedArtworkAccess.imageRequestUrl(url))
            ImageRequest.Builder(context).data(if (fallback == ArtworkRenditionFallback.Mode.NONE)
                io.github.huleixin.tingyu.playback.SharedArtworkAccess.contentUri(context,url,maxSizePx)
                else io.github.huleixin.tingyu.playback.SharedArtworkAccess.originalContentUri(context,url,maxSizePx,fallback == ArtworkRenditionFallback.Mode.CACHE_ONLY))
                .memoryCacheKey(pageArtworkMemoryKey(url, maxSizePx, allowRgb565, fallback))
                .apply {
                    if (maxSizePx > 0) size(maxSizePx)
                    if (allowRgb565) allowRgb565(true)
                }
                .diskCachePolicy(coil.request.CachePolicy.DISABLED).crossfade(false).build()
        else NativeHomeArtworkAsset.localPath(url)
    }
    .let { data ->
        if(data is String)ImageRequest.Builder(context).data(data)
            .memoryCacheKey(scopedImageCacheKey(data, maxSizePx, allowRgb565))
            .diskCacheKey(data)
            .placeholderMemoryCacheKey(if (maxSizePx > 0) null else data)
            .apply {
                if (maxSizePx > 0) size(maxSizePx)
                if (allowRgb565) allowRgb565(true)
            }
            .crossfade(false).build()
        else data
    }
}
}
internal fun coverDecodeBucket(edge: Int): Int =
    if (edge <= 0) 0 else ((edge.coerceAtMost(2048) + 63) / 64 * 64).coerceAtLeast(64)

@Composable internal fun PageArtwork(url: String, modifier: Modifier, radius: Dp = 9.dp, sharedAction: String = "", contentScale: ContentScale = ContentScale.Crop, allowRgb565: Boolean = false, maxSizePx: Int = 0, resourceKey: String = sharedAction) {
    // A recycled lazy cell or a different song must not inherit the previous item's cover.
    val identity = resourceKey.ifBlank { url }
    var lastKnown by remember(identity) { mutableStateOf("") }
    val effective = url.ifBlank { lastKnown }
    SideEffect { if (url.isNotBlank() && url != lastKnown) lastKnown = url }
    if (effective.startsWith("icon:")) {
        Box(modifier.liquidCover(sharedAction, radius).background(LocalInterfacePalette.current.subtle), contentAlignment = Alignment.Center) {
            PageIcon(effective.removePrefix("icon:"), LocalInterfacePalette.current.ordinary.link, Modifier.size(22.dp))
        }
        return
    }
    if (isSceneCoverUrl(effective)) {
        SceneRadioArtwork(effective, modifier, radius, sharedAction)
        return
    }
    var measured by remember { mutableIntStateOf(0) }
    val target = if (maxSizePx > 0) coverDecodeBucket(maxSizePx) else measured
    val measure = if (maxSizePx > 0) Modifier else Modifier.onSizeChanged {
        measured = coverDecodeBucket(maxOf(it.width, it.height))
    }
    Box(modifier.then(measure).liquidCover(sharedAction,radius).background(LocalInterfacePalette.current.surface), contentAlignment = Alignment.Center) {
        if (effective.isBlank()) PageIcon("music2", PageMuted, Modifier.size(21.dp))
        else if (target > 0) {
            // Reuse an already decoded preview of *this* item while its new source/size loads.
            // No second painter, network request, allocation, or full-list prefetch.
            val context = LocalContext.current
            var goodKey by remember(identity) { mutableStateOf<MemoryCache.Key?>(null) }
            val source = remember(effective) { pageRemoteArtworkSource(effective) }
            // A missing CDN size must not blank the row if the supplied exact source exists.
            // Keep the alternate state bound to this URL and size; old cell callbacks cannot
            // change a recycled item's selection or store small fallback pixels under the high key.
            var fallback by remember(identity, effective, target, allowRgb565) {
                mutableStateOf(ArtworkRenditionFallback.Mode.NONE)
            }
            var unavailable by remember(identity, effective, target, allowRgb565) { mutableStateOf(false) }
            val base = pageImage(effective, target, allowRgb565, fallback) as? ImageRequest
            val request = remember(identity, base) {
                val preview = goodKey
                if (base == null || preview == null) base
                else base.newBuilder().placeholderMemoryCacheKey(preview).apply {
                    coil.Coil.imageLoader(context).memoryCache?.get(preview)?.bitmap?.let {
                        error(BitmapDrawable(context.resources, it))
                    }
                }.build()
            }
            // Capture the request mode in the callback. A second error ends recovery rather
            // than resubmitting the original source; on a new mount the preferred size is tried again.
            val requestMode = fallback
            key(identity, effective, target, allowRgb565) {
                AsyncImage(request, null, Modifier.fillMaxSize(), contentScale = contentScale,
                    onSuccess = {
                        goodKey = it.result.memoryCacheKey
                        unavailable = false
                    },
                    onError = {
                        if (requestMode == ArtworkRenditionFallback.Mode.NONE && fallback == requestMode) {
                            val mode = ArtworkRenditionFallback.afterFailure(source, target, it.result.throwable)
                            if (mode != ArtworkRenditionFallback.Mode.NONE) fallback = mode
                            else unavailable = true
                        } else if (fallback == requestMode) unavailable = true
                    })
                if (unavailable && goodKey?.let { coil.Coil.imageLoader(context).memoryCache?.get(it) } == null)
                    PageIcon("music2", PageMuted, Modifier.size(21.dp))
            }
        }
    }
}
@Composable internal fun PagePill(text: String, onClick: () -> Unit, selected: Boolean = false, enabled: Boolean = true,
    height: Dp = 30.dp, font: Int = 11, trailing: String = "", border: Boolean = true, leading: String = "") {
    val shape = RoundedCornerShape(999.dp)
    Row(Modifier.heightIn(min=height).clip(shape)
        .background(if (selected) LocalInterfacePalette.current.selected else LocalInterfacePalette.current.subtle)
        .then(if(border) Modifier.border(if (selected) 1.5.dp else 1.dp, if(selected) LocalInterfacePalette.current.selectedBorder else LocalInterfacePalette.current.chipBorder, shape) else Modifier)
        .clickable(enabled=enabled,onClick=onClick).padding(horizontal=10.dp), verticalAlignment=Alignment.CenterVertically,
        horizontalArrangement=Arrangement.spacedBy(3.dp)) {
        // leading：本地音源选择器要求「设备图标 + 名称 + 下拉箭头」，online 来源不带图标照旧。
        if(leading.isNotBlank())PageIcon(leading,PageInk.copy(alpha=.9f),Modifier.size(15.dp))
        Text(text, color=if(selected)PageAccent else PageInk.copy(alpha=if(!enabled).45f else if(LocalTopGlassForeground.current&&LocalInterfacePalette.current.light)1f else .85f),fontSize=font.sp,
            fontWeight=if(selected) FontWeight.SemiBold else FontWeight.Medium, maxLines=1)
        if(trailing.isNotBlank())PageIcon(trailing,PageMuted,Modifier.size(15.dp))
    }
}
@Composable internal fun PageHeading(page:NativePage, modifier:Modifier=Modifier, large:Boolean=false, action:PageAction) {
    Row(modifier.fillMaxWidth(),verticalAlignment=Alignment.Top) {
        if(page.leading.isNotBlank())ChromeButton("返回",size=44.dp,onClick={action(page.leading,"",0.0)}){PageIcon("chevron-left",PageInk,Modifier.size(22.dp))}
        Column(Modifier.weight(1f).padding(top=6.dp)) {
            Text(page.title,color=PageInk,fontSize=(if(large)32 else 27).sp,lineHeight=34.sp,fontWeight=FontWeight.Bold,letterSpacing=(-1).sp)
            if(page.subtitle.isNotBlank())Text(page.subtitle,color=topGlassForegroundColor(LocalInterfacePalette.current.headerSubtitle,LocalInterfacePalette.current.topMuted),fontSize=14.sp,lineHeight=19.sp,modifier=Modifier.padding(top=5.dp))
        }
        if(page.trailing.isNotBlank())Box(Modifier.padding(top=9.dp)){
            PagePill(page.trailingLabel,{action(page.trailing,"",0.0)},height=34.dp,trailing=if(page.id=="home")"chevron-down"else"",font=11,
                leading=if(page.id=="home")page.trailingIcon else "")
        }
    }
}
@Composable internal fun PageSectionHeading(section:NativePageSection,modifier:Modifier=Modifier,action:PageAction,titleSize:Int=18) {
    val link = LocalInterfacePalette.current.ordinary.link
    val isRefresh = section.more == "next" || section.more == "refresh" || section.moreLabel == "换一批"
    var spinCount by remember(section.id) { mutableIntStateOf(0) }
    val spinAngle by animateFloatAsState(
        targetValue = spinCount * 360f,
        animationSpec = tween(durationMillis = 450),
        label = "section-header-refresh-spin",
    )
    Row(modifier.fillMaxWidth().heightIn(min=48.dp),verticalAlignment=Alignment.CenterVertically) {
        Text(
            section.title,
            color=PageInk,
            fontSize=titleSize.sp,
            lineHeight=(titleSize+5).sp,
            fontWeight=FontWeight.Bold,
            modifier=Modifier.weight(1f),
        )
        if(section.more.isNotBlank()) {
            val label = if (isRefresh) section.moreLabel.ifBlank { "换一批" } else section.moreLabel.ifBlank { "全部" }
            Row(
                Modifier
                    .heightIn(min=48.dp)
                    .chromeClickable(corner=10.dp) {
                        if (isRefresh) spinCount++
                        action(section.more, "", 0.0)
                    }
                    .padding(horizontal=4.dp),
                verticalAlignment=Alignment.CenterVertically,
                horizontalArrangement=Arrangement.spacedBy(4.dp),
            ) {
                if (isRefresh) {
                    PageIcon(
                        "refresh-cw",
                        link,
                        Modifier.size(16.dp).graphicsLayer { rotationZ = spinAngle },
                    )
                    Text(label, color=link, fontSize=13.sp, lineHeight=18.sp)
                } else {
                    Text(label, color=link, fontSize=13.sp, lineHeight=18.sp)
                    PageIcon("chevron-right", link, Modifier.size(16.dp))
                }
            }
        }
    }
}
@Composable internal fun PageSort(section:NativePageSection,action:PageAction) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        Row(Modifier.heightIn(min=34.dp).chromeClickable(corner=10.dp){expanded=true},verticalAlignment=Alignment.CenterVertically) {
            Text(section.items.firstOrNull{it.selected}?.title?:"",color=LocalInterfacePalette.current.selectionLabel,fontSize=12.sp)
            PageIcon("chevron-down",PageMuted,Modifier.padding(start=3.dp).size(14.dp))
        }
        LiquidDropdown(expanded,{expanded=false}) { section.items.forEach { item ->
            // The menu surface is the same cream in every theme; page ink disappears on it in dark mode.
            DropdownMenuItem(text={Text(item.title,color=LocalInterfacePalette.current.menuInk,fontSize=12.sp)},onClick={expanded=false;action(item.action,"",0.0)})
        } }
    }
}

@Composable
internal fun PageNotice(text: String, modifier: Modifier = Modifier, icon: String = "info", failed: Boolean = false) {
    val palette = LocalInterfacePalette.current
    val paint = if (failed) palette.ordinary.error else palette.ordinary.info
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PageIcon(icon, paint.ink, Modifier.size(InterfaceDesign.SmallIcon.dp))
        Text(text, color = if (failed) paint.ink else PageMuted, fontSize = 13.sp, lineHeight = 18.sp)
    }
}

@Composable
internal fun PageInlineNotice(section: NativePageSection, modifier: Modifier = Modifier, action: PageAction) {
    Row(
        modifier.fillMaxWidth().heightIn(min = 44.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        PageIcon("info", PageAccent, Modifier.size(16.dp))
        Text(section.text, Modifier.weight(1f), color = PageMuted, fontSize = 12.sp)
        if (section.more.isNotBlank()) PagePill(section.moreLabel, { action(section.more, "", 0.0) }, height = 44.dp, font = 12)
    }
}

@Composable internal fun NativePageRow(item:NativePageItem, height:Dp=68.dp, art:Dp=56.dp, titleSize:Int=InterfaceDesign.Body,
    subtitleSize:Int=InterfaceDesign.Supporting, divider:Boolean=false, chevron:Boolean=false, playing:Boolean=false, alwaysArt:Boolean=false, pending:Boolean=false,
    checked:Boolean?=null, leadingContent:(@Composable ()->Unit)?=null, trailingContent:(@Composable ()->Unit)?=null,
    supportingContent:(@Composable ()->Unit)?=null, action:(String)->Unit) {
    // 歌单/资料库/搜索的歌曲行：以前是整行 clickable + 系统 ripple，长按就在标题副标题上
    // 压出一块方角灰底。改成自绘圆角 tint（14dp），关掉 ripple。
    val pressSource=rememberPressSource()
    val coverSource=rememberCoverSource(item.action,if(art>=50.dp)11.dp else 7.dp)
    val palette = LocalInterfacePalette.current
    Row(Modifier.fillMaxWidth().heightIn(min=height)
            .chromeRowPressed(pressSource)
                        .then(if (checked != null) Modifier.toggleable(checked, pressSource, null,
                enabled = !item.disabled && item.action.isNotBlank(), role = Role.Checkbox) { action(item.action) }
            else Modifier.clickable(interactionSource=pressSource,indication=null,enabled=!item.disabled&&item.action.isNotBlank()){coverSource.select();action(item.action)}),
        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(if(art>=50.dp)13.dp else 10.dp)) {
        leadingContent?.invoke()
        // alwaysArt：资料库歌曲行固定占位（无封面歌也保持同一布局）；当前播放行在封面上
        // 叠加轻量标识：播放中=均衡器动画，暂停=静止暂停符；标题色由 selected 走 PageAccent。
        if(item.image.isNotBlank()||chevron||alwaysArt)Box(Modifier.size(art)){
            val density = androidx.compose.ui.platform.LocalDensity.current.density
            val artMaxPx = (art.value * density * 1.5f).toInt().coerceAtLeast(160)
            PageArtwork(item.image,Modifier.size(art),if(art>=50.dp)11.dp else 7.dp,sharedAction=if(isMediaDetailCoverAction(item.action))coverSource.key else "", maxSizePx = artMaxPx, resourceKey = item.id)
            if(pending)Box(Modifier.fillMaxSize(),contentAlignment=Alignment.Center){
                androidx.compose.material3.CircularProgressIndicator(Modifier.size(20.dp),color=PageAccent,strokeWidth=2.dp)
            }else if(item.selected)Box(Modifier.fillMaxSize().background(Color(0x52000000)),contentAlignment=Alignment.Center){NowPlayingBadge(playing)}
        }
        Column(Modifier.weight(1f)) {
            Text(item.title,color=when { item.selected -> palette.ordinary.link; item.disabled -> palette.disabled; else -> PageInk },fontSize=titleSize.sp,lineHeight=(titleSize*1.4).sp,
                fontWeight=if(item.selected)FontWeight.Bold else FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
            if(item.subtitle.isNotBlank()||item.sourceLabel.isNotBlank()||item.audioSpecs.isNotEmpty()||item.audioCached)NativeSongSubtitle(item,size=subtitleSize,lineHeight=(subtitleSize*1.5).sp,modifier=Modifier.padding(top=2.dp))
            supportingContent?.invoke()
        }
        trailingContent?.invoke()
        if(item.duration.isNotBlank())Text(item.duration,color=PageMuted,fontSize=12.sp,maxLines=1,overflow=TextOverflow.Ellipsis)
        if(item.secondary.isNotBlank())ChromeButton(item.secondaryLabel.ifBlank{item.title},size=48.dp,onClick={action(item.secondary)}){PageIcon(if(item.secondary.startsWith("sources:"))"layers" else "ellipsis-vertical",PageMuted,Modifier.size(InterfaceDesign.SmallIcon.dp))}
        else if(chevron)PageIcon("chevron-right",PageMuted,Modifier.size(16.dp))
    }
    if(divider)Box(Modifier.fillMaxWidth().height(1.dp).background(palette.controlDivider))
}
/** 当前播放封面标识：播放中=三根轻量均衡器条（青绿强调色），暂停=静止暂停符。 */
@Composable private fun NowPlayingBadge(playing:Boolean){
    if(!playing||LocalLiquidReduced.current||!LocalChromeRendering.current){ChromeGlyph(if(playing)"play"else"pause",Color.White,Modifier.size(13.dp));return}
    val transition=rememberInfiniteTransition(label="now-playing-eq")
    val bars=List(3){index->transition.animateFloat(0f,1f,infiniteRepeatable(tween(420+index*90,easing=LinearEasing),RepeatMode.Reverse),label="eq-$index")}
    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(2.dp)){
        bars.forEachIndexed{index,bar->
            val value by bar
            Box(Modifier.size(3.dp,(5f+6f*value).dp).clip(RoundedCornerShape(1.5.dp)).background(LocalInterfacePalette.current.nowPlayingAccent))
        }
    }
}
