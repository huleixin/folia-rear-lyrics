package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.key.*
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import com.kyant.backdrop.Backdrop

// Shared coordinates and one isolated source for all three readers.
internal class StageGlassLayout(val backdrop: Backdrop) {
    var headerBottom by mutableFloatStateOf(0f)
    var right by mutableFloatStateOf(0f)
    var width by mutableFloatStateOf(0f)
    var menuBottom by mutableFloatStateOf(0f)
}
internal val LocalStageGlass = staticCompositionLocalOf<StageGlassLayout?> { null }
internal val LocalStageMenuSurface = compositionLocalOf<ChromeSurface?> { null }

// Geometry and press feedback belong to the control. Optics belong to the dock.
internal data class StageMaterial(val style: String, val menu: Boolean, val tint: Color, val press: Float)

internal fun stageMaterial(style: String, palette: StagePlayerPalette, region: StageRegion): StageMaterial {
    val resolved = ChromeDockStyle.material(style)
    val harmony = resolved == ChromeDockStyle.HARMONY_OS
    val tint = if (harmony) palette.accent.copy(alpha = .24f) else palette.ink.copy(alpha = .15f)
    val press = if (resolved == ChromeDockStyle.HYPER_OS) .89f else if (harmony) .96f else .94f
    return StageMaterial(resolved, region == StageRegion.Menu, tint, press)
}

@Composable
internal fun rememberStageMaterial(palette: StagePlayerPalette, region: StageRegion): StageMaterial {
    val style = LocalFloatingStyle.current
    return remember(style, palette, region) { stageMaterial(style, palette, region) }
}

@Composable
internal fun Modifier.stageGlass(backdrop: Backdrop, palette: StagePlayerPalette, radius: Dp, material: StageMaterial) =
    dockGlassSurface(backdrop, material.style, palette.light, radius, menu = material.menu)

internal data class StageMenuBounds(val x: Float, val y: Float, val width: Float, val maxHeight: Float)

// Coordinates use the actual header and the same footer formula as the transport.
internal fun stageMenuBounds(right: Float, width: Float, headerBottom: Float, footerTop: Float): StageMenuBounds {
    val w = minOf(width, 260f).coerceAtLeast(0f)
    val top = headerBottom + 8f
    return StageMenuBounds((right - w).coerceAtLeast(0f), top, w, (footerTop - 8f - top).coerceAtLeast(0f))
}

@Composable
internal fun StageOptionsMenu(panel: TyPanel, stage: ChromeSurface, glass: StageGlassLayout,
                              onAction: (String, String, Double) -> Unit, onClose: () -> Unit) {
    CommittedBackHandler(enabled = true) { onClose() }
    val safe = LocalSettingsSafeInsets.current
    val palette = resolveStagePlayerPalette(stage, StageRegion.Menu)
    val material = rememberStageMaterial(palette, StageRegion.Menu)
    val ink = palette.ink
    val density = LocalDensity.current.density
    val progress = LocalPanelProgress.current
    val focus = remember { FocusRequester() }
    val manager = LocalFocusManager.current
    var chosen by remember(panel.session) { mutableStateOf(false) }
    DisposableEffect(glass) { onDispose { glass.menuBottom = 0f } }
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = AbsoluteAlignment.TopLeft) {
        val footerTop = NativeFooterLayout.rect("stage", maxWidth.value, maxHeight.value,
            safe?.top ?: 0f, safe?.bottom ?: 0f, false).top
        val bounds = remember(panel.session, maxWidth, maxHeight, glass.width > 0f && glass.headerBottom > 0f) {
            stageMenuBounds(glass.right, glass.width, glass.headerBottom, footerTop)
        }
        if (bounds.width <= 0f || bounds.maxHeight <= 0f) return@BoxWithConstraints
        LaunchedEffect(panel.session) { focus.requestFocus(); manager.moveFocus(FocusDirection.Next) }
        Column(Modifier.absoluteOffset(bounds.x.dp, bounds.y.dp).width(bounds.width.dp)
            .heightIn(max = bounds.maxHeight.dp)
            .onSizeChanged { glass.menuBottom = bounds.y + it.height / density }
            .focusRequester(focus).focusable().semantics { paneTitle = panel.title }
            .onPreviewKeyEvent { event ->
                if (event.type != KeyEventType.KeyDown) false else when (event.key) {
                    Key.Escape -> { onClose(); true }
                    Key.DirectionDown -> manager.moveFocus(FocusDirection.Next)
                    Key.DirectionUp -> manager.moveFocus(FocusDirection.Previous)
                    else -> false
                }
            }
            .pointerInput(Unit) { detectTapGestures { } }
            .graphicsLayer {
                val p = progress.value.coerceIn(0f, 1f)
                transformOrigin = TransformOrigin(1f, 0f)
                scaleX = .92f + .08f * p
                scaleY = scaleX
                alpha = p
            }
            .stageGlass(glass.backdrop, palette, 24.dp, material)
            .verticalScroll(rememberScrollState()).padding(vertical = 8.dp)) {
            for (block in panel.blocks) if (block is TyPanelBlock.Actions) for (item in block.items) {
                if (item.dividerBefore) {
                    Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)
                        .height(1.dp).background(ink.copy(alpha = .13f)))
                }
                val enabled = !panel.busy && !item.disabled
                Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).graphicsLayer { alpha = if (enabled) 1f else .45f }
                    .chromeClickable(enabled = enabled && !chosen, tint = material.tint, scaleTo = .9f + material.press * .1f, onClick = {
                        if (!chosen) {
                            chosen = true
                            onAction(TyPanelEvent.action(item.id), "", 0.0)
                        }
                    }).padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    PageIcon(item.icon, ink, Modifier.size(20.dp))
                    Text(item.label, color = ink, fontWeight = FontWeight.Medium, fontSize = 15.sp, modifier = Modifier.weight(1f))
                    if (item.badge.isNotBlank()) Text(item.badge, color = ink.copy(alpha = .82f),
                        fontSize = 13.sp, modifier = Modifier.widthIn(max = 88.dp))
                }
            }
        }
    }
}
