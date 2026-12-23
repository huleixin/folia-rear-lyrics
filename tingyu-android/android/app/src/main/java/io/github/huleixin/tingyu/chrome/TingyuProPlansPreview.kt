package io.github.huleixin.tingyu.chrome

import android.content.Context
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.math.BigDecimal

/** A bundled proposal only. Its rows cannot be converted into purchase products or requests. */
internal data class TingyuProPreviewPlan(val term: String, val days: Int?, val priceCents: Int) {
    val title: String get() = when (term) {
        "month" -> "月卡"
        "year" -> "年卡"
        else -> "永久卡"
    }
    val duration: String get() = days?.let { "$it 天" } ?: "永久有效"
    val displayPrice: String get() = "¥" + BigDecimal.valueOf(priceCents.toLong(), 2).toPlainString()
    companion object {
        fun read(context: Context): List<TingyuProPreviewPlan> = runCatching {
            parse(context.assets.open("pro-plan-preview.json").bufferedReader(Charsets.UTF_8).use { it.readText() })
        }.getOrDefault(emptyList())

        fun parse(source: String): List<TingyuProPreviewPlan> = runCatching {
            val root = JSONObject(source)
            require(root.keys().asSequence().toSet() == setOf("schema","plans") && root.getInt("schema") == 1)
            val entries = root.getJSONArray("plans")
            require(entries.length() == 3)
            val terms = linkedMapOf("month" to 30, "year" to 365, "lifetime" to null)
            val seen = LinkedHashMap<String, TingyuProPreviewPlan>()
            for (i in 0 until entries.length()) {
                val item = entries.getJSONObject(i)
                require(item.keys().asSequence().toSet() == setOf("term","days","priceCents"))
                val term = item.getString("term")
                require(term in terms && term !in seen)
                val days: Int? = if (item.isNull("days")) null else {
                    item.get("days") as? Int ?: error("invalid days")
                }
                val cents = item.get("priceCents") as? Int ?: error("invalid price")
                require(days == terms[term] && cents in 1..100_000)
                seen[term] = TingyuProPreviewPlan(term, days, cents)
            }
            terms.keys.map(seen::getValue)
        }.getOrDefault(emptyList())
    }
}

@Composable
internal fun TingyuProPlansPreview(
    plans: List<TingyuProPreviewPlan>, theme: TyPanelTheme, onExisting: () -> Unit,
) {
    if (plans.size != 3) return
    var selection by rememberSaveable { mutableStateOf("lifetime") }
    val selected = plans.firstOrNull { it.term == selection } ?: plans.last()
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Surface(color = theme.accent.copy(alpha = .10f), shape = RoundedCornerShape(12.dp)) {
            Text("内测预览 · 暂未开售", Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                color = theme.text, style = MaterialTheme.typography.labelLarge)
        }
        Text("三种期限，功能一样", color = theme.text, style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold)
        Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            plans.forEach { plan ->
                val selectedNow = plan == selected
                val shape = RoundedCornerShape(14.dp)
                Surface(
                    modifier = Modifier.weight(1f).border(1.dp, if (selectedNow) theme.accent else theme.line, shape),
                    color = if (selectedNow) theme.accent.copy(alpha = .10f) else theme.surface,
                    shape = shape,
                ) {
                    Column(
                        Modifier.fillMaxWidth().selectable(selected = selectedNow, role = Role.RadioButton) { selection = plan.term }
                            .padding(horizontal = 4.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                        horizontalAlignment = androidx.compose.ui.Alignment.CenterHorizontally,
                    ) {
                        Text(plan.title, textAlign = TextAlign.Center, color = theme.text, style = MaterialTheme.typography.labelLarge)
                        Text(plan.displayPrice, textAlign = TextAlign.Center, color = theme.text,
                            fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                        Text(plan.duration, textAlign = TextAlign.Center, color = theme.muted,
                            style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }
        Text("高级音效、Hi-Fi 输出、背屏画质和舞台工坊。一次购买，不自动续费。",
            color = theme.muted, style = MaterialTheme.typography.bodyMedium)
        HorizontalPreviewDivider(theme)
        TextButton(onClick = onExisting, modifier = Modifier.fillMaxWidth()) {
            Text("查看原在售商品 ›", color = theme.accent)
        }
    }
}

@Composable
private fun HorizontalPreviewDivider(theme: TyPanelTheme) {
    androidx.compose.material3.HorizontalDivider(color = theme.line)
}
