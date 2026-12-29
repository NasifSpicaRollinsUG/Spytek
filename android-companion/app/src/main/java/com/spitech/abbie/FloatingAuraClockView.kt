package com.spitech.abbie

import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.SweepGradient
import android.view.View
import java.text.DecimalFormat
import kotlin.math.cos
import kotlin.math.sin

/** Compact 360-degree instrument; the existing three hands and data meter remain intact. */
internal class FloatingAuraClockView(context: Context) : View(context) {
    private val density = resources.displayMetrics.density
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
    private val prefs = context.getSharedPreferences("floating_aura", Context.MODE_PRIVATE)
    private var battery = -1
    private var mobileBytes = -1L
    private var allowanceBytes = 0L
    private var signal = -1
    private var dataPeriod = "monthly"
    private var dataReadingStatus = "current"
    private var sizeDp = prefs.getInt("size_dp", DEFAULT_SIZE_DP).coerceIn(MIN_SIZE_DP, MAX_SIZE_DP)

    init {
        isFocusable = true
        isClickable = true
        setLayerType(View.LAYER_TYPE_SOFTWARE, null)
        contentDescription = "Abbie Floating Aura. Full circular colour flame with three independent hands and data pacing markers. Long press for settings; drag to reposition."
        setBackgroundColor(android.graphics.Color.TRANSPARENT)
    }

    fun update(
        batteryPercent: Int,
        mobileDataUsedBytes: Long,
        mobileDataAllowanceBytes: Long,
        thirdHandLevel: Int,
        selectedThirdLabel: String,
        selectedThirdValue: String,
        period: String,
        readingStatus: String = "current"
    ) {
        battery = batteryPercent
        mobileBytes = mobileDataUsedBytes
        allowanceBytes = mobileDataAllowanceBytes
        signal = thirdHandLevel
        dataPeriod = period
        dataReadingStatus = readingStatus
        contentDescription = "Abbie Floating Aura. Battery " + if (battery >= 0) battery else "unavailable"
        contentDescription = contentDescription.toString() + ". Mobile data " +
            if (mobileBytes >= 0L && allowanceBytes > 0L) dataPointValue() else "plan not configured"
        contentDescription = contentDescription.toString() + ". " + selectedThirdLabel.lowercase() + " " +
            if (signal >= 0) selectedThirdValue else "unavailable"
        contentDescription = contentDescription.toString() + when (dataReadingStatus) {
            "unavailable" -> ". Mobile data reading unavailable; the last saved progress is being shown."
            "rebaselined" -> ". Mobile data counter recently reset; saved progress is retained, but usage during the reset gap may be missing."
            else -> ""
        }
        invalidate()
    }

    fun setSizeDp(value: Int) {
        sizeDp = value.coerceIn(MIN_SIZE_DP, MAX_SIZE_DP)
        requestLayout()
        invalidate()
    }

    fun sizeDp(): Int = sizeDp
    override fun performClick(): Boolean { super.performClick(); return true }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = (sizeDp * density).toInt()
        setMeasuredDimension(width, width)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return
        val cx = w / 2f
        val cy = h / 2f
        val radius = minOf(w, h) * 0.405f
        val showBattery = prefs.getBoolean("show_battery_hand", true) && battery >= 0
        val showData = prefs.getBoolean("show_data_hand", true) && mobileBytes >= 0L && allowanceBytes > 0L
        val showThird = prefs.getString("third_hand_option", "off") != "off" && signal >= 0
        val showDots = prefs.getBoolean("show_pointer_dots", true)
        val globalNumbers = prefs.getBoolean("show_numeric_values", true)
        val batteryNumber = prefs.getBoolean("show_battery_numeric_value", globalNumbers)
        val dataNumber = prefs.getBoolean("show_data_numeric_value", globalNumbers)
        val thirdNumber = prefs.getBoolean("show_third_numeric_value", globalNumbers)
        val batteryFraction = 1f - battery.coerceIn(0, 100) / 100f
        val dataFraction = if (allowanceBytes > 0L && mobileBytes >= 0L)
            (mobileBytes.toDouble() / allowanceBytes.toDouble()).toFloat().coerceIn(0f, 1f) else 0f
        val thirdFraction = 1f - signal.coerceIn(0, 4) / 4f

        // The flame is a single smooth 360-degree colour field, not three hard colour blocks.
        val flameAlpha = (prefs.getInt(KEY_FLAME_OPACITY, DEFAULT_FLAME_OPACITY).coerceIn(0, 100) * 2.55f).toInt()
        val flameRadius = radius * 1.08f
        val flameBounds = RectF(cx - flameRadius, cy - flameRadius, cx + flameRadius, cy + flameRadius)
        val flameWidth = maxOf(2.8f * density, sizeDp * density * 0.020f)
        val gradient = SweepGradient(
            cx, cy,
            intArrayOf(STATUS_GREEN, STATUS_AMBER, STATUS_RED, STATUS_RED),
            floatArrayOf(0f, 0.3333f, 0.6667f, 1f)
        )
        gradient.setLocalMatrix(Matrix().apply { setRotate(-90f, cx, cy) })
        paint.shader = gradient
        paint.style = Paint.Style.STROKE
        paint.strokeCap = Paint.Cap.ROUND
        paint.strokeWidth = flameWidth
        paint.alpha = flameAlpha
        if (flameAlpha > 0) {
            paint.setShadowLayer(5f * density, 0f, 0f, 0xAAFFFFFF.toInt())
            canvas.drawArc(flameBounds, -90f, 360f, false, paint)
            paint.clearShadowLayer()
        }
        paint.shader = null
        paint.alpha = 255

        if (showData) drawPacingMarkers(canvas, cx, cy, flameRadius, flameWidth, dataFraction, 255)

        if (showBattery) drawPointer(canvas, cx, cy, radius * 0.48f, batteryFraction, battery.toString(), batteryNumber, showDots)
        if (showData) drawPointer(canvas, cx, cy, radius * 0.70f, dataFraction, dataPointValue(), dataNumber, showDots)
        if (showThird) drawPointer(canvas, cx, cy, radius * 0.91f, thirdFraction, signal.toString(), thirdNumber, showDots)

        // A tiny amber hub marker distinguishes a retained/stale meter reading
        // from a normal live reading without changing the Aura's ring geometry.
        if (showData && dataReadingStatus != "current") {
            paint.shader = null
            paint.style = Paint.Style.FILL
            paint.color = STATUS_AMBER
            canvas.drawCircle(cx, cy, maxOf(2.2f * density, sizeDp * density * 0.014f), paint)
        }
    }

    /** One inward-facing tick per expected interval: 24 hourly, 7 daily, or 5 weekly targets. */
    private fun drawPacingMarkers(
        canvas: Canvas,
        cx: Float,
        cy: Float,
        flameRadius: Float,
        flameWidth: Float,
        usedFraction: Float,
        alpha: Int
    ) {
        val count = when (dataPeriod) {
            "daily" -> 24
            "weekly" -> 7
            else -> 5
        }
        val innerEdge = flameRadius - flameWidth * 0.60f
        val tickLength = maxOf(2.0f * density, flameWidth * 0.72f)
        paint.shader = null
        paint.style = Paint.Style.STROKE
        paint.strokeCap = Paint.Cap.ROUND
        paint.strokeWidth = maxOf(1.1f * density, flameWidth * 0.36f)
        for (index in 1..count) {
            // Monthly cycles are 30 days: mark each 7-day target and the final
            // two-day remainder, rather than dividing the month into five equal chunks.
            val target = if (dataPeriod == "monthly") {
                minOf(index * 7f / 30f, 1f)
            } else {
                index.toFloat() / count.toFloat()
            }
            val radians = Math.toRadians((-90f + target * 360f).toDouble())
            val ux = cos(radians).toFloat()
            val uy = sin(radians).toFloat()
            val outerX = cx + ux * innerEdge
            val outerY = cy + uy * innerEdge
            val innerX = cx + ux * (innerEdge - tickLength)
            val innerY = cy + uy * (innerEdge - tickLength)
            paint.color = if (usedFraction + 0.0005f >= target) flameColor(target) else 0xFFFFFFFF.toInt()
            paint.alpha = alpha
            canvas.drawLine(outerX, outerY, innerX, innerY, paint)
        }
        paint.alpha = 255
    }

    private fun drawPointer(canvas: Canvas, cx: Float, cy: Float, length: Float, fraction: Float, value: String, showValue: Boolean, showDot: Boolean) {
        val f = fraction.coerceIn(0f, 1f)
        val radians = Math.toRadians((-90f + f * 360f).toDouble())
        val ux = cos(radians).toFloat()
        val uy = sin(radians).toFloat()
        val x = cx + ux * length
        val y = cy + uy * length
        val color = flameColor(f)

        paint.shader = null
        paint.style = Paint.Style.STROKE
        paint.strokeCap = Paint.Cap.ROUND
        paint.strokeWidth = maxOf(1.35f * density, sizeDp * density * 0.007f)
        paint.color = 0xF5FFFFFF.toInt()
        canvas.drawLine(cx, cy, x, y, paint)
        if (showDot) {
            paint.style = Paint.Style.FILL
            paint.color = color
            canvas.drawCircle(x, y, maxOf(2.4f * density, sizeDp * density * 0.015f), paint)
        }
        if (showValue) {
            val tx = (x + ux * 13f * density).coerceIn(12f * density, width - 12f * density)
            val ty = (y + uy * 13f * density + 4f * density).coerceIn(14f * density, height - 8f * density)
            paint.style = Paint.Style.FILL
            paint.textAlign = Paint.Align.CENTER
            paint.typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD)
            paint.textSize = minOf(11f * density, sizeDp * density * 0.078f)
            drawOutlinedText(canvas, value, tx, ty, color)
        }
    }

    private fun flameColor(fraction: Float): Int {
        val f = fraction.coerceIn(0f, 1f)
        val green = STATUS_GREEN
        val amber = STATUS_AMBER
        val red = STATUS_RED
        return when {
            f < 1f / 3f -> blend(green, amber, f * 3f)
            f < 2f / 3f -> blend(amber, red, (f - 1f / 3f) * 3f)
            else -> red
        }
    }

    private fun blend(from: Int, to: Int, amount: Float): Int {
        val t = amount.coerceIn(0f, 1f)
        val a = android.graphics.Color.alpha(from) + ((android.graphics.Color.alpha(to) - android.graphics.Color.alpha(from)) * t).toInt()
        val r = android.graphics.Color.red(from) + ((android.graphics.Color.red(to) - android.graphics.Color.red(from)) * t).toInt()
        val g = android.graphics.Color.green(from) + ((android.graphics.Color.green(to) - android.graphics.Color.green(from)) * t).toInt()
        val b = android.graphics.Color.blue(from) + ((android.graphics.Color.blue(to) - android.graphics.Color.blue(from)) * t).toInt()
        return android.graphics.Color.argb(a, r, g, b)
    }

    private fun drawOutlinedText(canvas: Canvas, value: String, x: Float, y: Float, color: Int) {
        paint.style = Paint.Style.STROKE
        paint.strokeJoin = Paint.Join.ROUND
        paint.strokeWidth = 2f * density
        paint.color = 0xF0000000.toInt()
        canvas.drawText(value, x, y, paint)
        paint.style = Paint.Style.FILL
        paint.color = color
        canvas.drawText(value, x, y, paint)
    }

    private fun dataPointValue(): String {
        if (prefs.getString("data_point_display", "percentage") == "amount") return formatBytes(mobileBytes)
        val percent = if (allowanceBytes > 0L) ((mobileBytes.toDouble() / allowanceBytes.toDouble()) * 100.0).toInt().coerceIn(0, 100) else 0
        return percent.toString() + "%"
    }

    private fun formatBytes(bytes: Long): String {
        if (bytes < 1024) return bytes.toString() + " B"
        val units = arrayOf("KB", "MB", "GB", "TB")
        var value = bytes.toDouble()
        var index = -1
        do { value /= 1024.0; index++ } while (value >= 1024.0 && index < units.lastIndex)
        return DecimalFormat("0.0").format(value) + " " + units[index]
    }

    companion object {
        const val MIN_SIZE_DP = 100
        const val MAX_SIZE_DP = 220
        const val DEFAULT_SIZE_DP = 144
        const val KEY_FLAME_OPACITY = "flame_opacity_percent"
        const val DEFAULT_FLAME_OPACITY = 88
        private const val STATUS_GREEN = 0xFF36C878.toInt()
        private const val STATUS_AMBER = 0xFFFFB547.toInt()
        private const val STATUS_RED = 0xFFFF5252.toInt()
    }
}
