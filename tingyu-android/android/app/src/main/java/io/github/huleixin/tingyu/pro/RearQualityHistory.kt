package io.github.huleixin.tingyu.pro

/** Compatibility for the personal beta while the production membership API is on its old schema. */
internal object RearQualityHistory {
    // The beta cohort closes at the start of this implementation. Production uses the configured server cutoff.
    const val betaCutoff = 1796607900000L
    private val formalTypes = setOf("monthly", "yearly", "lifetime", "full_monthly", "full_yearly", "full_lifetime")
    fun qualifies(type: String, scope: String, redeemedAt: Long): Boolean =
        type in formalTypes && scope in setOf("sound_pro", "full_pro") && redeemedAt in 1 until betaCutoff
}
