package com.spitech.abbie

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Device-local counters for packets read and discarded by Abbie's VPN sink.
 * Packet contents, addresses and payloads are never stored.
 */
internal object MobileDataGuardMetrics {
    data class Snapshot(
        val day: String,
        val blockedPackets: Long,
        val blockedBytes: Long
    )

    private const val KEY_DAY = "vpn_metrics_day"
    private const val KEY_BLOCKED_PACKETS = "vpn_metrics_blocked_packets"
    private const val KEY_BLOCKED_BYTES = "vpn_metrics_blocked_bytes"

    @Synchronized
    fun recordDroppedTraffic(
        context: Context,
        packets: Long,
        bytes: Long,
        atMillis: Long = System.currentTimeMillis()
    ) {
        if (packets <= 0L || bytes < 0L) return
        val day = dayKey(atMillis)
        val prefs = context.getSharedPreferences(MobileDataGuardService.PREFS, Context.MODE_PRIVATE)
        val sameDay = prefs.getString(KEY_DAY, null) == day
        val packetTotal = (if (sameDay) prefs.getLong(KEY_BLOCKED_PACKETS, 0L) else 0L) + packets
        val byteTotal = (if (sameDay) prefs.getLong(KEY_BLOCKED_BYTES, 0L) else 0L) + bytes
        prefs.edit()
            .putString(KEY_DAY, day)
            .putLong(KEY_BLOCKED_PACKETS, packetTotal)
            .putLong(KEY_BLOCKED_BYTES, byteTotal)
            .apply()
    }

    fun today(context: Context, atMillis: Long = System.currentTimeMillis()): Snapshot {
        val day = dayKey(atMillis)
        val prefs = context.getSharedPreferences(MobileDataGuardService.PREFS, Context.MODE_PRIVATE)
        if (prefs.getString(KEY_DAY, null) != day) return Snapshot(day, 0L, 0L)
        return Snapshot(
            day = day,
            blockedPackets = prefs.getLong(KEY_BLOCKED_PACKETS, 0L).coerceAtLeast(0L),
            blockedBytes = prefs.getLong(KEY_BLOCKED_BYTES, 0L).coerceAtLeast(0L)
        )
    }

    internal fun dayKey(atMillis: Long): String =
        SimpleDateFormat("yyyyMMdd", Locale.US).format(Date(atMillis))
}
