package com.spitech.abbie

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

/** Enforces configured bundle thresholds using Abbie's already-authorized local VPN firewall. */
internal object MobileDataQuotaGuard {
    private const val CHANNEL = "abbie_data_quota"
    private const val WARNING_ID = 8201
    private const val OVERUSE_ID = 8202
    private const val END_ID = 8203

    fun evaluate(context: Context, usedBytes: Long, allowanceBytes: Long) {
        if (allowanceBytes <= 0L) return
        val plan = context.getSharedPreferences("floating_aura", Context.MODE_PRIVATE)
        val guard = context.getSharedPreferences(MobileDataGuardService.PREFS, Context.MODE_PRIVATE)
        val bundleActive = plan.getBoolean(FloatingAuraDataPlan.KEY_BUNDLE_ACTIVE, false) &&
            plan.getLong(FloatingAuraDataPlan.KEY_BUNDLE_ALLOWANCE_BYTES, 0L) > 0L
        val warningKey = if (bundleActive) FloatingAuraDataPlan.KEY_BUNDLE_WARNING_PERCENT else FloatingAuraDataPlan.KEY_WARNING_PERCENT
        val overuseKey = if (bundleActive) FloatingAuraDataPlan.KEY_BUNDLE_OVERUSE_PERCENT else FloatingAuraDataPlan.KEY_OVERUSE_PERCENT
        val endKey = if (bundleActive) FloatingAuraDataPlan.KEY_BUNDLE_END_PERCENT else FloatingAuraDataPlan.KEY_END_PERCENT
        val warningNotifiedKey = if (bundleActive) "data_plan_new_bundle_warning_notified" else "data_plan_warning_notified"
        val overuseNotifiedKey = if (bundleActive) "data_plan_new_bundle_overuse_notified" else "data_plan_overuse_notified"
        val percent = usedBytes.toDouble() * 100.0 / allowanceBytes.toDouble()
        val warning = plan.getInt(warningKey, 80).coerceIn(1, 999)
        val overuse = plan.getInt(overuseKey, 100).coerceIn(warning + 1, 1000)
        val end = plan.getInt(endKey, 110).coerceIn(overuse + 1, 2000)

        if (MobileDataQuotaPolicy.hasReached(usedBytes, allowanceBytes, warning) && !plan.getBoolean(warningNotifiedKey, false)) {
            plan.edit().putBoolean(warningNotifiedKey, true).apply()
            showNotice(context, WARNING_ID, "Data warning reached", "You've used ${percent.toInt()}% of your configured bundle. Your connection is still available.", false)
        }
        if (MobileDataQuotaPolicy.hasReached(usedBytes, allowanceBytes, overuse) && !plan.getBoolean(overuseNotifiedKey, false)) {
            plan.edit().putBoolean(overuseNotifiedKey, true).apply()
            showNotice(context, OVERUSE_ID, "Data bundle exceeded", "Usage is ${percent.toInt()}% of your configured bundle. The end limit is ${end}%.", false)
        }
        if (MobileDataQuotaPolicy.hasReached(usedBytes, allowanceBytes, end) &&
            !guard.getBoolean(MobileDataGuardService.KEY_QUOTA_RESUMED, false) &&
            !guard.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)
        ) {
            val wasEnabled = guard.getBoolean(MobileDataGuardService.KEY_ENABLED, false)
            guard.edit()
                .putBoolean(MobileDataGuardService.KEY_QUOTA_PREVIOUS_ENABLED, wasEnabled)
                .putBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, true)
                .apply()
            showNotice(
                context, END_ID, "Data end limit reached",
                "The end limit has been reached. Abbie is applying the Mobile Data Guard internet pause; if VPN authorization is missing, open Mobile Data Guard and enable protection. Resume overrides the stop until the next plan cycle; OK dismisses this alert.",
                true
            )
            val intent = Intent(context, MobileDataGuardService::class.java)
                .setAction(MobileDataGuardService.ACTION_ENFORCE_QUOTA)
            startService(context, intent)
        }
    }

    fun onCycleReset(context: Context) {
        val guard = context.getSharedPreferences(MobileDataGuardService.PREFS, Context.MODE_PRIVATE)
        if (!guard.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)) {
            guard.edit().putBoolean(MobileDataGuardService.KEY_QUOTA_RESUMED, false).apply()
            return
        }
        restoreBeforeQuota(context, markResumed = false)
        context.getSystemService(NotificationManager::class.java).cancel(END_ID)
    }

    fun resume(context: Context) {
        restoreBeforeQuota(context, markResumed = true)
        context.getSystemService(NotificationManager::class.java).cancel(END_ID)
    }

    /** A newly purchased bundle starts with a clean quota state, not the old bundle's lock. */
    fun clearForNewBundle(context: Context) {
        val guard = context.getSharedPreferences(MobileDataGuardService.PREFS, Context.MODE_PRIVATE)
        if (guard.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)) {
            restoreBeforeQuota(context, markResumed = false)
        } else {
            guard.edit().putBoolean(MobileDataGuardService.KEY_QUOTA_RESUMED, false).apply()
        }
        context.getSystemService(NotificationManager::class.java).cancel(END_ID)
    }

    private fun restoreBeforeQuota(context: Context, markResumed: Boolean) {
        val guard = context.getSharedPreferences(MobileDataGuardService.PREFS, Context.MODE_PRIVATE)
        val wasEnabled = guard.getBoolean(MobileDataGuardService.KEY_QUOTA_PREVIOUS_ENABLED, false)
        guard.edit()
            .putBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)
            .putBoolean(MobileDataGuardService.KEY_QUOTA_RESUMED, markResumed)
            .putBoolean(MobileDataGuardService.KEY_ENABLED, wasEnabled)
            .apply()
        val intent = Intent(context, MobileDataGuardService::class.java)
            .setAction(if (wasEnabled) MobileDataGuardService.ACTION_RECONFIGURE_IF_NEEDED else MobileDataGuardService.ACTION_STOP)
        startService(context, intent)
    }

    fun enforcementUnavailable(context: Context, reason: String) {
        showNotice(context, END_ID, "Data limit reached · action needed", "Abbie could not activate its firewall: $reason Open Mobile Data Guard and authorize Abbie's VPN to enforce the end limit.", true)
    }

    private fun showNotice(context: Context, id: Int, title: String, message: String, endLimit: Boolean) {
        val manager = context.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(NotificationChannel(
                CHANNEL, "Mobile data limits", NotificationManager.IMPORTANCE_HIGH
            ).apply { description = "Warnings and automatic app-internet pause at your configured data limits." })
        }
        val open = PendingIntent.getActivity(
            context, id,
            Intent(context, MobileDataGuardActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            Notification.Builder(context, CHANNEL) else Notification.Builder(context)
        builder.setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle(title)
            .setContentText(message)
            .setStyle(Notification.BigTextStyle().bigText(message))
            .setContentIntent(open)
            .setAutoCancel(!endLimit)
        if (endLimit) {
            fun action(action: String, label: String, requestCode: Int): Notification.Action {
                val pending = PendingIntent.getBroadcast(
                    context, requestCode,
                    Intent(context, MobileDataQuotaReceiver::class.java).setAction(action),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                return Notification.Action.Builder(null, label, pending).build()
            }
            builder.addAction(action(MobileDataQuotaReceiver.ACTION_RESUME, "Resume", 8210))
                .addAction(action(MobileDataQuotaReceiver.ACTION_ACKNOWLEDGE, "OK", 8211))
            builder.setOngoing(true)
        }
        manager.notify(id, builder.build())
    }

    private fun startService(context: Context, intent: Intent) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
            else context.startService(intent)
        } catch (_: Exception) {
            enforcementUnavailable(context, "Android did not allow the firewall service to start.")
        }
    }
}

class MobileDataQuotaReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        when (intent?.action) {
            ACTION_RESUME -> MobileDataQuotaGuard.resume(context)
            ACTION_ACKNOWLEDGE -> context.getSystemService(NotificationManager::class.java).cancel(8203)
        }
    }

    companion object {
        const val ACTION_RESUME = "com.spitech.abbie.guard.QUOTA_RESUME"
        const val ACTION_ACKNOWLEDGE = "com.spitech.abbie.guard.QUOTA_ACKNOWLEDGE"
    }
}
