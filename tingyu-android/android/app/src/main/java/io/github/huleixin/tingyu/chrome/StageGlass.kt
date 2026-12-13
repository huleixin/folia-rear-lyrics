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

// Only the live WebView can display the animated canvas. Use the same isolated
// Kyant backdrop for all three readers, never record a mixed WebView layer.
internal class StageGlassLayout(val backdrop: Backdrop) {
    var headerBottom by mutableFloatStateOf(0f)
    var right by mutableFloatStateOf(0f)
    var width by mutableFloatStateOf(0f)
    var menuBottom by mutableFloatStateOf(0f)
}
internal val LocalStageGlass = staticCompositionLocalOf<StageGlassLayout?> { null }
internal val LocalStageMenuSurface = compositionLocalOf<ChromeSurface?> { null }

// Tune the existing local optical pass. The atmosphere source is translucent,
// so opacity (not WebView sampling) is what protects the eight text rows.
internal data class StageMaterial(
    val spec: ChromeGlassSpec, val surface: Color, val tint: Color, val press: Float,
)

internal fun stageMaterial(style: String, palette: StagePlayerPalette, region: StageRegion, optics: Boolean): StageMaterial {
    val recipe = NavigationMaterialSettings.defaults(style)
    val menu = region == StageRegion.Menu
    val player = region == StageRegion.Player
    val hyper = style == ChromeDockStyle.HYPER_OS
    val harmony = style == ChromeDockStyle.HARMONY_OS
    val liquid = !hyper && !harmony
    val opacity = when {
        menu -> if (hyper) .94f else if (harmony) .84f else .88f
        hyper -> .72f
        harmony -> .49f
        else -> .56f
    } + if (player) .025f else 0f
    val tint = if (harmony) palette.accent else palette.ink
    val base = if (harmony) lerp(palette.glassSurface, palette.accent, .085f) else palette.glassSurface
    val lens = when {
        !optics || hyper -> 0f
        harmony -> 2f
        menu -> 8f
        player -> 20f
        else -> 15f
    }
    val spec = ChromeGlassPresets.active().copy(
        blur = (if (!optics) 2f else (if (menu) 5f else 3.5f) * recipe.blur / 100f).dp,
        lensHeight = lens.dp, lensAmount = (lens * if (liquid) 1.2f else 1f).dp,
        highlightWidth = (if (harmony) .42f else if (hyper) .65f else 1.25f).dp,
        highlightAlpha = recipe.light(if (hyper) .12f else if (harmony) .44f else .76f),
        innerShadowAlpha = if (liquid) .36f else .05f,
        ambientAlpha = if (liquid) .24f else if (hyper) 0f else .055f,
    )
    return StageMaterial(spec, base.copy(alpha = opacity), tint.copy(alpha = if (harmony) .24f else .15f),
        if (hyper) .89f else if (harmony) .96f else .94f)
}

@Composable
internal fun rememberStageMaterial(palette: StagePlayerPalette, region: StageRegion): StageMaterial {
    val style = LocalFloatingStyle.current
    val optics = dockOpticsSupported()
    return remember(style, palette, region, optics) { stageMaterial(style, palette, region, optics) }
}

@Composable
internal fun Modifier.stageGlass(backdrop: Backdrop, palette: StagePlayerPalette, radius: Dp, material: StageMaterial): Modifier =
    chromeGlass(backdrop = backdrop, light = palette.light, radius = radius, spec = material.spec,
        interfaceTheme = false, surfaceOverride = material.surface,
        highlightScale = palette.highlightScale, ambientScale = palette.ambientScale)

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
