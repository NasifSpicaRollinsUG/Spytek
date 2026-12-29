package com.spitech.abbie

import org.junit.Assert.assertEquals
import org.junit.Test

class FloatingAuraCounterPolicyTest {
    @Test fun normalCounterGrowthIsCounted() {
        assertEquals(500L, FloatingAuraDataPlan.counterDelta(1_000L, 1_500L))
    }

    @Test fun firstSampleEstablishesBaselineWithoutCountingLifetimeTraffic() {
        assertEquals(0L, FloatingAuraDataPlan.counterDelta(-1L, 9_000L))
    }

    @Test fun mobileDataToggleOrCounterRollbackDoesNotCreateNegativeOrInflatedUsage() {
        assertEquals(0L, FloatingAuraDataPlan.counterDelta(8_000L, 0L))
        assertEquals(0L, FloatingAuraDataPlan.counterDelta(8_000L, 20_000L, forceRebase = true))
    }

    @Test fun laterGrowthAfterRebaselineIsCountedFromNewCheckpoint() {
        assertEquals(250L, FloatingAuraDataPlan.counterDelta(400L, 650L))
    }

    @Test fun unavailableSampleDoesNotForceHistoricalRecoveryOrDestroyBaseline() {
        assertEquals(0L, FloatingAuraDataPlan.counterDelta(8_000L, -1L))
        // The caller retains 8,000 as the last valid baseline while unavailable.
        assertEquals(500L, FloatingAuraDataPlan.counterDelta(8_000L, 8_500L))
    }

    @Test fun rebootStartsANewCounterEpochWithoutAddingTheNewBootCounterToTheOldOne() {
        assertEquals(0L, FloatingAuraDataPlan.counterDeltaForBoot(90_000L, 250L, 14, 15))
        assertEquals(350L, FloatingAuraDataPlan.counterDeltaForBoot(250L, 600L, 15, 15))
    }

    @Test fun rollbackWithinSameBootDoesNotCreateForwardJump() {
        assertEquals(0L, FloatingAuraDataPlan.counterDeltaForBoot(90_000L, 250L, 15, 15))
        assertEquals(150L, FloatingAuraDataPlan.counterDeltaForBoot(250L, 400L, 15, 15))
    }

    @Test fun newBundleDoesNotInheritUsageBeforeItsFirstValidSample() {
        assertEquals(0L, FloatingAuraDataPlan.bundleDelta(20_000L, baselinePending = true))
        assertEquals(20_000L, FloatingAuraDataPlan.bundleDelta(20_000L, baselinePending = false))
    }

    @Test fun legacyCheckpointWithoutBootIdentityIsRebasedOnceAfterUpgrade() {
        assertEquals(0L, FloatingAuraDataPlan.counterDeltaForBoot(90_000L, 92_000L, Int.MIN_VALUE, 15))
        assertEquals(500L, FloatingAuraDataPlan.counterDeltaForBoot(92_000L, 92_500L, 15, 15))
    }

    @Test fun unknownBootCountStillRejectsCounterRollback() {
        assertEquals(0L, FloatingAuraDataPlan.counterDeltaForBoot(90_000L, 250L, -1, -1))
    }
}
