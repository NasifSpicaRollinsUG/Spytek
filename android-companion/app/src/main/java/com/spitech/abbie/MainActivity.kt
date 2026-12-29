package com.spitech.abbie

import com.spitech.abbie.ui.design.AbbieDesignSystem
import androidx.activity.ComponentActivity

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import androidx.core.content.IntentCompat
import android.content.BroadcastReceiver
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothDevice
import android.net.TrafficStats
import android.telephony.TelephonyManager
import android.content.pm.PackageManager
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.content.ActivityNotFoundException
import android.os.VibrationEffect
import android.os.Vibrator
import java.util.Locale
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.widget.Button
import android.app.NotificationManager
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.text.InputFilter
import android.text.InputType
import android.widget.ScrollView
import android.widget.SeekBar
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.View
import android.view.ViewGroup
import org.json.JSONObject
import org.json.JSONArray
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.MessageDigest
import java.util.UUID
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

private const val REQUEST_BACKGROUND_IMAGE = 5107
private const val KEY_BACKGROUND_IMAGE_URI = "abbie_background_image_uri"

private class ControlRoomRingView(
    context: android.content.Context,
    progress: Float,
    centerText: String,
    private val accentColor: Int,
    private val mutedColor: Int
) : View(context) {
    private val density = resources.displayMetrics.density
    private val ringPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val textPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private var progressValue = progress.coerceIn(0f, 100f)
    private var centerValue = centerText
    fun update(progress: Float, text: String) {
        progressValue = progress.coerceIn(0f, 100f)
        centerValue = text
        contentDescription = text
        invalidate()
    }
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val desired = (80f * density).toInt()
        setMeasuredDimension(resolveSize(desired, widthMeasureSpec), resolveSize(desired, heightMeasureSpec))
    }
    override fun onDraw(canvas: android.graphics.Canvas) {
        super.onDraw(canvas)
        val radius = minOf(width, height) / 2f - 4f * density
        val cx = width / 2f
        val cy = height / 2f
        val bounds = android.graphics.RectF(cx - radius, cy - radius, cx + radius, cy + radius)
        ringPaint.style = android.graphics.Paint.Style.STROKE
        ringPaint.strokeWidth = 5f * density
        ringPaint.strokeCap = android.graphics.Paint.Cap.ROUND
        ringPaint.color = android.graphics.Color.argb(70, android.graphics.Color.red(mutedColor), android.graphics.Color.green(mutedColor), android.graphics.Color.blue(mutedColor))
        canvas.drawArc(bounds, -90f, 360f, false, ringPaint)
        ringPaint.color = accentColor
        canvas.drawArc(bounds, -90f, progressValue * 3.6f, false, ringPaint)
        textPaint.color = android.graphics.Color.WHITE
        textPaint.textAlign = android.graphics.Paint.Align.CENTER
        textPaint.typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD)
        textPaint.textSize = 13f * density
        canvas.drawText(centerValue.take(8), cx, cy - (textPaint.ascent() + textPaint.descent()) / 2f, textPaint)
    }
}

private class PremiumPillSwitch(
    context: android.content.Context,
    initiallyChecked: Boolean,
    private val accentColor: Int,
    private val offTrackColor: Int,
    private val onChanged: (Boolean) -> Unit
) : View(context) {
    private val density = resources.displayMetrics.density
    private val trackPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val thumbPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private var position = if (initiallyChecked) 1f else 0f
    var checked = initiallyChecked
        private set

    init {
        setLayerType(View.LAYER_TYPE_SOFTWARE, null)
        isClickable = true
        isFocusable = true
        contentDescription = if (checked) "On" else "Off"
        setOnClickListener {
            checked = !checked
            contentDescription = if (checked) "On" else "Off"
            onChanged(checked)
            android.animation.ValueAnimator.ofFloat(position, if (checked) 1f else 0f).apply {
                duration = 190L
                addUpdateListener {
                    position = it.animatedValue as Float
                    invalidate()
                }
                start()
            }
        }
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        setMeasuredDimension((52 * density).toInt(), (32 * density).toInt())
    }

    override fun onDraw(canvas: android.graphics.Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        val radius = h / 2f

        trackPaint.style = android.graphics.Paint.Style.FILL
        trackPaint.shader = if (position > 0.001f) android.graphics.LinearGradient(
            0f, 0f, w, h,
            intArrayOf(accentColor, accentColor),
            null, android.graphics.Shader.TileMode.CLAMP
        ) else null
        trackPaint.color = offTrackColor
        canvas.drawRoundRect(0f, 0f, w, h, radius, radius, trackPaint)
        trackPaint.shader = null

        val thumbRadius = 11f * density
        val start = radius
        val end = w - radius
        val cx = start + (end - start) * position
        val cy = h / 2f
        thumbPaint.style = android.graphics.Paint.Style.FILL
        thumbPaint.color = if (checked) android.graphics.Color.WHITE else 0xFF777786.toInt()
        thumbPaint.setShadowLayer(3f * density, 0f, 2f * density, 0x99000000.toInt())
        canvas.drawCircle(cx, cy, thumbRadius, thumbPaint)
        thumbPaint.clearShadowLayer()

        trackPaint.style = android.graphics.Paint.Style.STROKE
        trackPaint.strokeWidth = 0.7f * density
        trackPaint.color = 0x33FFFFFF
        canvas.drawRoundRect(0.5f, 0.5f, w - 0.5f, h - 0.5f, radius, radius, trackPaint)
        trackPaint.style = android.graphics.Paint.Style.FILL
    }
}

class MainActivity : ComponentActivity() {
    private lateinit var status: TextView
    private lateinit var pairingStatus: TextView
    private lateinit var pairButton: Button
    private lateinit var deviceCommandStatus: TextView
    private lateinit var deviceStatus: TextView
    private var resumeHandsFreeAfterVoice = false
    private var selectedTab: String = "home"
    private var selectedTheme: String = "hybrid"
    private var lastRenderedTab: String = "home"
    private var renderedPage: ScrollView? = null
    private var renderedScrollTab: String? = null
    private var findPhoneRingtone: RingtoneLoopPlayer? = null
    private var phoneVibrator: Vibrator? = null
    @Volatile private var commandPollInProgress = false
    private val commandPoll = object : Runnable { override fun run() { pollForCommands(); mainHandler.postDelayed(this, 8000) } }
    @Volatile private var pairingInProgress = false
    private val worker: ExecutorService = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var monitoringRefreshAction: (() -> Unit)? = null
    private var ownerControlRoomRefreshAction: (() -> Unit)? = null
    private var spiTechConnectionRefreshAction: (() -> Unit)? = null
    private var mobileDataGuardPanel: MobileDataGuardPanel? = null
    private val spiTechConnectionPoll = object : Runnable {
        override fun run() {
            spiTechConnectionRefreshAction?.invoke()
            mainHandler.postDelayed(this, 5_000L)
        }
    }
    private val monitoringPoll = object : Runnable {
        override fun run() {
            monitoringRefreshAction?.invoke()
            ownerControlRoomRefreshAction?.invoke()
            mainHandler.postDelayed(this, 30_000L)
        }
    }
    private val batteryGaugeSamples = mutableMapOf<String, ArrayDeque<Double>>()
    private fun averagedBatteryReading(key: String, sample: Double?): Double? {
        if (sample == null || !sample.isFinite()) return null
        val samples = batteryGaugeSamples.getOrPut(key) { ArrayDeque() }
        samples.addLast(sample)
        while (samples.size > 5) samples.removeFirst()
        return samples.average()
    }
    private fun batteryVoltageFullScaleMv(): Int =
        getPreferences(MODE_PRIVATE).getInt("battery_voltage_full_scale_mv", 4400).coerceIn(4000, 5000)
    private fun learnedFullChargeMah(): Int =
        getPreferences(MODE_PRIVATE).getInt("battery_learned_full_charge_mah", 4000).coerceIn(2500, 6000)
    private fun learnedFullEnergyWh(): Double =
        getPreferences(MODE_PRIVATE).getFloat("battery_learned_full_energy_wh", 15.4f).toDouble().coerceIn(8.0, 25.0)
    private fun chargePowerFullScaleW(): Double =
        getPreferences(MODE_PRIVATE).getFloat("battery_charge_power_full_scale_w", 10f).toDouble().coerceIn(5.0, 30.0)
    private fun batteryCurrentScaleMicroA(): Double =
        getPreferences(MODE_PRIVATE).getFloat("battery_current_scale_micro_a", 2_000_000f).toDouble().coerceIn(1_000_000.0, 5_000_000.0)
    private fun currentScaleLabel(maxMagnitudeMicroA: Double): String {
        val range = (maxMagnitudeMicroA / 1_000_000.0).formatTwo()
        val learned = getPreferences(MODE_PRIVATE).contains("battery_current_scale_micro_a")
        return if (learned) "−$range A DISCHARGE · 0 · +$range A CHARGE · LEARNED PEAK"
        else "−$range A DISCHARGE · 0 · +$range A CHARGE · LEARNING"
    }
    private fun fullChargeMahLabel(): String {
        val value = learnedFullChargeMah()
        return if (getPreferences(MODE_PRIVATE).contains("battery_learned_full_charge_mah"))
            "LEARNED FULL · $value mAh"
        else "A001SH NOMINAL · $value mAh · LEARNING WHEN FULL"
    }
    private fun fullEnergyLabel(): String {
        val value = learnedFullEnergyWh().formatTwo()
        return if (getPreferences(MODE_PRIVATE).contains("battery_learned_full_energy_wh"))
            "LEARNED FULL · $value Wh"
        else "ESTIMATED FULL · $value Wh · LEARNING WHEN FULL"
    }
    private fun voltageScaleLabel(fullScaleMv: Int): String {
        val value = (fullScaleMv / 1000.0).formatTwo()
        return if (getPreferences(MODE_PRIVATE).contains("battery_voltage_full_scale_mv"))
            "LEARNED FULL · $value V"
        else "REFERENCE FULL · $value V · LEARNING WHEN FULL"
    }
    private fun chargePowerScaleLabel(fullScaleW: Double): String =
        if (getPreferences(MODE_PRIVATE).contains("battery_charge_power_full_scale_w"))
            "LEARNED PEAK · ${fullScaleW.formatTwo()} W + HEADROOM"
        else "STARTING SCALE · ${fullScaleW.formatTwo()} W · LEARNING"
    private fun Double.formatTwo(): String = String.format(java.util.Locale.US, "%.2f", this)

    private var liveBatteryGauge: ArcGaugeView? = null
    private var liveTemperatureGauge: ArcGaugeView? = null
    private var homeBatteryVisual: HomeStatusVisualView? = null
    private var homeNetworkVisual: HomeStatusVisualView? = null
    private var homeLinkVisual: HomeStatusVisualView? = null
    private var homeBatteryValue: TextView? = null
    private var homeNetworkValue: TextView? = null
    private var homeLinkValue: TextView? = null
    private var liveChargingGauge: ArcGaugeView? = null
    private var liveVoltageGauge: ArcGaugeView? = null
    private var liveCurrentGauge: ArcGaugeView? = null
    private var liveCapacityGauge: ArcGaugeView? = null
    private var liveEnergyGauge: ArcGaugeView? = null
    private var liveBatteryGraph: BatteryHistoryGraphView? = null
    private val batteryHistorySamples = ArrayDeque<Int>()
    private var lastBatteryGraphSampleAt = 0L
    private var liveBatteryDetails: TextView? = null

    private var liveSpeedText: TextView? = null
    private var lastTrafficRx = TrafficStats.getTotalRxBytes()
    private var lastTrafficTx = TrafficStats.getTotalTxBytes()
    private var lastTrafficSampleAt = System.currentTimeMillis()
    private val liveMetricsPoll = object : Runnable {
        override fun run() { updateLiveMetrics(); mainHandler.postDelayed(this, 1000L) }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        AbbieLivePhoneService.start(this)
        selectedTab = if (intent.getBooleanExtra(EXTRA_OPEN_SETTINGS, false)) "settings" else "home"
        val savedTheme = getPreferences(MODE_PRIVATE).getString("abbie_theme", "adaptive") ?: "adaptive"
        selectedTheme = AbbieDesignSystem.normaliseTheme(savedTheme)
        if (selectedTheme != savedTheme) getPreferences(MODE_PRIVATE).edit().putString("abbie_theme", selectedTheme).apply()
        AbbieDesignSystem.refreshBackgroundPalette(this)
        AbbieHourlyScheduler.scheduleNext(this)
        recordActivity("Abbie opened", "Your device dashboard session started.", "session")
        render()
        if (!intent.getBooleanExtra(EXTRA_OPEN_SETTINGS, false) &&
            getPreferences(MODE_PRIVATE).getBoolean("greet_on_app_open", false)) {
            AbbieAudio.playCue(this, "app_open", notification = false)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.getBooleanExtra(EXTRA_OPEN_SETTINGS, false)) {
            setIntent(intent)
            selectedTab = "settings"
            getPreferences(MODE_PRIVATE).edit().putString("abbie_selected_tab", selectedTab).apply()
            render()
        }
    }

    override fun onResume() {
        super.onResume()
        AbbieDesignSystem.refreshBackgroundPalette(this)
        AbbieLivePhoneService.start(this) // Re-check optional camera permission after returning from Settings.
        if (::status.isInitialized) render()
        mobileDataGuardPanel?.refresh()
        mainHandler.removeCallbacks(liveMetricsPoll)
        mainHandler.removeCallbacks(monitoringPoll)
        mainHandler.removeCallbacks(spiTechConnectionPoll)
        mainHandler.post(monitoringPoll)
        mainHandler.post(spiTechConnectionPoll)
        lastTrafficRx = TrafficStats.getTotalRxBytes()
        lastTrafficTx = TrafficStats.getTotalTxBytes()
        lastTrafficSampleAt = System.currentTimeMillis()
        mainHandler.post(liveMetricsPoll)
        if (getPreferences(MODE_PRIVATE).getBoolean("remote_control_enabled", true) &&
            getPreferences(MODE_PRIVATE).contains(PAIRED_DEVICE_ID)) startRemoteCommandService()
        if (::pairingStatus.isInitialized && !pairingInProgress) {
            val deviceId = getPreferences(MODE_PRIVATE).getString(PAIRED_DEVICE_ID, null)
            pairingStatus.text = if (deviceId == null) {
                "Phone pairing: not paired"
            } else {
                "Phone pairing: paired ($deviceId)"
            }
            pairButton.visibility = if (deviceId == null) View.VISIBLE else View.GONE
            pairButton.isEnabled = deviceId == null
        }
    }

    override fun onPause() {
        mainHandler.removeCallbacks(commandPoll)
        mainHandler.removeCallbacks(liveMetricsPoll)
        mainHandler.removeCallbacks(monitoringPoll)
        mainHandler.removeCallbacks(spiTechConnectionPoll)
        super.onPause()
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(commandPoll)
        mainHandler.removeCallbacks(liveMetricsPoll)
        mainHandler.removeCallbacks(monitoringPoll)
        mainHandler.removeCallbacks(spiTechConnectionPoll)
        monitoringRefreshAction = null
        ownerControlRoomRefreshAction = null
        spiTechConnectionRefreshAction = null
        worker.shutdownNow()
        stopFindMyPhone()
        super.onDestroy()
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (selectedTab != "home") {
            selectedTab = "home"
            getPreferences(MODE_PRIVATE).edit().putString("abbie_selected_tab", selectedTab).apply()
            render()
        } else {
            super.onBackPressed()
        }
    }

    private fun render() {
        val previousScrollY = if (renderedScrollTab == selectedTab) renderedPage?.scrollY ?: 0 else 0
        val layoutPrefs = getPreferences(MODE_PRIVATE)
        val layoutScale = layoutPrefs.getFloat("abbie_layout_scale", 1.0f).coerceIn(0.80f, 1.20f)
        val fontScale = layoutPrefs.getInt("abbie_font_scale", 100).coerceIn(85, 120) / 100f
        val iconScale = layoutPrefs.getInt("abbie_icon_scale", 100).coerceIn(80, 130) / 100f
        val cardRadius = layoutPrefs.getInt("abbie_card_radius", 22).coerceIn(12, 32).toFloat()
        val cardSpacing = layoutPrefs.getInt("abbie_card_spacing", 14).coerceIn(6, 28)
        val cardPaddingScale = layoutPrefs.getInt("abbie_card_padding", 100).coerceIn(80, 120) / 100f
        fun dp(v: Int) = (v * resources.displayMetrics.density * layoutScale).toInt()
        val page = ScrollView(this).apply {
            background = AbbieDesignSystem.pageSurface(this@MainActivity, selectedTheme)
            isFillViewport = true
            clipToPadding = false
        }
        val screenRoot = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(AbbieDesignSystem.color("background", selectedTheme))
        }
        screenRoot.addView(page, LinearLayout.LayoutParams(-1, 0, 1f))
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            // Keep the wallpaper visible through every destination and avoid
            // reserving an oversized empty strip at the bottom of the page.
            setBackgroundColor(android.graphics.Color.TRANSPARENT)
            setPadding(dp(20), dp(18), dp(20), dp(12))
        }
        page.addView(root)

        fun card(parent: LinearLayout, padding: Int = 18): LinearLayout {
            val view = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                val scaledPadding = (padding * cardPaddingScale).toInt()
                setPadding(dp(scaledPadding), dp(scaledPadding), dp(scaledPadding), dp(scaledPadding))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, cardRadius)
                elevation = 0f
            }
            val params = LinearLayout.LayoutParams(-1, -2)
            params.bottomMargin = dp(cardSpacing)
            parent.addView(view, params)
            return view
        }
        fun heading(parent: LinearLayout, value: String, subtitle: String? = null) {
            parent.addView(TextView(this).apply {
                text = value
                textSize = 18f * fontScale
                letterSpacing = .01f
                setTextColor(uiColor("text"))
                setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD), android.graphics.Typeface.BOLD)
            })
            if (subtitle != null) parent.addView(TextView(this).apply {
                text = subtitle
                textSize = 12f * fontScale
                setTextColor(uiColor("muted"))
                setPadding(0, dp(4), 0, dp(10))
            })
        }
        fun note(parent: LinearLayout, value: String, size: Float = 13f): TextView {
            return TextView(this).apply {
                text = value
                textSize = size * fontScale
                setTextColor(uiColor("muted"))
                setLineSpacing(dp(3).toFloat(), 1f)
                parent.addView(this)
            }
        }
        fun tile(parent: LinearLayout, emoji: String, label: String, detail: String, action: () -> Unit) {
            val view = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = android.view.Gravity.CENTER
                setPadding(dp(8), dp(13), dp(8), dp(13))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 18f)
                setOnClickListener {
                    speak("Opening $label. $detail.")
                    action()
                }
            }
            view.addView(AbbieIconView(this@MainActivity, label), LinearLayout.LayoutParams(dp((30 * iconScale).toInt()), dp((30 * iconScale).toInt())).apply {
                gravity = android.view.Gravity.CENTER_HORIZONTAL
                bottomMargin = dp(3)
            })
            view.addView(TextView(this).apply {
                text = label
                textSize = 12f * fontScale
                gravity = android.view.Gravity.CENTER
                setTextColor(uiColor("text"))
                setTypeface(null, android.graphics.Typeface.BOLD)
                setPadding(0, dp(5), 0, dp(2))
            })
            view.addView(TextView(this).apply {
                text = detail
                textSize = 10f * fontScale
                gravity = android.view.Gravity.CENTER
                setTextColor(uiColor("muted"))
            })
            val params = LinearLayout.LayoutParams(0, -2, 1f)
            params.setMargins(dp(4), 0, dp(4), dp(4))
            parent.addView(view, params)
        }
        fun tileRow(parent: LinearLayout, items: List<Triple<String, String, String>>, actions: List<() -> Unit>) {
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            parent.addView(row)
            items.forEachIndexed { index, item ->
                tile(row, item.first, item.second, item.third, actions[index])
            }
        }
        fun sectionButton(parent: LinearLayout, label: String, action: () -> Unit) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                minimumHeight = dp(40)
                setPadding(dp(10), dp(5), dp(8), dp(5))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 11f)
                isFocusable = true
                isClickable = true
                contentDescription = label
                setOnClickListener { action() }
            }
            row.addView(TextView(this).apply {
                text = label
                textSize = 12f * fontScale
                setTextColor(uiColor("text"))
                gravity = android.view.Gravity.CENTER_VERTICAL
            }, LinearLayout.LayoutParams(0, -2, 1f))
            row.addView(TextView(this).apply {
                text = "›"
                textSize = 22f
                setTextColor(uiColor("muted"))
                gravity = android.view.Gravity.CENTER
            }, LinearLayout.LayoutParams(dp(22), -2))
            parent.addView(row, LinearLayout.LayoutParams(-1, -2).apply {
                bottomMargin = dp(5)
            })
        }
        fun settingSwitch(parent: LinearLayout, title: String, description: String, checked: Boolean, onToggle: (Boolean) -> Unit): View {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                setPadding(dp(2), dp(11), dp(2), dp(11))
                isFocusable = true
            }
            val copy = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            copy.addView(TextView(this).apply {
                text = title
                textSize = 14f * fontScale
                setTextColor(uiColor("text"))
                setTypeface(null, android.graphics.Typeface.BOLD)
            })
            copy.addView(TextView(this).apply {
                text = description
                textSize = 11f * fontScale
                setTextColor(uiColor("muted"))
                setPadding(0, dp(3), dp(8), 0)
            })
            row.addView(copy, LinearLayout.LayoutParams(0, -2, 1f))
            val control = PremiumPillSwitch(this, checked, uiColor("accent"), uiColor("border"), onToggle)
            row.addView(control, LinearLayout.LayoutParams(dp(52), dp(32)))
            row.setOnClickListener { control.performClick() }
            parent.addView(row)
            parent.addView(View(this).apply { setBackgroundColor(0x22FFFFFF) },
                LinearLayout.LayoutParams(-1, dp(1)))
            return control
        }

        fun settingSlider(
            parent: LinearLayout,
            title: String,
            description: String,
            preferenceKey: String,
            defaultValue: Int,
            minValue: Int = 0,
            maxValue: Int = 150
        ) {
            val prefs = getPreferences(MODE_PRIVATE)
            val currentValue = prefs.getInt(preferenceKey, defaultValue).coerceIn(minValue, maxValue)
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(0, dp(12), 0, dp(12))
            }
            val label = TextView(this).apply {
                text = getString(R.string.abbie_slider_value, title, currentValue)
                textSize = 14f
                setTextColor(uiColor("text"))
                setTypeface(null, android.graphics.Typeface.BOLD)
            }
            row.addView(label)
            row.addView(TextView(this).apply {
                text = description
                textSize = 11f
                setTextColor(uiColor("muted"))
                setPadding(0, dp(3), 0, dp(4))
            })
            val slider = SeekBar(this).apply {
                max = maxValue - minValue
                progress = currentValue - minValue
                progressTintList = android.content.res.ColorStateList.valueOf(uiColor("accent"))
                thumbTintList = android.content.res.ColorStateList.valueOf(uiColor("text"))
                progressBackgroundTintList = android.content.res.ColorStateList.valueOf(uiColor("border"))
                elevation = dp(4).toFloat()
                setPadding(dp(2), 0, dp(2), 0)
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, value: Int, fromUser: Boolean) {
                        label.text = getString(R.string.abbie_slider_value, title, value + minValue)
                    }
                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {
                        val selected = ((seekBar?.progress ?: (defaultValue - minValue)) + minValue).coerceIn(minValue, maxValue)
                        prefs.edit().putInt(preferenceKey, selected).apply()
                        if (preferenceKey == "abbie_tts_speech_rate_percent" ||
                            preferenceKey == "abbie_tts_pitch_percent") {
                            AbbieSpeechCoordinator.refreshVoiceSettings(this@MainActivity)
                        }
                    }
                })
            }
            row.addView(slider, LinearLayout.LayoutParams(-1, dp(42)))
            parent.addView(row)
            parent.addView(View(this).apply { setBackgroundColor(uiColor("border")) }, LinearLayout.LayoutParams(-1, dp(1)))
        }
        fun accentPanel(parent: LinearLayout, content: LinearLayout.() -> Unit): LinearLayout {
            val panel = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(20), dp(20), dp(20), dp(20))
                background = AbbieDesignSystem.heroSurface(this@MainActivity, selectedTheme, 26f)
                elevation = dp(6).toFloat()
            }
            val params = LinearLayout.LayoutParams(-1, -2)
            params.bottomMargin = dp(15)
            parent.addView(panel, params)
            panel.content()
            return panel
        }

        val tabs = linkedMapOf(
            "home" to "Overview",
            "battery" to "Battery",
            "network" to "Network",
            "commands" to "VPN",
            "security" to "Security",
            "connection" to "Spi_tech",
            "activity" to "Activity",
            "settings" to "Settings"
        )
        if (selectedTab == "phone") {
            selectedTab = "commands"
            getPreferences(MODE_PRIVATE).edit().putString("abbie_selected_tab", selectedTab).apply()
        }
        if (!tabs.containsKey(selectedTab)) selectedTab = "home"
        val pages = linkedMapOf<String, LinearLayout>()
        tabs.keys.forEach { key ->
            pages[key] = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; visibility = View.GONE }
        }

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, dp(15))
        }
        if (selectedTab != "home") {
            header.addView(TextView(this).apply {
                text = "‹"
                textSize = 32f
                gravity = android.view.Gravity.CENTER
                setTextColor(uiColor("text"))
                contentDescription = "Back to Home"
                isFocusable = true
                setOnClickListener {
                    selectedTab = "home"
                    getPreferences(MODE_PRIVATE).edit().putString("abbie_selected_tab", selectedTab).apply()
                    render()
                }
            }, LinearLayout.LayoutParams(dp(42), dp(44)).apply { rightMargin = dp(8) })
        }
        val brand = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val brandTitle = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
        }
        brandTitle.addView(TextView(this).apply {
            text = "♥"
            textSize = 25f
            setTextColor(0xFFFF4568.toInt())
            gravity = android.view.Gravity.CENTER
            contentDescription = "Abbie heart"
        }, LinearLayout.LayoutParams(-2, -2).apply { rightMargin = dp(7) })
        brandTitle.addView(TextView(this).apply {
            text = getString(R.string.abbie_brand_title, getString(R.string.abbie_ui_81f38cf2))
            textSize = 29f
            setTextColor(uiColor("text"))
            setTypeface(null, android.graphics.Typeface.BOLD)
        })
        brand.addView(brandTitle)
        brand.addView(TextView(this).apply {
            text = getString(R.string.abbie_ui_a0b0678a)
            textSize = 9f
            letterSpacing = .18f
            setTextColor(uiColor("muted"))
        })
        header.addView(brand, LinearLayout.LayoutParams(0, -2, 1f))
        header.addView(TextView(this).apply {
            text = getString(R.string.abbie_ui_f1017e0b)
            textSize = 9f
            letterSpacing = .10f
            setTextColor(uiColor("accent"))
            setPadding(dp(10), dp(8), dp(10), dp(8))
            background = AbbieDesignSystem.statusPill(this@MainActivity, selectedTheme)
        })
        header.addView(TextView(this).apply {
            text = "⋮"
            textSize = 25f
            gravity = android.view.Gravity.CENTER
            setTextColor(uiColor("text"))
            setPadding(dp(10), 0, dp(10), dp(2))
            contentDescription = "More options"
            isFocusable = true
            setOnClickListener {
                val menu = android.widget.PopupMenu(this@MainActivity, this)
                menu.menu.add("Appearance & layout").setOnMenuItemClickListener {
                    selectedTab = "settings"
                    getPreferences(MODE_PRIVATE).edit().putString("abbie_selected_tab", selectedTab).putString("abbie_settings_category", "appearance").apply()
                    render()
                    true
                }
                menu.menu.add("Settings").setOnMenuItemClickListener {
                    selectedTab = "settings"
                    getPreferences(MODE_PRIVATE).edit().putString("abbie_selected_tab", selectedTab).apply()
                    render()
                    true
                }
                menu.menu.add("About Abbie").setOnMenuItemClickListener {
                    AlertDialog.Builder(this@MainActivity).setTitle("Abbie").setMessage("Device controls and monitoring for your phone, with a secure Spi_tech connection. Customize the interface from Settings.").setPositiveButton("Close", null).show()
                    true
                }
                menu.show()
            }
        }, LinearLayout.LayoutParams(dp(40), dp(44)))
        root.addView(header)

        val home = pages["home"]!!
        // Keep rotated glass panels from being clipped at their perspective edges.
        home.clipChildren = false
        home.clipToPadding = false
        root.clipChildren = false
        root.clipToPadding = false
        fun applyHomeDepth(surface: View, radiusDp: Int) {
            // A shallow perspective tilt makes the glass read as a physical
            // surface rather than a flat card viewed straight from above.
            surface.background = AbbieDesignSystem.glassSurface(
                this@MainActivity, selectedTheme, radiusDp.toFloat()
            )
            surface.cameraDistance = 10_000f * resources.displayMetrics.density
            surface.rotationX = 2.6f
            surface.rotationY = -0.35f
            surface.translationZ = dp(5).toFloat()
            surface.elevation = dp(9).toFloat()
            surface.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        }
        val homeWelcome = card(home, 16)
        applyHomeDepth(homeWelcome, 20)
        heading(homeWelcome, "Device overview", "Phone controls, protection and Spi_tech connection")
        note(homeWelcome, "Manage this phone, review its status and control connected services.")

        val batterySnapshot = PhoneControlManager.batterySnapshot(this)
        val connectivityManager = getSystemService(ConnectivityManager::class.java)
        val networkCapabilities = connectivityManager?.activeNetwork?.let { connectivityManager.getNetworkCapabilities(it) }
        val networkState = when {
            networkCapabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true -> "Online"
            connectivityManager?.activeNetwork != null -> "Limited"
            else -> "Offline"
        }
        val pairedDeviceId = getPreferences(MODE_PRIVATE).getString(PAIRED_DEVICE_ID, null)
        val homeStatus = card(home)
        heading(homeStatus, "Live device status", "Live signals · visual indicators")
        val statusRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER
        }
        fun statusVisual(kind: String, title: String, value: String): HomeStatusVisualView {
            val visual = HomeStatusVisualView(this, kind)
            val tile = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = android.view.Gravity.CENTER
                setPadding(dp(5), dp(7), dp(5), dp(8))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 17f)
                cameraDistance = 9_000f * resources.displayMetrics.density
                rotationX = 4.5f
                rotationY = when (kind) { "battery" -> -1.2f; "network" -> 0f; else -> 1.2f }
                elevation = dp(7).toFloat()
                translationZ = dp(3).toFloat()
            }
            tile.addView(visual, LinearLayout.LayoutParams(-1, dp(76)))
            tile.addView(TextView(this).apply {
                text = title.uppercase(Locale.ROOT)
                textSize = 9f * fontScale
                letterSpacing = .10f
                gravity = android.view.Gravity.CENTER
                setTextColor(uiColor("muted"))
                setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD))
                setPadding(0, dp(1), 0, dp(2))
            })
            val valueView = TextView(this).apply {
                text = value
                textSize = 11f * fontScale
                gravity = android.view.Gravity.CENTER
                maxLines = 1
                setTextColor(uiColor("text"))
                setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD))
            }
            tile.addView(valueView)
            when (kind) {
                "battery" -> homeBatteryValue = valueView
                "network" -> homeNetworkValue = valueView
                else -> homeLinkValue = valueView
            }
            statusRow.addView(tile, LinearLayout.LayoutParams(0, dp(132), 1f).apply {
                setMargins(dp(3), dp(4), dp(3), dp(4))
            })
            return visual
        }
        homeBatteryVisual = statusVisual(
            "battery",
            "Battery",
            if (batterySnapshot.percent >= 0) "${batterySnapshot.percent}% · ${if (batterySnapshot.charging) "Charging" else "On battery"}" else "Unavailable"
        ).also {
            it.updateBattery(batterySnapshot.percent, batterySnapshot.charging)
        }
        homeNetworkVisual = statusVisual("network", "Network", networkState).also {
            it.updateNetwork(networkState == "Online", networkState == "Limited")
        }
        homeLinkVisual = statusVisual(
            "link",
            "Spi_tech",
            if (pairedDeviceId != null) "Paired" else "Not paired"
        ).also { it.updateLink(pairedDeviceId != null) }
        homeStatus.addView(statusRow)
        fun homeTileRow(parent: LinearLayout, items: List<Triple<String, String, String>>, actions: List<() -> Unit>) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER
                clipChildren = false
                clipToPadding = false
            }
            parent.addView(row)
            items.forEachIndexed { index, item ->
                val tileView = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    gravity = android.view.Gravity.CENTER
                    setPadding(dp(6), dp(6), dp(6), dp(5))
                    background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 17f)
                    cameraDistance = 8_000f * resources.displayMetrics.density
                    elevation = dp(6).toFloat()
                    translationZ = dp(2).toFloat()
                    isFocusable = true
                    isClickable = true
                    contentDescription = "${item.second}. ${item.third}"
                    setOnTouchListener { view, event ->
                        when (event.actionMasked) {
                            android.view.MotionEvent.ACTION_DOWN -> view.animate()
                                .translationY(dp(2).toFloat()).translationZ(0f)
                                .setDuration(85L).start()
                            android.view.MotionEvent.ACTION_UP,
                            android.view.MotionEvent.ACTION_CANCEL -> view.animate()
                                .translationY(0f).translationZ(dp(2).toFloat())
                                .setDuration(145L).start()
                        }
                        false
                    }
                    setOnClickListener {
                        speak("Opening ${item.second}. ${item.third}.")
                        actions[index]()
                    }
                }
                val pedestal = android.widget.FrameLayout(this).apply {
                    background = android.graphics.drawable.GradientDrawable(
                        android.graphics.drawable.GradientDrawable.Orientation.TL_BR,
                        intArrayOf(0xCC315263.toInt(), 0xCC142530.toInt(), 0xDD0B151E.toInt())
                    ).apply {
                        cornerRadius = dp(17).toFloat()
                        setStroke(dp(1), 0x668FE8DE)
                    }
                    cameraDistance = 7_000f * resources.displayMetrics.density
                    rotationX = 9f
                    rotationY = if (index % 2 == 0) -3f else 3f
                    elevation = dp(7).toFloat()
                    addView(AbbieIconView(this@MainActivity, item.first), android.widget.FrameLayout.LayoutParams(
                        dp(44), dp(44), android.view.Gravity.CENTER
                    ))
                }
                tileView.addView(pedestal, LinearLayout.LayoutParams(dp(52), dp(52)).apply {
                    bottomMargin = dp(3)
                })
                tileView.addView(TextView(this).apply {
                    text = item.second
                    textSize = 11.5f * fontScale
                    gravity = android.view.Gravity.CENTER
                    setTextColor(uiColor("text"))
                    setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD))
                })
                tileView.addView(TextView(this).apply {
                    text = item.third
                    textSize = 9f * fontScale
                    gravity = android.view.Gravity.CENTER
                    maxLines = 1
                    setTextColor(uiColor("muted"))
                    setPadding(0, dp(2), 0, 0)
                })
                row.addView(tileView, LinearLayout.LayoutParams(0, dp(95), 1f).apply {
                    setMargins(dp(4), dp(4), dp(4), dp(4))
                })
            }
        }
        val homeShortcuts = card(home)
        applyHomeDepth(homeShortcuts, 20)
        heading(homeShortcuts, "Device controls", "Open a feature to manage or inspect it")
        homeTileRow(homeShortcuts, listOf(Triple("battery", "Battery", "Power & health"), Triple("network", "Network", "Connectivity")), listOf({ selectedTab = "battery"; render() }, { selectedTab = "network"; render() }))
        homeTileRow(homeShortcuts, listOf(Triple("vpn", "VPN", "Mobile data protection"), Triple("security", "Security", "Lock screen")), listOf({ selectedTab = "commands"; render() }, { selectedTab = "security"; render() }))
        homeTileRow(homeShortcuts, listOf(Triple("spi_tech", "Spi_tech", "Cloud connection"), Triple("activity", "Activity", "Device events")), listOf({ selectedTab = "connection"; render() }, { selectedTab = "activity"; render() }))
        val batteryPage = pages["battery"]!!
        val batteryGauge = ArcGaugeView(this, "BATTERY LEVEL",
            if (batterySnapshot.percent >= 0) batterySnapshot.percent.toString() + "%" else "—",
            if (batterySnapshot.percent >= 0) batterySnapshot.percent / 100f else null,
            if (batterySnapshot.charging) "EXTERNAL POWER CONNECTED" else "RUNNING ON BATTERY",
            0xFF63D8C6.toInt(), batterySnapshot.charging)
        val temperatureGauge = ArcGaugeView(this, "CELL TEMPERATURE",
            batterySnapshot.temperatureC?.let { "%.1f°".format(it) } ?: "—",
            BatteryGaugeCalibration.fractionOfFull(batterySnapshot.temperatureC, 50.0),
            "THERMAL RANGE · 0–50 °C", 0xFFFFB45C.toInt(), false, true, true)
        val voltageFullScaleMv = batteryVoltageFullScaleMv()
        val initialVoltageAverage = averagedBatteryReading("voltage", batterySnapshot.voltageMv?.toDouble())
        val voltageGauge = ArcGaugeView(this, "CELL VOLTAGE",
            initialVoltageAverage?.let { "%.2f V".format(it / 1000.0) } ?: "—",
            BatteryGaugeCalibration.voltageFraction(initialVoltageAverage, voltageFullScaleMv),
            voltageScaleLabel(voltageFullScaleMv), 0xFF78BDF4.toInt(), false, true, true)
        val initialCurrentScale = batteryCurrentScaleMicroA()
        val currentGauge = ArcGaugeView(this, "BATTERY CURRENT",
            batterySnapshot.currentMicroA?.let { "%+.0f mA".format(it / 1000.0) } ?: "—",
            BatteryGaugeCalibration.bipolarCurrentFraction(batterySnapshot.currentMicroA?.toDouble(), initialCurrentScale),
            currentScaleLabel(initialCurrentScale), 0xFF78BDF4.toInt(), false, true, false, true)
        val initialPowerScale = chargePowerFullScaleW()
        val chargingGauge = ArcGaugeView(this, "CHARGE POWER",
            batterySnapshot.chargingPowerW?.let { "%.1f W".format(it) } ?: "—",
            BatteryGaugeCalibration.fractionOfFull(batterySnapshot.chargingPowerW, initialPowerScale),
            chargePowerScaleLabel(initialPowerScale), 0xFF63D8C6.toInt(), batterySnapshot.charging, true)
        val initialFullMah = learnedFullChargeMah()
        val capacityGauge = ArcGaugeView(this, "REMAINING CHARGE",
            batterySnapshot.chargeCounterMah?.let { "$it mAh" } ?: "—",
            BatteryGaugeCalibration.fractionOfFull(batterySnapshot.chargeCounterMah?.toDouble(), initialFullMah.toDouble()),
            fullChargeMahLabel(), 0xFF78BDF4.toInt())
        val initialFullEnergy = learnedFullEnergyWh()
        val energyGauge = ArcGaugeView(this, "ENERGY RESERVE",
            batterySnapshot.energyWh?.let { "%.1f Wh".format(it) } ?: "—",
            BatteryGaugeCalibration.fractionOfFull(batterySnapshot.energyWh, initialFullEnergy),
            fullEnergyLabel(), 0xFF78BDF4.toInt())
        liveBatteryGauge = batteryGauge
        liveTemperatureGauge = temperatureGauge
        liveVoltageGauge = voltageGauge
        liveCurrentGauge = currentGauge
        liveCapacityGauge = capacityGauge
        liveEnergyGauge = energyGauge
        liveChargingGauge = chargingGauge
        // The animated helper overlays only the instrument stack, never the history
        // graph or diagnostics. Both layers share the same measured 850 dp stack.
        val batteryPanel = accentPanel(batteryPage) {
            setPadding(dp(12), dp(14), dp(12), dp(12))
            background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 22f)
            elevation = 0f
            heading(this, "BATTERY  /  LIVE DASHBOARD", "LIVE DEVICE TELEMETRY · AUTOMATIC ONE-SECOND UPDATES")
            addView(batteryGauge, LinearLayout.LayoutParams(-1, dp(246)).apply { bottomMargin = dp(10) })
            fun instrumentTile(gauge: ArcGaugeView): View =
                LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    gravity = android.view.Gravity.CENTER
                    background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 18f)
                    addView(gauge, LinearLayout.LayoutParams(-1, dp(190)))
                }
            fun instrumentRow(first: ArcGaugeView, second: ArcGaugeView) {
                val row = LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = android.view.Gravity.CENTER
                }
                row.addView(instrumentTile(first), LinearLayout.LayoutParams(0, dp(190), 1f).apply { rightMargin = dp(5) })
                row.addView(instrumentTile(second), LinearLayout.LayoutParams(0, dp(190), 1f).apply { leftMargin = dp(5) })
                addView(row, LinearLayout.LayoutParams(-1, dp(190)).apply { bottomMargin = dp(8) })
            }
            instrumentRow(temperatureGauge, voltageGauge)
            instrumentRow(currentGauge, chargingGauge)
            instrumentRow(capacityGauge, energyGauge)
        }
        val historyCard = card(batteryPage)
        heading(historyCard, "Live battery telemetry", "Session trend · samples collected while Abbie is open")
        val batteryGraph = BatteryHistoryGraphView(this)
        batteryHistorySamples.forEach { batteryGraph.addSample(it) }
        if (batteryHistorySamples.isEmpty()) batteryGraph.addSample(batterySnapshot.percent)
        liveBatteryGraph = batteryGraph
        historyCard.addView(batteryGraph, LinearLayout.LayoutParams(-1, dp(150)))
        note(historyCard, "The graph uses real battery percentage samples collected during this session. It does not invent historical readings.")
        val batteryInfo = card(batteryPage)
        heading(batteryInfo, "Battery diagnostics", "Live readings exposed by Android")
        val batteryDetails = note(batteryInfo, formatBatteryDetails(batterySnapshot), 13f)
        liveBatteryDetails = batteryDetails
        val batteryTip = card(batteryPage)
        heading(batteryTip, "Power-analysis instruments")
        note(batteryTip, "Every instrument stays in its dashboard position. If Android does not expose a measurement, the tile says so instead of disappearing. Charging power reacts when external power is connected.")

        val network = pages["network"]!!
        heading(card(network), "Network & connections", "Live throughput, cellular radio type and nearby Bluetooth devices.")
        val speedCard = card(network)
        heading(speedCard, "Live internet speed", "One-second measurement from Android traffic counters")
        val speedText = note(speedCard, "Starting live download and upload monitoring…", 13f)
        liveSpeedText = speedText
        note(speedCard, "Updates automatically every second while Abbie is open. Device traffic-counter estimates may show 0 B/s when idle.")
        val wireless = card(network)
        heading(wireless, "Wireless status", "Live device connectivity is shown here. Change wireless preferences only from Settings.")
        val wifiManager = applicationContext.getSystemService(android.content.Context.WIFI_SERVICE) as android.net.wifi.WifiManager
        val bluetoothAdapterForSwitch = getSystemService(BluetoothManager::class.java)?.adapter
        val mobileDataEnabled = try {
            if (checkSelfPermission(Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED)
                (getSystemService(TELEPHONY_SERVICE) as TelephonyManager).isDataEnabled
            else null
        } catch (_: Exception) { null }
        note(wireless, "Wi-Fi: " + if (wifiManager.isWifiEnabled) "On" else "Off")
        note(wireless, "Bluetooth: " + if (bluetoothAdapterForSwitch?.isEnabled == true) "On" else "Off")
        note(wireless, "Mobile data: " + (mobileDataEnabled?.let { if (it) "On" else "Off" } ?: "Status unavailable"))
        val bluetoothCard = card(network)
        heading(bluetoothCard, "Bluetooth devices", "Paired devices are listed here. Android 10 often does not share accessory battery percentages.")
        val bluetoothList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        bluetoothCard.addView(bluetoothList)
        fun refreshBluetoothDevices() {
            bluetoothList.removeAllViews()
            val adapter = getSystemService(BluetoothManager::class.java)?.adapter
            if (adapter == null) {
                bluetoothList.addView(TextView(this).apply { text = getString(R.string.abbie_ui_2f859992); setTextColor(uiColor(getString(R.string.abbie_ui_1c6c9890))) })
            } else {
                val hasConnectPermission = Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
                    checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
                if (!hasConnectPermission) {
                    bluetoothList.addView(TextView(this).apply {
                        text = getString(R.string.abbie_ui_80422de8)
                        setTextColor(uiColor("muted"))
                    })
                    bluetoothList.addView(actionButton("Grant nearby devices access") {
                        requestPermissions(arrayOf(Manifest.permission.BLUETOOTH_CONNECT), REQUEST_BLUETOOTH_CONNECT)
                    })
                    return
                }
                if (!adapter.isEnabled) {
                    bluetoothList.addView(TextView(this).apply { text = getString(R.string.abbie_ui_a90178d8); setTextColor(uiColor(getString(R.string.abbie_ui_1c6c9890))) })
                    return
                }
                val paired = try { adapter.bondedDevices.orEmpty().toList().sortedBy { it.name ?: it.address } } catch (_: Exception) { emptyList() }
                if (paired.isEmpty()) bluetoothList.addView(TextView(this).apply { text = getString(R.string.abbie_ui_8fa82f20); setTextColor(uiColor(getString(R.string.abbie_ui_1c6c9890))) })
                paired.forEach { device ->
                    bluetoothList.addView(TextView(this).apply {
                        text = getString(R.string.abbie_bluetooth_device, device.name ?: getString(R.string.abbie_ui_87f5d5eb), device.address)
                        textSize = 13f
                        setTextColor(uiColor("text"))
                        setPadding(0, dp(8), 0, dp(8))
                    })
                }
                listOf(BluetoothProfile.HEADSET, BluetoothProfile.A2DP, BluetoothProfile.GATT).forEach { profile ->
                    try {
                        adapter.getProfileProxy(this, object : BluetoothProfile.ServiceListener {
                            override fun onServiceConnected(profileType: Int, proxy: BluetoothProfile) {
                                try {
                                    proxy.connectedDevices.forEach { device ->
                                        bluetoothList.addView(TextView(this@MainActivity).apply {
                                            text = getString(R.string.abbie_bluetooth_profile,
                                                device.name ?: getString(R.string.abbie_ui_2611980d),
                                                device.address,
                                                when (profileType) {
                                                    BluetoothProfile.HEADSET -> getString(R.string.abbie_bluetooth_headset)
                                                    BluetoothProfile.A2DP -> getString(R.string.abbie_bluetooth_audio_streaming)
                                                    else -> getString(R.string.abbie_bluetooth_le_gatt)
                                                })
                                            textSize = 13f
                                            setTextColor(0xFF38A77D.toInt())
                                            setPadding(dp(4), dp(7), 0, dp(7))
                                        })
                                    }
                                } catch (_: SecurityException) { }
                                try { adapter.closeProfileProxy(profileType, proxy) } catch (_: Exception) { }
                            }
                            override fun onServiceDisconnected(profileType: Int) { }
                        }, profile)
                    } catch (_: Exception) { }
                }
            }
        }
        refreshBluetoothDevices()
        sectionButton(bluetoothCard, "Search nearby Bluetooth devices") {
            val adapter = getSystemService(BluetoothManager::class.java)?.adapter
            if (adapter != null) {
                val requiredBluetoothPermissions = mutableListOf<String>()
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    if (checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                        requiredBluetoothPermissions.add(Manifest.permission.BLUETOOTH_CONNECT)
                    }
                    if (checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) != PackageManager.PERMISSION_GRANTED) {
                        requiredBluetoothPermissions.add(Manifest.permission.BLUETOOTH_SCAN)
                    }
                }
                if (requiredBluetoothPermissions.isNotEmpty()) {
                    bluetoothList.addView(TextView(this).apply {
                        text = getString(R.string.abbie_ui_d97777b2)
                        setTextColor(uiColor("muted"))
                    })
                    bluetoothList.addView(actionButton("Grant Bluetooth permissions") {
                        requestPermissions(requiredBluetoothPermissions.toTypedArray(), REQUEST_BLUETOOTH_SCAN)
                    })
                } else if (!adapter.isEnabled) {
                    bluetoothList.addView(TextView(this).apply { text = getString(R.string.abbie_ui_68fe1c83); setTextColor(uiColor(getString(R.string.abbie_ui_1c6c9890))) })
                } else if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION), REQUEST_LOCATION)
                } else {
                    try {
                        if (adapter.isDiscovering) adapter.cancelDiscovery()
                        lateinit var foundReceiver: BroadcastReceiver
                        foundReceiver = object : BroadcastReceiver() {
                            override fun onReceive(context: android.content.Context?, intent: Intent?) {
                                when (intent?.action) {
                                    BluetoothDevice.ACTION_FOUND -> {
                                        val device = IntentCompat.getParcelableExtra(intent, BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java) ?: return
                                        val battery = intent.getIntExtra("android.bluetooth.device.extra.BATTERY_LEVEL", -1)
                                        bluetoothList.addView(TextView(this@MainActivity).apply {
                                            text = getString(R.string.abbie_bluetooth_found_device,
                                                device.name ?: getString(R.string.abbie_ui_87f5d5eb),
                                                device.address,
                                                when (device.type) {
                                                    BluetoothDevice.DEVICE_TYPE_LE -> getString(R.string.abbie_bluetooth_le)
                                                    BluetoothDevice.DEVICE_TYPE_DUAL -> getString(R.string.abbie_bluetooth_dual)
                                                    BluetoothDevice.DEVICE_TYPE_CLASSIC -> getString(R.string.abbie_bluetooth_classic)
                                                    else -> getString(R.string.abbie_bluetooth_unknown)
                                                },
                                                when (device.bondState) {
                                                    BluetoothDevice.BOND_BONDED -> getString(R.string.abbie_bluetooth_paired)
                                                    BluetoothDevice.BOND_BONDING -> getString(R.string.abbie_bluetooth_pairing)
                                                    else -> getString(R.string.abbie_bluetooth_not_paired)
                                                },
                                                if (battery in 0..100) getString(R.string.abbie_percent_value, battery) else getString(R.string.abbie_bluetooth_battery_unknown))
                                            textSize = 12f
                                            setTextColor(uiColor("text"))
                                            setPadding(dp(4), dp(7), 0, dp(7))
                                        })
                                    }
                                    BluetoothAdapter.ACTION_DISCOVERY_FINISHED -> {
                                        bluetoothList.addView(TextView(this@MainActivity).apply { text = getString(R.string.abbie_ui_f636ed11); setTextColor(uiColor(getString(R.string.abbie_ui_1c6c9890))) })
                                        try { unregisterReceiver(foundReceiver) } catch (_: Exception) { }
                                    }
                                }
                            }
                        }
                        val filter = android.content.IntentFilter().apply {
                            addAction(BluetoothDevice.ACTION_FOUND)
                            addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED)
                        }
                        registerReceiver(foundReceiver, filter)
                        val started = adapter.startDiscovery()
                        bluetoothList.addView(TextView(this).apply { text = if (started) getString(R.string.abbie_ui_8916b607) else getString(R.string.abbie_ui_acd6942); setTextColor(uiColor(getString(R.string.abbie_ui_13e3e9b7))) })
                    } catch (_: SecurityException) {
                        bluetoothList.addView(TextView(this).apply { text = getString(R.string.abbie_ui_3132f659); setTextColor(uiColor(getString(R.string.abbie_ui_1c6c9890))) })
                    }
                }
            }
        }
        val networkNote = card(network)
        heading(networkNote, "Android access limits")
        note(networkNote, "Live speed is based on device counters and can read zero when idle. Cellular type requires phone-state access. Bluetooth discovery requires location permission on Android 10; connected accessory battery levels are not universally exposed.")

        val commands = pages["commands"]!!
        val guardPanel = MobileDataGuardPanel(
            host = this,
            textColor = uiColor("text"),
            mutedColor = uiColor("muted"),
            accentColor = uiColor("accent"),
            borderColor = uiColor("border"),
            glassBackground = AbbieDesignSystem.glassSurface(this, selectedTheme, cardRadius)
        ) {
            getPreferences(MODE_PRIVATE).edit().putString("abbie_settings_category", "floating").apply()
            selectedTab = "settings"
            getPreferences(MODE_PRIVATE).edit().putString("abbie_selected_tab", selectedTab).apply()
            render()
        }
        mobileDataGuardPanel = guardPanel
        commands.addView(guardPanel, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(cardSpacing) })


        val security = pages["security"]!!
        heading(card(security), "Security & lock screen", "Your Android security stays in control.")
        val lock = card(security)
        val lockStatus = note(lock, "")
        fun refreshLock() {
            lockStatus.text = getString(
                R.string.abbie_lock_status,
                if (LockCredentialStore.hasCredential(this)) getString(R.string.abbie_ui_f86b4a85) else getString(R.string.abbie_ui_227cf099),
                if (LockCredentialStore.isAccessibilityEnabled(this)) getString(R.string.abbie_accessibility_enabled) else getString(R.string.abbie_accessibility_not_enabled),
                LockCredentialStore.lastResult(this)
            )
        }
        refreshLock()
        note(lock, "Your Android PIN, password and biometrics remain authoritative. Abbie only requests the normal Android unlock flow.")
        val privacy = card(security)
        heading(privacy, "Privacy")
        note(privacy, "Your saved unlock credential is encrypted locally with Android Keystore. It is not sent to Spi_tech. Abbie cannot bypass your PIN, password or biometrics.")
        val lockControls = card(security)
        heading(lockControls, "Lock-screen controls", "Optional controls protected by Android's own security.")
        note(lockControls, "Accessibility access: " + if (LockCredentialStore.isAccessibilityEnabled(this)) "Enabled" else "Not enabled")
        sectionButton(lockControls, "Open Android accessibility settings") {
            try { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) } catch (_: Exception) {}
        }
        sectionButton(lockControls, "Set PIN / password securely") { showUnlockCredentialDialog(); refreshLock() }
        sectionButton(lockControls, "Request normal Android unlock") {
            PhoneControlManager.requestUnlock(this) { message -> lockStatus.text = message; speak(message); refreshLock() }
        }
        sectionButton(lockControls, "Clear saved unlock credential") {
            LockCredentialStore.clear(this)
            refreshLock()
        }

        val connection = pages["connection"]!!
        heading(card(connection), "Spi_tech connection", "Connect this phone securely to Spi_tech services.")
        val pairing = card(connection)
        pairingStatus = note(pairing, "Checking pairing status…")
        pairButton = actionButton("Pair this phone") { beginPairing() }.apply {
            visibility = if (getPreferences(MODE_PRIVATE).contains(PAIRED_DEVICE_ID)) View.GONE else View.VISIBLE
            minHeight = dp(38)
            setPadding(dp(14), dp(5), dp(14), dp(5))
            textSize = 12f
        }
        pairing.addView(pairButton, LinearLayout.LayoutParams(-2, dp(40)).apply {
            gravity = android.view.Gravity.END
            bottomMargin = dp(5)
        })
        deviceCommandStatus = note(pairing, "Phone status requests: waiting for pairing", 12f)
        settingSwitch(pairing, "Allow remote commands", "Accept signed device commands from your Spi_tech owner account while this phone is paired and online.",
            getPreferences(MODE_PRIVATE).getBoolean("remote_control_enabled", true)) { enabled ->
            getPreferences(MODE_PRIVATE).edit().putBoolean("remote_control_enabled", enabled).apply()
            if (enabled && getPreferences(MODE_PRIVATE).contains(PAIRED_DEVICE_ID)) startRemoteCommandService()
            else stopService(Intent(this, RemoteCommandService::class.java))
        }
        val connectionInfo = card(connection)
        heading(connectionInfo, "Secure device link")
        note(connectionInfo, "Pairing creates a secure device identity. Spi_tech can request phone status and send supported remote controls while this phone is online. Sensitive actions remain owner-only.")
        val serverDashboard = card(connection)
        heading(serverDashboard, "Spi_tech live dashboard", "Server health and WhatsApp connection information.")
        val serverHealth = note(serverDashboard, "Waiting for server status…", 12f)
        val spiTechLed = View(this).apply {
            setLayerType(View.LAYER_TYPE_SOFTWARE, null)
            elevation = dp(7).toFloat()
            contentDescription = "Spi_tech connection indicator"
        }
        val spiTechLedLabel = TextView(this).apply { text = "CHECKING CONNECTION"; textSize = 10f; setTextColor(uiColor("muted")) }
        var spiTechLedAnimator: android.animation.ValueAnimator? = null
        fun updateSpiTechLed(connectionStatus: String) {
            val status = connectionStatus.trim().lowercase(Locale.ROOT)
                .replace('_', ' ')
                .replace('-', ' ')
            val state = when (status) {
                "connected", "online", "ready" -> "connected"
                "connecting", "pairing", "reconnecting", "initializing", "qr",
                "waiting for qr", "starting", "pending" -> "connecting"
                else -> "not connected"
            }
            // Distinct high-visibility states: bright green = connected, bright orange = connecting, bright red = disconnected.
            val color = when (state) {
                "connected" -> 0xFF00E676.toInt()
                "connecting" -> 0xFFFF6D00.toInt()
                else -> 0xFFFF1744.toInt()
            }
            spiTechLed.background = android.graphics.drawable.ShapeDrawable(
                android.graphics.drawable.shapes.OvalShape()
            ).apply {
                paint.color = color
                paint.setShadowLayer(dp(12).toFloat(), 0f, 0f, color)
            }
            spiTechLed.contentDescription = when (state) {
                "connected" -> "Green blinking LED: Spi_tech connected"
                "connecting" -> "Bright orange blinking LED: Spi_tech connecting"
                else -> "Red blinking LED: Spi_tech not connected"
            }
            spiTechLedLabel.text = when (state) {
                "connected" -> "SPI_TECH CONNECTED"
                "connecting" -> "SPI_TECH CONNECTING"
                else -> "SPI_TECH NOT CONNECTED"
            }
            spiTechLedAnimator?.cancel()
            spiTechLed.alpha = 1f
            // One full blink cycle (bright → dim → bright) every second.
            spiTechLedAnimator = android.animation.ValueAnimator.ofFloat(0.16f, 1f, 0.16f).apply {
                duration = 1_000L
                repeatCount = android.animation.ValueAnimator.INFINITE
                addUpdateListener { spiTechLed.alpha = it.animatedValue as Float }
                start()
            }
        }
        serverDashboard.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            addView(spiTechLed, LinearLayout.LayoutParams(dp(14), dp(14)).apply { rightMargin = dp(10) })
            addView(spiTechLedLabel)
        }, LinearLayout.LayoutParams(-1, dp(34)))
        spiTechConnectionRefreshAction = {
            worker.execute {
                try {
                    val health = getJson("/health")
                    mainHandler.post { updateSpiTechLed(health.optString("whatsapp", "not connected")) }
                } catch (_: Exception) {
                    mainHandler.post { updateSpiTechLed("not connected") }
                }
            }
        }
        fun refreshServerDashboard() {
            serverHealth.text = getString(R.string.abbie_ui_9e797fe)
            worker.execute {
                try {
                    val health = getJson("/health")
                    val uptime = health.optLong("uptimeSeconds", 0L).coerceAtLeast(0L)
                    val days = uptime / 86400L
                    val hours = (uptime % 86400L) / 3600L
                    val minutes = (uptime % 3600L) / 60L
                    val activityAt = health.optString("lastIncomingMessageAt").takeIf { it.isNotBlank() && it != "null" } ?: "No recent message recorded"
                    val message = "Server: " + health.optString("server", "unknown") +
                        "\nWhatsApp: " + health.optString("whatsapp", "unknown") +
                        "\nUptime: " + (if (days > 0) "${days}d " else "") + "${hours}h ${minutes}m" +
                        "\nRuntime errors: " + health.optInt("runtimeErrorCount", 0) +
                        "\nLast incoming activity: " + activityAt
                    mainHandler.post {
                        serverHealth.text = message
                        updateSpiTechLed(health.optString("whatsapp", "not connected"))
                    }
                } catch (error: Exception) {
                    mainHandler.post { serverHealth.text = getString(R.string.abbie_server_unavailable, error.message ?: getString(R.string.abbie_ui_22ce1fef)) }
                }
            }
        }
        refreshServerDashboard()

        val monitoringCard = card(connection)
        heading(monitoringCard, "Spi_tech Monitoring Centre", "LIVE OPERATIONS · Automatically synchronised · Metadata-only records")
        fun monitoringText(value: String): TextView = TextView(this).apply {
            text = value
            textSize = 12f
            setTextColor(uiColor("muted"))
            setLineSpacing(dp(3).toFloat(), 1f)
            setPadding(0, dp(5), 0, dp(10))
        }
        val monitoringStatus = monitoringText(getString(R.string.abbie_monitoring_syncing))
        val monitoringLiveBadge = TextView(this).apply {
            text = getString(R.string.abbie_monitoring_state_sync)
            textSize = 9f
            letterSpacing = .12f
            setTypeface(null, android.graphics.Typeface.BOLD)
            setTextColor(0xFFFFD27A.toInt())
            setPadding(dp(10), dp(6), dp(10), dp(6))
            background = GradientDrawable().apply {
                cornerRadius = dp(12).toFloat()
                setColor(0x22FFD27A)
                setStroke(dp(1), 0x66FFD27A)
            }
        }
        fun setMonitoringBadge(labelRes: Int, color: Int) {
            monitoringLiveBadge.text = getString(labelRes)
            monitoringLiveBadge.setTextColor(color)
            monitoringLiveBadge.background = GradientDrawable().apply {
                cornerRadius = dp(12).toFloat()
                setColor((color and 0x00FFFFFF) or 0x22000000)
                setStroke(dp(1), (color and 0x00FFFFFF) or 0x66000000)
            }
        }
        val monitoringVersions = monitoringText(getString(R.string.abbie_monitoring_initial_versions))
        val monitoringDetails = monitoringText(getString(R.string.abbie_monitoring_initial_summary))
        val monitoringEvents = monitoringText(getString(R.string.abbie_monitoring_initial_events))
        val monitoringRetention = monitoringText(getString(R.string.abbie_monitoring_privacy_retention))
        fun showMonitoringDetails(title: String, details: String) {
            // Use the same translucent glass surface as the rest of Abbie instead
            // of the platform AlertDialog's opaque default window and buttons.
            val dialog = android.app.Dialog(this)
            val panel = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(16), dp(14), dp(16), dp(16))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 22f)
                elevation = 0f
            }
            val header = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
            }
            header.addView(TextView(this).apply {
                text = title
                textSize = 16f
                setTypeface(null, android.graphics.Typeface.BOLD)
                setTextColor(uiColor("text"))
                maxLines = 2
            }, LinearLayout.LayoutParams(0, -2, 1f))
            header.addView(TextView(this).apply {
                text = "✕"
                textSize = 17f
                gravity = android.view.Gravity.CENTER
                setTextColor(uiColor("text"))
                setPadding(dp(11), dp(6), dp(11), dp(6))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 18f)
                contentDescription = "Close details"
                isFocusable = true
                isClickable = true
                setOnClickListener { dialog.dismiss() }
            })
            panel.addView(header)
            val scroll = ScrollView(this).apply {
                isFillViewport = false
                overScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS
                setPadding(0, dp(10), 0, dp(4))
                addView(TextView(this@MainActivity).apply {
                    text = details
                    textSize = 13f
                    setTextColor(uiColor("text"))
                    setTextIsSelectable(true)
                    setLineSpacing(dp(4).toFloat(), 1f)
                    setPadding(dp(2), dp(6), dp(2), dp(10))
                }, ViewGroup.LayoutParams(-1, -2))
            }
            panel.addView(scroll, LinearLayout.LayoutParams(-1, (resources.displayMetrics.heightPixels * 0.62f).toInt().coerceAtLeast(dp(180))))
            dialog.setContentView(panel)
            dialog.setCanceledOnTouchOutside(true)
            dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
            dialog.show()
            dialog.window?.apply {
                setBackgroundDrawable(android.graphics.drawable.ColorDrawable(Color.TRANSPARENT))
                setDimAmount(0.28f)
                addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND)
                setLayout(
                    (resources.displayMetrics.widthPixels - dp(32)).coerceAtLeast(dp(260)),
                    ViewGroup.LayoutParams.WRAP_CONTENT
                )
                setGravity(android.view.Gravity.CENTER)
            }
        }

        val liveMetricsGrid = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val liveMetricValues = linkedMapOf<String, TextView>()
        val liveMetricLabels = mapOf(
            "server_rss" to ("SERVER MEMORY" to "Resident memory used by the Spi_tech server process. This is the process memory currently held in RAM."),
            "server_heap" to ("JS HEAP" to "JavaScript heap usage shown as used memory against the currently allocated heap."),
            "uptime" to ("SERVER UPTIME" to "How long the current Spi_tech server process has been running."),
            "cpu_load" to ("CPU LOAD" to "The server host's one-minute load average. Compare it with the reported CPU core count in operational details."),
            "received" to ("RECEIVED · 24H" to "WhatsApp messages received during the last 24 hours."),
            "processed" to ("PROCESSED · 24H" to "Messages successfully handled by Spi_tech during the last 24 hours."),
            "sent" to ("SENT · 24H" to "Outgoing WhatsApp messages sent during the last 24 hours."),
            "failed" to ("FAILED · 24H" to "Failures recorded by the monitoring service during the last 24 hours."),
            "delivered" to ("DELIVERED · 24H" to "Outgoing messages confirmed as delivered during the last 24 hours."),
            "read" to ("READ · 24H" to "Outgoing messages confirmed as read during the last 24 hours."),
            "commands" to ("COMMANDS DONE" to "Remote commands completed during the last 24 hours."),
            "connection" to ("WHATSAPP LINK" to "Current WhatsApp connection state reported by the live Spi_tech service.")
        )
        val liveMetricIcons = mapOf(
            "server_rss" to "🧠", "server_heap" to "🧩", "uptime" to "⏱",
            "cpu_load" to "⚙", "received" to "↓", "processed" to "↻",
            "sent" to "↑", "failed" to "⚠", "delivered" to "✓",
            "read" to "◉", "commands" to "⌘", "connection" to "🔗"
        )
        fun addLiveMetricRow(first: String, second: String, third: String) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
            }
            listOf(first, second, third).forEach { key ->
                val (label, description) = liveMetricLabels.getValue(key)
                val metric = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    gravity = android.view.Gravity.CENTER
                    setPadding(dp(5), dp(9), dp(5), dp(9))
                    background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 15f)
                    isClickable = true
                    isFocusable = true
                    contentDescription = "$label. Tap for full details."
                    setOnClickListener {
                        val currentValue = liveMetricValues[key]?.text?.toString() ?: "—"
                        showMonitoringDetails(label, "$currentValue\n\n$description\n\nLive source: Spi_tech monitoring API. Values refresh automatically while this screen is active.")
                    }
                }
                metric.addView(TextView(this).apply {
                    text = liveMetricIcons[key] ?: "•"
                    textSize = 19f
                    gravity = android.view.Gravity.CENTER
                    setTextColor(uiColor("accent"))
                })
                val value = TextView(this).apply {
                    text = "—"
                    textSize = 17f
                    gravity = android.view.Gravity.CENTER
                    setTypeface(null, android.graphics.Typeface.BOLD)
                    setTextColor(uiColor("text"))
                    setPadding(0, dp(3), 0, dp(2))
                    maxLines = 1
                }
                liveMetricValues[key] = value
                metric.addView(value)
                metric.addView(TextView(this).apply {
                    text = label
                    textSize = 8f
                    gravity = android.view.Gravity.CENTER
                    letterSpacing = .015f
                    setTextColor(uiColor("muted"))
                    maxLines = 2
                })
                row.addView(metric, LinearLayout.LayoutParams(0, dp(94), 1f).apply {
                    setMargins(dp(3), dp(3), dp(3), dp(3))
                })
            }
            liveMetricsGrid.addView(row)
        }
        addLiveMetricRow("server_rss", "server_heap", "uptime")
        addLiveMetricRow("cpu_load", "received", "processed")
        addLiveMetricRow("sent", "failed", "delivered")
        addLiveMetricRow("read", "commands", "connection")
        val monitoringDetailGrid = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val monitoringDetailsSummary = TextView(this).apply { text = "Health analysis · traffic · server resources" }
        val monitoringEventsSummary = TextView(this).apply { text = "Recent events · newest first" }
        val monitoringVersionsSummary = TextView(this).apply { text = "Abbie · Spi_tech · monitoring API" }
        val monitoringRetentionSummary = TextView(this).apply { text = "Privacy · metadata-only monitoring" }
        fun monitoringDetailTile(icon: String, title: String, summary: TextView, details: () -> String): View =
            LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                setPadding(dp(10), dp(10), dp(9), dp(10))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 15f)
                isClickable = true
                isFocusable = true
                contentDescription = "$title. Tap to open complete details."
                addView(TextView(this@MainActivity).apply {
                    text = icon
                    textSize = 23f
                    gravity = android.view.Gravity.CENTER
                    setTextColor(uiColor("accent"))
                }, LinearLayout.LayoutParams(dp(38), dp(42)))
                addView(LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    addView(TextView(this@MainActivity).apply {
                        text = title
                        textSize = 11f
                        setTypeface(null, android.graphics.Typeface.BOLD)
                        setTextColor(uiColor("text"))
                    })
                    summary.textSize = 9f
                    summary.setTextColor(uiColor("muted"))
                    summary.maxLines = 2
                    addView(summary)
                }, LinearLayout.LayoutParams(0, -2, 1f).apply { leftMargin = dp(7) })
                addView(TextView(this@MainActivity).apply {
                    text = "›"
                    textSize = 24f
                    setTextColor(uiColor("accent"))
                })
                setOnClickListener { showMonitoringDetails(title, details()) }
            }
        fun addMonitoringDetailRow(first: View, second: View) {
            monitoringDetailGrid.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                addView(first, LinearLayout.LayoutParams(0, -2, 1f).apply { setMargins(dp(3), dp(3), dp(3), dp(3)) })
                addView(second, LinearLayout.LayoutParams(0, -2, 1f).apply { setMargins(dp(3), dp(3), dp(3), dp(3)) })
            })
        }
        addMonitoringDetailRow(
            monitoringDetailTile("◈", "SYSTEM HEALTH", monitoringDetailsSummary) { monitoringDetails.text.toString() },
            monitoringDetailTile("◷", "EVENT TIMELINE", monitoringEventsSummary) { monitoringEvents.text.toString() }
        )
        addMonitoringDetailRow(
            monitoringDetailTile("▣", "SOFTWARE ID", monitoringVersionsSummary) { monitoringVersions.text.toString() },
            monitoringDetailTile("ⓘ", "DATA & PRIVACY", monitoringRetentionSummary) { monitoringRetention.text.toString() }
        )
        val monitoringGraph = SpiTechMonitoringGraphView(this).apply {
            setPoints(emptyList())
            contentDescription = "Live three-dimensional Spi_tech activity chart"
        }
        monitoringCard.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            addView(View(this@MainActivity).apply {
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(0xFF57E7C2.toInt())
                }
                elevation = dp(5).toFloat()
            }, LinearLayout.LayoutParams(dp(9), dp(9)).apply { rightMargin = dp(8) })
            addView(monitoringStatus, LinearLayout.LayoutParams(0, -2, 1f))
            addView(monitoringLiveBadge)
        })
        val periodStats = linkedMapOf<String, TextView>()
        val periodStrip = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER
        }
        listOf("day" to "TODAY", "week" to "THIS WEEK", "month" to "THIS MONTH").forEach { (period, label) ->
            val tile = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(10), dp(13), dp(8), dp(13))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 18f)
                elevation = 0f
            }
            tile.addView(TextView(this).apply {
                text = label
                textSize = 9f
                letterSpacing = .08f
                setTextColor(uiColor("accent"))
                setTypeface(null, android.graphics.Typeface.BOLD)
            })
            val stats = TextView(this).apply {
                text = "—"
                textSize = 11f
                setTextColor(uiColor("text"))
                setPadding(0, dp(7), 0, 0)
                setLineSpacing(dp(2).toFloat(), 1f)
            }
            periodStats[period] = stats
            tile.addView(stats)
            periodStrip.addView(tile, LinearLayout.LayoutParams(0, -2, 1f).apply {
                setMargins(dp(3), dp(5), dp(3), dp(8))
            })
        }
        monitoringCard.addView(periodStrip)
        val kampalaZone = java.util.TimeZone.getTimeZone(SpiTechMonitoringCalendar.TIME_ZONE_ID)
        val initialMonitoringMonth = SpiTechMonitoringCalendar.currentMonthWindow()
        val monitoringMonthRange = note(
            monitoringCard,
            "Calendar month · " + SpiTechMonitoringCalendar.monthRangeLabel(initialMonitoringMonth),
            11f
        )
        val monitoringWeeks = CalendarMonthWeeks.forMonth(initialMonitoringMonth.daysInMonth)
        var selectedMonitoringWeek = CalendarMonthWeeks.currentWeekNumber(initialMonitoringMonth.currentDay)
            .coerceIn(1, monitoringWeeks.size)
        var monitoringDailyRecords = emptyList<SpiTechDailyRecord>()
        val monitoringWeekRange = note(monitoringCard, "Loading selected week…", 10f)
        heading(
            monitoringCard,
            "Weekly activity visualisation",
            "Each week has its own seven-day graph and independent scale"
        )
        val monitoringLegend = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(dp(4), dp(2), dp(4), dp(7))
        }
        listOf(
            Triple("RECEIVED", 0xFF00B0FF.toInt(), 0.31f),
            Triple("SENT", 0xFF00E676.toInt(), 0.29f),
            Triple("ERRORS", 0xFFFF1744.toInt(), 0.28f)
        ).forEach { (label, color, weight) ->
            val item = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                addView(View(this@MainActivity).apply {
                    background = GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(color)
                    }
                }, LinearLayout.LayoutParams(dp(9), dp(9)).apply { rightMargin = dp(5) })
                addView(TextView(this@MainActivity).apply {
                    text = label
                    textSize = 9f
                    letterSpacing = .04f
                    setTextColor(color)
                    setTypeface(null, android.graphics.Typeface.BOLD)
                })
            }
            monitoringLegend.addView(item, LinearLayout.LayoutParams(0, -2, weight))
        }
        monitoringCard.addView(monitoringLegend)
        val monitoringWeekSelector = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
        }
        val monitoringWeekButtons = linkedMapOf<Int, TextView>()
        fun refreshMonitoringWeekGraph() {
            val week = monitoringWeeks.first { it.number == selectedMonitoringWeek }
            val monthPoints = SpiTechMonitoringCalendar.buildMonthPoints(initialMonitoringMonth, monitoringDailyRecords)
            monitoringGraph.setPoints(CalendarMonthWeeks.filter(monthPoints, week) { it.label.toIntOrNull() ?: 0 })
            monitoringWeekRange.text = "${week.label} · ${week.rangeLabel} · independent weekly scale"
            monitoringWeekButtons.forEach { (number, button) ->
                val selected = number == selectedMonitoringWeek
                button.setTextColor(if (selected) 0xFFFFFFFF.toInt() else uiColor("muted"))
                button.background = GradientDrawable().apply {
                    cornerRadius = dp(12).toFloat()
                    setColor(if (selected) uiColor("accent") else uiColor("surface"))
                    setStroke(dp(1), if (selected) uiColor("accent") else uiColor("border"))
                }
                button.contentDescription = "Show Week $number" + if (selected) ", selected" else ""
            }
        }
        monitoringWeeks.forEach { week ->
            val button = TextView(this).apply {
                text = "W${week.number}"
                textSize = 11f
                gravity = android.view.Gravity.CENTER
                setPadding(dp(13), dp(9), dp(13), dp(9))
                isClickable = true
                isFocusable = true
                setOnClickListener {
                    selectedMonitoringWeek = week.number
                    refreshMonitoringWeekGraph()
                }
            }
            monitoringWeekButtons[week.number] = button
            monitoringWeekSelector.addView(button, LinearLayout.LayoutParams(0, -2, 1f).apply {
                setMargins(dp(2), dp(4), dp(2), dp(6))
            })
        }
        monitoringCard.addView(monitoringWeekSelector)
        refreshMonitoringWeekGraph()
        monitoringCard.addView(monitoringGraph, LinearLayout.LayoutParams(-1, dp(210)).apply {
            bottomMargin = dp(10)
        })
        heading(monitoringCard, "Live operations", "Tap any metric to inspect its meaning and full current value.")
        monitoringCard.addView(liveMetricsGrid)
        heading(monitoringCard, "More details", "All operational records remain available in these interactive panels.")
        monitoringCard.addView(monitoringDetailGrid)

        var monitoringRefreshInProgress = false
        fun refreshSpiTechMonitoring() {
            if (monitoringRefreshInProgress) return
            val deviceId = getPreferences(MODE_PRIVATE).getString(PAIRED_DEVICE_ID, null)
            if (deviceId.isNullOrBlank()) {
                monitoringStatus.text = getString(R.string.abbie_monitoring_pair_required)
                setMonitoringBadge(R.string.abbie_monitoring_state_pair, 0xFFFFD27A.toInt())
                val installed = packageManager.getPackageInfo(packageName, 0)
                monitoringVersions.text = getString(
                    R.string.abbie_monitoring_abbie_unpaired,
                    installed.versionName.orEmpty(),
                    AbbieUpdateManager.versionCode(installed)
                )
                monitoringDetails.text = getString(R.string.abbie_monitoring_no_data_until_pairing)
                periodStats.values.forEach { it.text = getString(R.string.abbie_monitoring_pair_stream) }
                monitoringEvents.text = getString(R.string.abbie_monitoring_no_events)
                monitoringGraph.setPoints(emptyList())
                return
            }
            monitoringRefreshInProgress = true
            val requestedMonthWindow = SpiTechMonitoringCalendar.currentMonthWindow()
            monitoringMonthRange.text = "Calendar month · " + SpiTechMonitoringCalendar.monthRangeLabel(requestedMonthWindow)
            monitoringStatus.text = getString(R.string.abbie_monitoring_syncing)
            setMonitoringBadge(R.string.abbie_monitoring_state_sync, 0xFFFFD27A.toInt())
            worker.execute {
                val endpointFailures = java.util.Collections.synchronizedList(mutableListOf<String>())
                fun monitoringRequest(label: String, path: String): JSONObject = try {
                    signedRequest("GET", path, null, deviceId)
                } catch (error: Exception) {
                    endpointFailures.add(label)
                    JSONObject()
                }
                try {
                    val versions = monitoringRequest("versions", "/api/device/spi-tech/monitoring/versions")
                    val live = monitoringRequest("live", "/api/device/spi-tech/monitoring/live")
                    val summaries = listOf("day", "week", "month").associateWith { period ->
                        monitoringRequest("$period summary", "/api/device/spi-tech/monitoring/summary?period=$period")
                    }
                    val rangeFormat = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US).apply {
                        timeZone = kampalaZone
                    }
                    val from = java.net.URLEncoder.encode(
                        rangeFormat.format(java.util.Date(requestedMonthWindow.startMillis)),
                        "UTF-8"
                    )
                    val to = java.net.URLEncoder.encode(
                        rangeFormat.format(java.util.Date(requestedMonthWindow.endMillis)),
                        "UTF-8"
                    )
                    val calendarMonthReport = monitoringRequest(
                        "calendar-month report",
                        "/api/device/spi-tech/monitoring/reports?from=$from&to=$to"
                    )
                    val eventsResponse = monitoringRequest("events", "/api/device/spi-tech/monitoring/events?limit=20")
                    val installed = packageManager.getPackageInfo(packageName, 0)
                    val bot = versions.optJSONObject("spiTech") ?: JSONObject()
                    val dailyTotals = summaries["day"]?.optJSONObject("totals") ?: JSONObject()
                    val weeklyTotals = summaries["week"]?.optJSONObject("totals") ?: JSONObject()
                    val monthlyTotals = summaries["month"]?.optJSONObject("totals") ?: JSONObject()
                    val summaryByPeriod = mapOf("day" to dailyTotals, "week" to weeklyTotals, "month" to monthlyTotals)
                    val trend = calendarMonthReport.optJSONArray("dailyTrend") ?: JSONArray()
                    val dailyRecords = (0 until trend.length()).mapNotNull { index ->
                        val item = trend.optJSONObject(index) ?: return@mapNotNull null
                        val date = item.optString("day")
                        if (!date.matches(Regex("\\d{4}-\\d{2}-\\d{2}"))) return@mapNotNull null
                        SpiTechDailyRecord(
                            date = date,
                            received = item.optInt("received"),
                            sent = item.optInt("sent"),
                            errors = item.optInt("errors")
                        )
                    }
                    val graphPoints = SpiTechMonitoringCalendar.buildMonthPoints(
                        requestedMonthWindow,
                        dailyRecords
                    )
                    val eventArray = eventsResponse.optJSONArray("events") ?: JSONArray()
                    val eventLines = (0 until eventArray.length()).mapNotNull { index ->
                        val item = eventArray.optJSONObject(index) ?: return@mapNotNull null
                        val type = item.optString("eventType").replace('_', ' ')
                        val scope = item.optString("scope")
                        val outcome = item.optString("outcome")
                        val component = item.optString("component")
                        val duration = item.optInt("durationMs", -1).takeIf { it >= 0 }?.let { " · ${it}ms" }.orEmpty()
                        val detail = item.optString("detail").takeIf { it.isNotBlank() && it != "null" }?.let { " · $it" }.orEmpty()
                        val time = item.optString("createdAt").replace('T', ' ').take(19)
                        getString(R.string.abbie_monitoring_event_line, time, type, scope, "$outcome · $component$duration$detail")
                    }
                    val versionText = getString(
                        R.string.abbie_monitoring_versions,
                        installed.versionName.orEmpty(),
                        AbbieUpdateManager.versionCode(installed),
                        bot.optString("version", "unknown"),
                        bot.optString("build", "unknown"),
                        versions.optString("monitoringApiVersion", "unknown"),
                        versions.optInt("schemaVersion", 0)
                    )
                    val runtime = live.optJSONObject("serverProcess") ?: JSONObject()
                    val whatsapp = live.optJSONObject("whatsapp") ?: JSONObject()
                    val commands = live.optJSONObject("commands") ?: JSONObject()
                    fun mb(bytes: Long): String = if (bytes <= 0L) "—" else String.format(Locale.getDefault(), "%.0f MB", bytes / 1048576.0)
                    val load = runtime.optJSONArray("loadAverage")
                    val uptimeSeconds = live.optLong("uptimeSeconds").coerceAtLeast(0L)
                    val liveValues = mapOf(
                        "server_rss" to mb(runtime.optLong("rssBytes")),
                        "server_heap" to (mb(runtime.optLong("heapUsedBytes")) + " / " + mb(runtime.optLong("heapTotalBytes"))),
                        "uptime" to String.format(Locale.getDefault(), "%dd %02dh", uptimeSeconds / 86400, (uptimeSeconds % 86400) / 3600),
                        "cpu_load" to if (load != null && load.length() > 0) String.format(Locale.getDefault(), "%.2f", load.optDouble(0)) else "—",
                        "received" to whatsapp.optInt("received24h").toString(),
                        "processed" to whatsapp.optInt("processed24h").toString(),
                        "sent" to whatsapp.optInt("sent24h").toString(),
                        "failed" to live.optInt("failures24h").toString(),
                        "delivered" to whatsapp.optInt("delivered24h").toString(),
                        "read" to whatsapp.optInt("read24h").toString(),
                        "commands" to commands.optInt("completed24h").toString(),
                        "connection" to live.optString("connection", "unknown").uppercase(Locale.ROOT)
                    )
                    val detailText = getString(
                        R.string.abbie_monitoring_detail,
                        monthlyTotals.optInt("received"),
                        monthlyTotals.optInt("processed"),
                        monthlyTotals.optInt("sent"),
                        monthlyTotals.optInt("errors"),
                        monthlyTotals.optInt("groupMessages"),
                        monthlyTotals.optInt("privateMessages"),
                        monthlyTotals.optInt("averageProcessingMs"),
                        monthlyTotals.optInt("connectionChanges")
                    )
                    val loadAverage = load?.takeIf { it.length() > 0 }?.optDouble(0)
                    val healthText = SpiTechHealthInsights.build(
                        connection = live.optString("connection", "unknown"),
                        uptimeSeconds = uptimeSeconds,
                        rssBytes = runtime.optLong("rssBytes"),
                        heapUsedBytes = runtime.optLong("heapUsedBytes"),
                        heapTotalBytes = runtime.optLong("heapTotalBytes"),
                        loadAverage = loadAverage,
                        cpuCores = runtime.optInt("cpuCores", 1).coerceAtLeast(1),
                        received = whatsapp.optInt("received24h"),
                        processed = whatsapp.optInt("processed24h"),
                        sent = whatsapp.optInt("sent24h"),
                        failed = live.optInt("failures24h"),
                        sendFailed = whatsapp.optInt("sendFailed24h"),
                        processingFailed = whatsapp.optInt("processingFailed24h"),
                        delivered = whatsapp.optInt("delivered24h"),
                        read = whatsapp.optInt("read24h"),
                        recentEvents = eventLines.filter { it.contains("failed", ignoreCase = true) || it.contains("error", ignoreCase = true) }
                    )
                    val eventText = if (eventLines.isEmpty()) getString(R.string.abbie_monitoring_no_events)
                        else eventLines.joinToString("\n")
                    mainHandler.post {
                        val updatedAt = java.text.SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(java.util.Date())
                        monitoringStatus.text = if (endpointFailures.isEmpty()) {
                            getString(R.string.abbie_monitoring_live_updated, updatedAt)
                        } else {
                            "PARTIAL SYNC · Updated $updatedAt · Unavailable: " + endpointFailures.joinToString(", ")
                        }
                        setMonitoringBadge(
                            if (endpointFailures.isEmpty()) R.string.abbie_monitoring_state_live else R.string.abbie_monitoring_state_sync,
                            if (endpointFailures.isEmpty()) 0xFF57E7C2.toInt() else 0xFFFF6D00.toInt()
                        )
                        periodStats.forEach { (period, view) ->
                            val totals = summaryByPeriod[period] ?: JSONObject()
                            val received = totals.optInt("received")
                            val sent = totals.optInt("sent")
                            val errors = totals.optInt("errors")
                            view.text = getString(
                                R.string.abbie_monitoring_period_stats,
                                resources.getQuantityString(R.plurals.abbie_monitoring_received, received, received),
                                resources.getQuantityString(R.plurals.abbie_monitoring_sent, sent, sent),
                                resources.getQuantityString(R.plurals.abbie_monitoring_errors, errors, errors)
                            )
                        }
                        monitoringMonthRange.text = "Calendar month · " + SpiTechMonitoringCalendar.monthRangeLabel(requestedMonthWindow)
                        monitoringDailyRecords = dailyRecords
                        refreshMonitoringWeekGraph()
                        updateSpiTechLed(live.optString("connection", "not connected"))
                        liveValues.forEach { (key, value) -> liveMetricValues[key]?.text = value }
                        monitoringDetails.text = detailText + "\n\nABBIE'S HEALTH ANALYSIS\n" + healthText
                        monitoringEvents.text = eventText
                        monitoringVersions.text = versionText
                        monitoringDetailsSummary.text = healthText.lineSequence().firstOrNull()?.take(58) ?: "Health analysis and server telemetry"
                        monitoringEventsSummary.text = if (eventLines.isEmpty()) "No recent events" else eventLines.size.toString() + " recent records · tap to inspect"
                        monitoringVersionsSummary.text = "Abbie " + installed.versionName.orEmpty() + " · Spi_tech " + bot.optString("version", "unknown")
                        monitoringRefreshInProgress = false
                    }
                } catch (error: Exception) {
                    mainHandler.post {
                        monitoringStatus.text = getString(
                            R.string.abbie_monitoring_sync_failed,
                            error.message ?: getString(R.string.abbie_monitoring_service_unavailable)
                        )
                        setMonitoringBadge(R.string.abbie_monitoring_state_offline, 0xFFFF829B.toInt())
                        monitoringRefreshInProgress = false
                    }
                }
            }
        }
        monitoringRefreshAction = ::refreshSpiTechMonitoring
        refreshSpiTechMonitoring()

        // Visual-first owner Control Room. Each live category opens a matching glass detail view.
        val ownerControlRoom = card(connection)
        heading(ownerControlRoom, "Owner Control Room", "Live protected operations · Tap a visual category for full details")
        val controlRoomStatus = note(ownerControlRoom, "Waiting for secure owner-device authorisation…", 12f)
        val controlRoomDetails = note(ownerControlRoom, "All figures are sourced from the signed live summary. Archive contents and secrets stay protected.", 11f)
        var latestControlRoom: JSONObject? = null
        data class TileBinding(val ring: ControlRoomRingView, val value: TextView, val summary: TextView)
        val tileBindings = mutableMapOf<String, TileBinding>()

        fun showControlRoomDetail(category: String) {
            val data = latestControlRoom ?: return
            val service = data.optJSONObject("service") ?: JSONObject()
            val mine = data.optJSONObject("mineArchive") ?: JSONObject()
            val cloud = data.optJSONObject("cloudMemory") ?: JSONObject()
            val tigris = cloud.optJSONObject("tigrisFreeTier")
            val provider = cloud.optString("provider", "unknown").uppercase(Locale.ROOT)
            val bytes = if (provider == "TIGRIS") cloud.optLong("providerArchiveBytes") else cloud.optLong("archivedBytes")
            val messages = if (provider == "TIGRIS") cloud.optLong("providerArchiveMessages") else cloud.optLong("archivedMessages")
            val objects = if (provider == "TIGRIS") cloud.optInt("providerArchiveObjects") else cloud.optInt("archiveObjects")
            val limit = cloud.optLong("archiveLimitBytes")
            val aUsed = tigris?.optInt("classAReserved") ?: 0
            val aLimit = tigris?.optInt("classAAllowance") ?: 0
            val bUsed = tigris?.optInt("classBReserved") ?: 0
            val bLimit = tigris?.optInt("classBAllowance") ?: 0
            fun gib(value: Long) = String.format(Locale.getDefault(), "%.2f GiB", value.coerceAtLeast(0L) / 1073741824.0)
            val rows = mutableListOf<Pair<String, String>>()
            val title: String
            val subtitle: String
            val explanation: String
            val progress: Float
            val center: String
            when (category) {
                "service" -> {
                    title = "Service health"; subtitle = "WhatsApp connection and runtime"
                    val connected = service.optString("connection", "unknown").equals("connected", true)
                    progress = if (connected) 100f else 0f; center = if (connected) "LIVE" else "OFF"
                    rows += "WhatsApp connection" to service.optString("connection", "unknown").uppercase(Locale.ROOT)
                    rows += "Service starting" to if (service.optBoolean("starting")) "YES" else "NO"
                    rows += "Uptime" to "${service.optLong("uptimeSeconds")} seconds · ${service.optLong("uptimeSeconds") / 3600} hours"
                    explanation = "Live state from the paired Spi_tech service summary. No decorative status is used."
                }
                "mine" -> {
                    title = "Mine full-chat archive"; subtitle = "Aggregate archive and readiness"
                    val db = mine.optBoolean("databaseConfigured"); val encryption = mine.optBoolean("encryptionConfigured")
                    progress = (if (db) 50f else 0f) + (if (encryption) 50f else 0f); center = "${progress.toInt()}%"
                    rows += "Archived messages" to mine.optLong("totalMessages").toString()
                    rows += "Stored archive size" to gib(mine.optLong("totalBytes"))
                    rows += "PostgreSQL" to if (db) "READY" else "NOT READY"
                    rows += "Encryption configuration" to if (encryption) "READY" else "NOT READY"
                    explanation = "Only aggregate counts and readiness are exposed. Message bodies, media, encryption keys and destructive archive controls remain protected."
                }
                "cloud" -> {
                    title = "Cloud Monster Memory"; subtitle = "Storage, queue and configuration"
                    progress = cloud.optDouble("archiveUsagePercent").toFloat().coerceIn(0f, 100f); center = "${progress.toInt()}%"
                    rows += "Provider" to provider
                    rows += "Archived messages" to messages.toString()
                    rows += "Archive objects" to objects.toString()
                    rows += "Stored archive size" to gib(bytes)
                    rows += "Application safety cap" to gib(limit)
                    rows += "Cap used" to String.format(Locale.getDefault(), "%.2f%%", cloud.optDouble("archiveUsagePercent"))
                    rows += "Pending queue" to "${cloud.optInt("pendingMessages")} messages · ${gib(cloud.optLong("pendingBytes"))}"
                    rows += "Storage configuration" to if (cloud.optBoolean("configured")) "READY" else "INCOMPLETE"
                    rows += "PostgreSQL" to if (cloud.optBoolean("databaseConfigured")) "READY" else "NOT READY"
                    rows += "Encryption" to if (cloud.optBoolean("encryptionConfigured")) "READY" else "NOT READY"
                    rows += "Private-chat archiving" to if (cloud.optBoolean("archivePrivateChats")) "ON" else "OFF"
                    val providers = cloud.optJSONArray("storageProviders")
                    if (providers != null) for (i in 0 until providers.length()) {
                        val item = providers.optJSONObject(i) ?: continue
                        rows += "${item.optString("provider")} archive" to "${item.optInt("objects")} objects · ${item.optLong("messages")} messages · ${gib(item.optLong("bytes"))}"
                    }
                    if (tigris != null) {
                        rows += "Tigris account allowance" to "${gib(tigris.optLong("storageAllowanceBytes"))} shared across buckets"
                        rows += "Class A monthly reservations" to "${aUsed} / ${aLimit}"
                        rows += "Class B monthly reservations" to "${bUsed} / ${bLimit}"
                    }
                    explanation = "These are Spi_tech archive-manifest and queue figures. They do not probe live object-storage connectivity or represent a live account-wide billing meter."
                }
                else -> {
                    title = "Storage safeguards"; subtitle = "Capacity and monthly request reservations"
                    val a = if (aLimit > 0) aUsed.toFloat() * 100f / aLimit else 0f
                    val b = if (bLimit > 0) bUsed.toFloat() * 100f / bLimit else 0f
                    progress = maxOf(a, b, cloud.optDouble("archiveUsagePercent").toFloat()).coerceIn(0f, 100f)
                    center = "${progress.toInt()}%"
                    rows += "Application archive cap" to gib(limit)
                    rows += "Archive cap used" to String.format(Locale.getDefault(), "%.2f%%", cloud.optDouble("archiveUsagePercent"))
                    rows += "Stored archive" to gib(bytes)
                    if (tigris != null) {
                        rows += "Tigris account allowance" to "${gib(tigris.optLong("storageAllowanceBytes"))} shared across buckets"
                        rows += "Class A reservations" to "${aUsed} / ${aLimit}"
                        rows += "Class B reservations" to "${bUsed} / ${bLimit}"
                    } else rows += "Request reservations" to "Not supplied for provider ${provider}"
                    explanation = "Tigris free-tier storage is shared across buckets. These application caps and request reservations are Spi_tech safeguards, not a live billing meter."
                }
            }
            rows += "Last sampled" to data.optString("sampledAt", "unknown").replace('T', ' ').take(19)

            val dialog = android.app.Dialog(this)
            dialog.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE)
            val scroll = ScrollView(this).apply {
                clipToPadding = false
                setPadding(dp(14), dp(22), dp(14), dp(22))
                setOnApplyWindowInsetsListener { view, insets ->
                    val topInset = insets.systemWindowInsetTop
                    val bottomInset = insets.systemWindowInsetBottom
                    view.setPadding(dp(14), maxOf(dp(22), topInset + dp(12)), dp(14), maxOf(dp(22), bottomInset + dp(12)))
                    insets
                }
            }
            val panel = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(20), dp(20), dp(20), dp(24))
                background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(0xB81A2B34.toInt(), 0xC60B151D.toInt())).apply {
                    cornerRadius = dp(25).toFloat()
                    setStroke(dp(1), (uiColor("accent") and 0x00FFFFFF) or 0x88000000.toInt())
                }
            }
            val header = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL }
            val headingCopy = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            headingCopy.addView(TextView(this).apply { text = title; textSize = 19f; setTextColor(uiColor("text")); typeface = android.graphics.Typeface.DEFAULT_BOLD })
            headingCopy.addView(TextView(this).apply { text = subtitle; textSize = 11f; setTextColor(uiColor("muted")); setPadding(0, dp(3), 0, 0) })
            header.addView(headingCopy, LinearLayout.LayoutParams(0, -2, 1f))
            header.addView(TextView(this).apply {
                text = "✕"; textSize = 19f; gravity = android.view.Gravity.CENTER
                setTextColor(uiColor("text")); background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 20f)
                contentDescription = "Close details"; isFocusable = true; isClickable = true
                setPadding(dp(12), dp(6), dp(12), dp(6)); setOnClickListener { dialog.dismiss() }
            })
            panel.addView(header)
            panel.addView(ControlRoomRingView(this, progress, center, uiColor("accent"), uiColor("muted")), LinearLayout.LayoutParams(dp(92), dp(92)).apply {
                gravity = android.view.Gravity.CENTER_HORIZONTAL; topMargin = dp(18); bottomMargin = dp(10)
            })
            rows.forEachIndexed { index, item ->
                val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL; setPadding(dp(2), dp(11), dp(2), dp(11)) }
                row.addView(TextView(this).apply { text = item.first; textSize = 12f; setTextColor(uiColor("muted")) }, LinearLayout.LayoutParams(0, -2, 0.9f))
                row.addView(TextView(this).apply { text = item.second; textSize = 12f; gravity = android.view.Gravity.END; setTextColor(uiColor("text")); typeface = android.graphics.Typeface.DEFAULT_BOLD }, LinearLayout.LayoutParams(0, -2, 1.1f))
                panel.addView(row)
                if (index < rows.lastIndex) panel.addView(View(this).apply {
                    setBackgroundColor((uiColor("accent") and 0x00FFFFFF) or 0x33000000)
                }, LinearLayout.LayoutParams(-1, dp(1)))
            }
            panel.addView(TextView(this).apply {
                text = explanation; textSize = 11f; setTextColor(uiColor("muted")); setLineSpacing(dp(3).toFloat(), 1f)
                setPadding(dp(12), dp(12), dp(12), dp(12))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 14f)
            }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(16) })
            scroll.addView(panel, android.widget.FrameLayout.LayoutParams(-1, -2))
            dialog.setContentView(scroll)
            dialog.setCanceledOnTouchOutside(true)
            dialog.show()
            dialog.window?.apply {
                setBackgroundDrawable(android.graphics.drawable.ColorDrawable(Color.TRANSPARENT))
                setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND)
                attributes = attributes.apply { dimAmount = 0.48f }
            }
        }

        fun addControlRoomTileRow(first: View, second: View) {
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            ownerControlRoom.addView(row, LinearLayout.LayoutParams(-1, -2))
            row.addView(first, LinearLayout.LayoutParams(0, -2, 1f).apply { setMargins(0, dp(4), dp(5), dp(8)) })
            row.addView(second, LinearLayout.LayoutParams(0, -2, 1f).apply { setMargins(dp(5), dp(4), 0, dp(8)) })
        }
        fun controlRoomTile(key: String, title: String, summary: String): View {
            val tile = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL; gravity = android.view.Gravity.CENTER
                setPadding(dp(10), dp(13), dp(10), dp(13))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 18f)
                isFocusable = true; isClickable = true; setOnClickListener { showControlRoomDetail(key) }
            }
            val ring = ControlRoomRingView(this, 0f, "—", uiColor("accent"), uiColor("muted"))
            tile.addView(ring, LinearLayout.LayoutParams(dp(80), dp(80)))
            val value = TextView(this).apply { text = "Waiting"; textSize = 13f; gravity = android.view.Gravity.CENTER; setTextColor(uiColor("text")); typeface = android.graphics.Typeface.DEFAULT_BOLD; setPadding(0, dp(7), 0, 0) }
            tile.addView(value)
            tile.addView(TextView(this).apply { text = title; textSize = 12f; gravity = android.view.Gravity.CENTER; setTextColor(uiColor("text")); typeface = android.graphics.Typeface.DEFAULT_BOLD; setPadding(0, dp(5), 0, dp(2)) })
            val summaryView = TextView(this).apply { text = summary; textSize = 10f; gravity = android.view.Gravity.CENTER; setTextColor(uiColor("muted")); maxLines = 2 }
            tile.addView(summaryView)
            tile.contentDescription = "${title}. Tap for full details."
            tileBindings[key] = TileBinding(ring, value, summaryView)
            return tile
        }
        addControlRoomTileRow(controlRoomTile("service", "Service", "WhatsApp · uptime"), controlRoomTile("mine", "Mine archive", "Full-chat totals · readiness"))
        addControlRoomTileRow(controlRoomTile("cloud", "Cloud Memory", "Provider · archive · queue"), controlRoomTile("safeguards", "Storage safeguards", "Capacity · request reservations"))

        fun refreshOwnerControlRoom() {
            val deviceId = getPreferences(MODE_PRIVATE).getString(PAIRED_DEVICE_ID, null)
            if (deviceId.isNullOrBlank()) {
                controlRoomStatus.text = "Pair this phone through the verified owner WhatsApp chat to access the Control Room."
                controlRoomDetails.text = "Unpaired devices cannot view owner operations or archive metrics."
                return
            }
            controlRoomStatus.text = "Synchronising protected Control Room metrics…"
            worker.execute {
                try {
                    val result = signedRequest("GET", "/api/device/spi-tech/control-room/summary", null, deviceId)
                    val service = result.optJSONObject("service") ?: JSONObject()
                    val mine = result.optJSONObject("mineArchive") ?: JSONObject()
                    val cloud = result.optJSONObject("cloudMemory") ?: JSONObject()
                    val provider = cloud.optString("provider", "unknown").uppercase(Locale.ROOT)
                    val bytes = if (provider == "TIGRIS") cloud.optLong("providerArchiveBytes") else cloud.optLong("archivedBytes")
                    val messages = if (provider == "TIGRIS") cloud.optLong("providerArchiveMessages") else cloud.optLong("archivedMessages")
                    val objects = if (provider == "TIGRIS") cloud.optInt("providerArchiveObjects") else cloud.optInt("archiveObjects")
                    val limit = cloud.optLong("archiveLimitBytes")
                    val tigris = cloud.optJSONObject("tigrisFreeTier")
                    val aUsed = tigris?.optInt("classAReserved") ?: 0
                    val aLimit = tigris?.optInt("classAAllowance") ?: 0
                    val bUsed = tigris?.optInt("classBReserved") ?: 0
                    val bLimit = tigris?.optInt("classBAllowance") ?: 0
                    fun gib(value: Long) = String.format(Locale.getDefault(), "%.2f GiB", value.coerceAtLeast(0L) / 1073741824.0)
                    val connected = service.optString("connection", "unknown").equals("connected", true)
                    val mineReady = (if (mine.optBoolean("databaseConfigured")) 50f else 0f) + (if (mine.optBoolean("encryptionConfigured")) 50f else 0f)
                    val archiveUse = cloud.optDouble("archiveUsagePercent").toFloat().coerceIn(0f, 100f)
                    val aUse = if (aLimit > 0) aUsed.toFloat() * 100f / aLimit else 0f
                    val bUse = if (bLimit > 0) bUsed.toFloat() * 100f / bLimit else 0f
                    val requestUse = maxOf(aUse, bUse, archiveUse).coerceIn(0f, 100f)
                    val statusLine = "Securely synced · " + result.optString("sampledAt").replace('T', ' ').take(19)
                    mainHandler.post {
                        latestControlRoom = result
                        controlRoomStatus.text = statusLine
                        tileBindings["service"]?.let { it.ring.update(if (connected) 100f else 0f, if (connected) "LIVE" else "OFF"); it.value.text = if (connected) "Connected" else "Not connected"; it.summary.text = "${service.optLong("uptimeSeconds") / 3600}h uptime" }
                        tileBindings["mine"]?.let { it.ring.update(mineReady, "${mineReady.toInt()}%"); it.value.text = "${mine.optLong("totalMessages")} messages"; it.summary.text = "${gib(mine.optLong("totalBytes"))} · DB ${if (mine.optBoolean("databaseConfigured")) "OK" else "—"} · ENC ${if (mine.optBoolean("encryptionConfigured")) "OK" else "—"}" }
                        tileBindings["cloud"]?.let { it.ring.update(archiveUse, "${archiveUse.toInt()}%"); it.value.text = "${provider} archive"; it.summary.text = "${messages} messages · ${objects} objects · ${cloud.optInt("pendingMessages")} pending" }
                        tileBindings["safeguards"]?.let { it.ring.update(requestUse, "${requestUse.toInt()}%"); it.value.text = "Capacity & requests"; it.summary.text = if (tigris != null) "A ${aUsed}/${aLimit} · B ${bUsed}/${bLimit}" else "${gib(bytes)} / ${gib(limit)}" }
                        controlRoomDetails.text = "Tap any category to inspect complete live values, readiness, reservations and explanations. Archive contents and secrets remain protected."
                    }
                } catch (error: Exception) {
                    mainHandler.post { controlRoomStatus.text = "Control Room unavailable: " + (error.message ?: "secure service request failed") }
                }
            }
        }
        ownerControlRoomRefreshAction = ::refreshOwnerControlRoom
        refreshOwnerControlRoom()

        val activity = pages["activity"]!!
        heading(card(activity), "Activity Centre", "A visual record of Abbie, your phone and Spi_tech.")
        val savedEvents = try { JSONArray(getPreferences(MODE_PRIVATE).getString("abbie_activity_events", "[]")) } catch (_: Exception) { JSONArray() }
        val todayKey = java.text.SimpleDateFormat("yyyyMMdd", Locale.US).format(java.util.Date())
        val allEvents = (0 until savedEvents.length()).mapNotNull { savedEvents.optJSONObject(it) }
        val todayEvents = allEvents.count { event ->
            val at = event.optLong("at", 0L)
            at > 0L && java.text.SimpleDateFormat("yyyyMMdd", Locale.US).format(java.util.Date(at)) == todayKey
        }
        val appEvents = allEvents.count { it.optString("category") in listOf("app", "session") }
        val systemEvents = allEvents.count { it.optString("category") in listOf("system", "battery", "network") }
        val spiEvents = allEvents.count { it.optString("category") in listOf("connection", "spitech") }
        val activityOverview = card(activity)
        heading(activityOverview, "Today at a glance", "Recorded events · newest first")
        val overviewRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL }
        fun activityStat(emoji: String, count: Int, label: String, iconColor: Int? = null) {
            val stat = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = android.view.Gravity.CENTER
                setPadding(dp(5), dp(12), dp(5), dp(12))
                background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 16f)
            }
            stat.addView(TextView(this).apply {
                text = emoji
                textSize = 23f
                gravity = android.view.Gravity.CENTER
                if (iconColor != null) setTextColor(iconColor)
            })
            stat.addView(TextView(this).apply { text = count.toString(); textSize = 21f; setTextColor(uiColor("text")); setTypeface(null, android.graphics.Typeface.BOLD); gravity = android.view.Gravity.CENTER })
            stat.addView(TextView(this).apply { text = label; textSize = 10f; setTextColor(uiColor("muted")); gravity = android.view.Gravity.CENTER })
            overviewRow.addView(stat, LinearLayout.LayoutParams(0, dp(88), 1f).apply { setMargins(dp(3), 0, dp(3), 0) })
        }
        activityStat("♥", todayEvents, "Today", 0xFFFF4568.toInt())
        activityStat("📱", appEvents, "App")
        activityStat("⚙️", systemEvents, "System")
        activityStat("☁️", spiEvents, "Spi_tech")
        activityOverview.addView(overviewRow)

        val dataHistoryCard = card(activity)
        heading(dataHistoryCard, "Mobile data history", "Usage remains recorded separately from bundle renewals.")
        note(dataHistoryCard, FloatingAuraDataPlan.activitySummary(this), 12f)

        val monthlyUsageCard = card(activity)
        heading(
            monthlyUsageCard,
            "Phone-wide mobile data",
            "Android-reported usage across apps, including apps outside Abbie VPN."
        )
        note(monthlyUsageCard, "MONTH TO DATE", 10f)
        val monthlyUsageTotal = TextView(this).apply {
            text = "Loading usage…"
            textSize = 26f * fontScale
            setTextColor(uiColor("text"))
            setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD))
        }
        monthlyUsageCard.addView(monthlyUsageTotal)
        val monthlyUsageRange = note(monthlyUsageCard, "Reading the current calendar month…", 11f)
        val activityMonthWindow = MobileDataUsageStats.calendarMonthWindow()
        val activityWeeks = CalendarMonthWeeks.forMonth(activityMonthWindow.daysInMonth)
        var selectedActivityWeek = CalendarMonthWeeks.currentWeekNumber(activityMonthWindow.currentDay)
            .coerceIn(1, activityWeeks.size)
        var activityDailyUsage = emptyList<MobileDataUsageStats.DailyUsage>()
        val activityWeekRange = note(monthlyUsageCard, "Loading selected week…", 10f)
        val activityWeekSelector = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
        }
        val activityWeekButtons = linkedMapOf<Int, TextView>()
        val monthlyUsageGraph = ActivityMonthlyDataUsageGraph(
            this,
            uiColor("accent"),
            uiColor("muted")
        )
        fun refreshActivityWeekGraph() {
            val week = activityWeeks.first { it.number == selectedActivityWeek }
            monthlyUsageGraph.setData(CalendarMonthWeeks.filter(activityDailyUsage, week) { it.day })
            activityWeekRange.text = "${week.label} · ${week.rangeLabel} · independent weekly scale"
            activityWeekButtons.forEach { (number, button) ->
                val selected = number == selectedActivityWeek
                button.setTextColor(if (selected) 0xFFFFFFFF.toInt() else uiColor("muted"))
                button.background = GradientDrawable().apply {
                    cornerRadius = dp(12).toFloat()
                    setColor(if (selected) uiColor("accent") else uiColor("surface"))
                    setStroke(dp(1), if (selected) uiColor("accent") else uiColor("border"))
                }
                button.contentDescription = "Show Week $number" + if (selected) ", selected" else ""
            }
        }
        activityWeeks.forEach { week ->
            val button = TextView(this).apply {
                text = "W${week.number}"
                textSize = 11f
                gravity = android.view.Gravity.CENTER
                setPadding(dp(13), dp(9), dp(13), dp(9))
                isClickable = true
                isFocusable = true
                setOnClickListener {
                    selectedActivityWeek = week.number
                    refreshActivityWeekGraph()
                }
            }
            activityWeekButtons[week.number] = button
            activityWeekSelector.addView(button, LinearLayout.LayoutParams(0, -2, 1f).apply {
                setMargins(dp(2), dp(4), dp(2), dp(6))
            })
        }
        monthlyUsageCard.addView(activityWeekSelector)
        refreshActivityWeekGraph()
        monthlyUsageCard.addView(
            monthlyUsageGraph,
            LinearLayout.LayoutParams(-1, dp(176)).apply {
                topMargin = dp(6)
                bottomMargin = dp(2)
            }
        )
        note(
            monthlyUsageCard,
            "Choose a week to view its own seven-day graph; Week 5 appears when the month needs it. The total above remains month-to-date. Daily values use Android's saved network-history buckets, so midnight boundaries may be approximate. Usage Access is required.",
            10f
        )

        if (!MobileDataUsageStats.hasUsageAccess(this)) {
            monthlyUsageTotal.text = "Usage access needed"
            monthlyUsageRange.text = "Allow Android Usage Access to read daily mobile-data history."
            activityDailyUsage = emptyList()
            refreshActivityWeekGraph()
            sectionButton(monthlyUsageCard, "Grant Usage Access") {
                try {
                    startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
                } catch (_: Exception) {
                    startActivity(Intent(Settings.ACTION_SETTINGS))
                }
            }
        } else if (selectedTab == "activity") {
            val usageReadAt = System.currentTimeMillis()
            val monthWindow = MobileDataUsageStats.calendarMonthWindow(usageReadAt)
            val monthName = java.text.SimpleDateFormat("MMMM yyyy", Locale.getDefault())
                .format(java.util.Date(usageReadAt))
            monthlyUsageRange.text = "Calendar month · 1–" + monthWindow.daysInMonth + " " + monthName + " · month-to-date total"
            Thread({
                val dailyUsage = MobileDataUsageStats.deviceWideCurrentMonthDaily(this@MainActivity, usageReadAt)
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    if (dailyUsage == null) {
                        monthlyUsageTotal.text = "Usage unavailable"
                        monthlyUsageRange.text = "Android did not return this month's network history."
                        activityDailyUsage = emptyList()
                        refreshActivityWeekGraph()
                    } else {
                        val totalBytes = dailyUsage.sumOf { it.bytes }
                        monthlyUsageTotal.text = MobileDataUsageStats.format(totalBytes)
                        activityDailyUsage = dailyUsage
                        refreshActivityWeekGraph()
                    }
                }
            }, "activity-calendar-month-usage").start()
        } else {
            monthlyUsageTotal.text = "Open Activity to load usage"
            monthlyUsageRange.text = "Calendar-month history is loaded when you open this tab."
        }

        val activityStatus = card(activity)
        heading(activityStatus, "Live system snapshot", "Current state · refreshed with device monitoring")
        status = note(activityStatus, "Reading live device status…", 12f)
        val pairedNow = getPreferences(MODE_PRIVATE).contains(PAIRED_DEVICE_ID)
        val listeningNow = getPreferences(MODE_PRIVATE).getBoolean("always_listening_enabled", false)
        val remoteEnabled = getPreferences(MODE_PRIVATE).getBoolean("remote_control_enabled", true)
        val batteryNow = PhoneControlManager.batterySnapshot(this)
        val connectivityNow = getSystemService(ConnectivityManager::class.java)
        val capabilitiesNow = connectivityNow?.activeNetwork?.let { connectivityNow.getNetworkCapabilities(it) }
        val networkNow = capabilitiesNow?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        val snapshotRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        fun snapshotPill(emoji: String, title: String, detail: String, active: Boolean) {
            val pill = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = android.view.Gravity.CENTER
                setPadding(dp(4), dp(10), dp(4), dp(10))
                background = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadius = dp(14).toFloat()
                    setColor(android.graphics.Color.TRANSPARENT)
                    setStroke(dp(1), if (active) uiColor("accent") else uiColor("border"))
                }
            }
            pill.addView(TextView(this).apply { text = emoji; textSize = 21f; gravity = android.view.Gravity.CENTER })
            pill.addView(TextView(this).apply { text = title; textSize = 11f; setTextColor(uiColor("text")); setTypeface(null, android.graphics.Typeface.BOLD); gravity = android.view.Gravity.CENTER })
            pill.addView(TextView(this).apply { text = detail; textSize = 9f; setTextColor(uiColor("muted")); gravity = android.view.Gravity.CENTER })
            snapshotRow.addView(pill, LinearLayout.LayoutParams(0, dp(82), 1f).apply { setMargins(dp(3), 0, dp(3), 0) })
        }
        snapshotPill("🔋", "Battery", if (batteryNow.percent >= 0) "${batteryNow.percent}%" else "Unavailable", batteryNow.percent > 15)
        snapshotPill("📶", "Network", if (networkNow) "Online" else "Offline", networkNow)
        snapshotPill("🔗", "Spi_tech", if (pairedNow) "Paired" else "Unpaired", pairedNow)
        snapshotPill("🎙️", "Listening", if (listeningNow) "Enabled" else "Off", listeningNow)
        activityStatus.addView(snapshotRow)
        note(activityStatus, "Remote commands: " + if (pairedNow && remoteEnabled) "Enabled" else "Inactive", 11f)

        val activityTimeline = card(activity)
        heading(activityTimeline, "Activity timeline", "App sessions, device changes and Spi_tech events.")
        val selectedActivityFilter = getPreferences(MODE_PRIVATE).getString("activity_filter", "all") ?: "all"
        val filterRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf("all" to "All", "app" to "App", "system" to "System", "spitech" to "Spi_tech").forEach { (key, label) ->
            val selected = selectedActivityFilter == key
            val filter = TextView(this).apply {
                text = label
                textSize = 11f
                gravity = android.view.Gravity.CENTER
                setPadding(dp(10), dp(8), dp(10), dp(8))
                setTextColor(if (selected) 0xFFFFFFFF.toInt() else uiColor("text"))
                background = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadius = dp(18).toFloat()
                    setColor(android.graphics.Color.TRANSPARENT)
                    setStroke(dp(1), if (selected) uiColor("accent") else uiColor("border"))
                }
                setOnClickListener {
                    getPreferences(MODE_PRIVATE).edit().putString("activity_filter", key).apply()
                    render()
                }
            }
            filterRow.addView(filter, LinearLayout.LayoutParams(-2, -2).apply { setMargins(0, 0, dp(6), dp(8)) })
        }
        activityTimeline.addView(filterRow)
        val filteredEvents = allEvents.filter { event ->
            when (selectedActivityFilter) {
                "app" -> event.optString("category") in listOf("app", "session")
                "system" -> event.optString("category") in listOf("system", "battery", "network")
                "spitech" -> event.optString("category") in listOf("connection", "spitech")
                else -> true
            }
        }
        if (filteredEvents.isEmpty()) {
            note(activityTimeline, "Nothing recorded in this view yet. New events will appear automatically when Abbie detects a change.", 12f)
        } else {
            filteredEvents.take(30).forEachIndexed { index, event ->
                val category = event.optString("category", "app")
                val (emoji, accent) = when (category) {
                    "battery" -> "🔋" to 0xFF36B987.toInt()
                    "network" -> "📶" to 0xFF4BA9E8.toInt()
                    "system" -> "⚙️" to 0xFFB18AE8.toInt()
                    "connection", "spitech" -> "☁️" to 0xFF4DA9D8.toInt()
                    else -> "✦" to uiColor("accent")
                }
                val eventAt = event.optLong("at", 0L)
                val eventRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = android.view.Gravity.CENTER_VERTICAL
                    setPadding(0, dp(11), 0, dp(11))
                }
                val iconDisc = TextView(this).apply {
                    text = emoji
                    textSize = 19f
                    gravity = android.view.Gravity.CENTER
                    background = GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(android.graphics.Color.TRANSPARENT)
                        setStroke(dp(1), accent)
                    }
                }
                eventRow.addView(iconDisc, LinearLayout.LayoutParams(dp(42), dp(42)).apply { rightMargin = dp(10) })
                val copy = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
                copy.addView(TextView(this).apply {
                    text = event.optString("title", "Activity")
                    textSize = 13f * fontScale
                    setTextColor(uiColor("text"))
                    setTypeface(null, android.graphics.Typeface.BOLD)
                })
                copy.addView(TextView(this).apply {
                    text = event.optString("detail", "")
                    textSize = 11f * fontScale
                    setTextColor(uiColor("muted"))
                    setPadding(0, dp(3), 0, dp(3))
                })
                copy.addView(TextView(this).apply {
                    text = if (eventAt > 0L) java.text.SimpleDateFormat("EEE, d MMM · h:mm a", Locale.getDefault()).format(java.util.Date(eventAt)) else "Time unavailable"
                    textSize = 9f * fontScale
                    setTextColor(accent)
                })
                eventRow.addView(copy, LinearLayout.LayoutParams(0, -2, 1f))
                activityTimeline.addView(eventRow)
                if (index < minOf(filteredEvents.size, 30) - 1) {
                    activityTimeline.addView(View(this).apply { setBackgroundColor(uiColor("border")) }, LinearLayout.LayoutParams(-1, dp(1)))
                }
            }
        }
        sectionButton(activityTimeline, "Clear activity history") {
            AlertDialog.Builder(this)
                .setTitle("Clear activity history?")
                .setMessage("This removes the saved Activity timeline only. It does not delete conversations or change phone settings.")
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Clear history") { _, _ ->
                    getPreferences(MODE_PRIVATE).edit().remove("abbie_activity_events").apply()
                    render()
                }
                .show()
        }
        val settings = pages["settings"]!!
        val settingsIntro = card(settings)
        heading(settingsIntro, "Settings", "Your control centre for Abbie")
        note(settingsIntro, "Manage Abbie's appearance, Floating Aura, alerts, connections, updates and security. VPN protection now has its own primary tab.")
        val settingsGroupHost = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val settingsGroups = linkedMapOf<String, LinearLayout>()
        fun addSettingsGroup(key: String, title: String, description: String) {
            val group = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; visibility = View.GONE }
            val groupHeading = card(group); heading(groupHeading, title, description)
            settingsGroups[key] = group; settingsGroupHost.addView(group, LinearLayout.LayoutParams(-1, -2))
        }
        addSettingsGroup("appearance", "Appearance & Layout Studio", "Adaptive and persistent themes with transparent interface surfaces.")
         addSettingsGroup("floating", "Floating Aura", "Manage the floating dashboard, its controls and position.")
        addSettingsGroup("notifications", "Notifications", "Choose which notification and device events receive sound cues.")
        addSettingsGroup("connections", "Connections", "Manage Spi_tech pairing and remote-control behaviour.")
        addSettingsGroup("system", "System & Maintenance", "Updates, device usage and app maintenance.")
        addSettingsGroup("privacy", "Privacy & Security", "Manage active Android access and optional lock-screen protection.")
        val settingsCategoryBar = android.widget.HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; clipToPadding = false; setPadding(0, dp(4), 0, dp(10)) }
        val settingsCategoryRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val categoryLabels = listOf("appearance" to "Appearance", "floating" to "Floating Aura", "notifications" to "Notifications", "connections" to "Connections", "system" to "System", "privacy" to "Privacy & Security")
        val categoryButtons = linkedMapOf<String, TextView>()
        fun selectSettingsCategory(key: String) {
            settingsGroups.forEach { (groupKey, group) -> group.visibility = if (groupKey == key) View.VISIBLE else View.GONE }
            getPreferences(MODE_PRIVATE).edit().putString("abbie_settings_category", key).apply()
            categoryButtons.forEach { (buttonKey, button) -> val active = buttonKey == key; button.setTextColor(if (active) uiColor("accent") else uiColor("muted")); button.background = GradientDrawable().apply { setColor(android.graphics.Color.TRANSPARENT); cornerRadius = dp(18).toFloat(); setStroke(dp(1), if (active) uiColor("accent") else uiColor("border")) } }
        }
        categoryLabels.forEach { (key, label) -> val button = TextView(this).apply { text = label; textSize = 12f; gravity = android.view.Gravity.CENTER; setPadding(dp(14), dp(10), dp(14), dp(10)); isFocusable = true; setOnClickListener { selectSettingsCategory(key) } }; categoryButtons[key] = button; settingsCategoryRow.addView(button, LinearLayout.LayoutParams(-2, -2).apply { rightMargin = dp(7) }) }
        settingsCategoryBar.addView(settingsCategoryRow); settings.addView(settingsCategoryBar); settings.addView(settingsGroupHost)
        val savedSettingsCategory = getPreferences(MODE_PRIVATE).getString("abbie_settings_category", "appearance") ?: "appearance"
        selectSettingsCategory(if (settingsGroups.containsKey(savedSettingsCategory)) savedSettingsCategory else "appearance")

        val auraPrefs = getSharedPreferences("floating_aura", MODE_PRIVATE)
        val overlayCard = card(settingsGroups["floating"]!!)
        heading(overlayCard, "Floating Aura", "A transparent, frameless set of device pointers. The screen remains visible behind it.")
        val auraEnabled = auraPrefs.getBoolean(LiveMonitorOverlayService.KEY_ACTIVE, false) && !auraPrefs.getBoolean(LiveMonitorOverlayService.KEY_HIDDEN, false)
        val overlayAllowed = Settings.canDrawOverlays(this)
        note(overlayCard, when {
            !overlayAllowed -> "Display permission is managed under Privacy & Security."
            auraEnabled -> "Floating Aura is active. Drag the visible pointers to reposition them."
            else -> "Floating Aura is off."
        })
        settingSwitch(overlayCard, "Show Floating Aura", "Turn the transparent overlay on or off. Android display permission is managed separately in Privacy & Security.", auraEnabled) { enabled ->
            if (enabled && !Settings.canDrawOverlays(this)) {
                auraPrefs.edit().putBoolean(LiveMonitorOverlayService.KEY_ACTIVE, false).apply()
                AlertDialog.Builder(this)
                    .setMessage("Display over other apps is managed in Privacy & Security. Enable it there, then return to Floating Aura.")
                    .setPositiveButton("Open Privacy & Security") { _, _ -> selectSettingsCategory("privacy"); render() }
                    .setNegativeButton("Cancel", null)
                    .show()
            } else if (enabled) {
                val enableEdit = auraPrefs.edit().putBoolean(LiveMonitorOverlayService.KEY_ACTIVE, true).putBoolean(LiveMonitorOverlayService.KEY_HIDDEN, false)
                if (!auraPrefs.contains("launch_on_boot")) enableEdit.putBoolean("launch_on_boot", true)
                enableEdit.apply()
                try { startForegroundService(Intent(this, LiveMonitorOverlayService::class.java).setAction(LiveMonitorOverlayService.ACTION_SHOW)) } catch (_: Exception) {}
            } else {
                auraPrefs.edit().putBoolean(LiveMonitorOverlayService.KEY_ACTIVE, false).apply()
                startService(Intent(this, LiveMonitorOverlayService::class.java).setAction(LiveMonitorOverlayService.ACTION_STOP))
            }
        }
        val restoreAuraOnBoot = auraPrefs.getBoolean("launch_on_boot", true)
        settingSwitch(overlayCard, "Restore after phone restart", "When enabled, an active Floating Aura returns after reboot. Turning Floating Aura off always prevents it from restarting.",
            restoreAuraOnBoot) { enabled ->
            auraPrefs.edit().putBoolean("launch_on_boot", enabled).apply()
        }

        val pointerSettings = card(settingsGroups["floating"]!!)
        heading(pointerSettings, "Visible device information", "Choose which hands and values appear. Each hand keeps its own rating and matching status colour.")
        settingSwitch(pointerSettings, "Hand movement sounds", "Play a distinct short cue for each 1% data-hand movement and each third-hand signal-level step. The existing battery 1% tick is unchanged.", auraPrefs.getBoolean("aura_movement_sounds_enabled", true)) { enabled ->
            auraPrefs.edit().putBoolean("aura_movement_sounds_enabled", enabled).apply()
        }
        settingSwitch(pointerSettings, "Colour-change reminders", "Play a separate reminder whenever a visible hand changes between green, amber and red.", auraPrefs.getBoolean("aura_color_reminders_enabled", true)) { enabled ->
            auraPrefs.edit().putBoolean("aura_color_reminders_enabled", enabled).apply()
        }
        val auraSoundVolumeLabel = TextView(this).apply {
            text = "Aura sound volume · " + auraPrefs.getInt("aura_sound_volume", 28) + "%"
            textSize = 13f
            setTextColor(uiColor("text"))
            setPadding(0, dp(10), 0, dp(2))
        }
        pointerSettings.addView(auraSoundVolumeLabel)
        val auraSoundVolume = SeekBar(this).apply {
            max = 100
            progress = auraPrefs.getInt("aura_sound_volume", 28).coerceIn(0, 100)
            progressTintList = android.content.res.ColorStateList.valueOf(uiColor("accent"))
            thumbTintList = android.content.res.ColorStateList.valueOf(uiColor("text"))
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                    if (fromUser) {
                        auraPrefs.edit().putInt("aura_sound_volume", progress).apply()
                        auraSoundVolumeLabel.text = "Aura sound volume · " + progress + "%"
                    }
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                override fun onStopTrackingTouch(seekBar: SeekBar?) {}
            })
        }
        pointerSettings.addView(auraSoundVolume, LinearLayout.LayoutParams(-1, dp(44)))
        settingSwitch(pointerSettings, "Battery", "Show battery percentage.", auraPrefs.getBoolean("show_battery_hand", true)) { enabled ->
            auraPrefs.edit().putBoolean("show_battery_hand", enabled).apply()
            refreshFloatingAura()
        }
        settingSwitch(pointerSettings, "Mobile data", "Show progress against your configured mobile data bundle.", auraPrefs.getBoolean("show_data_hand", true)) { enabled ->
            auraPrefs.edit().putBoolean("show_data_hand", enabled).apply()
            refreshFloatingAura()
        }
        val dataPointDisplayLabel = TextView(this).apply {
            text = "Data point display"
            textSize = 13f
            setTextColor(uiColor("text"))
            setPadding(0, dp(12), 0, dp(4))
        }
        pointerSettings.addView(dataPointDisplayLabel)
        val dataPointDisplayOptions = listOf("percentage" to "Usage percentage", "amount" to "Actual data used (MB / GB)")
        val dataPointDisplaySpinner = android.widget.Spinner(this).apply {
            adapter = android.widget.ArrayAdapter(
                this@MainActivity,
                android.R.layout.simple_spinner_dropdown_item,
                dataPointDisplayOptions.map { it.second }
            )
            setSelection(dataPointDisplayOptions.indexOfFirst {
                it.first == (auraPrefs.getString("data_point_display", "percentage") ?: "percentage")
            }.coerceAtLeast(0))
            onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
                override fun onNothingSelected(parent: android.widget.AdapterView<*>?) {}
                override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                    auraPrefs.edit().putString("data_point_display", dataPointDisplayOptions[position].first).apply()
                    refreshFloatingAura()
                }
            }
        }
        pointerSettings.addView(dataPointDisplaySpinner, LinearLayout.LayoutParams(-1, dp(48)))
        note(pointerSettings, "Choose whether the data endpoint shows the total monitored amount (for example 10.5 MB) or the percentage of your configured bundle. This changes only the display, not the usage counter or allowance.", 11f)
        val thirdHandLabel = TextView(this).apply {
            text = "Third hand source"
            textSize = 13f
            setTextColor(uiColor("text"))
            setPadding(0, dp(12), 0, dp(4))
        }
        pointerSettings.addView(thirdHandLabel)
        val thirdHandOptions = listOf("cellular" to "Cellular signal", "wifi" to "Wi-Fi signal", "network" to "Internet connection", "bluetooth" to "Bluetooth radio", "off" to "Off")
        val thirdHandSpinner = android.widget.Spinner(this).apply {
            adapter = android.widget.ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, thirdHandOptions.map { it.second })
            setSelection(thirdHandOptions.indexOfFirst { it.first == (auraPrefs.getString("third_hand_option", "off") ?: "off") }.coerceAtLeast(0))
            onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
                override fun onNothingSelected(parent: android.widget.AdapterView<*>?) {}
                override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                    auraPrefs.edit().putString("third_hand_option", thirdHandOptions[position].first).apply()
                    refreshFloatingAura()
                }
            }
        }
        pointerSettings.addView(thirdHandSpinner, LinearLayout.LayoutParams(-1, dp(48)))
        note(pointerSettings, "Cellular and Wi-Fi use signal strength (weak red, medium amber, strong green). Internet uses offline red, limited amber and validated online green. Bluetooth reports radio on/off only; it does not claim to measure a connected accessory's RSSI.", 11f)
        settingSwitch(pointerSettings, "Pointer tip dots", "Show or hide the small coloured point at the end of each hand.", auraPrefs.getBoolean("show_pointer_dots", true)) { enabled ->
            auraPrefs.edit().putBoolean("show_pointer_dots", enabled).apply()
            refreshFloatingAura()
        }
        settingSwitch(pointerSettings, "Battery hand number", "Show or hide the battery reading beside its moving hand.", auraPrefs.getBoolean("show_battery_numeric_value", auraPrefs.getBoolean("show_numeric_values", true))) { enabled ->
            auraPrefs.edit().putBoolean("show_battery_numeric_value", enabled).apply()
            refreshFloatingAura()
        }
        settingSwitch(pointerSettings, "Data hand number", "Show or hide the data reading beside its moving hand.", auraPrefs.getBoolean("show_data_numeric_value", auraPrefs.getBoolean("show_numeric_values", true))) { enabled ->
            auraPrefs.edit().putBoolean("show_data_numeric_value", enabled).apply()
            refreshFloatingAura()
        }
        settingSwitch(pointerSettings, "Third hand number", "Show or hide the selected connectivity reading beside its moving hand.", auraPrefs.getBoolean("show_third_numeric_value", auraPrefs.getBoolean("show_numeric_values", true))) { enabled ->
            auraPrefs.edit().putBoolean("show_third_numeric_value", enabled).apply()
            refreshFloatingAura()
        }

        val dataPlanInfo = note(pointerSettings, FloatingAuraDataPlan.settingsSummary(this), 12f)
        sectionButton(pointerSettings, "Configure grand monthly expectation") {
            val currentAllowance = auraPrefs.getLong(FloatingAuraDataPlan.KEY_ALLOWANCE_BYTES, 0L)
            val amountInput = EditText(this).apply {
                inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                setSingleLine(true)
                hint = "Enter your bundle size in MB"
                if (currentAllowance > 0L) {
                    val currentMb = currentAllowance.toDouble() / (1024.0 * 1024.0)
                    setText(java.text.DecimalFormat("0.##").format(currentMb))
                }
                filters = arrayOf(InputFilter.LengthFilter(12))
            }
            val periodSpinner = android.widget.Spinner(this).apply {
                adapter = android.widget.ArrayAdapter(
                    this@MainActivity,
                    android.R.layout.simple_spinner_dropdown_item,
                    listOf("Daily", "Weekly", "Monthly (30 days)")
                )
                setSelection(when (auraPrefs.getString(FloatingAuraDataPlan.KEY_PERIOD, "monthly")) {
                    "daily" -> 0
                    "weekly" -> 1
                    else -> 2
                })
            }
            fun quotaInput(key: String, defaultValue: Int, hintText: String): EditText =
                EditText(this).apply {
                    inputType = InputType.TYPE_CLASS_NUMBER
                    setSingleLine(true)
                    hint = hintText
                    setText(auraPrefs.getInt(key, defaultValue).toString())
                    filters = arrayOf(InputFilter.LengthFilter(4))
                }
            val warningInput = quotaInput(FloatingAuraDataPlan.KEY_WARNING_PERCENT, 80, "Warning at %")
            val overuseInput = quotaInput(FloatingAuraDataPlan.KEY_OVERUSE_PERCENT, 100, "Overuse alert at %")
            val endInput = quotaInput(FloatingAuraDataPlan.KEY_END_PERCENT, 110, "Stop internet at %")
            val planForm = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(22), dp(8), dp(22), dp(4))
                addView(TextView(this@MainActivity).apply {
                    text = "Bundle allowance (MB)"
                    textSize = 13f
                    setTextColor(uiColor("text"))
                })
                addView(amountInput)
                addView(TextView(this@MainActivity).apply {
                    text = "Renewal period"
                    textSize = 13f
                    setTextColor(uiColor("text"))
                    setPadding(0, dp(12), 0, 0)
                })
                addView(periodSpinner)
                addView(TextView(this@MainActivity).apply {
                    text = "WARNING LIMIT (%)"
                    textSize = 12f
                    setTextColor(uiColor("text"))
                    setPadding(0, dp(12), 0, 0)
                })
                addView(warningInput)
                addView(TextView(this@MainActivity).apply {
                    text = "OVERUSE ALERT (%)"
                    textSize = 12f
                    setTextColor(uiColor("text"))
                    setPadding(0, dp(8), 0, 0)
                })
                addView(overuseInput)
                addView(TextView(this@MainActivity).apply {
                    text = "END LIMIT · PAUSE INTERNET (%)"
                    textSize = 12f
                    setTextColor(uiColor("text"))
                    setPadding(0, dp(8), 0, 0)
                })
                addView(endInput)
                addView(TextView(this@MainActivity).apply {
                    text = "This is your grand monthly expectation meter. It keeps counting total mobile data independently, even when you start a separate new bundle. When first configured, Usage Access imports recent usage for the selected window; without it, counting starts when you save. Its limits apply only when no new bundle is active."
                    textSize = 12f
                    setTextColor(uiColor("muted"))
                    setPadding(0, dp(12), 0, 0)
                })
            }
            AlertDialog.Builder(this)
                .setTitle("Mobile data plan")
                .setView(ScrollView(this).apply { addView(planForm) })
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Save plan") { _, _ ->
                    val mb = amountInput.text.toString().trim().toDoubleOrNull()
                    val warning = warningInput.text.toString().trim().toIntOrNull()
                    val overuse = overuseInput.text.toString().trim().toIntOrNull()
                    val end = endInput.text.toString().trim().toIntOrNull()
                    val thresholdsValid = MobileDataQuotaPolicy.isValidThresholds(warning, overuse, end)
                    if (mb != null && mb > 0.0 && mb <= 1_000_000.0 && thresholdsValid) {
                        val period = when (periodSpinner.selectedItemPosition) {
                            0 -> "daily"
                            1 -> "weekly"
                            else -> "monthly"
                        }
                        val hadExistingPlan = currentAllowance > 0L
                        val currentCounterRx = TrafficStats.getMobileRxBytes()
                        val currentCounterTx = TrafficStats.getMobileTxBytes()
                        val currentCounter = if (currentCounterRx >= 0L && currentCounterTx >= 0L) currentCounterRx + currentCounterTx else -1L
                        val now = System.currentTimeMillis()
                        val cycleCalendar = java.util.Calendar.getInstance().apply {
                            timeInMillis = now
                            set(java.util.Calendar.HOUR_OF_DAY, 0)
                            set(java.util.Calendar.MINUTE, 0)
                            set(java.util.Calendar.SECOND, 0)
                            set(java.util.Calendar.MILLISECOND, 0)
                            if (period == "weekly") set(java.util.Calendar.DAY_OF_WEEK, firstDayOfWeek)
                        }
                        val newCycleStart = if (period == "monthly") now else cycleCalendar.timeInMillis
                        val usageWindowStart = if (period == "monthly") now - 30L * 24L * 60L * 60L * 1000L else newCycleStart
                        val savePlan: (Long?) -> Unit = { importedUsage ->
                            val editor = auraPrefs.edit()
                                .putLong(FloatingAuraDataPlan.KEY_ALLOWANCE_BYTES, (mb * 1024.0 * 1024.0).toLong())
                                .putString(FloatingAuraDataPlan.KEY_PERIOD, period)
                                .putInt(FloatingAuraDataPlan.KEY_WARNING_PERCENT, warning!!)
                                .putInt(FloatingAuraDataPlan.KEY_OVERUSE_PERCENT, overuse!!)
                                .putInt(FloatingAuraDataPlan.KEY_END_PERCENT, end!!)
                                .putBoolean("data_plan_warning_notified", false)
                                .putBoolean("data_plan_overuse_notified", false)
                            if (!hadExistingPlan) {
                                editor.putLong(FloatingAuraDataPlan.KEY_CYCLE_START_MS, newCycleStart)
                                    .putLong(FloatingAuraDataPlan.KEY_USED_BYTES, importedUsage ?: 0L)
                                    .putLong(FloatingAuraDataPlan.KEY_LAST_COUNTER, currentCounter)
                            } else if ((auraPrefs.getString(FloatingAuraDataPlan.KEY_PERIOD, "monthly") ?: "monthly") != period) {
                                // A period change starts a new window but carries forward consumed bytes.
                                editor.putLong(FloatingAuraDataPlan.KEY_CYCLE_START_MS, now)
                            }
                            // Editing an existing plan never clears its used total or counter checkpoint.
                            editor.apply()
                            FloatingAuraDataPlan.scheduleNext(this@MainActivity)
                            // Commit the updated counter checkpoint off the UI thread.
                            Thread({
                                try {
                                    FloatingAuraDataPlan.recordCurrentUsage(this@MainActivity)
                                } catch (_: Exception) {
                                    // The saved plan remains valid; the next scheduled sample can retry.
                                }
                                runOnUiThread {
                                    if (!isFinishing && !isDestroyed) {
                                        dataPlanInfo.text = FloatingAuraDataPlan.settingsSummary(this@MainActivity)
                                        refreshFloatingAura()
                                    }
                                }
                            }, "data-plan-post-save-sample").start()
                        }
                        if (hadExistingPlan) {
                            savePlan(null)
                        } else {
                            dataPlanInfo.text = "Importing existing mobile-data usage…"
                            Thread({
                                val importedUsage = try {
                                    MobileDataUsageStats.mobileTotalBetween(this@MainActivity, usageWindowStart, now) ?: 0L
                                } catch (_: Exception) { 0L }
                                runOnUiThread { savePlan(importedUsage) }
                            }, "data-plan-usage-import").start()
                        }
                    } else {
                        val message = if (mb == null || mb <= 0.0 || mb > 1_000_000.0)
                            "Enter a valid bundle size greater than 0 MB."
                        else "Set limits in order: warning (1–999%), overuse (above warning and up to 1000%), then end limit (above overuse and up to 2000%)."
                        AlertDialog.Builder(this).setMessage(message).setPositiveButton("OK", null).show()
                    }
                }
                .show()
        }

        sectionButton(pointerSettings, "Start New Bundle") {
            val amountInput = EditText(this).apply {
                inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                setSingleLine(true)
                hint = "Enter new bundle size in MB"
                filters = arrayOf(InputFilter.LengthFilter(12))
            }
            val periodSpinner = android.widget.Spinner(this).apply {
                adapter = android.widget.ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, listOf("Daily", "Weekly", "Monthly (30 days)"))
                setSelection(2)
            }
            fun bundleQuotaInput(defaultValue: Int, hintText: String): EditText = EditText(this).apply {
                inputType = InputType.TYPE_CLASS_NUMBER
                setSingleLine(true)
                hint = hintText
                setText(defaultValue.toString())
                filters = arrayOf(InputFilter.LengthFilter(4))
            }
            val warningInput = bundleQuotaInput(80, "Warning at %")
            val overuseInput = bundleQuotaInput(100, "Overuse alert at %")
            val endInput = bundleQuotaInput(110, "Stop internet at %")
            val form = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(22), dp(8), dp(22), dp(4))
                addView(TextView(this@MainActivity).apply { text = "New bundle allowance (MB)"; textSize = 13f; setTextColor(uiColor("text")) })
                addView(amountInput)
                addView(TextView(this@MainActivity).apply { text = "Bundle renewal period"; textSize = 13f; setTextColor(uiColor("text")); setPadding(0, dp(12), 0, 0) })
                addView(periodSpinner)
                listOf("WARNING LIMIT (%)" to warningInput, "OVERUSE ALERT (%)" to overuseInput, "END LIMIT · PAUSE INTERNET (%)" to endInput).forEach { (label, field) ->
                    addView(TextView(this@MainActivity).apply { text = label; textSize = 12f; setTextColor(uiColor("text")); setPadding(0, dp(10), 0, 0) })
                    addView(field)
                }
                addView(TextView(this@MainActivity).apply {
                    text = "Starting this bundle sets its usage to zero. Your grand monthly total and Activity history keep counting and are not added to this bundle. The bundle limits apply only to this new bundle."
                    textSize = 12f; setTextColor(uiColor("muted")); setPadding(0, dp(12), 0, 0)
                })
            }
            AlertDialog.Builder(this).setTitle("Start a new data bundle")
                .setView(ScrollView(this).apply { addView(form) })
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Start bundle", null)
                .create().apply {
                    setOnShowListener {
                        getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                            val mb = amountInput.text.toString().trim().toDoubleOrNull()
                            val warning = warningInput.text.toString().trim().toIntOrNull()
                            val overuse = overuseInput.text.toString().trim().toIntOrNull()
                            val end = endInput.text.toString().trim().toIntOrNull()
                            if (mb == null || mb <= 0.0 || mb > 1000000.0) { amountInput.error = "Enter a valid bundle size greater than 0 MB."; return@setOnClickListener }
                            if (!MobileDataQuotaPolicy.isValidThresholds(warning, overuse, end)) { endInput.error = "Limits must be in increasing order: warning, overuse, end."; return@setOnClickListener }
                            val period = when (periodSpinner.selectedItemPosition) { 0 -> "daily"; 1 -> "weekly"; else -> "monthly" }
                            dataPlanInfo.text = "Starting new bundle…"
                            dismiss()
                            Thread({
                                val started = try {
                                    FloatingAuraDataPlan.startNewBundle(
                                        this@MainActivity,
                                        (mb * 1024.0 * 1024.0).toLong(),
                                        period,
                                        warning!!,
                                        overuse!!,
                                        end!!
                                    )
                                    true
                                } catch (_: Exception) {
                                    false
                                }
                                runOnUiThread {
                                    if (!isFinishing && !isDestroyed) {
                                        if (started) {
                                            dataPlanInfo.text = FloatingAuraDataPlan.settingsSummary(this@MainActivity)
                                            refreshFloatingAura()
                                        } else {
                                            dataPlanInfo.text = "The new bundle could not be started. Your existing usage totals are unchanged."
                                            android.widget.Toast.makeText(this@MainActivity, "Couldn't start the new data bundle.", android.widget.Toast.LENGTH_LONG).show()
                                        }
                                    }
                                }
                            }, "data-plan-start-new-bundle").start()
                        }
                    }
                }.show()
        }
        val flameOpacityLabel = TextView(this).apply {
            text = "Outer flame opacity · " + auraPrefs.getInt(FloatingAuraClockView.KEY_FLAME_OPACITY, FloatingAuraClockView.DEFAULT_FLAME_OPACITY).coerceIn(0, 100) + "%"
            textSize = 13f
            setTextColor(uiColor("text"))
            setPadding(0, dp(12), 0, dp(4))
        }
        pointerSettings.addView(flameOpacityLabel)
        val flameOpacitySlider = SeekBar(this).apply {
            max = 100
            progress = auraPrefs.getInt(FloatingAuraClockView.KEY_FLAME_OPACITY, FloatingAuraClockView.DEFAULT_FLAME_OPACITY).coerceIn(0, 100)
            progressTintList = android.content.res.ColorStateList.valueOf(uiColor("accent"))
            thumbTintList = android.content.res.ColorStateList.valueOf(uiColor("text"))
            progressBackgroundTintList = android.content.res.ColorStateList.valueOf(uiColor("border"))
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, value: Int, fromUser: Boolean) {
                    if (fromUser) {
                        auraPrefs.edit().putInt(FloatingAuraClockView.KEY_FLAME_OPACITY, value).apply()
                        flameOpacityLabel.text = "Outer flame opacity · $value%"
                        refreshFloatingAura()
                    }
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                override fun onStopTrackingTouch(seekBar: SeekBar?) {}
            })
        }
        pointerSettings.addView(flameOpacitySlider, LinearLayout.LayoutParams(-1, dp(44)))
        note(pointerSettings, "The outer colour flame and its pacing ticks share this opacity. Set 0% to hide the flame completely or 100% for maximum vividness; the hands and readings remain visible.", 11f)

        val savedAuraSize = auraPrefs.getInt("size_dp", FloatingAuraClockView.DEFAULT_SIZE_DP)
            .coerceIn(FloatingAuraClockView.MIN_SIZE_DP, FloatingAuraClockView.MAX_SIZE_DP)
        val auraSizeLabel = TextView(this).apply {
            text = "Overlay size · $savedAuraSize dp"
            textSize = 13f
            setTextColor(uiColor("text"))
            setPadding(0, dp(12), 0, dp(4))
        }
        pointerSettings.addView(auraSizeLabel)
        val auraSizeSlider = SeekBar(this).apply {
            max = FloatingAuraClockView.MAX_SIZE_DP - FloatingAuraClockView.MIN_SIZE_DP
            progress = savedAuraSize - FloatingAuraClockView.MIN_SIZE_DP
            progressTintList = android.content.res.ColorStateList.valueOf(uiColor("accent"))
            thumbTintList = android.content.res.ColorStateList.valueOf(uiColor("text"))
            progressBackgroundTintList = android.content.res.ColorStateList.valueOf(uiColor("border"))
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, value: Int, fromUser: Boolean) {
                    auraSizeLabel.text = "Overlay size · ${value + FloatingAuraClockView.MIN_SIZE_DP} dp"
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                override fun onStopTrackingTouch(seekBar: SeekBar?) {
                    val selected = (seekBar?.progress ?: savedAuraSize - FloatingAuraClockView.MIN_SIZE_DP) + FloatingAuraClockView.MIN_SIZE_DP
                    auraPrefs.edit().putInt("size_dp", selected).apply()
                    if (auraPrefs.getBoolean(LiveMonitorOverlayService.KEY_ACTIVE, false)) {
                        val command = Intent(this@MainActivity, LiveMonitorOverlayService::class.java)
                            .setAction(LiveMonitorOverlayService.ACTION_SET_SIZE)
                            .putExtra(LiveMonitorOverlayService.EXTRA_SIZE_DP, selected)
                        try { startService(command) } catch (_: Exception) {}
                    }
                }
            })
        }
        pointerSettings.addView(auraSizeSlider, LinearLayout.LayoutParams(-1, dp(44)))

        val dndCard = card(settingsGroups["notifications"]!!)
        heading(dndCard, "Do Not Disturb behaviour", "Choose whether Abbie's priority alerts may pass through Android's Do Not Disturb mode.")

        val policyManager = getSystemService(NotificationManager::class.java)
        val hasNotificationPolicyAccess = policyManager.isNotificationPolicyAccessGranted
        note(dndCard, if (hasNotificationPolicyAccess)
            "Do Not Disturb access: granted. Abbie can temporarily lift DND for announcements when enabled."
        else "Do Not Disturb access: not granted. Android requires you to approve this special access.")
        sectionButton(dndCard, "Open Do Not Disturb access settings") {
            try { startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)) } catch (_: Exception) {}
        }
        settingSwitch(dndCard, "Allow Abbie announcements through Do Not Disturb",
            "Temporarily lift DND for Abbie announcements, then restore the previous DND filter. Requires Android's notification policy access.",
            getPreferences(MODE_PRIVATE).getBoolean("abbie_dnd_priority_enabled", false) && hasNotificationPolicyAccess) { enabled ->
            if (enabled && !policyManager.isNotificationPolicyAccessGranted) {
                getPreferences(MODE_PRIVATE).edit().putBoolean("abbie_dnd_priority_enabled", false).apply()
                try { startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)) } catch (_: Exception) {}
            } else {
                getPreferences(MODE_PRIVATE).edit().putBoolean("abbie_dnd_priority_enabled", enabled).apply()
            }
        }

        val updateCard = card(settingsGroups["system"]!!)
        heading(updateCard, "Updates & maintenance", "Check GitHub for signed Abbie releases. The update is downloaded into temporary cache, verified, and removed after Android receives it. Android 10 may ask you to allow Abbie to install updates.")
        val updateStatus = note(updateCard, "Update status has not been checked yet.", 12f)
        var availableAbbieRelease: AbbieUpdateManager.Release? = null
        val installUpdate = actionButton("INSTALL UPDATE") {
            val release = availableAbbieRelease
            if (release == null) updateStatus.text = getString(R.string.abbie_ui_10f49984)
            else {
                updateStatus.text = getString(R.string.abbie_update_downloading, release.version)
                AbbieUpdateManager.downloadAndInstall(this, release) { message ->
                    mainHandler.post { updateStatus.text = message }
                }
            }
        }.apply { visibility = View.GONE }
        sectionButton(updateCard, "Check for Abbie updates") {
            updateStatus.text = getString(R.string.abbie_update_checking_official_feed)
            installUpdate.visibility = View.GONE
            worker.execute {
                var connection: HttpURLConnection? = null
                try {
                    val apiUrl = URL("https://api.github.com/repos/Nasif-Spica-Rollins-Ug/spi-tech/releases/latest")
                    connection = (apiUrl.openConnection() as HttpURLConnection).apply {
                        connectTimeout = 12000
                        readTimeout = 20000
                        setRequestProperty("Accept", "application/vnd.github+json")
                        setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
                        setRequestProperty("User-Agent", "Abbie-Android")
                    }
                    if (connection.responseCode !in 200..299) throw IllegalStateException("Release check failed (HTTP ${connection.responseCode}).")
                    val releaseInfo = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                    val assets = releaseInfo.optJSONArray("assets") ?: JSONArray()
                    var manifestUrl: String? = null
                    for (index in 0 until assets.length()) {
                        val asset = assets.optJSONObject(index) ?: continue
                        if (asset.optString("name") == "abbie-update.json") {
                            manifestUrl = asset.optString("browser_download_url")
                            break
                        }
                    }
                    val safeManifestUrl = manifestUrl?.takeIf { it.startsWith("https://github.com/") }
                        ?: throw IllegalStateException("The latest release has no valid Abbie update manifest.")
                    val manifestConnection = (URL(safeManifestUrl).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 12000
                        readTimeout = 20000
                        setRequestProperty("User-Agent", "Abbie-Android")
                    }
                    val manifest = try {
                        if (manifestConnection.responseCode !in 200..299)
                            throw IllegalStateException("Update manifest download failed (HTTP ${manifestConnection.responseCode}).")
                        JSONObject(manifestConnection.inputStream.bufferedReader().use { it.readText() })
                    } finally { manifestConnection.disconnect() }
                    val version = manifest.optString("version")
                    val versionCode = manifest.optLong("versionCode", 0L)
                    val downloadUrl = manifest.optString("downloadUrl")
                    val checksum = manifest.optString("sha256")
                    val installedInfo = packageManager.getPackageInfo(packageName, 0)
                    val currentCode = AbbieUpdateManager.versionCode(installedInfo)
                    val installedVersion = installedInfo.versionName.orEmpty()
                    check(version.isNotBlank() && versionCode > 0L) {
                        "The published update manifest has missing version information."
                    }
                    check(downloadUrl.startsWith("https://github.com/") &&
                        checksum.matches(Regex("[a-fA-F0-9]{64}"))) {
                        "The published update manifest has an invalid download URL or checksum."
                    }
                    val release = if (versionCode > currentCode) {
                        AbbieUpdateManager.Release(version, manifest.optString("notes"), downloadUrl, versionCode, checksum)
                    } else null
                    val message = when {
                        release != null -> getString(R.string.abbie_update_available, version, installedVersion)
                        versionCode < currentCode ->
                            getString(R.string.abbie_update_newer_than_latest, installedVersion, currentCode, version, versionCode)
                        else -> getString(R.string.abbie_update_up_to_date)
                    }
                    mainHandler.post {
                        availableAbbieRelease = release
                        updateStatus.text = release?.notes?.takeIf { it.isNotBlank() }
                            ?.let { getString(R.string.abbie_update_status_notes, message, it) } ?: message
                        installUpdate.visibility = if (release == null) View.GONE else View.VISIBLE
                    }
                } catch (error: Exception) {
                    mainHandler.post {
                        availableAbbieRelease = null
                        installUpdate.visibility = View.GONE
                        updateStatus.text = getString(R.string.abbie_update_failed,
                            error.message ?: getString(R.string.abbie_ui_64a2c62f))
                    }
                } finally { connection?.disconnect() }
            }
        }
        updateCard.addView(installUpdate, LinearLayout.LayoutParams(-1, dp(48)))
        note(updateCard, "Updates use the official public release feed and retain the installed signing certificate. No pairing is required. Android always controls the final installation confirmation.")

        val notificationSettings = card(settingsGroups["notifications"]!!)
        heading(notificationSettings, "Notifications & alerts", "Choose what Abbie announces and when.")
        sectionButton(notificationSettings, "Manage recorded notification voices") {
            startActivity(Intent(this, NotificationSoundSettingsActivity::class.java))
        }
        note(notificationSettings, "Assign a separate offline voice recording to each notification category. Imported recordings replace sound cues for their category; no Text-to-Speech engine is used.")
        settingSwitch(notificationSettings, "Notification sound cues", "Play a short nonverbal cue for app alerts; notification text remains in Android notifications.",
            getPreferences(MODE_PRIVATE).getBoolean("spoken_notifications_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("spoken_notifications_enabled", it).apply()
        }
        settingSlider(notificationSettings, "Notification sound level",
            "0–100% event-sound level, independent of media volume.",
            AbbieAudio.NOTIFICATION_VOLUME, 100)
        settingSwitch(notificationSettings, "Pop-up notification cards",
            "Show a short Abbie alert card with the app name and alert type. Message previews are never shown.",
            getPreferences(MODE_PRIVATE).getBoolean("notification_popup_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("notification_popup_enabled", it).apply()
        }
        sectionButton(notificationSettings, "Allow pop-up notifications") {
            if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 110)
            } else {
                try {
                    startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
                } catch (_: Exception) { startActivity(Intent(Settings.ACTION_SETTINGS)) }
            }
        }
        note(notificationSettings, "Android may still suppress heads-up cards if its notification channel, Do Not Disturb or system notification permission blocks them.")
        settingSwitch(notificationSettings, "Quiet hours",
            "Silence routine app alerts, hourly greetings and battery ticks overnight. Calls, alarms and battery-health warnings remain audible.",
            getPreferences(MODE_PRIVATE).getBoolean("notification_quiet_hours_enabled", false)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("notification_quiet_hours_enabled", it).apply()
        }
        val quietPrefs = getPreferences(MODE_PRIVATE)
        fun quietTimeLabel(): String {
            fun format(minutes: Int) = "%02d:%02d".format(minutes / 60, minutes % 60)
            return "Quiet hours: ${format(quietPrefs.getInt("notification_quiet_hours_start", 22 * 60))}–${format(quietPrefs.getInt("notification_quiet_hours_end", 7 * 60))}"
        }
        val quietHoursStatus = note(notificationSettings, quietTimeLabel())
        sectionButton(notificationSettings, "Set quiet-hours start") {
            val minutes = quietPrefs.getInt("notification_quiet_hours_start", 22 * 60)
            android.app.TimePickerDialog(this, { _, hour, minute ->
                quietPrefs.edit().putInt("notification_quiet_hours_start", hour * 60 + minute).apply()
                quietHoursStatus.text = quietTimeLabel()
            }, minutes / 60, minutes % 60, true).show()
        }
        sectionButton(notificationSettings, "Set quiet-hours end") {
            val minutes = quietPrefs.getInt("notification_quiet_hours_end", 7 * 60)
            android.app.TimePickerDialog(this, { _, hour, minute ->
                quietPrefs.edit().putInt("notification_quiet_hours_end", hour * 60 + minute).apply()
                quietHoursStatus.text = quietTimeLabel()
            }, minutes / 60, minutes % 60, true).show()
        }
        sectionButton(notificationSettings, "Choose apps Abbie may announce") {
            val apps = packageManager.getInstalledApplications(PackageManager.GET_META_DATA)
                .filter { it.packageName != packageName }
                .map { info ->
                    val label = try { packageManager.getApplicationLabel(info).toString() }
                        catch (_: Exception) { info.packageName }
                    label to info.packageName
                }
                .distinctBy { it.second }
                .sortedBy { it.first.lowercase(Locale.ROOT) }
            if (apps.isEmpty()) {
                android.widget.Toast.makeText(this, "Android did not provide a list of visible apps.", android.widget.Toast.LENGTH_LONG).show()
            } else {
                val prefs = getPreferences(MODE_PRIVATE)
                val filterEnabled = prefs.getBoolean("notify_app_filter_enabled", false)
                val allowed = prefs.getStringSet("notify_app_allowlist", mutableSetOf()).orEmpty()
                val checked = BooleanArray(apps.size) { index ->
                    !filterEnabled || apps[index].second in allowed
                }
                AlertDialog.Builder(this)
                    .setTitle("Apps Abbie may announce")
                    .setMultiChoiceItems(apps.map { it.first }.toTypedArray(), checked) { _, which, isChecked ->
                        checked[which] = isChecked
                    }
                    .setPositiveButton("Save") { _, _ ->
                        val selected = checked.indices.filter { checked[it] }.map { apps[it].second }.toSet()
                        val knownPackages = apps.map { it.second }.toSet()
                        prefs.edit().putBoolean("notify_app_filter_enabled", true)
                            .putStringSet("notify_app_allowlist", selected)
                            .putStringSet("notify_app_known_packages", knownPackages).apply()
                    }
                    .setNeutralButton("All apps") { _, _ ->
                        prefs.edit().putBoolean("notify_app_filter_enabled", false)
                            .remove("notify_app_allowlist").remove("notify_app_known_packages").apply()
                    }
                    .setNegativeButton("Cancel", null)
                    .show()
            }
        }
        settingSlider(notificationSettings, "Repeat protection",
            "3–30 seconds between announcements from the same app and alert type. Default: 15 seconds.",
            "notification_repeat_window_seconds", 15, 3, 30)
        note(notificationSettings, "Only apps Android makes visible are listed. Unlisted system apps remain enabled.")
        settingSwitch(notificationSettings, "Battery 1% ticking sound",
            "Play a quiet clock-like tick for each observed 1% battery rise or fall.",
            getPreferences(MODE_PRIVATE).getBoolean("battery_percent_tick_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("battery_percent_tick_enabled", it).apply()
        }
        settingSlider(notificationSettings, "Battery tick volume",
            "0–100% · independent of speech, music and call volume.", "battery_tick_volume", 24, 0, 100)
        settingSwitch(notificationSettings, "Alarm alerts", "Announce alarm notifications. Incoming calls are handled separately by Abbie call handling.", getPreferences(MODE_PRIVATE).getBoolean("notify_calls_alarms", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("notify_calls_alarms", it).apply()
        }
        settingSwitch(notificationSettings, "Messages and social apps", "Announce the app name and alert type only. Message previews and sender names are never read.", getPreferences(MODE_PRIVATE).getBoolean("notify_messages_social", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("notify_messages_social", it).apply()
        }
        settingSwitch(notificationSettings, "Email and calendar", "Email and event reminder announcements.", getPreferences(MODE_PRIVATE).getBoolean("notify_email_events", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("notify_email_events", it).apply()
        }
        settingSwitch(notificationSettings, "System and other apps", "System status, downloads and other app alerts.", getPreferences(MODE_PRIVATE).getBoolean("notify_system_other", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("notify_system_other", it).apply()
        }
        settingSwitch(notificationSettings, "Welcome after 10 minutes away", "Speak a welcome when the screen is unlocked after at least ten minutes away.", getPreferences(MODE_PRIVATE).getBoolean("unlock_welcome_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("unlock_welcome_enabled", it).apply()
        }
        settingSwitch(notificationSettings, "Low-battery warnings", "Announce low-battery milestones without repeating every percentage.", getPreferences(MODE_PRIVATE).getBoolean("battery_low_alerts_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("battery_low_alerts_enabled", it).apply()
        }
        settingSwitch(notificationSettings, "Charging announcements", "Announce charging, unplugging and charge milestones.", getPreferences(MODE_PRIVATE).getBoolean("battery_charging_alerts_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("battery_charging_alerts_enabled", it).apply()
        }
        settingSwitch(notificationSettings, "Battery health and temperature warnings", "Announce Android-reported overheating, temperature and battery-health warnings.", getPreferences(MODE_PRIVATE).getBoolean("battery_health_alerts_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("battery_health_alerts_enabled", it).apply()
        }
        settingSwitch(notificationSettings, "Internet connection announcements", "Announce confirmed loss and restoration of internet connectivity.", getPreferences(MODE_PRIVATE).getBoolean("network_announcements_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("network_announcements_enabled", it).apply()
        }
        settingSwitch(notificationSettings, "Bluetooth announcements", "Announce Bluetooth state changes, device connections and completed searches.", getPreferences(MODE_PRIVATE).getBoolean("bluetooth_announcements_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("bluetooth_announcements_enabled", it).apply()
        }
        settingSwitch(notificationSettings, "Flashlight announcements", "Announce when the flashlight is switched on or off.", getPreferences(MODE_PRIVATE).getBoolean("flashlight_announcements_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("flashlight_announcements_enabled", it).apply()
        }
        settingSwitch(notificationSettings, "Sound when Abbie opens", "Play a short startup sound when you launch Abbie.",
            getPreferences(MODE_PRIVATE).getBoolean("greet_on_app_open", false)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("greet_on_app_open", it).apply()
        }
        settingSwitch(notificationSettings, "Hourly sound cue", "Play a brief sound at the start of each hour.", getPreferences(MODE_PRIVATE).getBoolean("hourly_aura_enabled", true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("hourly_aura_enabled", it).apply()
            if (it) AbbieHourlyScheduler.scheduleNext(this) else AbbieHourlyScheduler.cancel(this)
        }
        settingSwitch(notificationSettings, "Startup sound after reboot", "Play a short sound once Android finishes booting.", getPreferences(MODE_PRIVATE).getBoolean(AbbieAudio.BOOT_WELCOME_ENABLED, true)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean(AbbieAudio.BOOT_WELCOME_ENABLED, it).apply()
        }

        val appUsageCard = card(settingsGroups["system"]!!)
        heading(appUsageCard, "Mobile data usage", "Android's per-app network attribution.")
        note(appUsageCard, "Open Android's system view to inspect mobile-data use by installed apps.")
        sectionButton(appUsageCard, "Open Android mobile data usage") {
            try { startActivity(Intent("android.settings.DATA_USAGE_SETTINGS")) }
            catch (_: Exception) { startActivity(Intent(Settings.ACTION_SETTINGS)) }
        }

        val themeCard = card(settingsGroups["appearance"]!!)
        heading(themeCard, "Appearance & Layout Studio", "Choose a lasting style or let Abbie adapt contrast and accents to the supplied background.")
        heading(themeCard, "Personal background", "Use a photo from this phone, an SD card or another Android document provider.")
        note(themeCard, "Your photo stays on your device. Android remembers access to the selected image, so Abbie can keep showing it after you close or restart the app.")
        val savedBackgroundUri = layoutPrefs.getString(KEY_BACKGROUND_IMAGE_URI, null)
        sectionButton(themeCard, if (savedBackgroundUri.isNullOrBlank()) "Choose a background photo" else "Change background photo") {
            val picker = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "image/*"
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
            }
            try {
                startActivityForResult(picker, REQUEST_BACKGROUND_IMAGE)
            } catch (_: ActivityNotFoundException) {
                AlertDialog.Builder(this@MainActivity)
                    .setMessage("No file picker is available on this device.")
                    .setPositiveButton("Close", null)
                    .show()
            }
        }
        sectionButton(themeCard, "Restore default transparent background") {
            layoutPrefs.edit().remove(KEY_BACKGROUND_IMAGE_URI).apply()
            render()
        }
        listOf("adaptive" to "Adaptive · matches the current background", "hybrid" to "Hybrid · teal and mist", "professional" to "Professional · steel and teal", "dark" to "Dark · silver and slate", "samsung" to "Ice blue · teal").forEach { choice ->
            val selected = selectedTheme == choice.first
            val themeRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                setPadding(dp(12), dp(12), dp(12), dp(12))
                background = GradientDrawable().apply {
                    setColor(if (selected) (uiColor("accent") and 0x22FFFFFF) else uiColor("surface"))
                    cornerRadius = dp(13).toFloat()
                    setStroke(dp(1), if (selected) uiColor("accent") else uiColor("border"))
                }
                setOnClickListener {
                    selectedTheme = choice.first
                    getPreferences(MODE_PRIVATE).edit().putString("abbie_theme", selectedTheme).apply()
                    AbbieDesignSystem.refreshBackgroundPalette(this@MainActivity)
                    render()
                }
            }
            themeRow.addView(TextView(this).apply {
                text = if (selected) getString(R.string.abbie_ui_4a35b7be) else getString(R.string.abbie_ui_4e35be0a)
                textSize = 18f
                setTextColor(uiColor("accent"))
                setPadding(0, 0, dp(12), 0)
            })
            themeRow.addView(TextView(this).apply {
                text = choice.second
                textSize = 13f
                setTextColor(uiColor("text"))
                setTypeface(null, if (selected) android.graphics.Typeface.BOLD else android.graphics.Typeface.NORMAL)
            }, LinearLayout.LayoutParams(0, -2, 1f))
            themeCard.addView(themeRow, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(7) })
        }
        note(themeCard, "Current preset: " + (layoutPrefs.getString("abbie_layout_preset", "balanced") ?: "balanced").replaceFirstChar { it.uppercase() })
        sectionButton(themeCard, "Compact preset") { layoutPrefs.edit().putString("abbie_layout_preset", "compact").putFloat("abbie_layout_scale", 0.90f).apply(); render() }
        sectionButton(themeCard, "Balanced preset") { layoutPrefs.edit().putString("abbie_layout_preset", "balanced").putFloat("abbie_layout_scale", 1.00f).apply(); render() }
        sectionButton(themeCard, "Spacious preset") { layoutPrefs.edit().putString("abbie_layout_preset", "spacious").putFloat("abbie_layout_scale", 1.10f).apply(); render() }
        val scaleLabel = TextView(this).apply { text = getString(R.string.abbie_interface_scale, (layoutPrefs.getFloat("abbie_layout_scale", 1.0f) * 100).toInt()); textSize = 14f; setTextColor(uiColor("text")); setTypeface(null, android.graphics.Typeface.BOLD); setPadding(0, dp(12), 0, dp(4)) }
        themeCard.addView(scaleLabel)
        val scaleControl = SeekBar(this).apply { max = 40; progress = ((layoutPrefs.getFloat("abbie_layout_scale", 1.0f).coerceIn(0.80f, 1.20f) - 0.80f) * 100).toInt(); progressTintList = android.content.res.ColorStateList.valueOf(uiColor("accent")); thumbTintList = android.content.res.ColorStateList.valueOf(uiColor("text")); progressBackgroundTintList = android.content.res.ColorStateList.valueOf(uiColor("border")); elevation = dp(4).toFloat(); setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener { override fun onProgressChanged(seekBar: SeekBar?, value: Int, fromUser: Boolean) { scaleLabel.text = getString(R.string.abbie_interface_scale, 80 + value) }; override fun onStartTrackingTouch(seekBar: SeekBar?) {}; override fun onStopTrackingTouch(seekBar: SeekBar?) { val scale = (80 + (seekBar?.progress ?: 20)) / 100f; layoutPrefs.edit().putFloat("abbie_layout_scale", scale).putString("abbie_layout_preset", "custom").apply(); render() } }) }
        themeCard.addView(scaleControl, LinearLayout.LayoutParams(-1, dp(48)))
        fun addLayoutSlider(title: String, key: String, minimum: Int, maximum: Int, defaultValue: Int, suffix: String) {
            val current = layoutPrefs.getInt(key, defaultValue).coerceIn(minimum, maximum)
            val label = TextView(this).apply { text = getString(R.string.abbie_layout_slider_value, title, current, suffix); textSize = 13f * fontScale; setTextColor(uiColor("text")); setTypeface(null, android.graphics.Typeface.BOLD); setPadding(0, dp(10), 0, dp(3)) }
            themeCard.addView(label)
            themeCard.addView(SeekBar(this).apply {
                max = maximum - minimum; progress = current - minimum
                progressTintList = android.content.res.ColorStateList.valueOf(uiColor("accent")); thumbTintList = android.content.res.ColorStateList.valueOf(uiColor("accent"))
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, value: Int, fromUser: Boolean) { label.text = getString(R.string.abbie_layout_slider_value, title, minimum + value, suffix) }
                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) { layoutPrefs.edit().putInt(key, minimum + (seekBar?.progress ?: current - minimum)).apply(); render() }
                })
            }, LinearLayout.LayoutParams(-1, dp(44)))
        }
        addLayoutSlider("Text size", "abbie_font_scale", 85, 120, 100, "%")
        addLayoutSlider("Icon size", "abbie_icon_scale", 80, 130, 100, "%")
        addLayoutSlider("Card corner radius", "abbie_card_radius", 12, 32, 22, " dp")
        addLayoutSlider("Card spacing", "abbie_card_spacing", 6, 28, 14, " dp")
        addLayoutSlider("Card padding", "abbie_card_padding", 80, 120, 100, "%")
        note(themeCard, "Scale applies to Abbie’s native layout dimensions. Individual component-level editing will build on this shared layout foundation.")
        sectionButton(themeCard, "Restore original Abbie layout") {
            AlertDialog.Builder(this).setTitle("Restore original layout?").setMessage("This restores Abbie’s original default appearance, interface scale, Floating Aura size and position. Pairing, voice, notification, privacy and other feature settings remain unchanged.").setNegativeButton("Cancel", null).setPositiveButton("Restore defaults") { _, _ ->
                val edit = layoutPrefs.edit().remove("abbie_theme").remove("abbie_layout_scale").remove("abbie_layout_preset").remove("abbie_settings_category").remove("abbie_font_scale").remove("abbie_icon_scale").remove("abbie_card_radius").remove("abbie_card_spacing").remove("abbie_card_padding")
                layoutPrefs.all.keys.filter { it.startsWith("abbie_aura_") }.forEach { edit.remove(it) }
                edit.putString("abbie_theme", "hybrid").putFloat("abbie_layout_scale", 1.0f).putString("abbie_layout_preset", "balanced").apply()
                val floating = getSharedPreferences("floating_aura", MODE_PRIVATE)
                val auraWasActive = floating.getBoolean(LiveMonitorOverlayService.KEY_ACTIVE, false)
                floating.edit().remove("x").remove("y").remove("size_mode").remove("size_dp").remove("show_battery_hand").remove("show_data_hand").remove("show_signal_hand").remove("show_ring_aura").remove("shape_mode").remove("color_battery").remove("color_data").remove("color_signal").remove("color_ring").apply()
                selectedTheme = "hybrid"
                if (auraWasActive) startService(Intent(this, LiveMonitorOverlayService::class.java).setAction(LiveMonitorOverlayService.ACTION_RESET_LAYOUT))
                render()
            }.show()
        }
        val phoneRoleSettings = card(settingsGroups["connections"]!!)
        heading(phoneRoleSettings, "Call controls", "Optional Android call-screen controls. No voice recognition or spoken commands are used.")
        val dialerRoleManager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) getSystemService(android.app.role.RoleManager::class.java) else null
        val isAbbieDefaultPhone = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            dialerRoleManager?.isRoleHeld(android.app.role.RoleManager.ROLE_DIALER) == true
        } else {
            (getSystemService(android.telecom.TelecomManager::class.java)?.defaultDialerPackage == packageName)
        }
        note(phoneRoleSettings, if (isAbbieDefaultPhone)
            "Abbie is your default phone app. On-screen incoming-call controls are enabled."
        else
            "Android must approve Abbie as the default phone app before on-screen answer, reject, or silence controls are available.")
        sectionButton(phoneRoleSettings, if (isAbbieDefaultPhone) "Abbie is the default phone app" else "Make Abbie the default phone app") {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val manager = getSystemService(android.app.role.RoleManager::class.java)
                    if (manager != null && manager.isRoleAvailable(android.app.role.RoleManager.ROLE_DIALER)) {
                        startActivityForResult(manager.createRequestRoleIntent(android.app.role.RoleManager.ROLE_DIALER), 7410)
                    } else {
                        speak("Android does not offer the phone app role on this device.")
                    }
                } else {
                    startActivity(Intent(android.telecom.TelecomManager.ACTION_CHANGE_DEFAULT_DIALER)
                        .putExtra(android.telecom.TelecomManager.EXTRA_CHANGE_DEFAULT_DIALER_PACKAGE_NAME, packageName))
                }
            } catch (_: Exception) {
                speak("Please open Android default apps settings and choose Abbie as the phone app.")
                try { startActivity(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)) } catch (_: Exception) {}
            }
        }

        val ledSettings = card(settingsGroups["connections"]!!)
        heading(ledSettings, "Spi_tech connection light", "A bright one-second pulse shows the live connection state.")
        note(ledSettings, "Green means connected. Orange means this phone needs pairing. Red means the paired phone cannot reach Spi_tech. Colours and pulse speed are automatic.", 12f)
        val wirelessSettings = card(settingsGroups["connections"]!!)
        heading(wirelessSettings, "Phone connectivity controls", "Android owns these system switches. Abbie opens the relevant Android control screen.")
        note(wirelessSettings, "Wi-Fi: " + if (wifiManager.isWifiEnabled) "On" else "Off")
        sectionButton(wirelessSettings, "Open Wi-Fi settings") {
            try { PhoneControlManager.openWifiControls(this) } catch (_: Exception) {}
        }
        note(wirelessSettings, "Bluetooth: " + if (bluetoothAdapterForSwitch?.isEnabled == true) "On" else "Off")
        sectionButton(wirelessSettings, "Open Bluetooth settings") {
            try { PhoneControlManager.openBluetoothControls(this) } catch (_: Exception) {}
        }
        note(wirelessSettings, "Mobile data: " + (mobileDataEnabled?.let { if (it) "On" else "Off" } ?: "Status unavailable"))
        sectionButton(wirelessSettings, "Open mobile data settings") {
            try { PhoneControlManager.openMobileDataControls(this) } catch (_: Exception) {}
        }

        val permissions = card(settingsGroups["privacy"]!!)
        heading(permissions, "Active Android access", "Review the permissions used by Abbie’s current phone features.")
        CapabilityRegistry.snapshot(this).forEach { capability ->
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(0, dp(9), 0, dp(9))
            }
            val state = when (capability.state) {
                CapabilityRegistry.State.GRANTED -> "Available"
                CapabilityRegistry.State.NEEDS_PERMISSION -> "Permission needed"
                CapabilityRegistry.State.SETTINGS_REQUIRED -> "Settings approval needed"
            }
            val capabilityHeader = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
            }
            capabilityHeader.addView(TextView(this).apply {
                text = getString(R.string.abbie_capability_header, capability.title, state)
                textSize = 14f
                setTextColor(uiColor("text"))
                setTypeface(null, android.graphics.Typeface.BOLD)
            }, LinearLayout.LayoutParams(0, -2, 1f))
            row.addView(capabilityHeader)
            row.addView(TextView(this).apply {
                text = capability.description
                textSize = 12f
                setTextColor(uiColor("muted"))
                setPadding(0, dp(3), 0, dp(5))
            })
            if (capability.state != CapabilityRegistry.State.GRANTED) {
                row.addView(actionButton(capability.actionLabel) { openCapability(capability) })
            }
            permissions.addView(row)
        }
        note(permissions, "Only access required by active features is listed here. Android controls each special permission; leave optional access off unless you use its feature.")
        val about = card(activity)
        heading(about, "About Abbie")
        note(about, "Abbie manages phone controls, device protection, monitoring and its secure Spi_tech connection. Some features depend on Android permissions and system restrictions.")

        val tabOrder = tabs.keys.toList()
        val oldIndex = tabOrder.indexOf(lastRenderedTab).coerceAtLeast(0)
        val newIndex = tabOrder.indexOf(selectedTab).coerceAtLeast(0)
        val slideDirection = if (newIndex >= oldIndex) 1f else -1f
        val selectedPage = pages[selectedTab]!!
        root.addView(selectedPage)
        selectedPage.visibility = View.VISIBLE
        if (lastRenderedTab != selectedTab) {
            page.translationX = dp(28) * slideDirection
            page.alpha = 0.82f
            page.animate().translationX(0f).alpha(1f).setDuration(260L)
                .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
        }
        lastRenderedTab = selectedTab

        // Persistent five-destination navigation. Less-used pages live under More
        // so the primary tabs remain spacious and readable on narrow phones.
        val primaryNav = listOf(
            Triple("home", "Home", "home"),
            Triple("network", "Network", "network"),
            Triple("commands", "VPN", "vpn"),
            Triple("activity", "Activity", "activity"),
            Triple("more", "More", "more")
        )
        val activeNavKey = when (selectedTab) {
            "battery", "security", "connection", "settings" -> "more"
            else -> selectedTab
        }
        val bottomNavigation = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER
            setPadding(dp(5), dp(3), dp(5), dp(3))
            background = android.graphics.drawable.GradientDrawable(
                android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(0xF0192932.toInt(), 0xF00B151D.toInt())
            ).apply {
                setStroke(dp(1), 0x445E9B9C)
            }
            elevation = dp(14).toFloat()
            clipChildren = false
            clipToPadding = false
        }
        primaryNav.forEach { (key, label, iconKind) ->
            val isSelected = key == activeNavKey
            val itemView = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = android.view.Gravity.CENTER
                isFocusable = true
                isClickable = true
                contentDescription = if (key == "more") "More destinations" else "Open $label"
                setOnClickListener {
                    if (key == "more") {
                        val menu = android.widget.PopupMenu(this@MainActivity, this)
                        listOf(
                            "Battery" to "battery",
                            "Security" to "security",
                            "Spi_tech" to "connection",
                            "Settings" to "settings"
                        ).forEach { (menuLabel, destination) ->
                            menu.menu.add(menuLabel).setOnMenuItemClickListener {
                                selectedTab = destination
                                getPreferences(MODE_PRIVATE).edit().putString("abbie_selected_tab", selectedTab).apply()
                                render()
                                true
                            }
                        }
                        menu.show()
                    } else if (selectedTab != key) {
                        selectedTab = key
                        getPreferences(MODE_PRIVATE).edit().putString("abbie_selected_tab", selectedTab).apply()
                        render()
                    }
                }
            }
            val iconPlate = android.widget.FrameLayout(this).apply {
                background = android.graphics.drawable.GradientDrawable(
                    android.graphics.drawable.GradientDrawable.Orientation.TL_BR,
                    if (isSelected) intArrayOf(0xFF77E9D4.toInt(), 0xFF247F82.toInt(), 0xFF153B48.toInt())
                    else intArrayOf(0xCC344752.toInt(), 0xCC192934.toInt(), 0xDD101C25.toInt())
                ).apply {
                    cornerRadius = dp(13).toFloat()
                    setStroke(dp(1), if (isSelected) 0xCCBFFFF3.toInt() else 0x557A9AA6)
                }
                cameraDistance = 7_000f * resources.displayMetrics.density
                rotationX = 8f
                rotationY = if (key == "network") -2f else if (key == "activity") 2f else 0f
                elevation = dp(if (isSelected) 8 else 4).toFloat()
                translationZ = dp(if (isSelected) 3 else 1).toFloat()
                addView(AbbieIconView(this@MainActivity, iconKind), android.widget.FrameLayout.LayoutParams(
                    dp(31), dp(31), android.view.Gravity.CENTER
                ))
            }
            itemView.addView(iconPlate, LinearLayout.LayoutParams(dp(43), dp(39)).apply {
                bottomMargin = dp(2)
            })
            itemView.addView(TextView(this).apply {
                text = label
                textSize = 9.5f * fontScale
                gravity = android.view.Gravity.CENTER
                setTextColor(if (isSelected) uiColor("accent") else uiColor("muted"))
                setTypeface(if (isSelected) android.graphics.Typeface.DEFAULT_BOLD else android.graphics.Typeface.DEFAULT)
                maxLines = 1
            })
            itemView.addView(View(this).apply {
                background = android.graphics.drawable.GradientDrawable().apply {
                    setColor(if (isSelected) uiColor("accent") else android.graphics.Color.TRANSPARENT)
                    cornerRadius = dp(3).toFloat()
                }
            }, LinearLayout.LayoutParams(dp(if (isSelected) 16 else 4), dp(2)).apply {
                topMargin = dp(2)
            })
            bottomNavigation.addView(itemView, LinearLayout.LayoutParams(0, dp(61), 1f))
        }
        screenRoot.addView(bottomNavigation, LinearLayout.LayoutParams(-1, dp(69)))
        // Feature pages remain fully accessible; the More menu is their shared
        // entry point and keeps the persistent tab bar uncluttered.
        setContentView(screenRoot)
        renderedPage = page
        renderedScrollTab = selectedTab
        page.post {
            // Keep short destinations visually full-height without forcing tall
            // destinations to shrink or losing their normal ScrollView behavior.
            val availablePageHeight = (
                page.height - root.paddingTop - root.paddingBottom - header.height
            ).coerceAtLeast(0)
            if (selectedPage.minimumHeight != availablePageHeight) {
                selectedPage.minimumHeight = availablePageHeight
            }
            page.scrollTo(0, previousScrollY)
        }
        refreshStatus()
        val pairedId = getPreferences(MODE_PRIVATE).getString(PAIRED_DEVICE_ID, null)
        pairingStatus.text = if (pairedId == null) getString(R.string.abbie_ui_ff7761cf) else getString(R.string.abbie_phone_paired, pairedId)
        pairButton.isEnabled = pairedId == null
    }

    private fun voiceStatusOrStatus(message: String) {
        if (::status.isInitialized && selectedTab == "activity") status.text = message
    }

    private fun sectionCard(root: LinearLayout, title: String, description: String): LinearLayout {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val density = resources.displayMetrics.density
            setPadding((22 * density).toInt(), (20 * density).toInt(), (22 * density).toInt(), (20 * density).toInt())
            background = AbbieDesignSystem.glassSurface(this@MainActivity, selectedTheme, 22f)
            elevation = 5f * density
        }
        val params = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        params.bottomMargin = 18
        root.addView(card, params)
        card.addView(TextView(this).apply {
            text = title
            textSize = 19f
            setTextColor(uiColor("text"))
            setTypeface(null, android.graphics.Typeface.BOLD)
        })
        card.addView(TextView(this).apply {
            text = description
            textSize = 13f
            setTextColor(uiColor("muted"))
            setPadding(0, 6, 0, 4)
        })
        return card
    }

    private fun openCapability(capability: CapabilityRegistry.Capability) {
        val permission = capability.permission
        if (permission != null) {
            requestPermissions(arrayOf(permission), REQUEST_CAPABILITY_PERMISSION)
            return
        }
        val intent = capability.intent ?: return
        try {
            startActivity(intent)
        } catch (_: Exception) {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        }
    }

    private fun showUnlockCredentialDialog() {
        val input = EditText(this).apply {
            hint = "PIN or password"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            filters = arrayOf(InputFilter.LengthFilter(64))
            setSingleLine(true)
        }
        AlertDialog.Builder(this)
            .setTitle("Save unlock credential on this phone")
            .setMessage("Abbie encrypts this PIN/password with Android Keystore and keeps it only on this device. It is never sent to Spi_tech. Use a PIN or password, not a pattern. Enable Accessibility only if you accept its lock-screen access.")
            .setView(input)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save securely") { _, _ ->
                val value = input.text?.toString().orEmpty()
                if (value.length !in 4..64) {
                    voiceStatusOrStatus(getString(R.string.abbie_ui_ab255dc6))
                } else {
                    try {
                        LockCredentialStore.save(this, value)
                        voiceStatusOrStatus(getString(R.string.abbie_ui_ce5e2e92))
                        speak("Your unlock credential is saved securely on this phone.")
                    } catch (error: Exception) {
                        voiceStatusOrStatus(getString(R.string.abbie_save_credential_error, error.message ?: getString(R.string.abbie_keystore_error)))
                    }
                }
            }
            .show()
    }

    private fun refreshFloatingAura() {
        val auraPrefs = getSharedPreferences("floating_aura", MODE_PRIVATE)
        if (auraPrefs.getBoolean(LiveMonitorOverlayService.KEY_ACTIVE, false)) {
            try {
                startService(Intent(this, LiveMonitorOverlayService::class.java).setAction(LiveMonitorOverlayService.ACTION_REFRESH))
            } catch (_: Exception) { }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == MobileDataGuardPanel.REQUEST_VPN) {
            mobileDataGuardPanel?.onVpnPermissionResult(resultCode)
            return
        }
        if (requestCode == REQUEST_BACKGROUND_IMAGE && resultCode == RESULT_OK) {
            val imageUri = data?.data
            if (imageUri != null) {
                try {
                    contentResolver.takePersistableUriPermission(imageUri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                } catch (_: SecurityException) {
                    // Some document providers grant a temporary read permission only.
                } catch (_: Exception) { }
                getPreferences(MODE_PRIVATE).edit()
                    .putString(KEY_BACKGROUND_IMAGE_URI, imageUri.toString())
                    .apply()
                render()
            }
            return
        }
        if (requestCode == 7410) {
            val manager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) getSystemService(android.app.role.RoleManager::class.java) else null
            val held = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                manager?.isRoleHeld(android.app.role.RoleManager.ROLE_DIALER) == true
            } else {
                getSystemService(android.telecom.TelecomManager::class.java)?.defaultDialerPackage == packageName
            }
            speak(if (held) "Thank you. I'm now your phone app. I'll help with incoming calls." else "That's okay. Your existing phone app remains in control. You can enable Abbie call handling later in Settings.")
            render()
            return
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_CAPABILITY_PERMISSION ||
            requestCode == REQUEST_BLUETOOTH_CONNECT ||
            requestCode == REQUEST_BLUETOOTH_SCAN) {
            render()
        }
    }

    private fun startFindMyPhone() {
        try {
            if (findPhoneRingtone?.isPlaying != true) {
                val uri = Settings.System.DEFAULT_ALARM_ALERT_URI ?: Settings.System.DEFAULT_NOTIFICATION_URI
                findPhoneRingtone = RingtoneLoopPlayer(this).apply { play(uri) }
            }
            phoneVibrator = getSystemService(Vibrator::class.java)
            if (phoneVibrator?.hasVibrator() == true) {
                phoneVibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 500, 350), 0))
            }
        } catch (error: Exception) {
            voiceStatusOrStatus(getString(R.string.abbie_phone_finder_error, error.message ?: getString(R.string.abbie_device_restriction)))
        }
    }

    private fun stopFindMyPhone() {
        findPhoneRingtone?.stop()
        findPhoneRingtone = null
        try { phoneVibrator?.cancel() } catch (_: Exception) { }
    }

    private fun speak(message: String) { AbbieAudio.playCue(this, "notification", notification = false) }

    private fun calculateTtsAudioLevel(audio: ByteArray, encoding: Int): Float {
        if (audio.isEmpty()) return 0f
        var sumSquares = 0.0
        var samples = 0
        when (encoding) {
            android.media.AudioFormat.ENCODING_PCM_16BIT -> {
                var index = 0
                while (index + 1 < audio.size) {
                    val low = audio[index].toInt() and 0xFF
                    val high = audio[index + 1].toInt()
                    val sample = ((high shl 8) or low).toShort().toInt() / 32768.0
                    sumSquares += sample * sample
                    samples++
                    index += 2
                }
            }
            android.media.AudioFormat.ENCODING_PCM_8BIT -> {
                audio.forEach { byte ->
                    val sample = ((byte.toInt() and 0xFF) - 128) / 128.0
                    sumSquares += sample * sample
                    samples++
                }
            }
            android.media.AudioFormat.ENCODING_PCM_FLOAT -> {
                val buffer = java.nio.ByteBuffer.wrap(audio)
                    .order(java.nio.ByteOrder.LITTLE_ENDIAN).asFloatBuffer()
                while (buffer.hasRemaining()) {
                    val sample = buffer.get().toDouble().coerceIn(-1.0, 1.0)
                    sumSquares += sample * sample
                    samples++
                }
            }
            else -> return 0f
        }
        if (samples == 0) return 0f
        val rms = kotlin.math.sqrt(sumSquares / samples).toFloat()
        return (rms * 3.5f).coerceIn(0f, 1f)
    }

    private fun actionButton(label: String, action: () -> Unit) =
        Button(this).apply {
            text = label
            isAllCaps = false
            textSize = 13f
            letterSpacing = .02f
            minHeight = (48 * resources.displayMetrics.density).toInt()
            setTextColor(uiColor("text"))
            backgroundTintList = null
            background = AbbieDesignSystem.actionSurface(this@MainActivity, selectedTheme)
            setPadding(18, 10, 18, 10)
            elevation = 2f * resources.displayMetrics.density
            stateListAnimator = null
            setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL), android.graphics.Typeface.NORMAL)
            setOnClickListener { action() }
        }

    private fun uiColor(role: String): Int = AbbieDesignSystem.color(role, selectedTheme)

    private fun recordActivity(title: String, detail: String, category: String = "general") {
        try {
            val prefs = getPreferences(MODE_PRIVATE)
            val existing = JSONArray(prefs.getString("abbie_activity_events", "[]"))
            val updated = JSONArray().put(JSONObject()
                .put("title", title)
                .put("detail", detail)
                .put("category", category)
                .put("at", System.currentTimeMillis()))
            for (index in 0 until minOf(existing.length(), 39)) {
                val event = existing.optJSONObject(index) ?: continue
                updated.put(event)
            }
            prefs.edit().putString("abbie_activity_events", updated.toString()).apply()
        } catch (_: Exception) {
            // Activity history is helpful context, never a blocker for core device features.
        }
    }

    private fun recordActivityState(key: String, value: String, title: String, detail: String, category: String) {
        try {
            val prefs = getPreferences(MODE_PRIVATE)
            val stateKey = "activity_state_$key"
            if (prefs.getString(stateKey, null) == value) return
            prefs.edit().putString(stateKey, value).apply()
            recordActivity(title, detail, category)
        } catch (_: Exception) {
            // Activity history must never interfere with live device monitoring.
        }
    }

    private fun beginPairing() {
        if (getPreferences(MODE_PRIVATE).contains(PAIRED_DEVICE_ID)) return
        pairingInProgress = true
        pairButton.isEnabled = false
        pairingStatus.text = getString(R.string.abbie_ui_e490ee3e)
        worker.execute {
            try {
                val keyPair = getOrCreateDeviceKeyPair()
                val publicKey = Base64.getEncoder().encodeToString(keyPair.public.encoded)
                val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
                val started = postJson(
                    "/api/device/pair/start",
                    JSONObject().put("publicKey", publicKey).put("deviceName", deviceName)
                )
                val requestId = started.getString("requestId")
                val code = started.getString("code")
                mainHandler.post {
                    pairingStatus.text = getString(R.string.abbie_pairing_code, code)
                }
                var paired = false
                var expired = false
                for (attempt in 0 until 60) {
                    Thread.sleep(5000)
                    val result = getJson("/api/device/pair/status?requestId=$requestId")
                    when (result.optString("status")) {
                        "paired" -> {
                            val deviceId = result.getString("deviceId")
                            getPreferences(MODE_PRIVATE).edit().putString(PAIRED_DEVICE_ID, deviceId).apply()
                            getSharedPreferences("abbie_device_gateway", MODE_PRIVATE).edit().putString(PAIRED_DEVICE_ID, deviceId).apply()
                            recordActivity("Phone paired with Spi_tech", "This phone completed secure pairing.", "connection")
                            mainHandler.post {
                                pairingStatus.text = getString(R.string.abbie_phone_paired_successfully, deviceId)
                                pairButton.isEnabled = false
                                startRemoteCommandService()
                            }
                            paired = true
                            pairingInProgress = false
                            break
                        }
                        "expired" -> {
                            expired = true
                            pairingInProgress = false
                            mainHandler.post {
                                pairingStatus.text = getString(R.string.abbie_ui_32f959e4)
                                pairButton.isEnabled = true
                            }
                            break
                        }
                    }
                }
                if (!paired && !expired && !isFinishing) {
                    pairingInProgress = false
                    mainHandler.post {
                        if (!getPreferences(MODE_PRIVATE).contains(PAIRED_DEVICE_ID)) {
                            pairingStatus.text = getString(R.string.abbie_ui_f25d6ee3)
                            pairButton.isEnabled = true
                        }
                    }
                }
            } catch (error: Exception) {
                pairingInProgress = false
                mainHandler.post {
                    pairingStatus.text = getString(R.string.abbie_pairing_failed, error.message ?: getString(R.string.abbie_network_security_error))
                    pairButton.isEnabled = true
                }
            }
        }
    }

    private fun startRemoteCommandService() {
        if (!getPreferences(MODE_PRIVATE).getBoolean("remote_control_enabled", true)) return
        val intent = Intent(this, RemoteCommandService::class.java).setAction(RemoteCommandService.ACTION_START)
        startForegroundService(intent)
        if (::deviceCommandStatus.isInitialized) deviceCommandStatus.text = getString(R.string.abbie_ui_82e33ef8)
    }

    private fun pollForCommands() {
        if (!getPreferences(MODE_PRIVATE).getBoolean("remote_control_enabled", true)) return
        val deviceId = getPreferences(MODE_PRIVATE).getString(PAIRED_DEVICE_ID, null) ?: return
        if (commandPollInProgress || isFinishing) return
        commandPollInProgress = true
        worker.execute {
            try {
                val response = signedRequest("GET", "/api/device/commands/next", null, deviceId)
                val command = response.optJSONObject("command")
                if (command != null && command.optString("command") == "phone_status") {
                    val commandId = command.getString("id")
                    val battery = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
                    val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
                    val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
                    val percent = if (level >= 0 && scale > 0) (level * 100 / scale).coerceIn(0, 100) else 0
                    val batteryStatus = battery?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
                    val charging = batteryStatus == BatteryManager.BATTERY_STATUS_CHARGING || batteryStatus == BatteryManager.BATTERY_STATUS_FULL
                    val connectivity = getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager
                    val network = connectivity.activeNetwork
                    val caps = network?.let { connectivity.getNetworkCapabilities(it) }
                    val connected = caps != null
                    val networkType = when {
                        caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true -> "wifi"
                        caps?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true -> "mobile"
                        connected -> "other"
                        else -> "none"
                    }
                    val body = JSONObject().put("commandId", commandId).put("batteryPercent", percent).put("charging", charging).put("connected", connected).put("networkType", networkType)
                    signedRequest("POST", "/api/device/commands/result", body, deviceId)
                    mainHandler.post { deviceCommandStatus.text = getString(R.string.abbie_ui_6534d4ab) }
                }
            } catch (error: Exception) {
                mainHandler.post { deviceCommandStatus.text = getString(R.string.abbie_phone_status_connection, error.message ?: getString(R.string.abbie_ui_eeda06a8)) }
            } finally {
                commandPollInProgress = false
            }
        }
    }

    private fun signedRequest(method: String, path: String, body: JSONObject?, deviceId: String): JSONObject {
        val bodyText = body?.toString() ?: ""
        val timestamp = System.currentTimeMillis().toString()
        val nonce = UUID.randomUUID().toString().replace("-", "")
        val bodyHash = MessageDigest.getInstance("SHA-256").digest(bodyText.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it.toInt() and 0xff) }
        val canonical = listOf(deviceId, timestamp, nonce, method, path, bodyHash).joinToString("\n")
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val privateKey = keyStore.getKey(DEVICE_KEY_ALIAS, null) as java.security.PrivateKey
        val signer = Signature.getInstance("SHA256withECDSA")
        signer.initSign(privateKey)
        signer.update(canonical.toByteArray(Charsets.UTF_8))
        val signature = Base64.getEncoder().encodeToString(signer.sign())
        val connection = (URL("$GATEWAY_BASE_URL$path").openConnection() as HttpURLConnection).apply {
            requestMethod = method; connectTimeout = 12000; readTimeout = 12000
            setRequestProperty("Accept", "application/json")
            setRequestProperty("X-Device-Id", deviceId)
            setRequestProperty("X-Device-Timestamp", timestamp)
            setRequestProperty("X-Device-Nonce", nonce)
            setRequestProperty("X-Device-Signature", signature)
            if (body != null) { doOutput = true; setRequestProperty("Content-Type", "application/json") }
        }
        try {
            if (body != null) connection.outputStream.use { it.write(bodyText.toByteArray(Charsets.UTF_8)) }
            return readResponse(connection)
        } finally { connection.disconnect() }
    }
    private fun getOrCreateDeviceKeyPair(): KeyPair {
        val alias = DEVICE_KEY_ALIAS
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        if (keyStore.containsAlias(alias)) {
            val certificate = keyStore.getCertificate(alias)
            val privateKey = keyStore.getKey(alias, null) as java.security.PrivateKey
            return KeyPair(certificate.publicKey, privateKey)
        }
        val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
        generator.initialize(
            KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
            )
                .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .build()
        )
        return generator.generateKeyPair()
    }

    private fun postJson(path: String, body: JSONObject): JSONObject {
        val connection = (URL("$GATEWAY_BASE_URL$path").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 15000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Accept", "application/json")
        }
        try {
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            return readResponse(connection)
        } finally {
            connection.disconnect()
        }
    }

    private fun getJson(path: String): JSONObject {
        val connection = (URL("$GATEWAY_BASE_URL$path").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 15000
            setRequestProperty("Accept", "application/json")
        }
        try {
            return readResponse(connection)
        } finally {
            connection.disconnect()
        }
    }

    private fun readResponse(connection: HttpURLConnection): JSONObject {
        val code = connection.responseCode
        val stream = if (code in 200..299) connection.inputStream else connection.errorStream
        val response = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
        if (code !in 200..299) {
            val message = try { JSONObject(response).optString("error") } catch (_: Exception) { "" }
            throw IOException(message.ifBlank { "Server returned HTTP $code" })
        }
        return JSONObject(response)
    }

    private fun formatBatteryDetails(snapshot: PhoneControlManager.BatterySnapshot): String {
        val unavailable = getString(R.string.abbie_unavailable)
        val chargeCounter = snapshot.chargeCounterMah?.let { getString(R.string.abbie_charge_counter_value, it) } ?: unavailable
        val energyCounter = snapshot.energyWh?.let { getString(R.string.abbie_energy_counter_value, it) } ?: unavailable
        val temperature = snapshot.temperatureC?.let { getString(R.string.abbie_temperature_value, it) } ?: unavailable
        val voltage = snapshot.voltageMv?.let { getString(R.string.abbie_cell_voltage_value, it / 1000.0) } ?: unavailable
        val current = snapshot.currentMicroA?.let { getString(R.string.abbie_current_value, it / 1000.0) } ?: unavailable
        val chargePower = snapshot.chargingPowerW?.let { getString(R.string.abbie_charge_power_value, it) } ?: unavailable
        return getString(
            R.string.abbie_battery_details,
            snapshot.health, snapshot.status, snapshot.powerSource, snapshot.technology,
            chargeCounter, energyCounter, temperature, voltage, current, chargePower, snapshot.thermalStatus
        )
    }

    private fun updateLiveMetrics() {
        try {
            val battery = PhoneControlManager.batterySnapshot(this)
            homeBatteryVisual?.updateBattery(battery.percent, battery.charging)
            homeBatteryValue?.text = if (battery.percent >= 0) {
                "${battery.percent}% · ${if (battery.charging) "Charging" else "On battery"}"
            } else "Unavailable"
            val homeConnectivity = getSystemService(ConnectivityManager::class.java)
            val homeCapabilities = homeConnectivity?.activeNetwork?.let { homeConnectivity.getNetworkCapabilities(it) }
            val homeNetworkOnline = homeCapabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
            val homeNetworkLimited = homeConnectivity?.activeNetwork != null && !homeNetworkOnline
            homeNetworkVisual?.updateNetwork(homeNetworkOnline, homeNetworkLimited)
            homeNetworkValue?.text = when {
                homeNetworkOnline -> "Online"
                homeNetworkLimited -> "Limited"
                else -> "Offline"
            }
            val isHomePaired = getPreferences(MODE_PRIVATE).getString(PAIRED_DEVICE_ID, null) != null
            homeLinkVisual?.updateLink(isHomePaired)
            homeLinkValue?.text = if (isHomePaired) "Paired" else "Not paired"
            recordActivityState("battery_power", if (battery.charging) "charging" else "discharging",
                if (battery.charging) "Charging started" else "Phone switched to battery power",
                if (battery.percent >= 0) "Battery at ${battery.percent}%." else "Power source changed.", "battery")
            recordActivityState("battery_level", when { battery.percent in 0..15 -> "low"; battery.percent >= 20 -> "normal"; else -> "unknown" },
                if (battery.percent in 0..15) "Battery level is low" else "Battery level recovered",
                if (battery.percent >= 0) "Current battery level: ${battery.percent}%." else "Battery level is unavailable.", "battery")
            recordActivityState("network", when { homeNetworkOnline -> "online"; homeNetworkLimited -> "limited"; else -> "offline" },
                when { homeNetworkOnline -> "Network connection restored"; homeNetworkLimited -> "Network has limited access"; else -> "Network disconnected" },
                "Android connectivity status changed.", "network")
            recordActivityState("spitech_pairing", if (getPreferences(MODE_PRIVATE).getString(PAIRED_DEVICE_ID, null) != null) "paired" else "unpaired",
                if (getPreferences(MODE_PRIVATE).getString(PAIRED_DEVICE_ID, null) != null) "Phone paired with Spi_tech" else "Spi_tech pairing is not configured",
                "Phone pairing state changed on this device.", "spitech")
            val batteryMood = when {
                battery.percent < 0 -> "😕"
                battery.percent <= 10 -> "😟"
                battery.percent <= 25 -> "😕"
                battery.percent < 50 -> if (battery.charging) "🙂" else "🙂"
                battery.percent < 80 -> "😄"
                else -> "😎"
            }
            liveBatteryGauge?.update(if (battery.percent >= 0) "${battery.percent}%" else "—",
                if (battery.percent >= 0) battery.percent / 100f else null,
                if (battery.charging) "⚡ CHARGING" else "ON BATTERY",
                battery.charging, batteryMood, "normal", battery.charging && battery.percent in 0..25)
            val averagedTemperature = averagedBatteryReading("temperature", battery.temperatureC)
            val averagedVoltage = averagedBatteryReading("voltage", battery.voltageMv?.toDouble())
            val averagedCurrent = averagedBatteryReading("current", battery.currentMicroA?.toDouble())
            val averagedChargePower = averagedBatteryReading("charge_power", battery.chargingPowerW)
            // Expand the symmetric current range from observed charge and discharge peaks.
            averagedCurrent?.let { observed ->
                val prefs = getPreferences(MODE_PRIVATE)
                val key = "battery_current_scale_micro_a"
                // Keep the 2 A starting range until observed peaks justify expanding it.
                val previous = prefs.getFloat(key, 2_000_000f).toDouble()
                BatteryGaugeCalibration.nextCurrentMagnitudeScale(observed, previous)
                    ?.takeIf { it > previous }
                    ?.let { learned -> prefs.edit().putFloat(key, learned.toFloat()).apply() }
            }
            // Battery thermal limits are device-safe operating bands, not water's 0°C phase point.
            // Frost begins below 5°C; normal comfort spans 16–35°C; heat reactions escalate above 38°C.
            val temperatureMood = when {
                averagedTemperature == null -> "😕"
                averagedTemperature <= 5.0 -> "🥶"
                averagedTemperature <= 12.0 -> "😬"
                averagedTemperature < 35.0 -> "😊"
                averagedTemperature < 40.0 -> "😓"
                averagedTemperature < 45.0 -> "🥵"
                else -> "🥵"
            }
            val thermalPointer = when {
                averagedTemperature != null && averagedTemperature <= 5.0 -> "frozen"
                averagedTemperature != null && averagedTemperature >= 40.0 -> "burning"
                else -> "normal"
            }
            liveTemperatureGauge?.update(averagedTemperature?.let { "%.1f°".format(it) } ?: "—",
                BatteryGaugeCalibration.fractionOfFull(averagedTemperature, 50.0),
                if (averagedTemperature == null) "TEMPERATURE NOT REPORTED" else "LIVE CELL TEMPERATURE",
                false, temperatureMood, thermalPointer)
            val powerScale = chargePowerFullScaleW()
            liveChargingGauge?.update(averagedChargePower?.takeIf { battery.charging }?.let { "%.1f W".format(it) } ?: "—",
                BatteryGaugeCalibration.fractionOfFull(averagedChargePower?.takeIf { battery.charging }, powerScale),
                if (!battery.charging) "NO EXTERNAL POWER" else chargePowerScaleLabel(powerScale),
                battery.charging, if (battery.charging) "😄" else "😌", "normal", battery.charging && battery.percent in 0..25)
            // Learn full-state references only from plausible device-reported values.
            if (battery.status == "Full") {
                val calibration = getPreferences(MODE_PRIVATE).edit()
                BatteryGaugeCalibration.plausibleFullVoltageMv(battery.voltageMv)?.let {
                    calibration.putInt("battery_voltage_full_scale_mv", it)
                }
                BatteryGaugeCalibration.plausibleFullChargeMah(battery.chargeCounterMah)?.let {
                    calibration.putInt("battery_learned_full_charge_mah", it)
                }
                BatteryGaugeCalibration.plausibleFullEnergyWh(battery.energyWh)?.let {
                    calibration.putFloat("battery_learned_full_energy_wh", it.toFloat())
                }
                calibration.apply()
            }
            // Remember observed battery-side charging peaks with modest headroom.
            if (battery.charging) {
                battery.chargingPowerW?.takeIf { it in 1.0..30.0 }?.let { observed ->
                    val prefs = getPreferences(MODE_PRIVATE)
                    val key = "battery_charge_power_full_scale_w"
                    val previous = if (prefs.contains(key)) prefs.getFloat(key, 10f).toDouble() else null
                    BatteryGaugeCalibration.nextChargePowerScale(observed, previous)?.let { learned ->
                        prefs.edit().putFloat(key, learned.toFloat()).apply()
                    }
                }
            }
            val voltageFullScale = batteryVoltageFullScaleMv()
            val voltageFraction = BatteryGaugeCalibration.voltageFraction(averagedVoltage, voltageFullScale)
            val voltageMood = when {
                voltageFraction == null -> "😕"
                voltageFraction < .18f -> "😟"
                voltageFraction < .42f -> "😕"
                voltageFraction < .78f -> "🙂"
                else -> "😄"
            }
            liveVoltageGauge?.update(averagedVoltage?.let { "%.2f V".format(it / 1000.0) } ?: "—",
                voltageFraction,
                voltageScaleLabel(voltageFullScale),
                centerEmoji = voltageMood)
            val currentScale = batteryCurrentScaleMicroA()
            val currentFraction = BatteryGaugeCalibration.bipolarCurrentFraction(averagedCurrent, currentScale)
            val currentMood = when {
                averagedCurrent == null -> "😕"
                averagedCurrent < -1_500_000.0 -> "😮‍💨"
                averagedCurrent < 0.0 -> "🙂"
                else -> "😊"
            }
            liveCurrentGauge?.update(averagedCurrent?.let { "%+.0f mA".format(it / 1000.0) } ?: "—",
                currentFraction,
                currentScaleLabel(currentScale),
                centerEmoji = currentMood)
            val capacityMood = when {
                battery.percent < 0 -> "😕"
                battery.percent <= 10 -> "😟"
                battery.percent <= 25 -> "😕"
                battery.percent < 50 -> "🙂"
                battery.percent < 80 -> "😄"
                else -> "😎"
            }
            val fullChargeMah = learnedFullChargeMah()
            liveCapacityGauge?.update(battery.chargeCounterMah?.let { "$it mAh" } ?: "—",
                BatteryGaugeCalibration.fractionOfFull(battery.chargeCounterMah?.toDouble(), fullChargeMah.toDouble()),
                if (battery.chargeCounterMah == null) "CAPACITY NOT REPORTED" else "REMAINING / " + fullChargeMahLabel(),
                false, capacityMood)
            val fullEnergyWh = learnedFullEnergyWh()
            val energyFraction = BatteryGaugeCalibration.fractionOfFull(battery.energyWh, fullEnergyWh)
            val energyMood = when {
                energyFraction == null -> "😕"
                energyFraction <= .10f -> "😟"
                energyFraction <= .25f -> "😕"
                energyFraction < .50f -> "🙂"
                energyFraction < .80f -> "😄"
                else -> "😎"
            }
            liveEnergyGauge?.update(battery.energyWh?.let { "%.1f Wh".format(it) } ?: "—",
                energyFraction,
                if (battery.energyWh == null) "ENERGY NOT REPORTED" else "REMAINING / " + fullEnergyLabel(),
                centerEmoji = energyMood)
            liveBatteryDetails?.text = formatBatteryDetails(battery)
            val now = System.currentTimeMillis()
            if (battery.percent >= 0 && (lastBatteryGraphSampleAt == 0L || now - lastBatteryGraphSampleAt >= 60_000L)) {
                if (batteryHistorySamples.lastOrNull() != battery.percent) {
                    batteryHistorySamples.addLast(battery.percent)
                    while (batteryHistorySamples.size > 60) batteryHistorySamples.removeFirst()
                }
                liveBatteryGraph?.addSample(battery.percent)
                lastBatteryGraphSampleAt = now
            }
            val rx = TrafficStats.getTotalRxBytes()
            val tx = TrafficStats.getTotalTxBytes()
            val elapsed = ((now - lastTrafficSampleAt).coerceAtLeast(1L)) / 1000.0
            val down = if (rx >= 0L && lastTrafficRx >= 0L) ((rx - lastTrafficRx).coerceAtLeast(0L) / elapsed).toLong() else -1L
            val up = if (tx >= 0L && lastTrafficTx >= 0L) ((tx - lastTrafficTx).coerceAtLeast(0L) / elapsed).toLong() else -1L
            lastTrafficRx = rx
            lastTrafficTx = tx
            lastTrafficSampleAt = now
            liveSpeedText?.text = getString(
                R.string.abbie_live_network_status,
                PhoneControlManager.liveNetworkType(this),
                if (down >= 0) PhoneControlManager.formatSpeed(down) else getString(R.string.abbie_network_unknown),
                if (up >= 0) PhoneControlManager.formatSpeed(up) else getString(R.string.abbie_network_unknown)
            )
        } catch (_: Exception) { }
    }

    private fun refreshStatus() {
        fun granted(permission: String) =
            checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED
        val grantedLabel = getString(R.string.abbie_permission_granted)
        val deniedLabel = getString(R.string.abbie_permission_not_granted)
        status.text = listOf(
            getString(R.string.abbie_permission_status, getString(R.string.abbie_permission_location), if (granted(Manifest.permission.ACCESS_FINE_LOCATION) || granted(Manifest.permission.ACCESS_COARSE_LOCATION)) grantedLabel else deniedLabel),
            getString(R.string.abbie_permission_status, getString(R.string.abbie_permission_camera), if (granted(Manifest.permission.CAMERA)) grantedLabel else deniedLabel),
            getString(R.string.abbie_android_version_status, Build.VERSION.RELEASE, Build.VERSION.SDK_INT)
        ).joinToString("\n")
    }

    companion object {
        const val EXTRA_OPEN_SETTINGS = "com.spitech.abbie.extra.OPEN_SETTINGS"
        private const val GATEWAY_BASE_URL = "https://spi-tech-5c59.onrender.com"
        private const val DEVICE_KEY_ALIAS = "abbie_device_identity_v1"
        private const val PAIRED_DEVICE_ID = "paired_device_id"
        private const val REQUEST_LOCATION = 100
        private const val REQUEST_CAPABILITY_PERMISSION = 106
        private const val REQUEST_BLUETOOTH_CONNECT = 108
        private const val REQUEST_BLUETOOTH_SCAN = 109
    }
}


class AbbieNotificationListener : android.service.notification.NotificationListenerService() {
    private val notificationCoalescer = AbbieNotificationCoalescer()

    override fun onCreate() {
        super.onCreate()
        createPopupChannel()
        // Phone awareness and battery events are owned by AbbieLivePhoneService.
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
    }

    override fun onNotificationRemoved(sbn: android.service.notification.StatusBarNotification?) {
        if (sbn != null) notificationCoalescer.remove(sbn.key)
        super.onNotificationRemoved(sbn)
    }

    override fun onNotificationPosted(sbn: android.service.notification.StatusBarNotification?) {
        if (sbn == null) return
        val packageName = sbn.packageName ?: return
        if (packageName == this.packageName || !notificationAppEnabled(packageName)) return
        val notification = sbn.notification ?: return
        if ((notification.flags and android.app.Notification.FLAG_GROUP_SUMMARY) != 0) return
        // Ignore persistent media/foreground rows that update continuously (e.g. Phoenix Player).
        if (sbn.isOngoing ||
            (notification.flags and (android.app.Notification.FLAG_ONGOING_EVENT or android.app.Notification.FLAG_FOREGROUND_SERVICE)) != 0 ||
            notification.category == android.app.Notification.CATEGORY_TRANSPORT) return

        // Announce app and sender identity only. Never inspect notification body or message text.
        val appName = try {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(packageName, 0)).toString()
        } catch (_: Exception) {
            packageName.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        }
        val category = notification.category.orEmpty()
        if (category == android.app.Notification.CATEGORY_CALL &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            getSystemService(android.app.role.RoleManager::class.java)
                ?.isRoleHeld(android.app.role.RoleManager.ROLE_DIALER) == true) return
        if (!notificationCategoryEnabled(category)) return
        val type = when (category) {
            android.app.Notification.CATEGORY_CALL -> "incoming call alert"
            android.app.Notification.CATEGORY_ALARM -> "alarm alert"
            android.app.Notification.CATEGORY_MESSAGE -> "message notification"
            android.app.Notification.CATEGORY_EMAIL -> "email notification"
            android.app.Notification.CATEGORY_SOCIAL -> "social notification"
            android.app.Notification.CATEGORY_EVENT -> "event reminder"
            android.app.Notification.CATEGORY_ERROR -> "error alert"
            android.app.Notification.CATEGORY_PROGRESS -> "progress update"
            android.app.Notification.CATEGORY_SYSTEM -> "system notification"
            android.app.Notification.CATEGORY_SERVICE -> "service notification"
            android.app.Notification.CATEGORY_TRANSPORT -> "media notification"
            android.app.Notification.CATEGORY_STATUS -> "status update"
            else -> "notification"
        }
        announceAppNotification(sbn, appName, type)
    }

    private fun announceAppNotification(
        sbn: android.service.notification.StatusBarNotification,
        appName: String,
        type: String
    ) {
        val category = when {
            type.contains("call") -> "app_call"
            type.contains("alarm") -> "app_alarm"
            type.contains("message") -> "app_message"
            type.contains("email") -> "app_email"
            type.contains("event") -> "app_event"
            type.contains("social") -> "app_social"
            else -> "app_system"
        }
        if (!AbbieNotificationQuietHours.isAllowed(this, category)) return
        val now = System.currentTimeMillis()
        val appCategoryKey = sbn.packageName + "|" + category
        val repeatWindowMs = getSharedPreferences(AbbieAudio.PREFS, MODE_PRIVATE)
            .getInt("notification_repeat_window_seconds", 15).coerceIn(3, 30) * 1000L
        if (!notificationCoalescer.shouldAnnounce(sbn.key, appCategoryKey, now, repeatWindowMs)) return

        val speech = AbbieNotificationAnnouncement.compose(appName, type)
        announce(speech, category)
        postAnnouncementPopup(sbn, appName, type)
    }

    private fun notificationAppEnabled(packageName: String): Boolean {
        val prefs = getSharedPreferences(AbbieAudio.PREFS, MODE_PRIVATE)
        if (!prefs.getBoolean("notify_app_filter_enabled", false)) return true
        val knownPackages = prefs.getStringSet("notify_app_known_packages", mutableSetOf()).orEmpty()
        if (packageName !in knownPackages) return true
        return packageName in prefs.getStringSet("notify_app_allowlist", emptySet()).orEmpty()
    }

    private fun createPopupChannel() {
        val manager = getSystemService(android.app.NotificationManager::class.java) ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = android.app.NotificationChannel(
                POPUP_CHANNEL_ID,
                "Abbie pop-up alerts",
                android.app.NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Short app-name and alert-type cards announced by Abbie."
                lockscreenVisibility = android.app.Notification.VISIBILITY_PRIVATE
            }
            manager.createNotificationChannel(channel)
        }
    }

    private fun postAnnouncementPopup(
        sbn: android.service.notification.StatusBarNotification,
        appName: String,
        type: String
    ) {
        val prefs = getSharedPreferences(AbbieAudio.PREFS, MODE_PRIVATE)
        if (!prefs.getBoolean("notification_popup_enabled", true)) return
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        try {
            val popup = android.app.Notification.Builder(this, POPUP_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_abbie_notification)
                .setContentTitle(appName)
                .setContentText(type)
                .setCategory(android.app.Notification.CATEGORY_MESSAGE)
                .setPriority(android.app.Notification.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(true)
                .setWhen(sbn.postTime)
                .setTimeoutAfter(6_500L)
                .setVisibility(android.app.Notification.VISIBILITY_PRIVATE)
                .build()
            getSystemService(android.app.NotificationManager::class.java)
                ?.notify(sbn.key.hashCode(), popup)
        } catch (_: SecurityException) {
            // Android may block pop-ups when notification permission or the channel is disabled.
        } catch (_: Exception) { }
    }

    private fun spokenNotificationsEnabled(): Boolean =
        getSharedPreferences("MainActivity_preferences", MODE_PRIVATE).getBoolean("spoken_notifications_enabled", true)

    private fun notificationCategoryEnabled(category: String): Boolean {
        val prefs = getSharedPreferences("MainActivity_preferences", MODE_PRIVATE)
        return when (category) {
            android.app.Notification.CATEGORY_CALL, android.app.Notification.CATEGORY_ALARM ->
                prefs.getBoolean("notify_calls_alarms", true)
            android.app.Notification.CATEGORY_MESSAGE, android.app.Notification.CATEGORY_SOCIAL ->
                prefs.getBoolean("notify_messages_social", true)
            android.app.Notification.CATEGORY_EMAIL, android.app.Notification.CATEGORY_EVENT ->
                prefs.getBoolean("notify_email_events", true)
            else -> prefs.getBoolean("notify_system_other", true)
        }
    }

    private fun announce(message: String, category: String = "general") {
        if (message.isBlank() || !spokenNotificationsEnabled()) return
        AbbieSpeechCoordinator.speak(
            context = this,
            message = message.trim(),
            notification = true,
            category = category
        )
    }

    private companion object {
        const val POPUP_CHANNEL_ID = "abbie_notification_popups"
    }

    override fun onListenerDisconnected() {
        // Phone awareness is owned by AbbieLivePhoneService, not notification access.
        super.onListenerDisconnected()
    }

    override fun onDestroy() {
        super.onDestroy()
    }
}

class ArcGaugeView(
    context: android.content.Context,
    private val heading: String,
    initialValue: String,
    initialFraction: Float?,
    initialSubtitle: String,
    private val accent: Int,
    private var charging: Boolean = false,
    private val riskHigh: Boolean = false,
    private val centerHealthy: Boolean = false,
    private val bipolar: Boolean = false
) : View(context) {
    constructor(context: android.content.Context) : this(context, "", "", null, "", android.graphics.Color.WHITE)
    constructor(context: android.content.Context, attrs: android.util.AttributeSet?) : this(context, "", "", null, "", android.graphics.Color.WHITE)
    constructor(context: android.content.Context, attrs: android.util.AttributeSet?, defStyleAttr: Int) : this(context, "", "", null, "", android.graphics.Color.WHITE)

    private var value = initialValue
    private var targetFraction = initialFraction?.coerceIn(0f, 1f)
    private var displayedFraction = targetFraction
    private var needleVelocity = 0f
    private var subtitle = initialSubtitle
    private var needleStyle = "normal"
    private var moodEmoji = defaultMood(initialFraction)
    private var shellPhase = 0f
    private var lastFrameAt = 0L
    private var pulseScale = 1f
    private var pulseAnimator: android.animation.ValueAnimator? = null
    private val density = resources.displayMetrics.density
    private val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val bounds = android.graphics.RectF()
    private val glassBounds = android.graphics.RectF()
    private val shellBounds = android.graphics.RectF()
    private val housingColors = intArrayOf(0xFF8296A4.toInt(), 0xFF263947.toInt(), 0xFF08121B.toInt())
    private val faceColors = intArrayOf(0xFF263B4A.toInt(), 0xFF101D28.toInt(), 0xFF080F17.toInt())
    private val hubColors = intArrayOf(0xFFFFFFFF.toInt(), 0xFFB7C7D1.toInt(), 0xFF344956.toInt())
    private val standardZones = intArrayOf(0xFFFF5964.toInt(), 0xFFFFC34D.toInt(), 0xFF43E6A0.toInt())
    private val riskZones = intArrayOf(0xFF43E6A0.toInt(), 0xFFFFC34D.toInt(), 0xFFFF5964.toInt())
    private var housingGradient: android.graphics.RadialGradient? = null
    private var faceGradient: android.graphics.RadialGradient? = null
    private var hubGradient: android.graphics.RadialGradient? = null

    init {
        setLayerType(View.LAYER_TYPE_SOFTWARE, null)
        contentDescription = "$heading instrument"
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w <= 0 || h <= 0) return
        val cx = w / 2f
        val cy = h * .57f
        val radius = minOf(w * .39f, h * .34f).coerceAtLeast(1f)
        housingGradient = android.graphics.RadialGradient(
            cx - radius * .22f, cy - radius * .32f, radius * 1.7f,
            housingColors, null, android.graphics.Shader.TileMode.CLAMP
        )
        faceGradient = android.graphics.RadialGradient(
            cx - radius * .18f, cy - radius * .24f, radius * 1.15f,
            faceColors, null, android.graphics.Shader.TileMode.CLAMP
        )
        hubGradient = android.graphics.RadialGradient(
            cx - 2f * density, cy - 2f * density, 10f * density,
            hubColors, null, android.graphics.Shader.TileMode.CLAMP
        )
        glassBounds.set(cx - radius * .92f, cy - radius * .92f, cx + radius * .92f, cy + radius * .92f)
        shellBounds.set(cx - radius * 1.20f, cy - radius * 1.20f, cx + radius * 1.20f, cy + radius * 1.20f)
    }

    fun update(
        newValue: String, newFraction: Float?, newSubtitle: String,
        isCharging: Boolean = charging, centerEmoji: String? = null,
        pointerStyle: String? = null, animateCenter: Boolean = false
    ) {
        value = newValue
        targetFraction = newFraction?.coerceIn(0f, 1f)
        if (targetFraction == null) {
            displayedFraction = null
            needleVelocity = 0f
        } else if (displayedFraction == null) {
            displayedFraction = targetFraction
            needleVelocity = 0f
        }
        subtitle = newSubtitle
        charging = isCharging
        if (pointerStyle != null) needleStyle = pointerStyle
        moodEmoji = centerEmoji ?: defaultMood(newFraction)
        // The character belongs to the pointer tip; it is never a detached hub sticker.
        if (animateCenter && pulseAnimator == null) {
            pulseAnimator = android.animation.ValueAnimator.ofFloat(0.98f, 1.025f).apply {
                duration = 1450L
                repeatCount = android.animation.ValueAnimator.INFINITE
                repeatMode = android.animation.ValueAnimator.REVERSE
                addUpdateListener { pulseScale = it.animatedValue as Float; invalidate() }
                start()
            }
        } else if (!animateCenter && pulseAnimator != null) {
            pulseAnimator?.cancel()
            pulseAnimator = null
            pulseScale = 1f
        }
        contentDescription = "$heading: $value. $subtitle"
        lastFrameAt = 0L
        invalidate()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        lastFrameAt = 0L
        if (charging || isNeedleMoving() || hasPointerDamageAnimation()) postInvalidateOnAnimation()
    }

    override fun onDetachedFromWindow() {
        pulseAnimator?.cancel()
        pulseAnimator = null
        lastFrameAt = 0L
        super.onDetachedFromWindow()
    }

    private fun isNeedleMoving(): Boolean =
        targetFraction != null && displayedFraction != null &&
            (kotlin.math.abs(targetFraction!! - displayedFraction!!) > 0.001f || kotlin.math.abs(needleVelocity) > 0.002f)

    private fun hasPointerDamageAnimation(): Boolean =
        needleStyle in setOf("strained", "bent", "burning", "shocked", "frozen")

    /** Critically damped-style spring: readings remain truthful while the pointer has physical inertia. */
    private fun advanceMotion(now: Long): Boolean {
        val dt = if (lastFrameAt == 0L) 0f else ((now - lastFrameAt).coerceIn(0L, 50L) / 1000f)
        lastFrameAt = now
        if (dt > 0f) {
            if (charging) shellPhase = (shellPhase + dt * 112f) % 360f
            val target = targetFraction
            val shown = displayedFraction
            if (target != null && shown != null) {
                val omega = 13f
                val dampingRatio = 0.88f
                val acceleration = (target - shown) * omega * omega -
                    2f * dampingRatio * omega * needleVelocity
                needleVelocity += acceleration * dt
                displayedFraction = (shown + needleVelocity * dt).coerceIn(0f, 1f)
                if (kotlin.math.abs(target - displayedFraction!!) < 0.0012f &&
                    kotlin.math.abs(needleVelocity) < 0.008f) {
                    displayedFraction = target
                    needleVelocity = 0f
                }
            }
        }
        return charging || isNeedleMoving() || hasPointerDamageAnimation()
    }

    private fun defaultMood(fraction: Float?): String {
        val p = fraction?.coerceIn(0f, 1f) ?: return "😕"
        return when (heading) {
            "BATTERY LEVEL", "REMAINING CHARGE", "ENERGY RESERVE" -> when {
                p <= .10f -> "😟"
                p <= .25f -> "😕"
                p < .50f -> "🙂"
                p < .80f -> "😄"
                else -> "😎"
            }
            "CELL TEMPERATURE" -> when {
                p <= .08f -> "🥶"
                p <= .22f -> "😬"
                p <= .62f -> "😊"
                p <= .76f -> "😓"
                else -> "🥵"
            }
            "CELL VOLTAGE" -> when {
                p < .18f -> "😟"
                p < .42f -> "😕"
                p < .78f -> "🙂"
                else -> "😄"
            }
            "BATTERY CURRENT" -> if (p >= .75f) "😮‍💨" else "🙂"
            "CHARGE POWER" -> if (p >= .72f) "😄" else "😊"
            else -> if (p >= .75f) "😎" else "🙂"
        }
    }

    private fun zoneColors(): IntArray = if (riskHigh) riskZones else standardZones

    private fun zoneColor(position: Float): Int {
        val p = position.coerceIn(0f, 1f)
        val colors = zoneColors()
        val scaled = p * 2f
        val index = scaled.toInt().coerceIn(0, 1)
        val t = scaled - index
        fun channel(shift: Int): Int {
            val a = (colors[index] ushr shift) and 0xFF
            val b = (colors[index + 1] ushr shift) and 0xFF
            return (a + (b - a) * t).toInt().coerceIn(0, 255)
        }
        return android.graphics.Color.argb(255, channel(16), channel(8), channel(0))
    }

    private fun withAlpha(color: Int, alpha: Int): Int =
        android.graphics.Color.argb(alpha, android.graphics.Color.red(color),
            android.graphics.Color.green(color), android.graphics.Color.blue(color))

    override fun onDraw(canvas: android.graphics.Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return
        val keepAnimating = advanceMotion(android.os.SystemClock.uptimeMillis())
        val cx = w / 2f
        val cy = h * .57f
        val radius = minOf(w * .39f, h * .34f).coerceAtLeast(1f)
        val sweep = 270f
        val start = 135f
        bounds.set(cx - radius, cy - radius, cx + radius, cy + radius)

        // The outer shell is the single persistent state indicator. Idle is calm
        // and stationary; charging adds a travelling energy trace to this same shell.
        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeCap = android.graphics.Paint.Cap.ROUND
        paint.strokeWidth = 3.2f * density
        paint.color = withAlpha(accent, if (charging && isAttachedToWindow) 112 else 48)
        canvas.drawCircle(cx, cy, radius * 1.20f, paint)
        if (charging) {
            paint.strokeWidth = 4.2f * density
            paint.color = withAlpha(accent, 90)
            canvas.drawArc(shellBounds, shellPhase + 92f, 104f, false, paint)
            paint.strokeWidth = 2.1f * density
            paint.color = 0xDFFFFFFF.toInt()
            canvas.drawArc(shellBounds, shellPhase + 92f, 36f, false, paint)
        } else {
            paint.strokeWidth = 2f * density
            paint.color = withAlpha(accent, 88)
            canvas.drawArc(shellBounds, 205f, 42f, false, paint)
        }

        // Machined metal housing and rec        // Fully transparent instrument face: no opaque housing or dark dial fill.
        // The app's shared glass surface remains visible through the gauge.
        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeCap = android.graphics.Paint.Cap.ROUND
        paint.strokeWidth = 1.4f * density
        paint.color = withAlpha(accent, 88)
        canvas.drawCircle(cx, cy, radius * 1.075f, paint)
        paint.strokeWidth = .8f * density
        paint.color = withAlpha(0xFFFFFFFF.toInt(), 68)
        canvas.drawCircle(cx, cy, radius * .985f, paint)

        // Subtle glass reflection; deliberately no filled face or opaque shader.
        paint.strokeWidth = 1.2f * density
        paint.color = withAlpha(0xFFFFFFFF.toInt(), 34)
        canvas.drawArc(glassBounds, 205f, 128f, false, paint)

        // The measured portion behind the pointer glows.
        val colors = zoneColors()
        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeCap = android.graphics.Paint.Cap.BUTT
        paint.strokeWidth = 10f * density
        paint.color = 0xFF050B11.toInt()
        canvas.drawArc(bounds, start, sweep, false, paint)
        for (segment in 0 until 3) {
            val segmentStart = segment / 3f
            val segmentEnd = (segment + 1) / 3f
            val segmentSweep = sweep / 3f
            paint.color = withAlpha(colors[segment], 66)
            canvas.drawArc(bounds, start + segmentStart * sweep, segmentSweep - 1.8f, false, paint)
            val progress = (displayedFraction ?: 0f).coerceIn(0f, 1f)
            val reached = if (bipolar) 0f else (progress - segmentStart).coerceIn(0f, segmentEnd - segmentStart)
            if (reached > 0f) {
                val color = colors[segment]
                paint.strokeWidth = 10f * density
                paint.color = color
                paint.setShadowLayer(11f * density, 0f, 0f, color)
                canvas.drawArc(bounds, start + segmentStart * sweep, reached * sweep, false, paint)
                paint.clearShadowLayer()
                paint.strokeWidth = 3.2f * density
                paint.color = withAlpha(0xFFFFFFFF.toInt(), 210)
                canvas.drawArc(bounds, start + segmentStart * sweep, reached * sweep, false, paint)
            }
        }

        if (bipolar) {
            val progress = displayedFraction ?: 0.5f
            if (progress != 0.5f) {
                val fromFraction = minOf(progress, 0.5f)
                val amount = kotlin.math.abs(progress - 0.5f)
                val currentColor = if (progress > 0.5f) 0xFF43E6A0.toInt() else 0xFFFFB45C.toInt()
                paint.strokeWidth = 10f * density
                paint.strokeCap = android.graphics.Paint.Cap.BUTT
                paint.color = currentColor
                paint.setShadowLayer(9f * density, 0f, 0f, currentColor)
                canvas.drawArc(bounds, start + fromFraction * sweep, amount * sweep, false, paint)
                paint.clearShadowLayer()
                paint.strokeWidth = 3f * density
                paint.color = 0xEFFFFFFF.toInt()
                canvas.drawArc(bounds, start + fromFraction * sweep, amount * sweep, false, paint)
            }
            val zeroAngle = Math.toRadians((start + sweep * 0.5f).toDouble())
            val inner = radius * .73f
            val outer = radius * .93f
            paint.strokeWidth = 2.6f * density
            paint.color = 0xFFFFFFFF.toInt()
            canvas.drawLine(
                cx + kotlin.math.cos(zeroAngle).toFloat() * inner,
                cy + kotlin.math.sin(zeroAngle).toFloat() * inner,
                cx + kotlin.math.cos(zeroAngle).toFloat() * outer,
                cy + kotlin.math.sin(zeroAngle).toFloat() * outer,
                paint
            )
        }

        // Precision tick marks.
        paint.shader = null
        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeCap = android.graphics.Paint.Cap.BUTT
        for (tick in 0..40) {
            val angle = Math.toRadians((start + sweep * tick / 40f).toDouble())
            val major = tick % 5 == 0
            val inner = radius * if (major) .77f else .82f
            val outer = radius * .90f
            val x1 = cx + kotlin.math.cos(angle).toFloat() * inner
            val y1 = cy + kotlin.math.sin(angle).toFloat() * inner
            val x2 = cx + kotlin.math.cos(angle).toFloat() * outer
            val y2 = cy + kotlin.math.sin(angle).toFloat() * outer
            paint.strokeWidth = if (major) 1.8f * density else .8f * density
            paint.color = if (major) 0xFFD5E0E6.toInt() else 0xFF718695.toInt()
            canvas.drawLine(x1, y1, x2, y2, paint)
        }

        paint.style = android.graphics.Paint.Style.FILL
        paint.textAlign = android.graphics.Paint.Align.CENTER
        paint.typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD)
        paint.textSize = 8.5f * density
        paint.color = 0xFFD2DEE5.toInt()
        canvas.drawText(heading, cx, 15f * density, paint)

        // The pointer is mechanically rooted in the central pivot and follows a
        // damped spring instead of jumping between one-second telemetry samples.
        displayedFraction?.let { f ->
            val angle = Math.toRadians((start + sweep * f).toDouble())
            val ux = kotlin.math.cos(angle).toFloat()
            val uy = kotlin.math.sin(angle).toFloat()
            val tipX = cx + ux * radius * .80f
            val tipY = cy + uy * radius * .80f
            val baseX = cx + ux * radius * .075f
            val baseY = cy + uy * radius * .075f
            val arrowBaseX = tipX - ux * 12f * density
            val arrowBaseY = tipY - uy * 12f * density
            val sideX = -uy * 4.1f * density
            val sideY = ux * 4.1f * density

            paint.style = android.graphics.Paint.Style.STROKE
            paint.strokeCap = android.graphics.Paint.Cap.ROUND
            paint.strokeWidth = 6f * density
            paint.color = 0xAA02070C.toInt()
            canvas.drawLine(baseX + density, baseY + density,
                arrowBaseX + density, arrowBaseY + density, paint)
            paint.strokeWidth = 2.8f * density
            paint.color = when {
                heading == "CELL VOLTAGE" -> 0xFFFFD85C.toInt()
                needleStyle == "frozen" -> 0xFF8CEBFF.toInt()
                needleStyle == "burning" -> 0xFFFF8A36.toInt()
                needleStyle == "shocked" -> 0xFF70DFFF.toInt()
                needleStyle == "bent" -> 0xFFFFC56A.toInt()
                else -> 0xFFEAF2F6.toInt()
            }
            val flexWave = kotlin.math.sin(android.os.SystemClock.uptimeMillis() / 145f)
            val isBent = needleStyle == "bent" || needleStyle == "strained"
            val bendOffset = when (needleStyle) {
                "strained" -> (1.8f + kotlin.math.abs(flexWave) * 1.8f) * density
                "bent" -> (6.0f + flexWave * 0.9f) * density
                else -> 0f
            }
            val bendX = baseX + (arrowBaseX - baseX) * 0.54f - uy * bendOffset
            val bendY = baseY + (arrowBaseY - baseY) * 0.54f + ux * bendOffset
            if (needleStyle == "burning") {
                val heatGlow = 6f + (kotlin.math.abs(flexWave) * 3f)
                paint.setShadowLayer(heatGlow * density, 0f, 0f, 0xFFFF6A22.toInt())
            }
            if (needleStyle == "shocked") {
                paint.setShadowLayer((4f + kotlin.math.abs(flexWave) * 3f) * density, 0f, 0f, 0xFF45C9FF.toInt())
            }
            if (isBent) {
                val shaft = android.graphics.Path().apply {
                    moveTo(baseX, baseY); lineTo(bendX, bendY); lineTo(arrowBaseX, arrowBaseY)
                }
                canvas.drawPath(shaft, paint)
            } else canvas.drawLine(baseX, baseY, arrowBaseX, arrowBaseY, paint)
            paint.clearShadowLayer()

            val pointer = android.graphics.Path().apply {
                if (heading == "CELL VOLTAGE") {
                    // A compact lightning-shaped pointer, rooted at the same dial pivot.
                    moveTo(tipX, tipY)
                    lineTo(arrowBaseX - sideX * 0.45f, arrowBaseY - sideY * 0.45f)
                    lineTo(arrowBaseX + ux * 5f * density - sideX * 0.2f,
                        arrowBaseY + uy * 5f * density - sideY * 0.2f)
                    lineTo(baseX + ux * 14f * density, baseY + uy * 14f * density)
                    lineTo(baseX + ux * 4f * density + sideX * 0.35f,
                        baseY + uy * 4f * density + sideY * 0.35f)
                    close()
                } else if (isBent) {
                    moveTo(tipX, tipY)
                    lineTo(arrowBaseX + sideX, arrowBaseY + sideY)
                    lineTo(bendX + sideX * 0.72f, bendY + sideY * 0.72f)
                    lineTo(bendX - sideX * 0.72f, bendY - sideY * 0.72f)
                    lineTo(arrowBaseX - sideX, arrowBaseY - sideY)
                    close()
                } else {
                    moveTo(tipX, tipY)
                    lineTo(arrowBaseX + sideX, arrowBaseY + sideY)
                    lineTo(arrowBaseX - sideX, arrowBaseY - sideY)
                    close()
                }
            }
            paint.style = android.graphics.Paint.Style.FILL
            val needleColors = when (needleStyle) {
                "frozen" -> intArrayOf(0xFF4AB8E8.toInt(), 0xFFE4FAFF.toInt(), 0xFF73D9FF.toInt())
                "burning" -> intArrayOf(0xFFB82B16.toInt(), 0xFFFFE16A.toInt(), 0xFFFF6A22.toInt())
                "shocked" -> intArrayOf(0xFF1677C8.toInt(), 0xFFE4FBFF.toInt(), 0xFF45C9FF.toInt())
                "bent" -> intArrayOf(0xFF8B5A27.toInt(), 0xFFFFE0A0.toInt(), 0xFFC68A3A.toInt())
                "strained" -> intArrayOf(0xFF9A743F.toInt(), 0xFFFFE4A8.toInt(), 0xFFCC9A4A.toInt())
                else -> intArrayOf(0xFF718695.toInt(), 0xFFFFFFFF.toInt(), 0xFFB7C8D2.toInt())
            }
            paint.shader = android.graphics.LinearGradient(
                arrowBaseX - sideX, arrowBaseY - sideY, arrowBaseX + sideX, arrowBaseY + sideY,
                needleColors, null, android.graphics.Shader.TileMode.CLAMP
            )
            canvas.drawPath(pointer, paint)
            paint.shader = null
            if (needleStyle == "shocked") {
                paint.style = android.graphics.Paint.Style.STROKE
                paint.strokeWidth = 1.6f * density
                val sparkAlpha = (105f + (kotlin.math.sin(
                    android.os.SystemClock.uptimeMillis() / 62f
                ) * 0.5f + 0.5f) * 150f).toInt()
                paint.color = withAlpha(0xFF73DFFF.toInt(), sparkAlpha)
                val spark = android.graphics.Path().apply {
                    moveTo(arrowBaseX - ux * 8f * density - sideX * 2.1f, arrowBaseY - uy * 8f * density - sideY * 2.1f)
                    lineTo(arrowBaseX - ux * 3f * density + sideX * 1.8f, arrowBaseY - uy * 3f * density + sideY * 1.8f)
                    lineTo(arrowBaseX + ux * 2f * density - sideX * 1.5f, arrowBaseY + uy * 2f * density - sideY * 1.5f)
                }
                canvas.drawPath(spark, paint)
            }
        }

        // Thermal reactions affect the instrument face itself, not just its label.
        if (heading == "CELL TEMPERATURE") {
            when (needleStyle) {
                "frozen" -> {
                    paint.style = android.graphics.Paint.Style.STROKE
                    paint.strokeCap = android.graphics.Paint.Cap.ROUND
                    paint.strokeWidth = 2.2f * density
                    paint.color = 0xAA9DEEFF.toInt()
                    canvas.drawArc(glassBounds, 192f, 154f, false, paint)
                    for (flake in 0..5) {
                        val angle = Math.toRadians((210 + flake * 27).toDouble())
                        val fx = cx + kotlin.math.cos(angle).toFloat() * radius * .72f
                        val fy = cy + kotlin.math.sin(angle).toFloat() * radius * .72f
                        paint.strokeWidth = 1.4f * density
                        canvas.drawLine(fx - 3f * density, fy, fx + 3f * density, fy, paint)
                        canvas.drawLine(fx, fy - 3f * density, fx, fy + 3f * density, paint)
                    }
                }
                "burning" -> {
                    paint.style = android.graphics.Paint.Style.STROKE
                    paint.strokeCap = android.graphics.Paint.Cap.ROUND
                    paint.strokeWidth = 3f * density
                    paint.color = 0xAAFF7844.toInt()
                    canvas.drawArc(glassBounds, 205f, 130f, false, paint)
                    paint.color = 0x88FFD36A.toInt()
                    canvas.drawArc(glassBounds, 218f, 104f, false, paint)
                }
            }
        }

        // The mechanical pivot stays clean; the expressive face rides on the pointer tip.
        paint.style = android.graphics.Paint.Style.FILL
        paint.shader = hubGradient
        canvas.drawCircle(cx, cy, 7.5f * density * pulseScale, paint)
        paint.shader = null
        paint.color = 0xFF172B38.toInt()
        canvas.drawCircle(cx, cy, 3.2f * density * pulseScale, paint)

        displayedFraction?.let { f ->
            val angle = Math.toRadians((start + sweep * f).toDouble())
            val ux = kotlin.math.cos(angle).toFloat()
            val uy = kotlin.math.sin(angle).toFloat()
            val faceX = cx + ux * radius * .80f
            val faceY = cy + uy * radius * .80f
            paint.textAlign = android.graphics.Paint.Align.CENTER
            paint.typeface = android.graphics.Typeface.DEFAULT
            paint.textSize = (if (width < 260 * density) 20f else 24f) * density
            paint.setShadowLayer(4f * density, 0f, 2f * density, 0xCC000000.toInt())
            canvas.drawText(moodEmoji, faceX, faceY + 8f * density, paint)
            paint.clearShadowLayer()
        }

        paint.textAlign = android.graphics.Paint.Align.CENTER
        paint.color = 0xFFF3F7FA.toInt()
        paint.textSize = 20f * density
        paint.typeface = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.BOLD)
        canvas.drawText(value, cx, cy + radius * .39f, paint)
        paint.color = 0xFFAFC0CA.toInt()
        paint.textSize = 7f * density
        paint.typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
        canvas.drawText(subtitle.uppercase(), cx, h - 5f * density, paint)

        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeWidth = 1.2f * density
        paint.color = 0x66FFFFFF
        canvas.drawArc(glassBounds, 205f, 125f, false, paint)

        if (keepAnimating && isAttachedToWindow) postInvalidateDelayed(33L)
    }
}


/**
 * Dimensional device-status artwork used by the Home dashboard.
 * Each state is rendered as a lit physical object in three-quarter perspective,
 * rather than a flat status glyph.
 */
class HomeStatusVisualView(context: android.content.Context, private val kind: String) : View(context) {
    private val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val path = android.graphics.Path()
    private val bounds = android.graphics.RectF()
    private var batteryPercent = -1
    private var charging = false
    private var networkOnline = false
    private var networkLimited = false
    private var linked = false
    private var pulse = 1f
    private var animator: android.animation.ValueAnimator? = null

    init {
        setLayerType(View.LAYER_TYPE_SOFTWARE, null)
        isFocusable = true
        contentDescription = when (kind) {
            "battery" -> "Three-dimensional battery status"
            "network" -> "Three-dimensional network router status"
            else -> "Three-dimensional Spi_tech connection status"
        }
    }

    fun updateBattery(percent: Int, isCharging: Boolean) {
        batteryPercent = percent.coerceIn(-1, 100)
        charging = isCharging
        contentDescription = "Battery ${if (percent >= 0) "$percent percent" else "unavailable"}${if (isCharging) ", charging" else ""}"
        refreshPulse(isCharging)
        invalidate()
    }

    fun updateNetwork(online: Boolean, limited: Boolean) {
        networkOnline = online
        networkLimited = limited
        contentDescription = when {
            online -> "Network online"
            limited -> "Network connected with limited access"
            else -> "Network offline"
        }
        refreshPulse(online)
        invalidate()
    }

    fun updateLink(isLinked: Boolean) {
        linked = isLinked
        contentDescription = if (isLinked) "Spi_tech device paired" else "Spi_tech device not paired"
        refreshPulse(isLinked)
        invalidate()
    }

    private fun refreshPulse(active: Boolean) {
        if (active && animator == null && isAttachedToWindow) {
            animator = android.animation.ValueAnimator.ofFloat(0.985f, 1.015f).apply {
                duration = 1_700L
                repeatCount = android.animation.ValueAnimator.INFINITE
                repeatMode = android.animation.ValueAnimator.REVERSE
                addUpdateListener {
                    pulse = it.animatedValue as Float
                    invalidate()
                }
                start()
            }
        } else if (!active && animator != null) {
            animator?.cancel()
            animator = null
            pulse = 1f
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        refreshPulse(
            when (kind) {
                "battery" -> charging
                "network" -> networkOnline
                else -> linked
            }
        )
    }

    override fun onDraw(canvas: android.graphics.Canvas) {
        super.onDraw(canvas)
        val scale = minOf(width / 100f, height / 88f)
        if (!scale.isFinite() || scale <= 0f) return

        val save = canvas.save()
        canvas.translate((width - 100f * scale) / 2f, (height - 88f * scale) / 2f)
        canvas.scale(scale, scale)
        canvas.scale(pulse, pulse, 50f, 43f)

        // Soft contact shadow gives the object a clear physical resting plane.
        paint.style = android.graphics.Paint.Style.FILL
        paint.shader = android.graphics.RadialGradient(
            50f, 77f, 42f,
            intArrayOf(0x99020A12.toInt(), 0x44020A12, 0x00020A12),
            null,
            android.graphics.Shader.TileMode.CLAMP
        )
        bounds.set(6f, 65f, 94f, 88f)
        canvas.drawOval(bounds, paint)
        paint.shader = null

        when (kind) {
            "battery" -> drawBatteryObject(canvas)
            "network" -> drawRouterObject(canvas)
            else -> drawConnectionObject(canvas)
        }

        paint.shader = null
        paint.clearShadowLayer()
        canvas.restoreToCount(save)
    }

    private fun polygon(
        canvas: android.graphics.Canvas,
        points: FloatArray,
        colors: IntArray
    ) {
        path.reset()
        path.moveTo(points[0], points[1])
        var index = 2
        while (index < points.size) {
            path.lineTo(points[index], points[index + 1])
            index += 2
        }
        path.close()
        var minX = Float.MAX_VALUE
        var maxX = -Float.MAX_VALUE
        var minY = Float.MAX_VALUE
        var maxY = -Float.MAX_VALUE
        for (i in points.indices step 2) {
            minX = minOf(minX, points[i])
            maxX = maxOf(maxX, points[i])
            minY = minOf(minY, points[i + 1])
            maxY = maxOf(maxY, points[i + 1])
        }
        paint.style = android.graphics.Paint.Style.FILL
        paint.shader = android.graphics.LinearGradient(
            minX, minY, maxX, maxY, colors, null,
            android.graphics.Shader.TileMode.CLAMP
        )
        canvas.drawPath(path, paint)
        paint.shader = null
    }

    private fun drawBatteryObject(canvas: android.graphics.Canvas) {
        val left = 0xFF22B99A.toInt()
        val mid = 0xFF0D6E70.toInt()
        val dark = 0xFF092C3A.toInt()

        // Isometric battery casing: separate top, left and front planes.
        polygon(canvas, floatArrayOf(
            18f, 34f, 56f, 20f, 86f, 37f, 47f, 53f, 18f, 34f
        ), intArrayOf(0xFFF3FFFF.toInt(), 0xFF86E9D7.toInt(), 0xFF247E86.toInt()))
        polygon(canvas, floatArrayOf(
            18f, 34f, 47f, 53f, 47f, 81f, 18f, 62f
        ), intArrayOf(0xFF4D9D9D.toInt(), 0xFF0A3543.toInt(), 0xFF061C2A.toInt()))
        polygon(canvas, floatArrayOf(
            47f, 53f, 86f, 37f, 86f, 65f, 47f, 81f
        ), intArrayOf(0xFF1C7D83.toInt(), 0xFF0B3C4A.toInt(), 0xFF061B28.toInt()))
        // Raised metallic terminal on the battery's far edge.
        polygon(canvas, floatArrayOf(
            58f, 21f, 70f, 16f, 80f, 22f, 68f, 27f
        ), intArrayOf(0xFFFFFFFF.toInt(), 0xFF9BAEBB.toInt(), 0xFF3A596B.toInt()))
        polygon(canvas, floatArrayOf(
            68f, 27f, 80f, 22f, 80f, 28f, 68f, 33f
        ), intArrayOf(0xFF496A7A.toInt(), 0xFF102D40.toInt()))

        // Recessed front glass, with charge segmented according to live capacity.
        polygon(canvas, floatArrayOf(
            52f, 58f, 76f, 48f, 76f, 61f, 52f, 71f
        ), intArrayOf(0xFF061C2A.toInt(), 0xFF102E3D.toInt()))
        val activeSegments = if (batteryPercent < 0) 0 else kotlin.math.ceil(batteryPercent / 25.0).toInt()
        for (segment in 0..3) {
            val x = 55f + segment * 5.2f
            val y = 59f - segment * 2.1f
            val color = if (segment < activeSegments) {
                if (batteryPercent <= 15) 0xFFFF795F.toInt() else 0xFF76F3C9.toInt()
            } else 0xFF244B59.toInt()
            paint.color = color
            path.reset()
            path.moveTo(x, y); path.lineTo(x + 3.8f, y - 1.55f)
            path.lineTo(x + 3.8f, y + 2.4f); path.lineTo(x, y + 4f); path.close()
            canvas.drawPath(path, paint)
        }
        // Top glass streak and fine machined edge.
        paint.color = 0x99FFFFFF.toInt()
        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeWidth = 1.1f
        path.reset(); path.moveTo(21f, 34f); path.lineTo(56f, 22f); path.lineTo(79f, 35f)
        canvas.drawPath(path, paint)
        paint.style = android.graphics.Paint.Style.FILL

        if (charging) {
            path.reset()
            path.moveTo(43f, 54f); path.lineTo(36f, 65f); path.lineTo(42f, 64f)
            path.lineTo(39f, 74f); path.lineTo(51f, 60f); path.lineTo(45f, 61f); path.close()
            paint.shader = android.graphics.LinearGradient(
                38f, 54f, 50f, 74f,
                intArrayOf(0xFFFFFFFF.toInt(), 0xFFFFE9A4.toInt(), 0xFFFFA83B.toInt()),
                null, android.graphics.Shader.TileMode.CLAMP
            )
            paint.setShadowLayer(4f, 0f, 1f, 0xAAFFB443.toInt())
            canvas.drawPath(path, paint)
            paint.clearShadowLayer()
            paint.shader = null
        }
        // Fine edge highlight.
        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeWidth = 0.9f
        paint.color = 0x99E8FFFF.toInt()
        path.reset(); path.moveTo(18f, 34f); path.lineTo(56f, 20f); path.lineTo(86f, 37f)
        canvas.drawPath(path, paint)
        paint.style = android.graphics.Paint.Style.FILL
    }

    private fun drawRouterObject(canvas: android.graphics.Canvas) {
        val stateColor = when {
            networkOnline -> 0xFF65E8CB.toInt()
            networkLimited -> 0xFFFFC16F.toInt()
            else -> 0xFFFF7D82.toInt()
        }

        // Raised signal rings hover behind the router body.
        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeCap = android.graphics.Paint.Cap.ROUND
        paint.strokeWidth = 3.4f
        paint.color = 0x552D7895
        canvas.drawArc(24f, 1f, 76f, 49f, 218f, 104f, false, paint)
        paint.strokeWidth = 2.5f
        paint.color = stateColor
        paint.setShadowLayer(3f, 0f, 0f, stateColor)
        canvas.drawArc(32f, 10f, 68f, 44f, 218f, 104f, false, paint)
        paint.clearShadowLayer()
        paint.style = android.graphics.Paint.Style.FILL

        // Twin metal antennae are angled in perspective.
        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeCap = android.graphics.Paint.Cap.ROUND
        paint.strokeWidth = 6f
        paint.color = 0xFF102D40.toInt()
        canvas.drawLine(29f, 48f, 24f, 20f, paint)
        canvas.drawLine(70f, 47f, 77f, 21f, paint)
        paint.strokeWidth = 2.6f
        paint.shader = android.graphics.LinearGradient(
            20f, 18f, 78f, 50f,
            intArrayOf(0xFFFFFFFF.toInt(), 0xFF9CB9C8.toInt(), 0xFF36576A.toInt()),
            null, android.graphics.Shader.TileMode.CLAMP
        )
        canvas.drawLine(29f, 48f, 24f, 20f, paint)
        canvas.drawLine(70f, 47f, 77f, 21f, paint)
        paint.shader = null
        paint.style = android.graphics.Paint.Style.FILL

        // Thick lower chassis.
        polygon(canvas, floatArrayOf(
            10f, 49f, 49f, 34f, 90f, 50f, 90f, 65f, 50f, 83f, 10f, 64f
        ), intArrayOf(0xFF16384D.toInt(), 0xFF071927.toInt(), 0xFF020A12.toInt()))
        // Left wall, top deck and right-facing front wall.
        polygon(canvas, floatArrayOf(
            10f, 49f, 50f, 65f, 50f, 83f, 10f, 64f
        ), intArrayOf(0xFF5A9BB6.toInt(), 0xFF163A50.toInt(), 0xFF0A2638.toInt()))
        polygon(canvas, floatArrayOf(
            50f, 65f, 90f, 50f, 90f, 65f, 50f, 83f
        ), intArrayOf(0xFF2A6682.toInt(), 0xFF12354D.toInt(), 0xFF071A2A.toInt()))
        polygon(canvas, floatArrayOf(
            10f, 49f, 49f, 34f, 90f, 50f, 50f, 66f
        ), intArrayOf(0xFFE4F9FF.toInt(), 0xFF77C6E7.toInt(), 0xFF245A7B.toInt()))
        // A thin polished top rim and dark vent panel.
        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeWidth = 0.9f
        paint.color = 0xAAFFFFFF.toInt()
        path.reset(); path.moveTo(14f, 49f); path.lineTo(49f, 36f); path.lineTo(85f, 50f)
        canvas.drawPath(path, paint)
        paint.style = android.graphics.Paint.Style.FILL
        polygon(canvas, floatArrayOf(
            28f, 48f, 49f, 40f, 70f, 48f, 49f, 57f
        ), intArrayOf(0xFF102A3D.toInt(), 0xFF041421.toInt()))
        for (i in 0..3) {
            paint.color = if (i == 0) stateColor else 0xFF5D8A9E.toInt()
            paint.setShadowLayer(if (i == 0) 3f else 0f, 0f, 0f, stateColor)
            canvas.drawCircle(39f + i * 7f, 49f + i * 2.5f, 1.7f, paint)
            paint.clearShadowLayer()
        }
        if (!networkOnline) {
            paint.color = stateColor
            paint.style = android.graphics.Paint.Style.STROKE
            paint.strokeWidth = 3f
            paint.strokeCap = android.graphics.Paint.Cap.ROUND
            canvas.drawLine(43f, 23f, 57f, 35f, paint)
            canvas.drawLine(57f, 23f, 43f, 35f, paint)
            paint.style = android.graphics.Paint.Style.FILL
        }
    }

    private fun drawConnectionObject(canvas: android.graphics.Canvas) {
        val metal = if (linked) 0xFF63E5D2.toInt() else 0xFF9EAFBA.toInt()
        val shadow = 0xFF06121D.toInt()

        fun chainLoop(cx: Float, cy: Float, rotation: Float, front: Boolean) {
            val save = canvas.save()
            canvas.rotate(rotation, cx, cy)
            bounds.set(cx - 20f, cy - 11f, cx + 20f, cy + 11f)
            paint.style = android.graphics.Paint.Style.STROKE
            paint.strokeCap = android.graphics.Paint.Cap.ROUND
            paint.strokeWidth = 12f
            paint.color = shadow
            paint.setShadowLayer(4f, 1f, 3f, 0xAA000000.toInt())
            canvas.drawRoundRect(bounds, 11f, 11f, paint)
            paint.clearShadowLayer()
            paint.strokeWidth = 8f
            paint.shader = android.graphics.LinearGradient(
                0f, cy - 14f, 0f, cy + 13f,
                intArrayOf(
                    0xFFFFFFFF.toInt(),
                    if (front) metal else 0xFF4E7890.toInt(),
                    if (front) 0xFF147D88.toInt() else 0xFF183B50.toInt()
                ),
                null, android.graphics.Shader.TileMode.CLAMP
            )
            canvas.drawRoundRect(bounds, 11f, 11f, paint)
            paint.shader = null
            paint.strokeWidth = 1.2f
            paint.color = 0xCCFFFFFF.toInt()
            canvas.drawArc(bounds, 195f, 145f, false, paint)
            paint.style = android.graphics.Paint.Style.FILL
            canvas.restoreToCount(save)
        }

        // Two machined loops overlap along a raised connector bridge.
        chainLoop(39f, 45f, -36f, false)
        chainLoop(62f, 45f, 36f, true)
        paint.style = android.graphics.Paint.Style.STROKE
        paint.strokeCap = android.graphics.Paint.Cap.ROUND
        paint.strokeWidth = 10f
        paint.color = shadow
        canvas.drawLine(42f, 53f, 58f, 37f, paint)
        paint.strokeWidth = 6f
        paint.shader = android.graphics.LinearGradient(
            40f, 50f, 61f, 35f,
            intArrayOf(0xFFFFFFFF.toInt(), metal, 0xFF155E70.toInt()),
            null, android.graphics.Shader.TileMode.CLAMP
        )
        canvas.drawLine(42f, 53f, 58f, 37f, paint)
        paint.shader = null
        paint.strokeWidth = 1.1f
        paint.color = 0xCCFFFFFF.toInt()
        canvas.drawLine(43f, 51f, 58f, 38f, paint)
        paint.style = android.graphics.Paint.Style.FILL

        // Specular end caps and a small pairing-state jewel.
        val jewelColor = if (linked) 0xFF8CFFE8.toInt() else 0xFF9EAFBA.toInt()
        val jewelCenters = listOf(20f to 25f, 79f to 64f)
        jewelCenters.forEach { (x, y) ->
            paint.shader = android.graphics.RadialGradient(
                x - 2f, y - 2f, 7f,
                intArrayOf(0xFFFFFFFF.toInt(), jewelColor, 0xFF163B4D.toInt()),
                null, android.graphics.Shader.TileMode.CLAMP
            )
            canvas.drawCircle(x, y, 4.8f, paint)
            paint.shader = null
        }
        if (!linked) {
            paint.style = android.graphics.Paint.Style.STROKE
            paint.strokeWidth = 3f
            paint.strokeCap = android.graphics.Paint.Cap.ROUND
            paint.color = 0xFFFFB66E.toInt()
            canvas.drawLine(71f, 18f, 82f, 29f, paint)
            canvas.drawLine(82f, 18f, 71f, 29f, paint)
            paint.style = android.graphics.Paint.Style.FILL
        }
    }

    override fun onDetachedFromWindow() {
        animator?.cancel()
        animator = null
        super.onDetachedFromWindow()
    }
}
