package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val ChoiceShape = RoundedCornerShape(12.dp)

// All rows share the height of the tallest label at this width and font scale.
// Never feed previews, lazy lists or subcomposed controls into this text grid.
@Composable
internal fun PreferenceChoiceGrid(columns: Int, modifier: Modifier = Modifier, fixedColumns: Boolean = false, minimumHeightDp: Int = 44, content: @Composable () -> Unit) {
    Layout(content, modifier.selectableGroup()) { items, constraints ->
        if (items.isEmpty()) return@Layout layout(constraints.minWidth, constraints.minHeight) {}
        val count = if (fixedColumns) columns.coerceAtLeast(1) else columns.coerceIn(1, items.size)
        val rows = (items.size + count - 1) / count
        val gap = 9.dp.roundToPx()
        val width = if (constraints.hasBoundedWidth) constraints.maxWidth else
            maxOf(constraints.minWidth, items.maxOf { it.maxIntrinsicWidth(Constraints.Infinity) } * count + gap * (count - 1))
        val available = (width - gap * (count - 1)).coerceAtLeast(0)
        val cellWidth = available / count
        val height = maxOf(minimumHeightDp.dp.roundToPx(), items.maxOf { it.minIntrinsicHeight(cellWidth) })
        val bounds = Constraints.fixed(cellWidth, height)
        val children = items.map { it.measure(bounds) }
        layout(width, (height * rows + gap * (rows - 1)).coerceIn(constraints.minHeight, constraints.maxHeight)) {
            children.forEachIndexed { index, child ->
                val col = index % count
                child.placeRelative(col * (cellWidth + gap), index / count * (height + gap))
            }
        }
    }
}

@Composable
internal fun PreferenceChoiceCard(
    theme: TyPanelTheme, selected: Boolean, enabled: Boolean,
    modifier: Modifier = Modifier, onClick: () -> Unit, stageGrid: Boolean = false, content: @Composable ColumnScope.() -> Unit,
) {
    val palette = LocalInterfacePalette.current
    val ink = if (selected) (if(stageGrid) palette.choiceInk else theme.accent) else theme.text
    Column(
        modifier.alpha(if (enabled) 1f else .78f)
            .clip(ChoiceShape)
            .background(if (selected) (if(stageGrid) palette.choiceSurface else theme.accent.copy(alpha = .12f)) else theme.surface)
            .border(if (selected) 1.5.dp else 1.dp, if (selected) ink else if(stageGrid) palette.controlStroke else theme.line, ChoiceShape)
            .selectable(selected, enabled, Role.RadioButton, onClick = onClick)
            .padding(horizontal = 7.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        CompositionLocalProvider(LocalTextStyle provides LocalTextStyle.current.copy(
            color = ink, fontWeight = FontWeight.Medium, textAlign = TextAlign.Center,
        )) { content() }
    }
}

@Composable
internal fun SettingsChoiceOption(
    layout: SettingsLayoutNode, control: TySettingNode, controls: Map<String, TySettingNode>,
    theme: TyPanelTheme, action: PageAction, modifier: Modifier,
) {
    val selected = control.detail == "✓"
    PreferenceChoiceCard(theme, selected, !control.disabled,
        modifier.semantics(mergeDescendants = true) { contentDescription = control.title }, stageGrid = layout.style.tone == "stage-grid-choice",
        onClick = { action(TySettingEvent.action(control.action), "", 0.0) }) {
        val labelTheme = if (selected) theme.copy(text = if(layout.style.tone == "stage-grid-choice") LocalInterfacePalette.current.choiceInk else theme.accent) else theme
        if (layout.children.isEmpty()) Text(control.title)
        layout.children.forEach { content ->
            // Keep the declared label, icon and any existing help text. Sibling lines
            // of copy stack vertically, while icons stay beside their label.
            val stack = content.children.size > 1 && content.children.all { it.kind == "column" }
            val centered = content.copy(
                kind = if (stack) "column" else content.kind,
                style = content.style.copy(center = true, align = "center"),
            )
            SettingsLayoutView(centered, controls, labelTheme, action, compact = true)
        }
    }
}
