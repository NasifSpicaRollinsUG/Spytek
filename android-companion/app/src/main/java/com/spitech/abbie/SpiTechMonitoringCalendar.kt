package com.spitech.abbie

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

internal data class SpiTechMonitoringPoint(
    val label: String,
    val received: Int,
    val sent: Int,
    val errors: Int
)

internal data class SpiTechDailyRecord(
    val date: String,
    val received: Int,
    val sent: Int,
    val errors: Int
)

internal data class SpiTechCalendarMonth(
    val year: Int,
    val month: Int,
    val currentDay: Int,
    val daysInMonth: Int,
    val startMillis: Long,
    val endMillis: Long,
    val timeZoneId: String
)

/**
 * Calendar helpers for Spi_tech monitoring. The backend groups events by
 * Africa/Kampala local date, so the Android chart uses the same timezone.
 */
internal object SpiTechMonitoringCalendar {
    const val TIME_ZONE_ID = "Africa/Kampala"

    fun currentMonthWindow(
        atMillis: Long = System.currentTimeMillis(),
        timeZoneId: String = TIME_ZONE_ID
    ): SpiTechCalendarMonth {
        val zone = TimeZone.getTimeZone(timeZoneId)
        val calendar = Calendar.getInstance(zone, Locale.ROOT).apply {
            timeInMillis = atMillis
        }
        val year = calendar.get(Calendar.YEAR)
        val month = calendar.get(Calendar.MONTH)
        val currentDay = calendar.get(Calendar.DAY_OF_MONTH)
        val daysInMonth = calendar.getActualMaximum(Calendar.DAY_OF_MONTH)

        calendar.set(Calendar.DAY_OF_MONTH, 1)
        calendar.set(Calendar.HOUR_OF_DAY, 0)
        calendar.set(Calendar.MINUTE, 0)
        calendar.set(Calendar.SECOND, 0)
        calendar.set(Calendar.MILLISECOND, 0)
        val startMillis = calendar.timeInMillis
        calendar.add(Calendar.MONTH, 1)
        val endMillis = calendar.timeInMillis

        return SpiTechCalendarMonth(
            year = year,
            month = month,
            currentDay = currentDay,
            daysInMonth = daysInMonth,
            startMillis = startMillis,
            endMillis = endMillis,
            timeZoneId = timeZoneId
        )
    }

    /** Returns one slot for every date in the month, preserving empty dates. */
    fun buildMonthPoints(
        month: SpiTechCalendarMonth,
        records: List<SpiTechDailyRecord>
    ): List<SpiTechMonitoringPoint> {
        val recordsByDate = records.associateBy { it.date }
        val calendar = Calendar.getInstance(TimeZone.getTimeZone(month.timeZoneId), Locale.ROOT).apply {
            timeInMillis = month.startMillis
        }
        val dateFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
            timeZone = TimeZone.getTimeZone(month.timeZoneId)
        }

        return (1..month.daysInMonth).map { day ->
            calendar.set(Calendar.DAY_OF_MONTH, day)
            val dateKey = dateFormat.format(Date(calendar.timeInMillis))
            val record = recordsByDate[dateKey]
            SpiTechMonitoringPoint(
                label = day.toString(),
                received = record?.received?.coerceAtLeast(0) ?: 0,
                sent = record?.sent?.coerceAtLeast(0) ?: 0,
                errors = record?.errors?.coerceAtLeast(0) ?: 0
            )
        }
    }

    fun monthRangeLabel(month: SpiTechCalendarMonth, locale: Locale = Locale.getDefault()): String {
        val monthLabel = SimpleDateFormat("MMMM yyyy", locale).apply {
            timeZone = TimeZone.getTimeZone(month.timeZoneId)
        }.format(Date(month.startMillis))
        return "1–${month.daysInMonth} $monthLabel"
    }
}
