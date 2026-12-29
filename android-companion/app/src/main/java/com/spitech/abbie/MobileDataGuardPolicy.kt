package com.spitech.abbie

/** Pure allow-list and command policy shared by the VPN service and unit tests. */
internal object MobileDataGuardPolicy {
    // Keep Android's permission/settings surfaces reachable so users can grant access
    // and recover the firewall without first approving the Settings app.
    val essentialSystemPackages = setOf(
        "com.android.settings",
        "com.google.android.permissioncontroller",
        "com.android.permissioncontroller",
        "com.android.packageinstaller"
    )

    fun effectiveAllowedPackages(
        allowedPackages: Set<String>,
        quotaBlocked: Boolean,
        dataSaverEnabled: Boolean = false,
        foregroundPackage: String? = null
    ): Set<String> = when {
        quotaBlocked -> emptySet()
        dataSaverEnabled -> if (foregroundPackage != null && foregroundPackage in allowedPackages) setOf(foregroundPackage) else emptySet()
        else -> allowedPackages
    }

    /** Rebuild only when the desired app exclusions differ from the installed tunnel. */
    fun shouldRebuildTunnel(
        tunnelActive: Boolean,
        appliedAllowedPackages: Set<String>?,
        requestedAllowedPackages: Set<String>
    ): Boolean = !tunnelActive || appliedAllowedPackages != requestedAllowedPackages

    fun excludedFromVpn(allowedPackages: Set<String>, ownPackage: String): Set<String> =
        allowedPackages + ownPackage + essentialSystemPackages

    fun shouldBeBlocked(packageName: String, allowedPackages: Set<String>, ownPackage: String): Boolean =
        packageName != ownPackage &&
            packageName !in essentialSystemPackages &&
            packageName !in allowedPackages

    /** Reconfigure may rebuild a tunnel only while the persisted user request remains ON. */
    fun shouldEstablishForCommand(
        explicitEnable: Boolean,
        reconfigure: Boolean,
        firewallRequested: Boolean
    ): Boolean = explicitEnable || (reconfigure && firewallRequested)
}
