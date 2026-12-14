package io.github.huleixin.tingyu.minimal.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.chrome.PageIcon
import io.github.huleixin.tingyu.chrome.TyPanelDims
import io.github.huleixin.tingyu.chrome.TyPanelTheme

internal data class PlayerOverlayItem(
    val id: Int, val title: String, val icon: String, val value: String = "", val divider: Boolean = false,
)

@Composable
internal fun PlaylistAddGlyph(ink: Color, modifier: Modifier) = PageIcon("list-plus", ink, modifier)

@Composable
internal fun PlayerOverlayRows(theme: TyPanelTheme, items: List<PlayerOverlayItem>, disclosure: Boolean = false, onPick: (Int) -> Unit) {
    items.forEach { item ->
        if (item.divider) Spacer(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 3.dp)
            .height(1.dp).background(theme.line))
        val interaction = remember { MutableInteractionSource() }
        val pressed by interaction.collectIsPressedAsState()
        Row(Modifier.fillMaxWidth().heightIn(min = TyPanelDims.ActionRowMinHeight.dp)
            .clip(RoundedCornerShape(9.dp))
            .background(if (pressed) theme.text.copy(alpha = .08f) else Color.Transparent)
            .clickable(interactionSource = interaction, indication = null) { onPick(item.id) }
            .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PageIcon(item.icon, theme.text, Modifier.size(18.dp))
            Text(item.title, Modifier.weight(1f), color = theme.text, fontSize = 14.sp,
                maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (item.value.isNotBlank()) Box(Modifier.fillMaxWidth(.32f), contentAlignment = Alignment.CenterEnd) {
                Text(item.value, color = theme.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (disclosure) PageIcon("chevron-right", theme.muted, Modifier.size(14.dp))
        }
    }
}
