package io.github.huleixin.tingyu.pro

internal data class StageComboReceipt(val type: String, val scope: String, val redeemedAt: Long, val days: Int)

internal fun stageComboExpiry(receipts: List<StageComboReceipt>, now: Long = System.currentTimeMillis()): Long {
    var expiry = 0L
    val types = setOf("full_lifetime", "full_yearly", "full_monthly", "full_trial")
    for (receipt in receipts.sortedBy { it.redeemedAt }) {
        if (receipt.scope != "full_pro" || receipt.type !in types ||
            receipt.redeemedAt !in 1..now || receipt.days !in 0..3650) continue
        if (receipt.type == "full_lifetime" || receipt.days == 0) return -1L
        expiry = maxOf(expiry, receipt.redeemedAt) + receipt.days * 86_400_000L
    }
    return expiry
}
