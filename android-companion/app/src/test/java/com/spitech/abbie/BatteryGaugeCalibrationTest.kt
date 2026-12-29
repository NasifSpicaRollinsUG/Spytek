package com.spitech.abbie

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BatteryGaugeCalibrationTest {
    @Test
    fun currentGaugeUsesZeroAsItsMidpointAndBothDirections() {
        assertEquals(0.5f, BatteryGaugeCalibration.bipolarCurrentFraction(0.0)!!, 0.0001f)
        assertEquals(1.0f, BatteryGaugeCalibration.bipolarCurrentFraction(2_000_000.0)!!, 0.0001f)
        assertEquals(0.0f, BatteryGaugeCalibration.bipolarCurrentFraction(-2_000_000.0)!!, 0.0001f)
        assertEquals(1.0f, BatteryGaugeCalibration.bipolarCurrentFraction(3_000_000.0)!!, 0.0001f)
        assertEquals(1.0f, BatteryGaugeCalibration.bipolarCurrentFraction(3_000_000.0, 1_500_000.0)!!, 0.0001f)
        assertNull(BatteryGaugeCalibration.bipolarCurrentFraction(null))
    }

    @Test
    fun currentMagnitudeScaleLearnsBothDirectionPeaksWithHeadroom() {
        assertEquals(2_300_000.0, BatteryGaugeCalibration.nextCurrentMagnitudeScale(-2_000_000.0, null)!!, 0.1)
        assertEquals(3_450_000.0, BatteryGaugeCalibration.nextCurrentMagnitudeScale(3_000_000.0, 2_300_000.0)!!, 0.1)
        assertEquals(3_450_000.0, BatteryGaugeCalibration.nextCurrentMagnitudeScale(1_000_000.0, 3_450_000.0)!!, 0.1)
        assertEquals(3_450_000.0, BatteryGaugeCalibration.nextCurrentMagnitudeScale(Double.NaN, 3_450_000.0)!!, 0.1)
    }

    @Test
    fun remainingChargeAndEnergyReachFullAtTheirLearnedReferences() {
        assertEquals(1.0f, BatteryGaugeCalibration.fractionOfFull(4000.0, 4000.0)!!, 0.0001f)
        assertEquals(0.5f, BatteryGaugeCalibration.fractionOfFull(2000.0, 4000.0)!!, 0.0001f)
        assertEquals(1.0f, BatteryGaugeCalibration.fractionOfFull(15.4, 15.4)!!, 0.0001f)
        assertNull(BatteryGaugeCalibration.fractionOfFull(null, 4000.0))
        assertNull(BatteryGaugeCalibration.fractionOfFull(100.0, 0.0))
    }

    @Test
    fun fullChargeLearningRejectsUnavailableAndImplausibleValues() {
        assertEquals(4000, BatteryGaugeCalibration.plausibleFullChargeMah(4000))
        assertNull(BatteryGaugeCalibration.plausibleFullChargeMah(-1))
        assertNull(BatteryGaugeCalibration.plausibleFullChargeMah(9000))
        assertEquals(15.4, BatteryGaugeCalibration.plausibleFullEnergyWh(15.4)!!, 0.0001)
        assertNull(BatteryGaugeCalibration.plausibleFullEnergyWh(Double.NaN))
        assertNull(BatteryGaugeCalibration.plausibleFullEnergyWh(40.0))
        assertEquals(4400, BatteryGaugeCalibration.plausibleFullVoltageMv(4400))
        assertNull(BatteryGaugeCalibration.plausibleFullVoltageMv(0))
    }

    @Test
    fun chargingPowerScaleLearnsWithHeadroomAndOnlyExpands() {
        assertEquals(8.05, BatteryGaugeCalibration.nextChargePowerScale(7.0, null)!!, 0.0001)
        // An 8 W observation stays below the existing 10 W ceiling after headroom.
        assertEquals(10.0, BatteryGaugeCalibration.nextChargePowerScale(8.0, 10.0)!!, 0.0001)
        // A real higher peak expands the ceiling by 15%.
        assertEquals(12.65, BatteryGaugeCalibration.nextChargePowerScale(11.0, 10.0)!!, 0.0001)
        assertEquals(10.0, BatteryGaugeCalibration.nextChargePowerScale(7.0, 10.0)!!, 0.0001)
        assertEquals(10.0, BatteryGaugeCalibration.nextChargePowerScale(Double.NaN, 10.0)!!, 0.0001)
    }

    @Test
    fun voltageScaleMapsLearnedFullVoltageToTheEndOfTheDial() {
        assertEquals(1.0f, BatteryGaugeCalibration.voltageFraction(4400.0, 4400)!!, 0.0001f)
        assertEquals(0.0f, BatteryGaugeCalibration.voltageFraction(3000.0, 4400)!!, 0.0001f)
        assertNull(BatteryGaugeCalibration.voltageFraction(null, 4400))
        assertNull(BatteryGaugeCalibration.voltageFraction(4200.0, 3000))
    }
}
