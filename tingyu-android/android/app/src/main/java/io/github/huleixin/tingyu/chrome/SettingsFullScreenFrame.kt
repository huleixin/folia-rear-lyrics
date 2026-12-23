package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// SettingsFullScreenFrame.kt: existing top-glass page chrome for native lyrics and support.
@Composable internal fun SettingsFullScreenFrame(
    theme:TyPanelTheme,
    title:String,
    subtitle:String,
    onClose:()->Unit,
    splitPane:Boolean=false,
    showBack:Boolean=!splitPane,
    scrollResetKey:Any?=null,
    ownsBack:Boolean=true,
    actions:@Composable RowScope.()->Unit={},
    contentTopPadding:Dp=12.dp,
    resizeScrollForIme:Boolean=false,
    providedScrollState:ScrollState?=null,
    content:@Composable ColumnScope.()->Unit,
){
    SettingsBackHandler(enabled = ownsBack && (!splitPane || showBack) && !LocalWebOverlayActive.current){onClose()}
    val colors=LocalInterfacePalette.current.settingsBackgrounds
    val density=LocalDensity.current
    val safe=LocalSettingsSafeInsets.current
    val top = safe?.top ?: (WindowInsets.safeDrawing.getTop(density) / density.density)
    val hostBottom = with(density) { LocalNativePageBottomPx.current.toDp() }
    val bottom = safe?.bottom ?: (WindowInsets.safeDrawing.getBottom(density) / density.density)
    val bottomClearance = if (splitPane) maxOf(hostBottom, (bottom + if (LocalPadWindow.current.expanded) 96f else 36f).dp) else (bottom + 24).dp
    val topBarPad = (top + if (splitPane && LocalPadWindow.current.shortWindow) 14 else 16).dp
    val glass = rememberTyTopGlassState(estimateHeaderBottomDp = topBarPad.value + 76f)
    val defaultScroll = rememberScrollState()
    val scroll = providedScrollState ?: defaultScroll
    val isScrolled by remember(scroll) { derivedStateOf { scroll.value > 0 } }
    LaunchedEffect(scrollResetKey) { if (scrollResetKey != null) scroll.scrollTo(0) }
    Box(Modifier.fillMaxSize().testTag(if(splitPane)"native-settings-split-frame" else "native-settings-fullscreen").let{if(splitPane)it else it.pointerInput(Unit){detectTapGestures(onTap={})}}){
        TyTopGlassContentLayer(glass,colors,null,null,Modifier.fillMaxSize(),lightweight=true){
            val viewport = if (resizeScrollForIme) Modifier.imePadding().verticalScroll(scroll)
                else Modifier.verticalScroll(scroll).imePadding()
            Column(Modifier.fillMaxSize().then(viewport)){
                Spacer(Modifier.height(glass.contentTop))
                val maxDetailWidth = if (splitPane) LocalPadWindow.current.settingsDetailMaxWidth.dp else 1040.dp
                Box(Modifier.fillMaxWidth(),contentAlignment=if(splitPane)Alignment.TopStart else Alignment.TopCenter){
                    Column(Modifier.widthIn(max=maxDetailWidth).fillMaxWidth().padding(horizontal=22.dp).padding(top=contentTopPadding,bottom=12.dp),content=content)
                }
                Spacer(Modifier.height(bottomClearance))
            }
        }
        TyTopGlassSurface(glass,colors,blurAllowed=isScrolled,lightweight=true)
        TyTopGlassForeground{
            NativeSecondaryPageHeader(theme, title, subtitle, onClose, showBack, Modifier.padding(top = topBarPad),
                onPositioned = { coords -> glass.reportHeader(coords.positionInWindow().y, coords.size.height) },
                actions = actions)
        }
    }
}


@Composable
internal fun NativeSecondaryPageHeader(
    theme: TyPanelTheme,
    title: String,
    subtitle: String,
    onBack: () -> Unit,
    showBack: Boolean = true,
    modifier: Modifier = Modifier,
    onPositioned: ((LayoutCoordinates) -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
) {
    Row(
        modifier.fillMaxWidth().padding(start = if (showBack) 16.dp else 22.dp, end = 22.dp, bottom = 16.dp)
            .then(onPositioned?.let { Modifier.onGloballyPositioned(it) } ?: Modifier),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (showBack) ChromeButton("返回", onClick = onBack) {
            PageIcon("chevron-left", theme.text, Modifier.size(24.dp))
        }
        Column(Modifier.weight(1f).padding(start = if (showBack) 10.dp else 0.dp, end = 10.dp)) {
            Text(title, color = theme.text, fontSize = 22.sp)
            if (subtitle.isNotBlank()) {
                Text(subtitle, color = theme.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 5.dp))
            }
        }
        actions()
    }
}
