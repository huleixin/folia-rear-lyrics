package io.github.huleixin.tingyu.chrome

import android.content.Context
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date

internal data class ProProduct(val id: String, val group: String, val title: String, val description: String,
    val spec: String, val priceCents: Int, val aiCalls: Int) {
    val price: String get() = "¥" + java.math.BigDecimal.valueOf(priceCents.toLong(), 2).toPlainString()
    val orderTitle: String get() = "$title · $spec"
    val applicationRemark: String get() = "${if (title.startsWith("听屿")) title else "听屿 $title"} ${if (spec == "永久") "永久卡" else spec} $price"

    fun owned(account: ProEntitlementRecord): Boolean {
        val sound = account.isCurrentlyPro() && account.isLifetime
        val hifi = account.isCurrentlyHifiPro() && (account.hifiIsLifetime || account.isInternalTester)
        return when (group) {
            "stage" -> account.hasStagePro() && account.stageProExpiresAtMs == -1L
            "rear" -> account.hasPermanentRearQuality()
            "sound" -> sound
            "hifi" -> hifi
            "full" -> sound && hifi && account.hasPermanentRearQuality() && account.hasStagePro() && account.stageProExpiresAtMs == -1L
            else -> false
        }
    }
}

internal data class ProPurchaseChannel(val afdianUrl: String = "", val enabled: Boolean = true)

internal data class ProCatalog(
    val products: List<ProProduct>,
    val qq: String,
    val channels: Map<String, ProPurchaseChannel> = emptyMap(),
) {
    fun product(id: String) = products.firstOrNull { it.id == id }

    fun sections(account: ProEntitlementRecord, requestedId: String): ProPurchaseSections {
        // Legacy requests enter the unified membership shop. AI top-ups have their own entry.
        val requestedGroup = if (product(requestedId)?.group == "ai") "ai" else "full"
        val groups = products.filter { it.group == requestedGroup && it.id != "stage-pro" }
            .groupBy(ProProduct::group).map { (kind, options) ->
            val active = when (kind) {
                "full" -> account.isCurrentlyPro() && account.isCurrentlyHifiPro() && account.hasRearQuality() && account.hasStagePro()
                else -> false
            }
            val permanent = options.first().owned(account)
            val ends = when (kind) {
                "full" -> listOf(
                    if (account.isLifetime) 0L else account.proExpiresAtMs,
                    if (account.hifiIsLifetime) 0L else account.hifiExpiresAtMs,
                    account.rearQualityExpiresAtMs, account.stageProExpiresAtMs,
                ).filter { it > 0L }.minOrNull() ?: 0L
                else -> 0L
            }
            val gifted = false
            val status = when {
                gifted -> "已获赠 · 永久"
                permanent -> "已解锁 · 永久"
                active && ends > 0L -> "有效至 ${DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(ends))}"
                active -> "当前有效"
                else -> null
            }
            ProPurchaseGroup(kind, if (kind == "ai") options.sortedBy(ProProduct::aiCalls) else options,
                active, permanent, status, gifted, channels[kind] ?: ProPurchaseChannel())
        }
        val available = groups.filterNot(ProPurchaseGroup::permanent)
        return ProPurchaseSections(available, groups.filter(ProPurchaseGroup::permanent))
    }

    companion object {
        fun bundled(context: Context) = context.assets.open("pro-products.json").bufferedReader().use {
            parse(JSONObject(it.readText())) ?: ProCatalog(emptyList(), "")
        }

        private val itemLink = Regex("https://(?:www\\.)?(?:afdian\\.com|ifdian\\.net)/item/[a-f0-9]{32}/?", RegexOption.IGNORE_CASE)
        private val qqFormat = Regex("[0-9]{5,16}")

        fun parse(payload: JSONObject?, fallback: ProCatalog? = null): ProCatalog? {
            val rows = payload?.optJSONArray("products") ?: return null
            val products = (0 until rows.length()).mapNotNull { index ->
                val item = rows.optJSONObject(index) ?: return@mapNotNull null
                val id = item.optString("id")
                val price = item.optInt("priceCents")
                if (id.isBlank() || price <= 0) return@mapNotNull null
                val group = item.optString("group")
                ProProduct(id, group, if (group == "full") "听屿 Pro" else item.optString("title"),
                    if (group == "full") "包含高级音效、Hi-Fi 输出、背屏画质和舞台工坊" else item.optString("description"),
                    item.optString("spec"), price, item.optInt("aiCalls"))
            }
            if (products.isEmpty()) return null
            val contacts = payload.optJSONObject("contacts")
            val qq = if (contacts?.has("qq") == true) contacts.optString("qq").trim().takeIf(qqFormat::matches).orEmpty()
                else fallback?.qq.orEmpty()
            val groups = payload.optJSONObject("groups")
            val channels = products.map(ProProduct::group).distinct().associateWith { kind ->
                val previous = fallback?.channels?.get(kind) ?: ProPurchaseChannel(enabled = kind != "stage")
                val row = groups?.optJSONObject(kind) ?: return@associateWith previous
                val preferredUrl = row.optString("purchaseUrl").trim().takeIf(itemLink::matches)
                val url = preferredUrl ?: if (row.has("afdianUrl")) {
                    row.optString("afdianUrl").trim().takeIf(itemLink::matches).orEmpty()
                } else previous.afdianUrl
                ProPurchaseChannel(url, row.optBoolean("enabled", previous.enabled))
            }
            return ProCatalog(products.distinctBy { it.id }, qq, channels)
        }
    }
}

internal data class ProPurchaseGroup(
    val kind: String,
    val options: List<ProProduct>,
    val active: Boolean,
    val permanent: Boolean,
    val status: String?,
    val gifted: Boolean,
    val channel: ProPurchaseChannel,
) {
    val title: String get() = options.first().title
    val description: String get() = options.first().description
}

internal data class ProPurchaseSections(val available: List<ProPurchaseGroup>, val owned: List<ProPurchaseGroup>)
