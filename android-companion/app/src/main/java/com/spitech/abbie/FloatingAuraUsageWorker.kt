package com.spitech.abbie

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters

/**
 * Durable backup sampler for the Floating Aura's accumulated mobile-data meter.
 * WorkManager persists this periodic work across process death and device reboot.
 */
internal class FloatingAuraUsageWorker(
    context: Context,
    parameters: WorkerParameters
) : Worker(context, parameters) {
    override fun doWork(): Result = try {
        FloatingAuraDataPlan.recordCurrentUsage(applicationContext)
        Result.success()
    } catch (_: Exception) {
        Result.retry()
    }
}
