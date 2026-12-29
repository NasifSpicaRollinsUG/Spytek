package com.spitech.abbie

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Restores explicitly enabled background features after boot.
 * The welcome greeting is independent of the hourly greeting scheduler.
 */
class AbbieBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action
        if (action !in setOf(
                Intent.ACTION_BOOT_COMPLETED,
                Intent.ACTION_TIME_CHANGED,
                Intent.ACTION_TIMEZONE_CHANGED
            )) return
        val app = context.applicationContext
        val prefs = app.getSharedPreferences(AbbieAudio.PREFS, Context.MODE_PRIVATE)
        if (prefs.getBoolean("hourly_aura_enabled", true)) AbbieHourlyScheduler.scheduleNext(app)
        else AbbieHourlyScheduler.cancel(app)
        if (action != Intent.ACTION_BOOT_COMPLETED) return
        val guardPrefs = app.getSharedPreferences(MobileDataGuardService.PREFS, Context.MODE_PRIVATE)
        if (guardPrefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)) {
            val quotaFirewall = Intent(app, MobileDataGuardService::class.java)
                .setAction(MobileDataGuardService.ACTION_ENFORCE_QUOTA)
            try { app.startForegroundService(quotaFirewall) } catch (_: Exception) { }
        }
        AbbieLivePhoneService.start(app)
        if (prefs.getBoolean(AbbieAudio.BOOT_WELCOME_ENABLED, true)) {
            AbbieAudio.playCue(app, "app_open", notification = false)
        }

        val auraPrefs = app.getSharedPreferences("floating_aura", Context.MODE_PRIVATE)
        // scheduleNext checks both independent plans, including a persisted new bundle.
        FloatingAuraDataPlan.scheduleNext(app)
        if (action == Intent.ACTION_BOOT_COMPLETED) {
            // Establish the new boot's TrafficStats baseline immediately. This keeps
            // the persisted grand/bundle totals intact and avoids adding counters from
            // before and after reboot together when the first hourly sample arrives.
            val pending = goAsync()
            Thread({
                try {
                    FloatingAuraDataPlan.recordCurrentUsage(app)
                } catch (_: Exception) {
                    // Persisted totals remain available; the next live sample retries.
                } finally {
                    try {
                        FloatingAuraDataPlan.scheduleNext(app)
                    } finally {
                        pending.finish()
                    }
                }
            }, "abbie-aura-boot-checkpoint").start()
        }
        if (auraPrefs.getBoolean(LiveMonitorOverlayService.KEY_ACTIVE, false) &&
            auraPrefs.getBoolean("launch_on_boot", true) &&
            !auraPrefs.getBoolean(LiveMonitorOverlayService.KEY_HIDDEN, false) &&
            Settings.canDrawOverlays(app)) {
            val aura = Intent(app, LiveMonitorOverlayService::class.java).setAction(LiveMonitorOverlayService.ACTION_SHOW)
            try { app.startForegroundService(aura) } catch (_: Exception) { }
        }
        val deviceId = prefs.getString("paired_device_id", null)
            ?: app.getSharedPreferences("abbie_device_gateway", Context.MODE_PRIVATE).getString("paired_device_id", null)
        if (prefs.getBoolean("remote_control_enabled", true) && !deviceId.isNullOrBlank()) {
            val remote = Intent(app, RemoteCommandService::class.java).setAction(RemoteCommandService.ACTION_START)
            app.startForegroundService(remote)
        }
    }

}
