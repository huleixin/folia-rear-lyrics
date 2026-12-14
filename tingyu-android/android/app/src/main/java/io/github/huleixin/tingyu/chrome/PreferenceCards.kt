package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable internal fun FocusedPreferenceGroup(key: String, content: @Composable () -> Unit) {
    val scroll = LocalSettingsScrollState.current
    var pending by rememberSaveable(key) { mutableStateOf(true) }
    var target by remember(key) { mutableIntStateOf(-1) }
    Box(Modifier.onPlaced { if (pending) target = it.positionInParent().y.toInt() }) { content() }
    if (pending && target >= 0 && scroll != null) LaunchedEffect(target) {
        scroll.scrollTo(target)
        pending = false
    }
}

@Composable internal fun PreferenceCards(theme: TyPanelTheme, node: TySettingNode, action: PageAction) {
    val tablet = LocalPadWindow.current.tablet
    if (node.id == "islandStyle") {
        Column(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(node.title, color = theme.text, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            PreferenceChoiceGrid(3, Modifier.fillMaxWidth()) {
                node.options.forEach { option ->
                    val selected = node.value == option.value
                    PreferenceChoiceCard(theme, selected, !node.disabled && !option.disabled, onClick = {
                        if (!selected) action(TySettingEvent.set(node.action), option.value, 0.0)
                    }) {
                        Text(option.label, fontSize = 13.sp, lineHeight = 18.sp,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                    }
                }
            }
        }
        return
    }
    if (!tablet && node.inputType == "cards") {
        PreferenceChoiceGrid(2, Modifier.fillMaxWidth().padding(vertical = if (node.id == "engine") 6.dp else 10.dp)) {
            node.options.forEach { option ->
                val selected = node.value == option.value
                PreferenceChoiceCard(theme, selected, !node.disabled && !option.disabled, onClick = {
                    if (!selected) action(TySettingEvent.set(node.action), option.value, 0.0)
                }) {
                    Text(option.label, fontSize = 13.sp, lineHeight = 17.sp)
                    if (option.subtitle.isNotBlank()) {
                        Text(option.subtitle, fontSize = 11.sp, lineHeight = 15.sp, color = theme.muted, fontWeight = FontWeight.Normal)
                    }
                }
            }
        }
        return
    }
    val rows = remember(node.options) { node.options.chunked(if (node.id == "appearance") 3 else 2) }
    Column(Modifier.fillMaxWidth().selectableGroup().padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        rows.forEach { options ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                options.forEach { option ->
                    val selected = node.value == option.value
                    val shape = RoundedCornerShape(12.dp)
                    val accent = theme.accent
                    val ink = theme.text
                    Column(Modifier.weight(1f).heightIn(min = 52.dp)
                        .background(if (selected) accent.copy(alpha = .12f) else theme.surface, shape)
                        .border(if (selected) 1.5.dp else 1.dp, if (selected) accent else theme.line, shape)
                        .selectable(selected, !node.disabled && !option.disabled, Role.RadioButton) {
                            if (!selected) action(TySettingEvent.set(node.action), option.value, 0.0)
                        }.padding(9.dp), verticalArrangement = Arrangement.spacedBy(6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally) {
                        val colors = remember(node.id, option.subtitle) {
                            if (node.id != "theme") emptyList() else option.subtitle.split(',').mapNotNull {
                                runCatching { Color(android.graphics.Color.parseColor("#" + it.removePrefix("#"))) }.getOrNull()
                            }
                        }
                        val height = when (node.id) {
                            "appearance" -> 20
                            "theme" -> if (option.value == "custom") 18 else 44
                            else -> 69
                        }
                        if (node.inputType == "illustrated") Canvas(Modifier.fillMaxWidth().height(height.dp)) {
                            val w = size.width
                            val h = size.height
                            fun rect(x: Float, y: Float, width: Float, height: Float, c: Color, r: Float = 3f) {
                                drawRoundRect(c, Offset(x*w, y*h), Size(width*w, height*h), CornerRadius(r.dp.toPx()))
                            }
                            val ghost = ink.copy(alpha = .12f)
                            val soft = accent.copy(alpha = .22f)
                            when (option.value) {
                                "custom" -> colors.forEachIndexed { i, c ->
                                    drawCircle(c, h/2, Offset(w/2 + (i-1)*h*1.3f, h/2))
                                }
                                "classic", "glacier" -> if (colors.size == 6) repeat(2) { i ->
                                    val x = i*.53f
                                    rect(x, 0f, .47f, 1f, colors[3*i], 8f)
                                    rect(x+.06f, .2f, .2f, .1f, colors[3*i+1])
                                    rect(x+.06f, .46f, .27f, .18f, colors[3*i+2])
                                }
                                "light", "dark" -> {
                                    drawCircle(accent, h*.44f)
                                    if (option.value == "dark") drawCircle(theme.surface, h*.36f, center + Offset(h*.18f,-h*.15f))
                                    else drawCircle(theme.surface, h*.27f)
                                }
                                "system" -> {
                                    drawRoundRect(accent, Offset(w/2-h*.55f, h*.08f), Size(h*1.1f, h*.68f), CornerRadius(3.dp.toPx()))
                                    rect(.37f, .82f, .26f, .12f, ink)
                                }
                                "player" -> {
                                    rect(0f, 0f, 1f, 1f, soft, 8f)
                                    rect(.09f, .18f, .31f, .62f, accent, 7f)
                                    repeat(4) { i -> rect(.47f, .19f+i*.18f, if (i==1) .44f else .34f, .06f, if (i==1) ink else ghost) }
                                    rect(.1f, .9f, .8f, .025f, ink)
                                }
                                "stay" -> repeat(3) { i ->
                                    rect(.07f,.02f+i*.33f,.16f,.28f, if (i==1) accent else soft)
                                    rect(.29f,.06f+i*.33f,.6f,.07f, if (i==1) accent else ink)
                                    rect(.29f,.18f+i*.33f,.39f,.06f, ghost)
                                }
                                else -> {
                                    val island = option.value == "island"
                                    if (tablet) {
                                        rect(.05f,.04f,.18f,.92f,ghost,8f)
                                        repeat(4) { i -> drawCircle(if (i==0) accent else ink, h*.046f, Offset(w*.14f,h*(.17f+i*.21f))) }
                                        rect(.3f,.08f,.62f,.42f,soft)
                                    } else {
                                        rect(.04f,.04f,.92f,.37f,soft,7f)
                                        rect(.08f,.1f,.15f,.24f,accent)
                                        rect(.28f,.17f,.44f,.08f,ink)
                                    }
                                    val x = if (tablet) .3f else if (island) .06f else 0f
                                    rect(x,.53f,1f-2*x.coerceAtMost(.06f)-if (tablet) .26f else 0f,.43f,ghost, if (island) 18f else 3f)
                                    repeat(4) { i -> drawCircle(if (i==0) accent else ink, h*.053f,
                                        Offset(w*(if (tablet) .39f+i*.145f else .18f+i*.21f),h*.74f)) }
                                }
                            }
                        }
                        Text(option.label, fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.Medium,
                            color = if (selected) accent else ink)
                        if (node.id != "theme" && option.subtitle.isNotBlank()) {
                            Text(option.subtitle, fontSize = 11.sp, lineHeight = 15.sp, color = theme.muted)
                        }
                    }
                }
            }
        }
    }
}
