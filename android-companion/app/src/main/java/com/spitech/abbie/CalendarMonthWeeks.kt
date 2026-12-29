package com.spitech.abbie

/** Fixed seven-day blocks within a calendar month; months may have a fifth partial week. */
internal data class CalendarMonthWeek(
    val number: Int,
    val startDay: Int,
    val endDay: Int
) {
    val label: String get() = "Week $number"
    val rangeLabel: String get() = "Days $startDay–$endDay"
}

internal object CalendarMonthWeeks {
    fun forMonth(daysInMonth: Int): List<CalendarMonthWeek> {
        val safeDays = daysInMonth.coerceIn(28, 31)
        return (1..safeDays step 7).mapIndexed { index, start ->
            CalendarMonthWeek(
                number = index + 1,
                startDay = start,
                endDay = minOf(start + 6, safeDays)
            )
        }
    }

    fun currentWeekNumber(dayOfMonth: Int): Int =
        ((dayOfMonth.coerceAtLeast(1) - 1) / 7) + 1

    fun forDay(dayOfMonth: Int, daysInMonth: Int): CalendarMonthWeek? =
        forMonth(daysInMonth).firstOrNull { dayOfMonth in it.startDay..it.endDay }

    fun <T> filter(values: List<T>, week: CalendarMonthWeek, dayOf: (T) -> Int): List<T> =
        values.filter { dayOf(it) in week.startDay..week.endDay }
}
