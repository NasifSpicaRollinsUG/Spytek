package com.spitech.abbie

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MobileDataQuotaPolicyTest {
    @Test fun acceptsOrderedWarningOveruseAndEndLimits() {
        assertTrue(MobileDataQuotaPolicy.isValidThresholds(80, 100, 110))
    }

    @Test fun rejectsThresholdsThatAreEqualOrOutOfOrder() {
        assertFalse(MobileDataQuotaPolicy.isValidThresholds(100, 100, 110))
        assertFalse(MobileDataQuotaPolicy.isValidThresholds(80, 70, 110))
        assertFalse(MobileDataQuotaPolicy.isValidThresholds(80, 100, 99))
        assertFalse(MobileDataQuotaPolicy.isValidThresholds(null, 100, 110))
    }

    @Test fun limitIsReachedAtOrAboveConfiguredPercentage() {
        assertFalse(MobileDataQuotaPolicy.hasReached(79L, 100L, 80))
        assertTrue(MobileDataQuotaPolicy.hasReached(80L, 100L, 80))
        assertTrue(MobileDataQuotaPolicy.hasReached(125L, 100L, 110))
    }

    @Test fun missingAllowanceDoesNotTriggerAnEndLimit() {
        assertFalse(MobileDataQuotaPolicy.hasReached(100L, 0L, 80))
    }
}
