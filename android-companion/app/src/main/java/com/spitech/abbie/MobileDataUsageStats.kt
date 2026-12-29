package com.spitech.abbie

import android.app.AppOpsManager
import android.app.usage.NetworkStats
import android.app.usage.NetworkStatsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.net.ConnectivityManager
import android.os.Process
import androidx.annotation.WorkerThread
import java.util.Calendar

/**
 * Reads Android's per-UID network accounting for the current calendar month.
 * Android's Usage Access special permission is required. Values are device-local.
 */
internal object MobileDataUsageStats {
    data class UsagePeriod(val start: Long, val end: Long, val bytes: Long)
    data class DailyUsage(val day: Int, val bytes: Long)

    data class Totals(
        val mobileRx: Long = 0,
        val mobileTx: Long = 0,
        val wifiRx: Long = 0,
        val wifiTx: Long = 0
    ) {
        val mobileTotal: Long get() = mobileRx + mobileTx
        val wifiTotal: Long get() = wifiRx + wifiTx
        val total: Long get() = mobileTotal + wifiTotal
    }

    fun hasUsageAccess(context: Context): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        @Suppress("DEPRECATION")
        return appOps.checkOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName
        ) == AppOpsManager.MODE_ALLOWED
    }

    /** Device-wide mobile RX + TX for a billing window; Usage Access is required. */
    @WorkerThread
    fun mobileTotalBetween(context: Context, start: Long, end: Long): Long? {
        if (!hasUsageAccess(context) || end <= start) return null
        return try {
            val manager = context.getSystemService(Context.NETWORK_STATS_SERVICE) as NetworkStatsManager
            val bucket = manager.querySummaryForDevice(ConnectivityManager.TYPE_MOBILE, null, start, end)
            (bucket.rxBytes + bucket.txBytes).coerceAtLeast(0L)
        } catch (_: SecurityException) {
            null
        } catch (_: RuntimeException) {
            null
        }
    }

    /** Device-wide daily mobile usage for the current calendar month, from Android accounting buckets. */
    fun currentMonthDaily(context: Context): List<DailyUsage>? {
        if (!hasUsageAccess(context)) return null
        val calendar = Calendar.getInstance()
        val now = calendar.timeInMillis
        calendar.set(Calendar.DAY_OF_MONTH, 1)
        calendar.set(Calendar.HOUR_OF_DAY, 0)
        calendar.set(Calendar.MINUTE, 0)
        calendar.set(Calendar.SECOND, 0)
        calendar.set(Calendar.MILLISECOND, 0)
        val monthStart = calendar.timeInMillis
        val daily = linkedMapOf<Int, Long>()
        return try {
            val manager = context.getSystemService(Context.NETWORK_STATS_SERVICE) as NetworkStatsManager
            // NetworkStatsManager has no queryDetailsForDevice API. Aggregate the
            // per-UID accounting buckets for installed apps instead.
            val uids = context.packageManager.getInstalledApplications(0)
                .asSequence()
                .map { it.uid }
                .distinct()
                .toList()
            val dayCalendar = Calendar.getInstance()
            for (uid in uids) {
                val stats = try {
                    manager.queryDetailsForUid(ConnectivityManager.TYPE_MOBILE, null, monthStart, now, uid)
                } catch (_: SecurityException) {
                    continue
                } catch (_: RuntimeException) {
                    continue
                }
                stats.use { uidStats ->
                    val bucket = NetworkStats.Bucket()
                    while (uidStats.hasNextBucket()) {
                        uidStats.getNextBucket(bucket)
                        val bytes = (bucket.rxBytes + bucket.txBytes).coerceAtLeast(0L)
                        if (bytes > 0L) {
                            val midpoint = bucket.startTimeStamp +
                                ((bucket.endTimeStamp - bucket.startTimeStamp) / 2L)
                            dayCalendar.timeInMillis = midpoint
                            val day = dayCalendar.get(Calendar.DAY_OF_MONTH)
                            daily[day] = (daily[day] ?: 0L) + bytes
                        }
                    }
                }
            }
            val lastDay = Calendar.getInstance().get(Calendar.DAY_OF_MONTH)
            (1..lastDay).map { day -> DailyUsage(day, daily[day] ?: 0L) }
        } catch (_: SecurityException) {
            null
        } catch (_: RuntimeException) {
            null
        }
    }


    /** Calendar-month boundaries in the device's local time zone. */
    internal data class CalendarMonthWindow(
        val startMillis: Long,
        val currentDay: Int,
        val daysInMonth: Int
    )

    internal fun calendarMonthWindow(atMillis: Long = System.currentTimeMillis()): CalendarMonthWindow {
        val calendar = Calendar.getInstance().apply { timeInMillis = atMillis }
        val currentDay = calendar.get(Calendar.DAY_OF_MONTH)
        val daysInMonth = calendar.getActualMaximum(Calendar.DAY_OF_MONTH)
        calendar.set(Calendar.DAY_OF_MONTH, 1)
        calendar.set(Calendar.HOUR_OF_DAY, 0)
        calendar.set(Calendar.MINUTE, 0)
        calendar.set(Calendar.SECOND, 0)
        calendar.set(Calendar.MILLISECOND, 0)
        return CalendarMonthWindow(calendar.timeInMillis, currentDay, daysInMonth)
    }

    /**
     * Device-wide mobile usage for the current calendar month, including app UIDs
     * outside Abbie's VPN allow-list. Android exposes this as time buckets; each
     * bucket is attributed to the local calendar day containing its midpoint.
     */
    @WorkerThread
    fun deviceWideCurrentMonthDaily(
        context: Context,
        atMillis: Long = System.currentTimeMillis()
    ): List<DailyUsage>? {
        if (!hasUsageAccess(context)) return null
        val window = calendarMonthWindow(atMillis)
        val monthCalendar = Calendar.getInstance().apply { timeInMillis = atMillis }
        val targetYear = monthCalendar.get(Calendar.YEAR)
        val targetMonth = monthCalendar.get(Calendar.MONTH)
        val bucketCalendar = Calendar.getInstance()
        val dailyBytes = LongArray(window.daysInMonth)

        return try {
            val manager = context.getSystemService(Context.NETWORK_STATS_SERVICE) as NetworkStatsManager
            // queryDetails returns non-time-aggregated history for UIDs belonging
            // to this Android user, rather than only the UIDs currently installed.
            val stats = manager.queryDetails(
                ConnectivityManager.TYPE_MOBILE,
                null,
                window.startMillis,
                atMillis
            )
            stats.use { history ->
                val bucket = NetworkStats.Bucket()
                while (history.hasNextBucket()) {
                    history.getNextBucket(bucket)
                    val bytes = (bucket.rxBytes + bucket.txBytes).coerceAtLeast(0L)
                    if (bytes <= 0L) continue

                    val midpoint = bucket.startTimeStamp +
                        ((bucket.endTimeStamp - bucket.startTimeStamp) / 2L)
                    bucketCalendar.timeInMillis = midpoint
                    if (bucketCalendar.get(Calendar.YEAR) != targetYear ||
                        bucketCalendar.get(Calendar.MONTH) != targetMonth
                    ) continue

                    val day = bucketCalendar.get(Calendar.DAY_OF_MONTH)
                    if (day in 1..window.currentDay) {
                        dailyBytes[day - 1] += bytes
                    }
                }
            }
            // Keep future dates as zero-value slots so the horizontal axis always spans the full real calendar month.
            dailyBytes.mapIndexed { index, bytes -> DailyUsage(index + 1, bytes.coerceAtLeast(0L)) }
        } catch (_: SecurityException) {
            null
        } catch (_: RuntimeException) {
            null
        }
    }

    fun currentMonth(context: Context, uid: Int): Totals? {
        if (!hasUsageAccess(context)) return null
        val manager = context.getSystemService(Context.NETWORK_STATS_SERVICE) as NetworkStatsManager
        val now = System.currentTimeMillis()
        val start = Calendar.getInstance().apply {
            set(Calendar.DAY_OF_MONTH, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        return try {
            val mobile = readUid(manager, ConnectivityManager.TYPE_MOBILE, uid, start, now)
            val wifi = readUid(manager, ConnectivityManager.TYPE_WIFI, uid, start, now)
            Totals(mobile.first, mobile.second, wifi.first, wifi.second)
        } catch (_: SecurityException) {
            null
        } catch (_: RuntimeException) {
            null
        }
    }

    /**
     * Returns the largest individual mobile-data bucket Android exposes for this UID
     * in the current month. Bucket boundaries are Android's accounting windows, not
     * packet-level timestamps; the UI labels them as recorded usage windows.
     */
    fun largestMobileUsagePeriod(context: Context, uid: Int): UsagePeriod? {
        if (!hasUsageAccess(context)) return null
        val now = System.currentTimeMillis()
        val start = Calendar.getInstance().apply {
            set(Calendar.DAY_OF_MONTH, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        return try {
            val manager = context.getSystemService(Context.NETWORK_STATS_SERVICE) as NetworkStatsManager
            val stats = manager.queryDetailsForUid(ConnectivityManager.TYPE_MOBILE, null, start, now, uid)
            var largest: UsagePeriod? = null
            stats.use {
                val bucket = NetworkStats.Bucket()
                while (it.hasNextBucket()) {
                    it.getNextBucket(bucket)
                    val bytes = (bucket.rxBytes + bucket.txBytes).coerceAtLeast(0L)
                    if (bytes > (largest?.bytes ?: 0L)) {
                        largest = UsagePeriod(bucket.startTimeStamp, bucket.endTimeStamp, bytes)
                    }
                }
            }
            largest
        } catch (_: SecurityException) {
            null
        } catch (_: RuntimeException) {
            null
        }
    }

    /** Per-UID mobile + Wi-Fi traffic inside a specific comparison window. */
    fun usageBetween(context: Context, uid: Int, start: Long, end: Long): Totals? {
        if (!hasUsageAccess(context) || end <= start) return null
        return try {
            val manager = context.getSystemService(Context.NETWORK_STATS_SERVICE) as NetworkStatsManager
            val mobile = readUid(manager, ConnectivityManager.TYPE_MOBILE, uid, start, end)
            val wifi = readUid(manager, ConnectivityManager.TYPE_WIFI, uid, start, end)
            Totals(mobile.first, mobile.second, wifi.first, wifi.second)
        } catch (_: SecurityException) {
            null
        } catch (_: RuntimeException) {
            null
        }
    }

    /** Foreground duration reported by Android UsageStats for a package in a time range. */
    fun foregroundTimeBetween(context: Context, packageName: String, start: Long, end: Long): Long? {
        if (!hasUsageAccess(context) || end <= start) return null
        return try {
            val manager = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
            manager.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, end)
                .asSequence()
                .filter { it.packageName == packageName }
                .sumOf { it.totalTimeInForeground }
        } catch (_: SecurityException) {
            null
        } catch (_: RuntimeException) {
            null
        }
    }

    private fun readUid(
        manager: NetworkStatsManager,
        networkType: Int,
        uid: Int,
        start: Long,
        end: Long
    ): Pair<Long, Long> {
        var rx = 0L
        var tx = 0L
        val stats: NetworkStats = manager.queryDetailsForUid(networkType, null, start, end, uid)
        stats.use {
            val bucket = NetworkStats.Bucket()
            while (it.hasNextBucket()) {
                it.getNextBucket(bucket)
                rx += bucket.rxBytes
                tx += bucket.txBytes
            }
        }
        return rx to tx
    }

    fun format(bytes: Long): String {
        if (bytes < 1024) return "$bytes B"
        val units = arrayOf("KB", "MB", "GB", "TB")
        var value = bytes.toDouble()
        var index = -1
        do {
            value /= 1024.0
            index++
        } while (value >= 1024 && index < units.lastIndex)
        return String.format(java.util.Locale.getDefault(), "%.1f %s", value, units[index])
    }
}
