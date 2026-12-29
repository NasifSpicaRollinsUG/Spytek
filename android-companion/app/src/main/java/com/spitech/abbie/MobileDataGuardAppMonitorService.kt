package com.spitech.abbie

import android.accessibilityservice.AccessibilityService
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.view.accessibility.AccessibilityEvent

/**
 * Detects the foreground app while the local firewall is active.
 * Unknown apps remain blocked by the VPN until the user chooses Allow or Block.
 */
class MobileDataGuardAppMonitorService : AccessibilityService() {
    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val guardPrefs = getSharedPreferences(MobileDataGuardService.PREFS, MODE_PRIVATE)
        if (!guardPrefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false) ||
            guardPrefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)
        ) return

        val prefs = getSharedPreferences(MobileDataGuardService.PREFS, MODE_PRIVATE)
        val reportedPackage = event.packageName?.toString().orEmpty()
        val homePackage = try {
            @Suppress("DEPRECATION")
            packageManager.resolveActivity(
                Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0
            )?.activityInfo?.packageName
        } catch (_: Exception) { null }
        val appPackage = reportedPackage.takeIf {
            it.isNotBlank() && it != packageName && it != "android" &&
                it != "com.android.systemui" && it != homePackage &&
                it !in MobileDataGuardPolicy.essentialSystemPackages
        }
        if (appPackage == null) {
            val saverEnabled = prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false)
            val previous = prefs.getString(MobileDataGuardService.KEY_FOREGROUND_PACKAGE, null)
            if (saverEnabled && previous != null) {
                prefs.edit().remove(MobileDataGuardService.KEY_FOREGROUND_PACKAGE).apply()
                if (guardPrefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)) {
                    val reconfigure = Intent(this, MobileDataGuardService::class.java)
                        .setAction(MobileDataGuardService.ACTION_RECONFIGURE_IF_NEEDED)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(reconfigure)
                    else startService(reconfigure)
                }
            }
            return
        }
        val allowed = prefs.getStringSet(MobileDataGuardService.KEY_ALLOWED_PACKAGES, emptySet()).orEmpty()
        val decided = prefs.getStringSet(MobileDataGuardService.KEY_DECIDED_PACKAGES, emptySet()).orEmpty()
        if (prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false)) {
            val previous = prefs.getString(MobileDataGuardService.KEY_FOREGROUND_PACKAGE, null)
            if (previous != appPackage) {
                prefs.edit().putString(MobileDataGuardService.KEY_FOREGROUND_PACKAGE, appPackage).apply()
                val reconfigure = Intent(this, MobileDataGuardService::class.java)
                    .setAction(MobileDataGuardService.ACTION_RECONFIGURE_IF_NEEDED)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(reconfigure)
                else startService(reconfigure)
            }
        }
        if (appPackage in allowed || appPackage in decided) return
        showApprovalRequest(appPackage)
    }

    private fun showApprovalRequest(appPackage: String) {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(NotificationChannel(
                CHANNEL_ID, "App internet approval", NotificationManager.IMPORTANCE_HIGH
            ).apply { description = "Ask before an app receives internet access through Mobile Data Guard." })
        }
        val label = try {
            @Suppress("DEPRECATION")
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(appPackage, 0)).toString()
        } catch (_: PackageManager.NameNotFoundException) {
            appPackage
        }
        fun actionIntent(allow: Boolean, requestCode: Int): PendingIntent {
            val intent = Intent(this, MobileDataGuardDecisionReceiver::class.java)
                .setAction(if (allow) MobileDataGuardDecisionReceiver.ACTION_ALLOW else MobileDataGuardDecisionReceiver.ACTION_BLOCK)
                .putExtra(MobileDataGuardDecisionReceiver.EXTRA_PACKAGE, appPackage)
            return PendingIntent.getBroadcast(
                this, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }
        val notification = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle("Allow $label to use the internet?")
            .setContentText("Its internet access is blocked until you choose.")
            .setCategory(Notification.CATEGORY_RECOMMENDATION)
            .setAutoCancel(true)
            .addAction(Notification.Action.Builder(null, "Allow", actionIntent(true, appPackage.hashCode())).build())
            .addAction(Notification.Action.Builder(null, "Block", actionIntent(false, appPackage.hashCode() xor 0x40000000)).build())
            .build()
        manager.notify(appPackage.hashCode(), notification)
    }

    override fun onUnbind(intent: Intent?): Boolean {
        val prefs = getSharedPreferences(MobileDataGuardService.PREFS, MODE_PRIVATE)
        val saverEnabled = prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false)
        val previous = prefs.getString(MobileDataGuardService.KEY_FOREGROUND_PACKAGE, null)
        if (saverEnabled && previous != null) {
            prefs.edit().remove(MobileDataGuardService.KEY_FOREGROUND_PACKAGE).apply()
            if (prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)) {
                val reconfigure = Intent(this, MobileDataGuardService::class.java)
                    .setAction(MobileDataGuardService.ACTION_RECONFIGURE_IF_NEEDED)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(reconfigure)
                else startService(reconfigure)
            }
        }
        return super.onUnbind(intent)
    }

    override fun onInterrupt() = Unit

    companion object {
        private const val CHANNEL_ID = "abbie_app_internet_approval"
    }
}
