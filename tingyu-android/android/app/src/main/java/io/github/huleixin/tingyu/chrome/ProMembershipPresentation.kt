package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import org.json.JSONObject

/** A display-only projection. It never writes, grants or extends a capability. */
internal enum class ProMembershipStatus { PERMANENT, ACTIVE_TERM, NOT_OPEN, EXPIRED, PARTIAL }

internal data class ProMembershipFeature(val title: String, val active: Boolean, val source: String)

internal data class ProMembershipView(
    val status: ProMembershipStatus,
    val expiresAt: Long,
    val features: List<ProMembershipFeature>,
)

internal data class ProMembershipReceipt(
    val id: String,
    val type: String,
    val scope: String,
    val redeemedAt: Long,
    val durationDays: Int,
    val rearQualityIncluded: Boolean = false,
    val productId: String = "",
) {
    companion object {
        /** Only consume rows returned by the existing authenticated redemption APIs. */
        fun read(raw: JSONObject?): ProMembershipReceipt? {
            if (raw == null || raw.optString("id").isBlank() || raw.optLong("redeemedAt") <= 0L) return null
            if (raw.has("result") && raw.optString("result") != "redeemed") return null
            return ProMembershipReceipt(
                raw.optString("id"), raw.optString("cardType"), raw.optString("entitlementScope"),
                raw.optLong("redeemedAt"), raw.optInt("durationDays", -1),
                raw.optBoolean("rearQualityIncluded"), raw.optString("productId"),
            )
        }
    }
}

private val fullTermTypes = setOf("full_monthly", "full_yearly")
private const val dayMs = 86_400_000L

/** [receipts] must be from the currently bound account; its device credential gates all combo interpretations. */
internal fun resolveProMembership(
    account: ProEntitlementRecord,
    receipts: List<ProMembershipReceipt>,
    now: Long = System.currentTimeMillis(),
): ProMembershipView {
    val bound = account.accountId.isNotBlank() && account.deviceToken.isNotBlank()
    val history = if (bound) receipts.asSequence()
        .filter { it.id.isNotBlank() && it.redeemedAt in 1..now }
        .distinctBy { it.id }.sortedBy { it.redeemedAt }.toList() else emptyList()
    val sound = account.isCurrentlyPro(now)
    val hifi = account.isCurrentlyHifiPro(now)
    val rear = account.hasRearQuality(now)
    val stage = account.hasStagePro(now)
    val genuineLifetime = history.any { it.scope == "full_pro" && it.type == "full_lifetime" }
    val genuineTerm = history.filter { row ->
        row.scope == "full_pro" && row.durationDays in 1..3650 &&
            (row.type in fullTermTypes || (row.type == "full_trial" && row.rearQualityIncluded))
    }.fold(0L) { last, row ->
        val base = maxOf(last, row.redeemedAt)
        val added = dayMs * row.durationDays
        if (base <= Long.MAX_VALUE - added) base + added else last
    }
    // The signed account snapshot remains authoritative: history proves what was bought,
    // but must not override an expired/revoked status or extend a finite active grant.
    val permanent = genuineLifetime && bound && sound && hifi && account.isLifetime &&
        account.hifiProActive && account.hifiIsLifetime
    val termLimit = listOf(
        genuineTerm,
        account.proExpiresAtMs.takeIf { !account.isLifetime && it > 0L } ?: Long.MAX_VALUE,
        account.hifiExpiresAtMs.takeIf { !account.hifiIsLifetime && it > 0L } ?: Long.MAX_VALUE,
    ).minOrNull() ?: 0L
    val limited = bound && sound && hifi && account.hifiProActive && genuineTerm > now && termLimit > now
    val knownExpired = genuineTerm in 1..now ||
        (bound && (account.proExpiresAtMs in 1..now || account.hifiExpiresAtMs in 1..now ||
            account.rearQualityExpiresAtMs in 1..now || account.stageProExpiresAtMs in 1..now ||
            account.promoExpiresAtMs in 1..now)) ||
        history.any {
            it.scope in setOf("sound_pro", "hifi_pro", "stage_pro") &&
                it.type !in setOf("ai_topup", "internal_test", "lifetime", "hifi_lifetime", "stage_lifetime") &&
                it.durationDays in 1..3650 && now - it.redeemedAt >= dayMs * it.durationDays
        }
    val status = when {
        permanent -> ProMembershipStatus.PERMANENT
        limited -> ProMembershipStatus.ACTIVE_TERM
        sound || hifi || rear || stage -> ProMembershipStatus.PARTIAL
        knownExpired -> ProMembershipStatus.EXPIRED
        else -> ProMembershipStatus.NOT_OPEN
    }
    val combo = status == ProMembershipStatus.PERMANENT || status == ProMembershipStatus.ACTIVE_TERM
    val featureSources = listOf(
        ProMembershipFeature("高级音效", sound, when {
            !sound -> "未开通"
            account.entitlementSource == "promo_trial" -> "活动试用"
            account.entitlementSource == "internal_test" -> "测试授权"
            combo -> "听屿 Pro"
            else -> "原有音效权益"
        }),
        ProMembershipFeature("Hi-Fi 输出", hifi, when {
            !hifi -> "未开通"
            account.isInternalTester || account.hifiSource == "internal_test" -> "测试授权"
            account.hifiSource == "full_pro" || combo -> "听屿 Pro"
            else -> "原有 Hi-Fi 权益"
        }),
        ProMembershipFeature("背屏画质", rear, when {
            !rear -> "未开通"
            account.rearQualitySource.startsWith("legacy") -> "原有赠送权益"
            account.rearQualitySource == "bundle" -> "听屿 Pro"
            else -> "原有背屏画质权益"
        }),
        ProMembershipFeature("舞台工坊", stage, when {
            !stage -> "未开通"
            combo -> "听屿 Pro"
            history.any { it.scope == "stage_pro" && it.type in setOf("stage_trial", "stage_lifetime") } -> "测试授权"
            else -> "原有舞台权益"
        }),
    )
    return ProMembershipView(status, if (limited && !permanent) termLimit else 0L, featureSources)
}
