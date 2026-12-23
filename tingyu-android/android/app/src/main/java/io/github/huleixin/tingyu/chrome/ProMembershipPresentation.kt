package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import org.json.JSONObject

/** A display-only projection. It never writes, grants or extends a capability. */
internal enum class ProMembershipStatus { PERMANENT, ACTIVE_TERM, NOT_OPEN, EXPIRED, PARTIAL, UNKNOWN }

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
    val full = account.hasUnifiedPro(now)
    val sound = account.isCurrentlyPro(now) || full
    val hifi = account.isCurrentlyHifiPro(now) || full
    val rear = account.hasRearQuality(now) || full
    val stage = account.hasStagePro(now) || full
    val grant = account.unifiedProGrant
    val permanent = account.hasUnifiedPro(now) && grant?.lifetime == true
    val limited = account.hasUnifiedPro(now) && grant?.lifetime == false
    val knownExpired = grant?.expiresAtMs?.let { it in 1..now } == true ||
        (bound && (account.proExpiresAtMs in 1..now || account.hifiExpiresAtMs in 1..now ||
            account.rearQualityExpiresAtMs in 1..now || account.stageProExpiresAtMs in 1..now))
    val status = when {
        permanent -> ProMembershipStatus.PERMANENT
        limited -> ProMembershipStatus.ACTIVE_TERM
        !bound -> ProMembershipStatus.NOT_OPEN
        grant == null || !grant.fresh(now) -> ProMembershipStatus.UNKNOWN
        sound || hifi || rear || stage -> ProMembershipStatus.PARTIAL
        knownExpired -> ProMembershipStatus.EXPIRED
        else -> ProMembershipStatus.NOT_OPEN
    }
    val combo = status == ProMembershipStatus.PERMANENT || status == ProMembershipStatus.ACTIVE_TERM
    val featureSources = listOf(
        ProMembershipFeature("高级音效", sound, when {
            !sound -> "未开通"
            combo -> "听屿 Pro"
            account.entitlementSource == "promo_trial" -> "活动试用"
            account.entitlementSource == "internal_test" -> "测试授权"
            else -> "原有音效权益"
        }),
        ProMembershipFeature("Hi-Fi 输出", hifi, when {
            !hifi -> "未开通"
            combo -> "听屿 Pro"
            account.isInternalTester || account.hifiSource == "internal_test" -> "测试授权"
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
    return ProMembershipView(status, if (limited && !permanent) grant?.expiresAtMs ?: 0L else 0L, featureSources)
}
