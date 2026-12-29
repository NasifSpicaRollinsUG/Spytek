package com.spitech.abbie

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.annotation.WorkerThread
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Tracks two independent mobile-data meters:
 * - the configured grand monthly expectation (legacy plan keys)
 * - an optional explicitly-started new bundle (bundle-specific keys)
 *
 * Every TrafficStats delta is added to both active meters. Starting a new
 * bundle resets only that bundle meter; the grand monthly total and daily
 * Activity history continue uninterrupted.
 */
internal object FloatingAuraDataPlan {
    const val KEY_ALLOWANCE_BYTES = "data_plan_allowance_bytes"
    const val KEY_PERIOD = "data_plan_period"
    const val KEY_CYCLE_START_MS = "data_plan_cycle_start_ms"
    const val KEY_USED_BYTES = "data_plan_used_bytes"
    const val KEY_LAST_COUNTER = "data_plan_last_counter"
    const val KEY_WARNING_PERCENT = "data_plan_warning_percent"
    const val KEY_OVERUSE_PERCENT = "data_plan_overuse_percent"
    const val KEY_END_PERCENT = "data_plan_end_percent"
    private const val KEY_LAST_BOOT_COUNT = "data_plan_last_boot_count"
    private const val BOOT_COUNT_NOT_RECORDED = Int.MIN_VALUE
    private const val BOOT_COUNT_UNKNOWN = -2
    private const val KEY_COUNTER_DISCONTINUITY_AT_MS = "data_plan_counter_discontinuity_at_ms"
    private const val KEY_COUNTER_DISCONTINUITY_REASON = "data_plan_counter_discontinuity_reason"
    private const val KEY_BUNDLE_COUNTER_BASELINE_PENDING = "data_plan_bundle_counter_baseline_pending"
    private const val KEY_LAST_DURABLE_CHECKPOINT_MS = "data_plan_last_durable_checkpoint_ms"
    private const val KEY_LAST_SAMPLE_TIME_MS = "data_plan_last_sample_time_ms"

    const val KEY_BUNDLE_ACTIVE = "data_plan_new_bundle_active"
    const val KEY_BUNDLE_ALLOWANCE_BYTES = "data_plan_new_bundle_allowance_bytes"
    const val KEY_BUNDLE_PERIOD = "data_plan_new_bundle_period"
    const val KEY_BUNDLE_CYCLE_START_MS = "data_plan_new_bundle_cycle_start_ms"
    const val KEY_BUNDLE_USED_BYTES = "data_plan_new_bundle_used_bytes"
    const val KEY_BUNDLE_WARNING_PERCENT = "data_plan_new_bundle_warning_percent"
    const val KEY_BUNDLE_OVERUSE_PERCENT = "data_plan_new_bundle_overuse_percent"
    const val KEY_BUNDLE_END_PERCENT = "data_plan_new_bundle_end_percent"

    private const val KEY_WARNING_NOTIFIED = "data_plan_warning_notified"
    private const val KEY_OVERUSE_NOTIFIED = "data_plan_overuse_notified"
    private const val KEY_BUNDLE_WARNING_NOTIFIED = "data_plan_new_bundle_warning_notified"
    private const val KEY_BUNDLE_OVERUSE_NOTIFIED = "data_plan_new_bundle_overuse_notified"
    private const val KEY_DAILY_HISTORY = "data_plan_daily_history"
    private const val MAX_HISTORY_DAYS = 90
    const val ACTION_DATA_SAMPLE = "com.spitech.abbie.ACTION_DATA_PLAN_SAMPLE"
    private const val DATA_SAMPLE_REQUEST = 7411
    private const val PERIODIC_SAMPLE_WORK = "abbie-floating-aura-data-checkpoint"
    private const val SAMPLE_INTERVAL_MINUTES = 15L
    private const val DURABLE_CHECKPOINT_INTERVAL_MS = 60L * 1000L
    private const val DISCONTINUITY_INDICATOR_MS = 5L * 60L * 1000L
    private const val MB = 1024L * 1024L

    data class Snapshot(
        val usedBytes: Long,
        val allowanceBytes: Long,
        val period: String,
        val readingAvailable: Boolean = true,
        val readingDiscontinuity: Boolean = false
    )

    fun scheduleNext(context: Context) {
        val prefs = context.getSharedPreferences("floating_aura", Context.MODE_PRIVATE)
        val hasGrandPlan = prefs.getLong(KEY_ALLOWANCE_BYTES, 0L) > 0L
        val hasBundle = prefs.getLong(KEY_BUNDLE_ALLOWANCE_BYTES, 0L) > 0L &&
            (prefs.getBoolean(KEY_BUNDLE_ACTIVE, false) || prefs.getLong(KEY_BUNDLE_CYCLE_START_MS, 0L) > 0L)
        if (!hasGrandPlan && !hasBundle) {
            cancelScheduled(context)
            return
        }

        // Cancel any pre-1.2.7 hourly alarm and use persistent work going forward.
        cancelLegacyDataAlarm(context)
        val request = PeriodicWorkRequestBuilder<FloatingAuraUsageWorker>(
            SAMPLE_INTERVAL_MINUTES,
            TimeUnit.MINUTES
        ).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            PERIODIC_SAMPLE_WORK,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }

    fun cancelScheduled(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_SAMPLE_WORK)
        cancelLegacyDataAlarm(context)
    }

    private fun cancelLegacyDataAlarm(context: Context) {
        val alarm = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val intent = Intent(context, AbbieHourlyReceiver::class.java).setAction(ACTION_DATA_SAMPLE)
        val pending = PendingIntent.getBroadcast(
            context, DATA_SAMPLE_REQUEST, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        alarm.cancel(pending)
        pending.cancel()
    }

    /**
     * Reads and records the live counter while holding the same lock used by every
     * other plan mutation. This prevents an older, concurrently-read sample from
     * arriving after a newer one and being mistaken for a counter reset.
     */
    @WorkerThread
    @Synchronized
    fun recordCurrentUsage(context: Context): Snapshot {
        val rx = android.net.TrafficStats.getMobileRxBytes()
        val tx = android.net.TrafficStats.getMobileTxBytes()
        val total = if (rx >= 0L && tx >= 0L) safeAdd(rx, tx) else -1L
        return recordUsage(context, total)
    }

    @WorkerThread
    @Synchronized
    fun recordUsage(context: Context, currentCounterBytes: Long, now: Long = System.currentTimeMillis()): Snapshot {
        val prefs = context.getSharedPreferences("floating_aura", Context.MODE_PRIVATE)
        val grandAllowance = prefs.getLong(KEY_ALLOWANCE_BYTES, 0L).coerceAtLeast(0L)
        val grandPeriod = prefs.getString(KEY_PERIOD, "monthly") ?: "monthly"
        val configuredBundleAllowance = prefs.getLong(KEY_BUNDLE_ALLOWANCE_BYTES, 0L).coerceAtLeast(0L)
        val bundleActive = configuredBundleAllowance > 0L &&
            (prefs.getBoolean(KEY_BUNDLE_ACTIVE, false) || prefs.getLong(KEY_BUNDLE_CYCLE_START_MS, 0L) > 0L)
        val bundleAllowance = if (bundleActive) configuredBundleAllowance else 0L
        if (bundleActive && !prefs.getBoolean(KEY_BUNDLE_ACTIVE, false)) {
            prefs.edit().putBoolean(KEY_BUNDLE_ACTIVE, true).apply()
        }
        val bundlePeriod = prefs.getString(KEY_BUNDLE_PERIOD, "monthly") ?: "monthly"
        val noPlan = grandAllowance <= 0L && bundleAllowance <= 0L
        if (noPlan) return activeSnapshot(prefs)
        if (currentCounterBytes < 0L) {
            // An unavailable reading is not a counter reset. Keep the last valid
            // baseline and timestamp so the next valid sample includes the whole
            // interval without invoking coarse historical recovery.
            return activeSnapshot(prefs).copy(readingAvailable = false, readingDiscontinuity = true)
        }

        val history = try { JSONArray(prefs.getString(KEY_DAILY_HISTORY, "[]")) } catch (_: Exception) { JSONArray() }
        var grandStart = prefs.getLong(KEY_CYCLE_START_MS, 0L).takeIf { it > 0L } ?: now
        var grandUsed = prefs.getLong(KEY_USED_BYTES, 0L).coerceAtLeast(0L)
        var bundleStart = prefs.getLong(KEY_BUNDLE_CYCLE_START_MS, 0L).takeIf { it > 0L } ?: now
        var bundleUsed = prefs.getLong(KEY_BUNDLE_USED_BYTES, 0L).coerceAtLeast(0L)
        var grandRolled = false
        var bundleRolled = false

        if (grandAllowance > 0L) {
            val duration = cycleDuration(grandPeriod)
            while (now - grandStart >= duration) {
                appendCycle(history, grandStart, grandStart + duration, grandUsed, grandPeriod)
                grandStart += duration
                grandUsed = 0L
                grandRolled = true
            }
        }
        if (bundleAllowance > 0L) {
            val duration = cycleDuration(bundlePeriod)
            while (now - bundleStart >= duration) {
                appendCycle(history, bundleStart, bundleStart + duration, bundleUsed, "new-$bundlePeriod")
                bundleStart += duration
                bundleUsed = 0L
                bundleRolled = true
            }
        }

        val previousCounter = prefs.getLong(KEY_LAST_COUNTER, -1L)
        val previousBootCount = prefs.getInt(KEY_LAST_BOOT_COUNT, BOOT_COUNT_NOT_RECORDED)
        val currentBootCount = readBootCount(context)
        val bootChanged = previousBootCount >= 0 && currentBootCount >= 0 &&
            previousBootCount != currentBootCount
        val legacyBaselineUnknown = previousCounter >= 0L &&
            previousBootCount == BOOT_COUNT_NOT_RECORDED
        val bootIdentityBecameAvailable = previousBootCount == BOOT_COUNT_UNKNOWN && currentBootCount >= 0
        val counterRegressed = previousCounter >= 0L && currentCounterBytes < previousCounter
        val mustEstablishBaseline = bootChanged || legacyBaselineUnknown || bootIdentityBecameAvailable

        // TrafficStats is monotonic for a given boot. Ignore unavailable readings
        // above; a confirmed reboot or anomalous rollback starts a fresh baseline.
        // Do not add NetworkStatsManager's coarse historical buckets here: they can
        // overlap already-counted bytes and make the Aura jump forward on recovery.
        val delta = counterDelta(previousCounter, currentCounterBytes, forceRebase = mustEstablishBaseline)
        val bundleBaselinePending = bundleAllowance > 0L &&
            prefs.getBoolean(KEY_BUNDLE_COUNTER_BASELINE_PENDING, false)
        if (grandAllowance > 0L) grandUsed = safeAdd(grandUsed, delta)
        if (bundleAllowance > 0L) bundleUsed = safeAdd(bundleUsed, bundleDelta(delta, bundleBaselinePending))
        appendDailyUsage(history, now, delta)

        val needsCheckpoint = delta > 0L || previousCounter < 0L || mustEstablishBaseline ||
            counterRegressed || grandRolled || bundleRolled || bundleBaselinePending
        if (needsCheckpoint) {
            val editor = prefs.edit()
                .putLong(KEY_LAST_COUNTER, currentCounterBytes)
                .putLong(KEY_LAST_SAMPLE_TIME_MS, now)
                .putString(KEY_DAILY_HISTORY, history.toString())
            if (currentBootCount >= 0) editor.putInt(KEY_LAST_BOOT_COUNT, currentBootCount)
            else if (previousBootCount == BOOT_COUNT_NOT_RECORDED) editor.putInt(KEY_LAST_BOOT_COUNT, BOOT_COUNT_UNKNOWN)
            if (bootChanged || counterRegressed || legacyBaselineUnknown || bootIdentityBecameAvailable) {
                val reason = when {
                    bootChanged -> "reboot"
                    counterRegressed -> "counter-rollback"
                    else -> "baseline-migration"
                }
                editor.putLong(KEY_COUNTER_DISCONTINUITY_AT_MS, now)
                    .putString(KEY_COUNTER_DISCONTINUITY_REASON, reason)
            }
            if (grandAllowance > 0L) {
                editor.putLong(KEY_CYCLE_START_MS, grandStart).putLong(KEY_USED_BYTES, grandUsed)
            }
            if (bundleAllowance > 0L) {
                editor.putLong(KEY_BUNDLE_CYCLE_START_MS, bundleStart).putLong(KEY_BUNDLE_USED_BYTES, bundleUsed)
                if (bundleBaselinePending) editor.putBoolean(KEY_BUNDLE_COUNTER_BASELINE_PENDING, false)
            }
            if (grandRolled) editor.putBoolean(KEY_WARNING_NOTIFIED, false).putBoolean(KEY_OVERUSE_NOTIFIED, false)
            if (bundleRolled) editor.putBoolean(KEY_BUNDLE_WARNING_NOTIFIED, false).putBoolean(KEY_BUNDLE_OVERUSE_NOTIFIED, false)

            // The live overlay samples every second. Apply each updated in-memory
            // total immediately, but force a disk commit at least once per minute
            // and whenever the counter epoch or a cycle changes. This avoids a
            // synchronous disk flush on every animation refresh.
            val lastDurableCommit = prefs.getLong(KEY_LAST_DURABLE_CHECKPOINT_MS, 0L)
            val mustCommit = lastDurableCommit <= 0L ||
                now - lastDurableCommit >= DURABLE_CHECKPOINT_INTERVAL_MS ||
                mustEstablishBaseline || counterRegressed || grandRolled || bundleRolled || bundleBaselinePending
            if (mustCommit) {
                editor.putLong(KEY_LAST_DURABLE_CHECKPOINT_MS, now).commit()
            } else {
                editor.apply()
            }
        }
        val activeMeterRolled = if (bundleAllowance > 0L) bundleRolled else grandRolled
        if (activeMeterRolled) MobileDataQuotaGuard.onCycleReset(context)
        val lastDiscontinuityAt = prefs.getLong(KEY_COUNTER_DISCONTINUITY_AT_MS, 0L)
        val recentlyRebased = lastDiscontinuityAt > 0L &&
            now >= lastDiscontinuityAt && now - lastDiscontinuityAt <= DISCONTINUITY_INDICATOR_MS
        val snapshot = if (bundleAllowance > 0L) Snapshot(
            bundleUsed, bundleAllowance, bundlePeriod, readingAvailable = true,
            readingDiscontinuity = recentlyRebased
        ) else Snapshot(
            grandUsed, grandAllowance, grandPeriod, readingAvailable = true,
            readingDiscontinuity = recentlyRebased
        )
        MobileDataQuotaGuard.evaluate(context, snapshot.usedBytes, snapshot.allowanceBytes)
        return snapshot
    }

    /** Explicitly starts a fresh bundle without resetting the grand monthly meter. */
    @WorkerThread
    @Synchronized
    fun startNewBundle(
        context: Context,
        allowanceBytes: Long,
        period: String,
        warningPercent: Int,
        overusePercent: Int,
        endPercent: Int,
        now: Long = System.currentTimeMillis()
    ) {
        require(allowanceBytes > 0L)
        // Capture all traffic up to the moment the user starts the bundle first.
        recordCurrentUsage(context)
        val prefs = context.getSharedPreferences("floating_aura", Context.MODE_PRIVATE)
        val rx = android.net.TrafficStats.getMobileRxBytes()
        val tx = android.net.TrafficStats.getMobileTxBytes()
        val counter = if (rx >= 0L && tx >= 0L) safeAdd(rx, tx) else -1L
        val bootCount = readBootCount(context)
        // Include the small interval between the pre-bundle checkpoint and this
        // second counter read in the existing meter before switching bundle epochs.
        // The object monitor is re-entrant, so this stays atomic against other samples.
        if (counter >= 0L) recordUsage(context, counter, now)
        val editor = prefs.edit()
            .putBoolean(KEY_BUNDLE_ACTIVE, true)
            .putLong(KEY_BUNDLE_ALLOWANCE_BYTES, allowanceBytes)
            .putString(KEY_BUNDLE_PERIOD, period)
            .putLong(KEY_BUNDLE_CYCLE_START_MS, now)
            .putLong(KEY_BUNDLE_USED_BYTES, 0L)
            .putInt(KEY_BUNDLE_WARNING_PERCENT, warningPercent)
            .putInt(KEY_BUNDLE_OVERUSE_PERCENT, overusePercent)
            .putInt(KEY_BUNDLE_END_PERCENT, endPercent)
            .putBoolean(KEY_BUNDLE_WARNING_NOTIFIED, false)
            .putBoolean(KEY_BUNDLE_OVERUSE_NOTIFIED, false)
        // Never erase a valid baseline while the live counter is unavailable.
        if (counter >= 0L) {
            editor.putLong(KEY_LAST_COUNTER, counter).putLong(KEY_LAST_SAMPLE_TIME_MS, now)
            if (bootCount >= 0) editor.putInt(KEY_LAST_BOOT_COUNT, bootCount)
            editor.putBoolean(KEY_BUNDLE_COUNTER_BASELINE_PENDING, false)
        } else {
            // Preserve the grand-meter baseline, but make the new bundle wait for
            // its own first valid counter instead of inheriting pre-purchase usage.
            editor.putBoolean(KEY_BUNDLE_COUNTER_BASELINE_PENDING, true)
        }
        editor.putLong(KEY_LAST_DURABLE_CHECKPOINT_MS, now).commit()
        MobileDataQuotaGuard.clearForNewBundle(context)
        scheduleNext(context)
        recordCurrentUsage(context)
    }

    fun settingsSummary(context: Context): String {
        val prefs = context.getSharedPreferences("floating_aura", Context.MODE_PRIVATE)
        val grandAllowance = prefs.getLong(KEY_ALLOWANCE_BYTES, 0L)
        val grandUsed = prefs.getLong(KEY_USED_BYTES, 0L).coerceAtLeast(0L)
        val grandPeriod = periodLabel(prefs.getString(KEY_PERIOD, "monthly") ?: "monthly")
        val grandText = if (grandAllowance > 0L) {
            "Grand monthly expectation: ${formatBytes(grandUsed)} / ${formatBytes(grandAllowance)} · ${percent(grandUsed, grandAllowance)}% · $grandPeriod"
        } else "Grand monthly expectation: not configured"
        val bundleAllowance = prefs.getLong(KEY_BUNDLE_ALLOWANCE_BYTES, 0L)
        val bundleActive = bundleAllowance > 0L &&
            (prefs.getBoolean(KEY_BUNDLE_ACTIVE, false) || prefs.getLong(KEY_BUNDLE_CYCLE_START_MS, 0L) > 0L)
        val bundleText = if (bundleActive) {
            val used = prefs.getLong(KEY_BUNDLE_USED_BYTES, 0L).coerceAtLeast(0L)
            val period = periodLabel(prefs.getString(KEY_BUNDLE_PERIOD, "monthly") ?: "monthly")
            "New bundle: ${formatBytes(used)} / ${formatBytes(bundleAllowance)} · ${percent(used, bundleAllowance)}% · $period"
        } else "New bundle: not started · Aura uses the grand monthly expectation"
        val guardPrefs = context.getSharedPreferences(MobileDataGuardService.PREFS, Context.MODE_PRIVATE)
        val guardBlocked = guardPrefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)
        val firewallActive = guardPrefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)
        val guardState = when {
            !guardBlocked -> ""
            firewallActive -> " · INTERNET PAUSED"
            else -> " · END LIMIT LOCKED; FIREWALL NEEDS ATTENTION"
        }
        return "$grandText. $bundleText. Alerts and stop limits apply to the active meter.$guardState${counterDiscontinuityNote(prefs)}"
    }

    /** App-facing usage summary; deliberately excludes VPN/firewall state. */
    fun appUsageSummary(context: Context): String {
        val prefs = context.getSharedPreferences("floating_aura", Context.MODE_PRIVATE)
        val grandAllowance = prefs.getLong(KEY_ALLOWANCE_BYTES, 0L).coerceAtLeast(0L)
        val grandUsed = prefs.getLong(KEY_USED_BYTES, 0L).coerceAtLeast(0L)
        val grandPeriod = periodLabel(prefs.getString(KEY_PERIOD, "monthly") ?: "monthly")
        val grandText = if (grandAllowance > 0L) {
            "Grand monthly total: ${formatBytes(grandUsed)} used of ${formatBytes(grandAllowance)} (${percent(grandUsed, grandAllowance)}%) · $grandPeriod"
        } else {
            "Grand monthly total: ${formatBytes(grandUsed)} accumulated · Set an expectation to see progress."
        }
        val bundleAllowance = prefs.getLong(KEY_BUNDLE_ALLOWANCE_BYTES, 0L).coerceAtLeast(0L)
        val bundleActive = bundleAllowance > 0L && (prefs.getBoolean(KEY_BUNDLE_ACTIVE, false) || prefs.getLong(KEY_BUNDLE_CYCLE_START_MS, 0L) > 0L)
        val bundleText = if (bundleActive) {
            val bundleUsed = prefs.getLong(KEY_BUNDLE_USED_BYTES, 0L).coerceAtLeast(0L)
            val bundlePeriod = periodLabel(prefs.getString(KEY_BUNDLE_PERIOD, "monthly") ?: "monthly")
            "Active bundle: ${formatBytes(bundleUsed)} / ${formatBytes(bundleAllowance)} (${percent(bundleUsed, bundleAllowance)}%) · $bundlePeriod"
        } else {
            "No new bundle active · the Floating Aura follows the grand monthly total."
        }
        return "$grandText\n$bundleText\nBoth totals are tracked independently; starting a new bundle does not reset the grand monthly total.${counterDiscontinuityNote(prefs)}"
    }

    fun activitySummary(context: Context, now: Long = System.currentTimeMillis()): String {
        val prefs = context.getSharedPreferences("floating_aura", Context.MODE_PRIVATE)
        val history = try { JSONArray(prefs.getString(KEY_DAILY_HISTORY, "[]")) } catch (_: Exception) { JSONArray() }
        val cutoff = now - 30L * 24L * 60L * 60L * 1000L
        var total = 0L
        var days = 0
        val recent = mutableListOf<String>()
        for (i in 0 until history.length()) {
            val item = history.optJSONObject(i) ?: continue
            val at = item.optLong("at", 0L)
            if (at >= cutoff && item.has("day")) {
                val bytes = item.optLong("bytes", 0L).coerceAtLeast(0L)
                total = safeAdd(total, bytes)
                if (bytes > 0L) days++
                recent.add("${item.optString("day")}: ${formatBytes(bytes)}")
            }
        }
        if (days == 0) return "No mobile-data samples recorded yet. Usage is sampled hourly in the background while Android permits scheduled work; bundle renewals do not clear saved daily records."
        val latest = recent.takeLast(7).asReversed().joinToString(" · ")
        return "Last 30 days: ${formatBytes(total)} across $days recorded days. Recent days: $latest. History is independent of both plan meters."
    }

    private fun activeSnapshot(prefs: android.content.SharedPreferences): Snapshot {
        val bundleAllowance = prefs.getLong(KEY_BUNDLE_ALLOWANCE_BYTES, 0L)
        if (bundleAllowance > 0L &&
            (prefs.getBoolean(KEY_BUNDLE_ACTIVE, false) || prefs.getLong(KEY_BUNDLE_CYCLE_START_MS, 0L) > 0L)) {
            return Snapshot(prefs.getLong(KEY_BUNDLE_USED_BYTES, 0L).coerceAtLeast(0L), bundleAllowance,
                prefs.getString(KEY_BUNDLE_PERIOD, "monthly") ?: "monthly")
        }
        return Snapshot(prefs.getLong(KEY_USED_BYTES, 0L).coerceAtLeast(0L),
            prefs.getLong(KEY_ALLOWANCE_BYTES, 0L).coerceAtLeast(0L),
            prefs.getString(KEY_PERIOD, "monthly") ?: "monthly")
    }

    /** Counter rollback, unavailable samples, and reboot baselines never invent usage. */
    internal fun counterDelta(previous: Long, current: Long, forceRebase: Boolean = false): Long {
        if (forceRebase || previous < 0L || current < 0L || current < previous) return 0L
        return current - previous
    }

    /** A newly created bundle must not inherit bytes from before its first valid sample. */
    internal fun bundleDelta(delta: Long, baselinePending: Boolean): Long =
        if (baselinePending) 0L else delta.coerceAtLeast(0L)

    /** Pure policy helper used to verify that a reboot never adds counters from two boots. */
    internal fun counterDeltaForBoot(
        previous: Long,
        current: Long,
        previousBootCount: Int,
        currentBootCount: Int
    ): Long {
        val bootChanged = previousBootCount >= 0 && currentBootCount >= 0 &&
            previousBootCount != currentBootCount
        val legacyBaselineUnknown = previous >= 0L && previousBootCount == BOOT_COUNT_NOT_RECORDED
        val bootIdentityBecameAvailable = previousBootCount == BOOT_COUNT_UNKNOWN && currentBootCount >= 0
        return counterDelta(
            previous,
            current,
            forceRebase = bootChanged || legacyBaselineUnknown || bootIdentityBecameAvailable
        )
    }

    private fun readBootCount(context: Context): Int = try {
        Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
    } catch (_: Exception) {
        -1
    }

    private fun counterDiscontinuityNote(prefs: android.content.SharedPreferences): String {
        val at = prefs.getLong(KEY_COUNTER_DISCONTINUITY_AT_MS, 0L)
        if (at <= 0L || System.currentTimeMillis() - at > 7L * 24L * 60L * 60L * 1000L) return ""
        return when (prefs.getString(KEY_COUNTER_DISCONTINUITY_REASON, "")) {
            "reboot" -> " A phone restart was detected; saved progress was retained. Mobile usage since the last successful checkpoint but before shutdown may be undercounted."
            "counter-rollback" -> " A mobile-data counter reset was detected; saved progress was retained and the counter was safely re-baselined. Usage during the reset interval may be undercounted."
            "baseline-migration" -> " A one-time counter baseline was established after the app update; previously saved progress was retained. Usage since the previous checkpoint may be undercounted."
            else -> ""
        }
    }

    private fun cycleDuration(period: String): Long = when (period) {
        "daily" -> 24L * 60L * 60L * 1000L
        "weekly" -> 7L * 24L * 60L * 60L * 1000L
        else -> 30L * 24L * 60L * 60L * 1000L
    }

    private fun periodLabel(period: String): String = when (period) {
        "daily" -> "daily"
        "weekly" -> "weekly"
        else -> "monthly (30 days)"
    }

    private fun percent(used: Long, allowance: Long): Int =
        if (allowance <= 0L) 0 else ((used.toDouble() / allowance.toDouble()) * 100.0).toInt().coerceIn(0, 100)

    private fun appendCycle(history: JSONArray, start: Long, end: Long, used: Long, period: String) {
        history.put(JSONObject().put("cycleStart", start).put("cycleEnd", end).put("cycleBytes", used).put("period", period))
        trimHistory(history)
    }

    private fun appendDailyUsage(history: JSONArray, now: Long, delta: Long) {
        if (delta <= 0L) return
        val day = SimpleDateFormat("yyyyMMdd", Locale.US).format(Date(now))
        for (i in history.length() - 1 downTo 0) {
            val item = history.optJSONObject(i) ?: continue
            if (item.optString("day") == day) {
                item.put("bytes", safeAdd(item.optLong("bytes", 0L), delta))
                item.put("at", now)
                return
            }
        }
        history.put(JSONObject().put("day", day).put("at", now).put("bytes", delta))
        trimHistory(history)
    }

    private fun trimHistory(history: JSONArray) {
        while (history.length() > MAX_HISTORY_DAYS + 12) history.remove(0)
    }

    private fun safeAdd(a: Long, b: Long): Long = if (Long.MAX_VALUE - a < b) Long.MAX_VALUE else a + b

    private fun formatBytes(bytes: Long): String {
        if (bytes < MB) return "${(bytes / 1024.0).let { String.format(Locale.US, "%.0f", it) }} KB"
        val value = bytes.toDouble() / MB.toDouble()
        return if (value >= 1024.0) String.format(Locale.US, "%.2f GB", value / 1024.0)
        else String.format(Locale.US, "%.1f MB", value)
    }
}
