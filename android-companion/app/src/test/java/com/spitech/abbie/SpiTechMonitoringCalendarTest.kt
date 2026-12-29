package com.spitech.abbie

import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SpiTechMonitoringCalendarTest {
    @Test
    fun currentMonthStartsAtLocalMidnightOnTheFirstAndEndsAtNextMonth() {
        val at = GregorianCalendar(TimeZone.getTimeZone("Africa/Kampala")).apply {
            set(2026, Calendar.DECEMBER, 17, 14, 35, 20)
            set(Calendar.MILLISECOND, 123)
        }.timeInMillis

        val month = SpiTechMonitoringCalendar.currentMonthWindow(at)
        val start = Calendar.getInstance(TimeZone.getTimeZone(month.timeZoneId)).apply {
            timeInMillis = month.startMillis
        }
        val end = Calendar.getInstance(TimeZone.getTimeZone(month.timeZoneId)).apply {
            timeInMillis = month.endMillis
        }

        assertEquals(2026, month.year)
        assertEquals(Calendar.DECEMBER, month.month)
        assertEquals(17, month.currentDay)
        assertEquals(31, month.daysInMonth)
        assertEquals(1, start.get(Calendar.DAY_OF_MONTH))
        assertEquals(0, start.get(Calendar.HOUR_OF_DAY))
        assertEquals(0, start.get(Calendar.MINUTE))
        assertEquals(0, start.get(Calendar.SECOND))
        assertEquals(0, start.get(Calendar.MILLISECOND))
        assertEquals(Calendar.JANUARY, end.get(Calendar.MONTH))
        assertEquals(1, end.get(Calendar.DAY_OF_MONTH))
        assertEquals(0, end.get(Calendar.HOUR_OF_DAY))
    }

    @Test
    fun monthWindowUsesRealLeapAndThirtyDayMonthLengths() {
        val zone = TimeZone.getTimeZone("Africa/Kampala")
        val february2024 = GregorianCalendar(zone).apply { set(2024, Calendar.FEBRUARY, 12, 12, 0) }.timeInMillis
        val april2026 = GregorianCalendar(zone).apply { set(2026, Calendar.APRIL, 12, 12, 0) }.timeInMillis

        assertEquals(29, SpiTechMonitoringCalendar.currentMonthWindow(february2024).daysInMonth)
        assertEquals(30, SpiTechMonitoringCalendar.currentMonthWindow(april2026).daysInMonth)
    }

    @Test
    fun graphSeriesContainsEveryCalendarDateAndLeavesMissingDatesEmpty() {
        val zone = TimeZone.getTimeZone("Africa/Kampala")
        val at = GregorianCalendar(zone).apply { set(2026, Calendar.DECEMBER, 17, 9, 0) }.timeInMillis
        val month = SpiTechMonitoringCalendar.currentMonthWindow(at)
        val points = SpiTechMonitoringCalendar.buildMonthPoints(
            month,
            listOf(
                SpiTechDailyRecord("2026-12-01", 8, 3, 0),
                SpiTechDailyRecord("2026-12-03", 5, 2, 1),
                SpiTechDailyRecord("2026-12-17", 11, 6, 2)
            )
        )

        assertEquals(31, points.size)
        assertEquals("1", points.first().label)
        assertEquals("31", points.last().label)
        assertEquals(8, points[0].received)
        assertEquals(0, points[1].received)
        assertEquals(0, points[1].sent)
        assertEquals(0, points[1].errors)
        assertEquals(5, points[2].received)
        assertEquals(11, points[16].received)
        assertTrue(points.drop(17).all { it.received == 0 && it.sent == 0 && it.errors == 0 })
    }

    @Test
    fun graphMonthRangeLabelShowsActualMonthLength() {
        val zone = TimeZone.getTimeZone("Africa/Kampala")
        val february = GregorianCalendar(zone).apply { set(2024, Calendar.FEBRUARY, 7, 10, 0) }.timeInMillis
        val label = SpiTechMonitoringCalendar.monthRangeLabel(
            SpiTechMonitoringCalendar.currentMonthWindow(february),
            java.util.Locale.US
        )

        assertEquals("1–29 February 2024", label)
    }
}
