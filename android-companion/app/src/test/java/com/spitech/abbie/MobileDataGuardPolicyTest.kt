package com.spitech.abbie

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MobileDataGuardPolicyTest {
    @Test fun emptyAllowListBlocksThirdPartyAppsByDefault() {
        assertTrue(MobileDataGuardPolicy.shouldBeBlocked("com.example.mail", emptySet(), "com.spitech.abbie"))
    }

    @Test fun selectedAppsBypassTheFirewall() {
        val allow = setOf("com.example.mail", "com.example.maps")
        assertFalse(MobileDataGuardPolicy.shouldBeBlocked("com.example.mail", allow, "com.spitech.abbie"))
        assertTrue(MobileDataGuardPolicy.shouldBeBlocked("com.example.video", allow, "com.spitech.abbie"))
    }

    @Test fun abbieAndAndroidPermissionSettingsAreAlwaysReachable() {
        assertFalse(MobileDataGuardPolicy.shouldBeBlocked("com.spitech.abbie", emptySet(), "com.spitech.abbie"))
        assertFalse(MobileDataGuardPolicy.shouldBeBlocked("com.android.settings", emptySet(), "com.spitech.abbie"))
        assertEquals(
            setOf("com.example.mail", "com.spitech.abbie") + MobileDataGuardPolicy.essentialSystemPackages,
            MobileDataGuardPolicy.excludedFromVpn(setOf("com.example.mail"), "com.spitech.abbie")
        )
    }

    @Test fun serviceRestartNeverResurrectsFirewallWithoutExplicitEnable() {
        assertFalse(MobileDataGuardPolicy.shouldEstablishForCommand(
            explicitEnable = false, reconfigure = false, firewallRequested = false
        ))
        assertFalse(MobileDataGuardPolicy.shouldEstablishForCommand(
            explicitEnable = false, reconfigure = true, firewallRequested = false
        ))
    }

    @Test fun allowListReconfigurationRecoversARequestedTunnelEvenAfterServiceRestart() {
        assertTrue(MobileDataGuardPolicy.shouldEstablishForCommand(
            explicitEnable = false, reconfigure = true, firewallRequested = true
        ))
        assertTrue(MobileDataGuardPolicy.shouldEstablishForCommand(
            explicitEnable = true, reconfigure = false, firewallRequested = false
        ))
    }
    @Test fun timelinePolicyMatchesQuotaDataSaverAndEssentialSystemRouting() {
        val configured = setOf("com.example.mail")
        val quotaAllowed = MobileDataGuardPolicy.effectiveAllowedPackages(configured, quotaBlocked = true)
        assertTrue(MobileDataGuardPolicy.shouldBeBlocked("com.example.mail", quotaAllowed, "com.spitech.abbie"))
        assertFalse(MobileDataGuardPolicy.shouldBeBlocked("com.android.settings", quotaAllowed, "com.spitech.abbie"))

        val saverAllowed = MobileDataGuardPolicy.effectiveAllowedPackages(
            configured, quotaBlocked = false, dataSaverEnabled = true,
            foregroundPackage = "com.example.mail"
        )
        assertFalse(MobileDataGuardPolicy.shouldBeBlocked("com.example.mail", saverAllowed, "com.spitech.abbie"))
        assertTrue(MobileDataGuardPolicy.shouldBeBlocked("com.example.maps", saverAllowed, "com.spitech.abbie"))
        assertFalse(MobileDataGuardPolicy.shouldBeBlocked("com.google.android.permissioncontroller", saverAllowed, "com.spitech.abbie"))
    }

    @Test fun unchangedPolicyKeepsAnActiveTunnelWithoutRebuilding() {
        assertFalse(MobileDataGuardPolicy.shouldRebuildTunnel(
            tunnelActive = true,
            appliedAllowedPackages = setOf("com.example.mail"),
            requestedAllowedPackages = setOf("com.example.mail")
        ))
        assertFalse(MobileDataGuardPolicy.shouldRebuildTunnel(
            tunnelActive = true,
            appliedAllowedPackages = emptySet(),
            requestedAllowedPackages = emptySet()
        ))
    }

    @Test fun changedPolicyOrMissingTunnelRequiresARebuild() {
        assertTrue(MobileDataGuardPolicy.shouldRebuildTunnel(
            tunnelActive = true,
            appliedAllowedPackages = setOf("com.example.mail"),
            requestedAllowedPackages = setOf("com.example.maps")
        ))
        assertTrue(MobileDataGuardPolicy.shouldRebuildTunnel(
            tunnelActive = true,
            appliedAllowedPackages = emptySet(),
            requestedAllowedPackages = setOf("com.example.mail")
        ))
        assertTrue(MobileDataGuardPolicy.shouldRebuildTunnel(
            tunnelActive = false,
            appliedAllowedPackages = emptySet(),
            requestedAllowedPackages = emptySet()
        ))
        assertTrue(MobileDataGuardPolicy.shouldRebuildTunnel(
            tunnelActive = false,
            appliedAllowedPackages = null,
            requestedAllowedPackages = emptySet()
        ))
    }

    @Test fun quotaEndLimitOverridesEveryThirdPartyAllowListEntry() {
        val previouslyAllowed = setOf("com.example.mail", "com.example.maps")
        assertEquals(emptySet<String>(), MobileDataGuardPolicy.effectiveAllowedPackages(previouslyAllowed, quotaBlocked = true))
        assertEquals(previouslyAllowed, MobileDataGuardPolicy.effectiveAllowedPackages(previouslyAllowed, quotaBlocked = false))
    }

}
