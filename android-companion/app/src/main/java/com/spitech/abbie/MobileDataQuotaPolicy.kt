package com.spitech.abbie

/** Pure validation and threshold math for the monthly mobile-data guard. */
internal object MobileDataQuotaPolicy {
    fun isValidThresholds(warning: Int?, overuse: Int?, end: Int?): Boolean {
        if (warning == null || overuse == null || end == null) return false
        return warning in 1..999 && overuse in (warning + 1)..1000 && end in (overuse + 1)..2000
    }

    fun hasReached(usedBytes: Long, allowanceBytes: Long, thresholdPercent: Int): Boolean {
        if (allowanceBytes <= 0L || usedBytes < 0L || thresholdPercent <= 0) return false
        return usedBytes.toDouble() * 100.0 / allowanceBytes.toDouble() >= thresholdPercent.toDouble()
    }
}
