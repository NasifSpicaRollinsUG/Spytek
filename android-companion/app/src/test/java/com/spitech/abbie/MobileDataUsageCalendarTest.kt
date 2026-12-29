package com.spitech.abbie

import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Test

class MobileDataUsageCalendarTest {
    @Test
    fun calendarMonthAlwaysBeginsAtLocalMidnightOnTheFirst() {
        withTimeZone("Africa/Kampala") {
            val now = GregorianCalendar(2026, Calendar.DECEMBER, 17, 14, 35, 20).timeInMillis

            val window = MobileDataUsageStats.calendarMonthWindow(now)
            val start = Calendar.getInstance().apply { timeInMillis = window.startMillis }

            assertEquals(Calendar.DECEMBER, start.get(Calendar.MONTH))
            assertEquals(1, start.get(Calendar.DAY_OF_MONTH))
            assertEquals(0, start.get(Calendar.HOUR_OF_DAY))
            assertEquals(0, start.get(Calendar.MINUTE))
            assertEquals(0, start.get(Calendar.SECOND))
            assertEquals(0, start.get(Calendar.MILLISECOND))
            assertEquals(17, window.currentDay)
            assertEquals(31, window.daysInMonth)
        }
    }

    @Test
    fun calendarMonthWindowUsesTheActualLeapYearMonthLength() {
        withTimeZone("Africa/Kampala") {
            val leapFebruary = GregorianCalendar(2024, Calendar.FEBRUARY, 20, 9, 0).timeInMillis
            val normalFebruary = GregorianCalendar(2025, Calendar.FEBRUARY, 20, 9, 0).timeInMillis

            assertEquals(29, MobileDataUsageStats.calendarMonthWindow(leapFebruary).daysInMonth)
            assertEquals(28, MobileDataUsageStats.calendarMonthWindow(normalFebruary).daysInMonth)
        }
    }

    private fun withTimeZone(id: String, block: () -> Unit) {
        val previous = TimeZone.getDefault()
        try {
            TimeZone.setDefault(TimeZone.getTimeZone(id))
            block()
        } finally {
            TimeZone.setDefault(previous)
        }
    }
}
