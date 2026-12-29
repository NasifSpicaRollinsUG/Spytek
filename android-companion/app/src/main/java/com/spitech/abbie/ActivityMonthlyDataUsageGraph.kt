package com.spitech.abbie

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.view.View

/**
 * Compact seven-day chart for the selected week on the Activity page.
 * The caller supplies only the selected seven-day month-relative bucket.
 * Empty and future dates remain zero until Android records usage.
 */
internal class ActivityMonthlyDataUsageGraph(
    context: Context,
    private val accentColor: Int,
    private val mutedColor: Int
) : View(context) {
    private val density = resources.displayMetrics.density
    private val barPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var dailyUsage: List<MobileDataUsageStats.DailyUsage> = emptyList()

    fun setData(values: List<MobileDataUsageStats.DailyUsage>) {
        dailyUsage = values.sortedBy { it.day }
        val total = dailyUsage.sumOf { it.bytes }
        val lastDay = dailyUsage.lastOrNull()?.day ?: 0
        contentDescription = if (lastDay > 0) {
            "Weekly mobile data chart from day " + (dailyUsage.firstOrNull()?.day ?: 0) +
                " to day " + lastDay + ". Selected-week total " + MobileDataUsageStats.format(total) + "."
        } else {
            "Daily mobile data chart is empty."
        }
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val desiredHeight = (176f * density).toInt()
        setMeasuredDimension(
            resolveSize(suggestedMinimumWidth, widthMeasureSpec),
            resolveSize(desiredHeight, heightMeasureSpec)
        )
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)

        val left = 8f * density
        val right = width - 8f * density
        val top = 12f * density
        val bottom = height - 29f * density
        val chartWidth = (right - left).coerceAtLeast(1f)
        val chartHeight = (bottom - top).coerceAtLeast(1f)

        gridPaint.color = (mutedColor and 0x00FFFFFF) or 0x33000000
        gridPaint.strokeWidth = 1f * density
        for (step in 0..3) {
            val y = top + chartHeight * step / 3f
            canvas.drawLine(left, y, right, y, gridPaint)
        }

        textPaint.color = mutedColor
        textPaint.textSize = 9f * density
        textPaint.typeface = android.graphics.Typeface.create(
            "sans-serif",
            android.graphics.Typeface.NORMAL
        )

        if (dailyUsage.isEmpty()) {
            textPaint.textAlign = Paint.Align.LEFT
            textPaint.textSize = 11f * density
            canvas.drawText("No usage data for this week", left, top + chartHeight / 2f, textPaint)
            return
        }

        val maxBytes = (dailyUsage.maxOfOrNull { it.bytes } ?: 0L).coerceAtLeast(0L)
        if (maxBytes == 0L) {
            textPaint.textAlign = Paint.Align.CENTER
            textPaint.textSize = 11f * density
            canvas.drawText("No mobile data recorded yet", (left + right) / 2f, top + chartHeight / 2f, textPaint)
        } else {
            val slotWidth = chartWidth / dailyUsage.size
            val barWidth = minOf(slotWidth * 0.68f, 12f * density).coerceAtLeast(2f * density)
            barPaint.color = accentColor
            dailyUsage.forEachIndexed { index, usage ->
                val barHeight = chartHeight * (usage.bytes.toDouble() / maxBytes.toDouble()).toFloat()
                val centerX = left + slotWidth * (index + 0.5f)
                val barTop = bottom - barHeight
                canvas.drawRoundRect(
                    RectF(
                        centerX - barWidth / 2f,
                        barTop,
                        centerX + barWidth / 2f,
                        bottom
                    ),
                    3f * density,
                    3f * density,
                    barPaint
                )
            }
        }

        textPaint.color = mutedColor
        textPaint.textSize = 9f * density
        textPaint.textAlign = Paint.Align.CENTER
        val slotWidth = chartWidth / dailyUsage.size
        dailyUsage.forEachIndexed { index, usage ->
            val day = usage.day
            if (index == 0 || index == dailyUsage.lastIndex || day % 5 == 0) {
                val x = left + slotWidth * (index + 0.5f)
                canvas.drawText(day.toString(), x, height - 7f * density, textPaint)
            }
        }
    }
}
