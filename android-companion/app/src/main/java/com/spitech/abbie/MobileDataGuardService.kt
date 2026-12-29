package com.spitech.abbie

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.VpnService
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import java.io.FileInputStream
import java.io.IOException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Local, on-device firewall. Apps on the allow-list are excluded from this VPN;
 * all other IPv4/IPv6 traffic is routed into a local sink and discarded.
 * No packet contents are stored or uploaded.
 */
class MobileDataGuardService : VpnService() {
    private var tunnel: ParcelFileDescriptor? = null
    private var packetThread: Thread? = null
    private val running = AtomicBoolean(false)
    private val generation = AtomicInteger(0)
    private val mainHandler = Handler(Looper.getMainLooper())
    private var establishedAllowedPackages: Set<String>? = null
    private val screenOffReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != Intent.ACTION_SCREEN_OFF) return
            val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
            if (!prefs.getBoolean(KEY_DATA_SAVER_ENABLED, false) ||
                !prefs.getBoolean(KEY_ENABLED, false)
            ) return
            prefs.edit().remove(KEY_FOREGROUND_PACKAGE).apply()
            ensureFirewallMatchesCurrentPolicy()
        }
    }

    override fun onCreate() {
        super.onCreate()
        val filter = IntentFilter(Intent.ACTION_SCREEN_OFF)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(screenOffReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(screenOffReceiver, filter)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(NOTIFICATION_ID, buildNotification())
        when (intent?.action) {
            ACTION_STOP -> {
                stopFirewall()
                stopSelfResult(startId)
            }
            ACTION_ENABLE -> establishFirewall()
            ACTION_ENFORCE_QUOTA -> {
                if (getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_QUOTA_BLOCKED, false)) ensureFirewallMatchesCurrentPolicy()
                else { stopFirewall(); stopSelfResult(startId) }
            }
            ACTION_RECONFIGURE_IF_NEEDED -> {
                val guardPrefs = getSharedPreferences(PREFS, MODE_PRIVATE)
                val firewallRequested = guardPrefs.getBoolean(KEY_ENABLED, false)
                val quotaBlocked = guardPrefs.getBoolean(KEY_QUOTA_BLOCKED, false)
                if (MobileDataGuardPolicy.shouldEstablishForCommand(
                        explicitEnable = false,
                        reconfigure = true,
                        firewallRequested = firewallRequested || quotaBlocked
                    )
                ) ensureFirewallMatchesCurrentPolicy()
                else {
                    stopFirewall()
                    stopSelfResult(startId)
                }
            }
            ACTION_RECONFIGURE -> {
                // A saved ON preference means the user still wants protection.
                // Rebuild even if Android reclaimed the service/tunnel before this
                // allow-list update arrived; otherwise a selected app can leave the
                // UI and the actual VPN state out of sync.
                val guardPrefs = getSharedPreferences(PREFS, MODE_PRIVATE)
                val firewallRequested = guardPrefs.getBoolean(KEY_ENABLED, false)
                val quotaBlocked = guardPrefs.getBoolean(KEY_QUOTA_BLOCKED, false)
                if (MobileDataGuardPolicy.shouldEstablishForCommand(
                        explicitEnable = false,
                        reconfigure = true,
                        firewallRequested = firewallRequested || quotaBlocked
                    )
                ) establishFirewall()
                else {
                    stopFirewall()
                    stopSelfResult(startId)
                }
            }
            else -> {
                // START_NOT_STICKY is intentional. A null/unknown restart is fail-open.
                stopFirewall()
                stopSelfResult(startId)
            }
        }
        return START_NOT_STICKY
    }

    private fun ensureFirewallMatchesCurrentPolicy() {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        val configuredAllowed = prefs.getStringSet(KEY_ALLOWED_PACKAGES, emptySet()).orEmpty().toSet()
        val requestedAllowed = MobileDataGuardPolicy.effectiveAllowedPackages(
            configuredAllowed,
            prefs.getBoolean(KEY_QUOTA_BLOCKED, false),
            prefs.getBoolean(KEY_DATA_SAVER_ENABLED, false),
            prefs.getString(KEY_FOREGROUND_PACKAGE, null)
        )
        val tunnelActive = running.get() && tunnel != null
        if (MobileDataGuardPolicy.shouldRebuildTunnel(
                tunnelActive, establishedAllowedPackages, requestedAllowed
            )
        ) establishFirewall()
    }

    private fun establishFirewall() {
        stopTunnelOnly()
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        prefs.edit().remove(KEY_ERROR).apply()

        val quotaBlocked = prefs.getBoolean(KEY_QUOTA_BLOCKED, false)
        val configuredAllowed = prefs.getStringSet(KEY_ALLOWED_PACKAGES, emptySet()).orEmpty().toSet()
        val saverEnabled = prefs.getBoolean(KEY_DATA_SAVER_ENABLED, false)
        val foregroundPackage = prefs.getString(KEY_FOREGROUND_PACKAGE, null)
        val allowed = MobileDataGuardPolicy.effectiveAllowedPackages(
            configuredAllowed, quotaBlocked, saverEnabled, foregroundPackage
        )
        val builder = Builder()
            .setSession("Abbie Mobile Data Guard")
            .setMtu(1500)
            .addAddress("10.111.0.1", 32)
            .addRoute("0.0.0.0", 0)
            .addAddress("fd00:abb1::1", 128)
            .addRoute("::", 0)

        // Apps on the allow-list and Abbie itself use Android's ordinary network.
        // With no VPN DNS override Android retains the default network DNS servers.
        val stalePackages = mutableSetOf<String>()
        try {
            MobileDataGuardPolicy.excludedFromVpn(allowed, packageName).forEach { pkg ->
                try {
                    builder.addDisallowedApplication(pkg)
                } catch (_: PackageManager.NameNotFoundException) {
                    if (pkg in allowed) stalePackages.add(pkg)
                    else throw IllegalStateException("Abbie could not be excluded from its own VPN.")
                }
            }
        } catch (error: Exception) {
            failAndStop("Could not apply the app allow-list: ${error.message ?: error.javaClass.simpleName}")
            return
        }
        if (stalePackages.isNotEmpty()) {
            prefs.edit().putStringSet(KEY_ALLOWED_PACKAGES, allowed - stalePackages).apply()
        }

        val descriptor = try {
            builder.establish()
        } catch (error: Exception) {
            failAndStop("Android could not establish the VPN: ${error.message ?: error.javaClass.simpleName}")
            return
        }
        if (descriptor == null) {
            failAndStop("Android did not grant the VPN interface. Firewall remains OFF.")
            return
        }

        tunnel = descriptor
        establishedAllowedPackages = (allowed - stalePackages).toSet()
        running.set(true)
        prefs.edit().putBoolean(KEY_ENABLED, true).apply()
        val readerGeneration = generation.get()
        packetThread = Thread({
            var failure: String? = null
            var pendingPackets = 0L
            var pendingBytes = 0L
            try {
                FileInputStream(descriptor.fileDescriptor).use { input ->
                    val buffer = ByteArray(32767)
                    var lastMetricsFlushAt = System.currentTimeMillis()
                    while (running.get() && generation.get() == readerGeneration) {
                        val count = input.read(buffer)
                        if (count < 0) throw IOException("VPN packet interface reached end-of-file")
                        if (count == 0) continue
                        // The TUN interface contains traffic routed into this local
                        // sink. Every packet read here is intentionally discarded.
                        pendingPackets += 1L
                        pendingBytes += count.toLong()
                        val now = System.currentTimeMillis()
                        if (pendingPackets >= 16L || now - lastMetricsFlushAt >= 2_000L) {
                            MobileDataGuardMetrics.recordDroppedTraffic(
                                this@MobileDataGuardService, pendingPackets, pendingBytes, now
                            )
                            pendingPackets = 0L
                            pendingBytes = 0L
                            lastMetricsFlushAt = now
                        }
                    }
                }
            } catch (error: Exception) {
                if (running.get() && generation.get() == readerGeneration) {
                    failure = "VPN packet processing stopped: ${error.message ?: error.javaClass.simpleName}"
                }
            } finally {
                if (pendingPackets > 0L) {
                    MobileDataGuardMetrics.recordDroppedTraffic(
                        this@MobileDataGuardService, pendingPackets, pendingBytes
                    )
                }
                // A reader failure must tear down the interface, not merely change a
                // preference while leaving the system-wide VPN route installed.
                if (running.get() && generation.get() == readerGeneration) {
                    val reason = failure ?: "VPN packet reader stopped unexpectedly."
                    mainHandler.post {
                        if (running.get() && generation.get() == readerGeneration) {
                            failAndStop(reason)
                        }
                    }
                }
            }
        }, "AbbieFirewallPacketSink").apply {
            isDaemon = true
            start()
        }
    }

    private fun stopTunnelOnly() {
        generation.incrementAndGet()
        running.set(false)
        val oldThread = packetThread
        val oldTunnel = tunnel
        packetThread = null
        tunnel = null
        establishedAllowedPackages = null
        // Closing the TUN descriptor releases Android's VPN routes. Wait briefly
        // for the packet reader to exit before reporting the firewall as stopped or
        // installing a replacement tunnel, avoiding overlapping old/new readers.
        try { oldTunnel?.close() } catch (_: Exception) { }
        oldThread?.interrupt()
        if (oldThread != null && oldThread !== Thread.currentThread()) {
            try {
                oldThread.join(500)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
            }
        }
    }

    private fun failAndStop(reason: String) {
        stopFirewall()
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString(KEY_ERROR, reason)
            .putBoolean(KEY_ENABLED, false)
            .apply()
        if (getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_QUOTA_BLOCKED, false)) {
            MobileDataQuotaGuard.enforcementUnavailable(this, reason)
        }
        stopSelf()
    }

    private fun stopFirewall() {
        stopTunnelOnly()
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putBoolean(KEY_ENABLED, false)
            .apply()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }

    override fun onRevoke() {
        stopFirewall()
        stopSelf()
        super.onRevoke()
    }

    override fun onDestroy() {
        try { unregisterReceiver(screenOffReceiver) } catch (_: IllegalArgumentException) { }
        stopFirewall()
        super.onDestroy()
    }

    private fun buildNotification(): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(NotificationChannel(
                CHANNEL_ID, "Mobile Data Guard", NotificationManager.IMPORTANCE_LOW
            ).apply { description = "Shows when Abbie's local firewall is active." })
        }
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            Notification.Builder(this, CHANNEL_ID) else Notification.Builder(this)
        return builder.setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle("Abbie Mobile Data Guard")
            .setContentText(if (getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_QUOTA_BLOCKED, false)) "DATA LIMIT ACTIVE · all app internet is paused" else if (getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_DATA_SAVER_ENABLED, false)) "Data saver active · foreground app only" else "Firewall active · only approved apps can use the internet")
            .setOngoing(true)
            .build()
    }

    companion object {
        const val PREFS = "abbie_mobile_data_guard"
        const val KEY_ALLOWED_PACKAGES = "allowed_packages"
        const val KEY_DECIDED_PACKAGES = "decided_packages"
        const val KEY_ENABLED = "firewall_enabled"
        const val KEY_ERROR = "firewall_error"
        const val KEY_QUOTA_BLOCKED = "quota_end_limit_blocked"
        const val KEY_QUOTA_PREVIOUS_ENABLED = "quota_previous_firewall_enabled"
        const val KEY_QUOTA_RESUMED = "quota_end_limit_resumed"
        const val KEY_DATA_SAVER_ENABLED = "visual_data_saver_enabled"
        const val KEY_DATA_SAVER_STARTED_AT = "visual_data_saver_started_at"
        const val KEY_DATA_SAVER_STOPPED_AT = "visual_data_saver_stopped_at"
        const val KEY_FOREGROUND_PACKAGE = "visual_data_saver_foreground_package"
        const val ACTION_STOP = "com.spitech.abbie.guard.STOP"
        const val ACTION_ENABLE = "com.spitech.abbie.guard.ENABLE"
        const val ACTION_RECONFIGURE = "com.spitech.abbie.guard.RECONFIGURE"
        const val ACTION_RECONFIGURE_IF_NEEDED = "com.spitech.abbie.guard.RECONFIGURE_IF_NEEDED"
        const val ACTION_ENFORCE_QUOTA = "com.spitech.abbie.guard.ENFORCE_QUOTA"
        private const val CHANNEL_ID = "abbie_mobile_data_guard"
        private const val NOTIFICATION_ID = 7314
    }
}
