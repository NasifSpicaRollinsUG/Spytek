package com.spitech.abbie

import org.junit.Assert.assertEquals
import org.junit.Test

class MobileDataGuardPolicyDataSaverTest {
    @Test fun saverAllowsOnlyTheApprovedForegroundPackage() {
        val approved = setOf("com.example.mail", "com.example.maps")
        assertEquals(
            setOf("com.example.mail"),
            MobileDataGuardPolicy.effectiveAllowedPackages(
                approved, quotaBlocked = false, dataSaverEnabled = true,
                foregroundPackage = "com.example.mail"
            )
        )
    }

    @Test fun saverBlocksWhenNoApprovedAppIsForeground() {
        val approved = setOf("com.example.mail")
        assertEquals(
            emptySet<String>(),
            MobileDataGuardPolicy.effectiveAllowedPackages(
                approved, quotaBlocked = false, dataSaverEnabled = true,
                foregroundPackage = null
            )
        )
        assertEquals(
            emptySet<String>(),
            MobileDataGuardPolicy.effectiveAllowedPackages(
                approved, quotaBlocked = false, dataSaverEnabled = true,
                foregroundPackage = "com.example.video"
            )
        )
    }

    @Test fun quotaLimitOverridesSaverForegroundAllowance() {
        assertEquals(
            emptySet<String>(),
            MobileDataGuardPolicy.effectiveAllowedPackages(
                setOf("com.example.mail"), quotaBlocked = true,
                dataSaverEnabled = true, foregroundPackage = "com.example.mail"
            )
        )
    }
}
