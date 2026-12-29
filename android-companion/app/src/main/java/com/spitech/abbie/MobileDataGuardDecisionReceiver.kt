package com.spitech.abbie

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/** Persists the user's per-app decision and reapplies the firewall allow-list. */
class MobileDataGuardDecisionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val appPackage = intent?.getStringExtra(EXTRA_PACKAGE)?.takeIf { it.isNotBlank() } ?: return
        val allow = intent.action == ACTION_ALLOW
        if (!allow && intent.action != ACTION_BLOCK) return

        val prefs = context.getSharedPreferences(MobileDataGuardService.PREFS, Context.MODE_PRIVATE)
        val decided = prefs.getStringSet(MobileDataGuardService.KEY_DECIDED_PACKAGES, emptySet())
            .orEmpty().toMutableSet().apply { add(appPackage) }
        val allowed = prefs.getStringSet(MobileDataGuardService.KEY_ALLOWED_PACKAGES, emptySet())
            .orEmpty().toMutableSet().apply {
                if (allow) add(appPackage) else remove(appPackage)
            }
        prefs.edit()
            .putStringSet(MobileDataGuardService.KEY_DECIDED_PACKAGES, decided)
            .putStringSet(MobileDataGuardService.KEY_ALLOWED_PACKAGES, allowed)
            .apply()

        if (prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)) {
            val serviceIntent = Intent(context, MobileDataGuardService::class.java)
                .setAction(MobileDataGuardService.ACTION_RECONFIGURE_IF_NEEDED)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(serviceIntent)
            else context.startService(serviceIntent)
        }
    }

    companion object {
        const val ACTION_ALLOW = "com.spitech.abbie.guard.APP_ALLOW"
        const val ACTION_BLOCK = "com.spitech.abbie.guard.APP_BLOCK"
        const val EXTRA_PACKAGE = "app_package"
    }
}
