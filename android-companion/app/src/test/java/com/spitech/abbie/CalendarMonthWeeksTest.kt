package com.spitech.abbie

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CalendarMonthWeeksTest {
    @Test
    fun splitsMonthsIntoIndependentSevenDayBucketsAndKeepsFifthPartialWeek() {
        val weeks = CalendarMonthWeeks.forMonth(31)
        assertEquals(5, weeks.size)
        assertEquals(CalendarMonthWeek(1, 1, 7), weeks[0])
        assertEquals(CalendarMonthWeek(2, 8, 14), weeks[1])
        assertEquals(CalendarMonthWeek(3, 15, 21), weeks[2])
        assertEquals(CalendarMonthWeek(4, 22, 28), weeks[3])
        assertEquals(CalendarMonthWeek(5, 29, 31), weeks[4])
    }

    @Test
    fun handlesTwentyEightAndThirtyDayMonths() {
        assertEquals(4, CalendarMonthWeeks.forMonth(28).size)
        assertEquals(5, CalendarMonthWeeks.forMonth(30).size)
        assertEquals(CalendarMonthWeek(5, 29, 30), CalendarMonthWeeks.forMonth(30).last())
    }

    @Test
    fun choosesTheCurrentWeekAndFiltersWithoutMixingAdjacentWeeks() {
        val week = CalendarMonthWeeks.forDay(15, 31)!!
        val days = (1..21).toList()
        assertEquals(3, CalendarMonthWeeks.currentWeekNumber(15))
        assertEquals(listOf(15, 16, 17, 18, 19, 20, 21), CalendarMonthWeeks.filter(days, week) { it })
        assertTrue(CalendarMonthWeeks.filter(days, week) { it }.none { it < 15 || it > 21 })
    }
}
