package com.spitech.abbie

/**
 * Pure scale and learning rules for the Battery dashboard.
 * These functions keep gauge normalization independent from Android services.
 */
internal object BatteryGaugeCalibration {
    fun fractionOfFull(value: Double?, fullScale: Double): Float? {
        if (value == null || !value.isFinite() || !fullScale.isFinite() || fullScale <= 0.0) return null
        return (value / fullScale).coerceIn(0.0, 1.0).toFloat()
    }

    fun voltageFraction(voltageMv: Double?, fullScaleMv: Int, minimumMv: Int = 3000): Float? {
        if (voltageMv == null || !voltageMv.isFinite() || fullScaleMv <= minimumMv) return null
        return ((voltageMv - minimumMv) / (fullScaleMv - minimumMv).toDouble())
            .coerceIn(0.0, 1.0).toFloat()
    }

    /** Android reports battery current in microamps; positive is charge, negative is discharge. */
    fun bipolarCurrentFraction(currentMicroAmps: Double?, maxMagnitudeMicroAmps: Double = 2_000_000.0): Float? {
        if (currentMicroAmps == null || !currentMicroAmps.isFinite() ||
            !maxMagnitudeMicroAmps.isFinite() || maxMagnitudeMicroAmps <= 0.0) return null
        return (0.5 + currentMicroAmps / (2.0 * maxMagnitudeMicroAmps)).coerceIn(0.0, 1.0).toFloat()
    }

    /** Learn the magnitude from actual charge/discharge peaks, with headroom on both sides. */
    fun nextCurrentMagnitudeScale(currentMicroAmps: Double?, previousScaleMicroAmps: Double?): Double? {
        if (currentMicroAmps == null || !currentMicroAmps.isFinite()) return previousScaleMicroAmps
        val magnitude = kotlin.math.abs(currentMicroAmps)
        if (magnitude < 100_000.0 || magnitude > 5_000_000.0) return previousScaleMicroAmps
        val candidate = (magnitude * 1.15).coerceIn(1_000_000.0, 5_000_000.0)
        return if (previousScaleMicroAmps == null) candidate
        else maxOf(previousScaleMicroAmps, candidate).coerceIn(1_000_000.0, 5_000_000.0)
    }

    fun plausibleFullChargeMah(value: Int?): Int? = value?.takeIf { it in 2500..6000 }
    fun plausibleFullEnergyWh(value: Double?): Double? =
        value?.takeIf { it.isFinite() && it in 8.0..25.0 }
    fun plausibleFullVoltageMv(value: Int?): Int? = value?.takeIf { it in 4000..5000 }

    /**
     * Learn a charging-power dial ceiling from the first valid observed charge rate,
     * then only expand it. The 15% headroom prevents normal peaks from pinning the dial.
     */
    fun nextChargePowerScale(observedPowerW: Double?, previousScaleW: Double?): Double? {
        if (observedPowerW == null || !observedPowerW.isFinite() || observedPowerW !in 1.0..30.0) {
            return previousScaleW
        }
        val candidate = (observedPowerW * 1.15).coerceIn(5.0, 30.0)
        return if (previousScaleW == null) candidate else maxOf(previousScaleW, candidate).coerceIn(5.0, 30.0)
    }
}
