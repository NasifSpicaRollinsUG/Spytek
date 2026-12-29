package com.spitech.abbie

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.telephony.TelephonyManager
import android.net.wifi.WifiManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.bluetooth.BluetoothManager
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.view.ViewConfiguration
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean

/** User-controlled floating dashboard for battery, mobile data and cellular signal. */
class LiveMonitorOverlayService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private val samplingExecutor = Executors.newSingleThreadExecutor()
    private val samplingPending = AtomicBoolean(false)
    private var windowManager: WindowManager? = null
    private var panel: FloatingAuraClockView? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private var downRawX = 0f
    private var downRawY = 0f
    private var startX = 0
    private var startY = 0
    private var dragged = false
    private var longPressTriggered = false
    private val prefs by lazy { getSharedPreferences("floating_aura", MODE_PRIVATE) }
    private var lastAuraDataPercent = -1
    private var lastAuraThirdLevel = -1
    private var lastAuraThirdSource: String? = null
    private var lastAuraBatteryColor: String? = null
    private var lastAuraDataColor: String? = null
    private var lastAuraThirdColor: String? = null

    private val refresh = object : Runnable {
        override fun run() {
            updatePanel()
            handler.postDelayed(this, REFRESH_INTERVAL_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Abbie floating aura", NotificationManager.IMPORTANCE_LOW)
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action
        if (action == ACTION_RESET_LAYOUT) {
            prefs.edit().putInt("x", 16).putInt("y", 140).putInt("size_dp", FloatingAuraClockView.DEFAULT_SIZE_DP).apply()
        }
        if (action == ACTION_STOP) {
            prefs.edit().putBoolean(KEY_ACTIVE, false).putBoolean(KEY_HIDDEN, false).apply()
            stopSelf()
            return START_NOT_STICKY
        }

        if (action == ACTION_SET_SIZE) {
            val requested = intent.getIntExtra(EXTRA_SIZE_DP, prefs.getInt("size_dp", FloatingAuraClockView.DEFAULT_SIZE_DP)).coerceIn(FloatingAuraClockView.MIN_SIZE_DP, FloatingAuraClockView.MAX_SIZE_DP)
            prefs.edit().putInt("size_dp", requested).apply()
            if (!prefs.getBoolean(KEY_ACTIVE, false)) {
                stopSelf(startId)
                return START_NOT_STICKY
            }
        }

        if (action == ACTION_REFRESH && !prefs.getBoolean(KEY_ACTIVE, false)) {
            stopSelf(startId)
            return START_NOT_STICKY
        }

        if (action == ACTION_HIDE && !prefs.getBoolean(KEY_ACTIVE, false)) {
            stopSelf(startId)
            return START_NOT_STICKY
        }

        if (!Settings.canDrawOverlays(this)) {
            prefs.edit().putBoolean(KEY_ACTIVE, false).apply()
            stopSelf()
            return START_NOT_STICKY
        }

        if (action == ACTION_SHOW) {
            prefs.edit().putBoolean(KEY_ACTIVE, true).putBoolean(KEY_HIDDEN, false).apply()
        } else if (action == null && !prefs.getBoolean(KEY_ACTIVE, false)) {
            stopSelf(startId)
            return START_NOT_STICKY
        } else if (action != ACTION_REFRESH && action != ACTION_SET_SIZE && action != ACTION_HIDE) {
            prefs.edit().putBoolean(KEY_ACTIVE, true).apply()
        }

        startForeground(NOTIFICATION_ID, buildNotification())
        when (action) {
            ACTION_HIDE -> {
                prefs.edit().putBoolean(KEY_HIDDEN, true).apply()
                removePanel()
            }
            ACTION_REFRESH -> {
                panel?.invalidate()
                updatePanel()
            }
            else -> {
                if (!prefs.getBoolean(KEY_HIDDEN, false) && panel == null) showPanel()
                val size = prefs.getInt("size_dp", FloatingAuraClockView.DEFAULT_SIZE_DP).coerceIn(FloatingAuraClockView.MIN_SIZE_DP, FloatingAuraClockView.MAX_SIZE_DP)
                panel?.setSizeDp(size)
                layoutParams?.let { params ->
                    if (action == ACTION_RESET_LAYOUT) {
                        params.x = prefs.getInt("x", 16)
                        params.y = prefs.getInt("y", 140)
                        persistPosition(params)
                    }
                    panel?.let { view -> try { windowManager?.updateViewLayout(view, params) } catch (_: Exception) {} }
                }
                updatePanel()
            }
        }
        refreshNotification()
        handler.removeCallbacks(refresh)
        if (!prefs.getBoolean(KEY_HIDDEN, false)) handler.post(refresh)
        return START_STICKY
    }

    private fun showPanel() {
        if (panel != null || !Settings.canDrawOverlays(this)) return
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        val view = FloatingAuraClockView(this).apply {
            setSizeDp(prefs.getInt("size_dp", FloatingAuraClockView.DEFAULT_SIZE_DP).coerceIn(FloatingAuraClockView.MIN_SIZE_DP, FloatingAuraClockView.MAX_SIZE_DP))
        }
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = prefs.getInt("x", 16)
            y = prefs.getInt("y", 140)
        }
        val openSettings = {
            val launch = Intent(this, MainActivity::class.java)
                .putExtra(MainActivity.EXTRA_OPEN_SETTINGS, true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            startActivity(launch)
        }
        view.setOnTouchListener { _, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downRawX = event.rawX
                    downRawY = event.rawY
                    startX = params.x
                    startY = params.y
                    dragged = false
                    longPressTriggered = false
                    handler.removeCallbacksAndMessages(LONG_PRESS_TOKEN)
                    handler.postAtTime({
                        if (!dragged && panel === view) {
                            longPressTriggered = true
                            openSettings()
                        }
                    }, LONG_PRESS_TOKEN, android.os.SystemClock.uptimeMillis() + ViewConfiguration.getLongPressTimeout())
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - downRawX).toInt()
                    val dy = (event.rawY - downRawY).toInt()
                    if (kotlin.math.abs(dx) > TOUCH_SLOP_PX || kotlin.math.abs(dy) > TOUCH_SLOP_PX) {
                        handler.removeCallbacksAndMessages(LONG_PRESS_TOKEN)
                        if (!longPressTriggered) dragged = true
                    }
                    if (dragged) {
                        params.x = (startX + dx).coerceIn(0, maxX(view))
                        params.y = (startY + dy).coerceIn(0, maxY(view))
                        try { windowManager?.updateViewLayout(view, params) } catch (_: Exception) {}
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    handler.removeCallbacksAndMessages(LONG_PRESS_TOKEN)
                    if (dragged) {
                        snapToNearestEdge(params, view)
                        persistPosition(params)
                        try { windowManager?.updateViewLayout(view, params) } catch (_: Exception) {}
                    }
                    // A normal tap intentionally does nothing. Settings require a long press.
                    true
                }
                MotionEvent.ACTION_CANCEL -> {
                    handler.removeCallbacksAndMessages(LONG_PRESS_TOKEN)
                    if (dragged) {
                        snapToNearestEdge(params, view)
                        persistPosition(params)
                        try { windowManager?.updateViewLayout(view, params) } catch (_: Exception) {}
                    }
                    true
                }
                else -> true
            }
        }
        try {
            windowManager?.addView(view, params)
            panel = view
            layoutParams = params
            view.post {
                if (panel === view) {
                    params.x = params.x.coerceIn(0, maxX(view))
                    params.y = params.y.coerceIn(0, maxY(view))
                    snapToNearestEdge(params, view)
                    persistPosition(params)
                    try { windowManager?.updateViewLayout(view, params) } catch (_: Exception) { }
                }
            }
        } catch (_: Exception) {
            panel = null
            layoutParams = null
            stopSelf()
        }
    }

    private fun maxX(view: FloatingAuraClockView): Int =
        (resources.displayMetrics.widthPixels - view.width).coerceAtLeast(0)

    private fun maxY(view: FloatingAuraClockView): Int =
        (resources.displayMetrics.heightPixels - view.height).coerceAtLeast(0)

    private fun snapToNearestEdge(params: WindowManager.LayoutParams, view: FloatingAuraClockView) {
        val screenWidth = resources.displayMetrics.widthPixels
        params.x = if (params.x + view.width / 2 < screenWidth / 2) EDGE_MARGIN_PX
            else (screenWidth - view.width - EDGE_MARGIN_PX).coerceAtLeast(0)
        params.y = params.y.coerceIn(0, maxY(view))
    }

    private val positionPersistenceExecutor = Executors.newSingleThreadExecutor()

    /** Commit the final dragged position off the UI thread before a process shutdown. */
    private fun persistPosition(params: WindowManager.LayoutParams) {
        val savedX = params.x
        val savedY = params.y
        try {
            positionPersistenceExecutor.execute {
                prefs.edit().putInt("x", savedX).putInt("y", savedY).commit()
            }
        } catch (_: RejectedExecutionException) {
            // Keep an in-memory fallback if the service is already shutting down.
            prefs.edit().putInt("x", savedX).putInt("y", savedY).apply()
        }
    }

    private fun removePanel() {
        try { panel?.let { windowManager?.removeView(it) } } catch (_: Exception) {}
        panel = null
        layoutParams = null
        handler.removeCallbacks(refresh)
    }

    private fun updatePanel() {
        if (!samplingPending.compareAndSet(false, true)) return
        try {
            samplingExecutor.execute {
                try {
                    // Counter reads and durable usage checkpoints stay on the worker thread.
                    val battery = PhoneControlManager.batterySnapshot(this)
                    // Read the counter inside FloatingAuraDataPlan's shared sampling
                    // lock so a late, older sample cannot roll the baseline backwards.
                    val dataPlan = FloatingAuraDataPlan.recordCurrentUsage(this)
                    val selected = prefs.getString("third_hand_option", "off") ?: "off"
                    val third = when (selected) {
                        "wifi" -> try {
                            val wifi = getSystemService(WIFI_SERVICE) as WifiManager
                            if (!wifi.isWifiEnabled || wifi.connectionInfo.networkId == -1) -1
                            else WifiManager.calculateSignalLevel(wifi.connectionInfo.rssi, 5).coerceIn(0, 4)
                        } catch (_: Exception) { -1 }
                        "bluetooth" -> try {
                            val adapter = (getSystemService(BLUETOOTH_SERVICE) as BluetoothManager).adapter
                            if (adapter == null) -1 else if (adapter.isEnabled) 4 else 0
                        } catch (_: SecurityException) { -1 } catch (_: Exception) { -1 }
                        "network" -> try {
                            val cm = getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager
                            val active = cm.activeNetwork
                            val caps = if (active != null) cm.getNetworkCapabilities(active) else null
                            when {
                                caps == null -> 0
                                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) -> 4
                                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) -> 2
                                else -> 0
                            }
                        } catch (_: Exception) { -1 }
                        "cellular" -> try {
                            val telephony = getSystemService(TELEPHONY_SERVICE) as TelephonyManager
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) telephony.signalStrength?.level ?: -1 else -1
                        } catch (_: SecurityException) { -1 } catch (_: Exception) { -1 }
                        else -> -1
                    }
                    val label = when (selected) {
                        "wifi" -> "WI-FI"
                        "bluetooth" -> "BLUETOOTH"
                        "network" -> "NETWORK"
                        else -> "CELL"
                    }
                    val value = when (selected) {
                        "wifi" -> if (third >= 0) "${third}/4" else "—"
                        "bluetooth" -> when (third) { 4 -> "ON"; 0 -> "OFF"; else -> "—" }
                        "network" -> when (third) { 4 -> "ONLINE"; 2 -> "LIMITED"; 0 -> "OFFLINE"; else -> "—" }
                        else -> if (third >= 0) "${third}/4" else "—"
                    }
                    handler.post {
                        if (panel != null) {
                            val readingStatus = when {
                                !dataPlan.readingAvailable -> "unavailable"
                                dataPlan.readingDiscontinuity -> "rebaselined"
                                else -> "current"
                            }
                            panel?.update(
                                battery.percent,
                                dataPlan.usedBytes,
                                dataPlan.allowanceBytes,
                                third,
                                label,
                                value,
                                dataPlan.period,
                                readingStatus
                            )
                        }
                        notifyAuraHandChanges(
                            battery.percent,
                            dataPlan.usedBytes,
                            dataPlan.allowanceBytes,
                            selected,
                            third
                        )
                    }
                } finally {
                    samplingPending.set(false)
                }
            }
        } catch (_: RejectedExecutionException) {
            samplingPending.set(false)
        }
    }
    private fun notifyAuraHandChanges(
        batteryPercent: Int,
        usedBytes: Long,
        allowanceBytes: Long,
        thirdSource: String,
        thirdLevel: Int
    ) {
        val dataFraction = if (usedBytes >= 0L && allowanceBytes > 0L) {
            (usedBytes.toDouble() / allowanceBytes.toDouble()).coerceIn(0.0, 1.0)
        } else -1.0
        val dataPercent = if (dataFraction >= 0.0) (dataFraction * 100.0).toInt() else -1
        val batteryColor = when {
            batteryPercent < 0 -> null
            batteryPercent >= 50 -> "green"
            batteryPercent >= 20 -> "amber"
            else -> "red"
        }
        val dataColor = when {
            dataFraction < 0.0 -> null
            dataFraction < (1.0 / 3.0) -> "green"
            dataFraction < (2.0 / 3.0) -> "amber"
            else -> "red"
        }
        val thirdColor = when {
            thirdLevel < 0 || thirdSource == "off" -> null
            thirdLevel >= 3 -> "green"
            thirdLevel == 2 -> "amber"
            else -> "red"
        }

        // Battery's existing 1% rise/fall tick remains owned by AbbieLivePhoneService.
        // The data hand sounds once for each whole bundle-percentage step.
        if (prefs.getBoolean("show_data_hand", true) &&
            lastAuraDataPercent >= 0 && dataPercent >= 0 && dataPercent != lastAuraDataPercent) {
            val delta = dataPercent - lastAuraDataPercent
            AbbieAudio.playAuraMovement(this, "data", delta.compareTo(0), kotlin.math.abs(delta))
        }
        // The configurable third hand sounds once for each reported level step.
        if (prefs.getString("third_hand_option", "off") != "off" &&
            thirdSource == lastAuraThirdSource &&
            lastAuraThirdLevel >= 0 && thirdLevel >= 0 && thirdLevel != lastAuraThirdLevel) {
            val delta = thirdLevel - lastAuraThirdLevel
            AbbieAudio.playAuraMovement(this, "third", delta.compareTo(0), kotlin.math.abs(delta))
        }

        if (prefs.getBoolean("show_battery_hand", true) &&
            lastAuraBatteryColor != null && batteryColor != null && batteryColor != lastAuraBatteryColor) {
            AbbieAudio.playAuraColorChange(this, "battery", batteryColor)
        }
        if (prefs.getBoolean("show_data_hand", true) &&
            lastAuraDataColor != null && dataColor != null && dataColor != lastAuraDataColor) {
            AbbieAudio.playAuraColorChange(this, "data", dataColor)
        }
        if (thirdSource != "off" && thirdSource == lastAuraThirdSource &&
            lastAuraThirdColor != null && thirdColor != null && thirdColor != lastAuraThirdColor) {
            AbbieAudio.playAuraColorChange(this, "third", thirdColor)
        }

        lastAuraDataPercent = dataPercent
        lastAuraThirdLevel = thirdLevel
        lastAuraThirdSource = thirdSource
        lastAuraBatteryColor = batteryColor
        lastAuraDataColor = dataColor
        lastAuraThirdColor = thirdColor
    }

    private fun buildNotification(): Notification {
        val openSettings = PendingIntent.getActivity(this, 32,
            Intent(this, MainActivity::class.java)
                .putExtra(MainActivity.EXTRA_OPEN_SETTINGS, true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val toggleAction = if (prefs.getBoolean(KEY_HIDDEN, false)) ACTION_SHOW else ACTION_HIDE
        val toggleLabel = if (toggleAction == ACTION_SHOW) "Show dashboard" else "Hide dashboard"
        val toggle = PendingIntent.getService(this, 33,
            Intent(this, LiveMonitorOverlayService::class.java).setAction(toggleAction),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 31,
            Intent(this, LiveMonitorOverlayService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_abbie_notification)
            .setContentTitle(if (prefs.getBoolean(KEY_HIDDEN, false)) "Abbie aura is hidden" else "Abbie aura dashboard is active")
            .setContentText("Battery · configured mobile data plan · cellular signal")
            .setContentIntent(openSettings)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, android.R.drawable.ic_menu_view), toggleLabel, toggle).build())
            .addAction(Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, android.R.drawable.ic_menu_close_clear_cancel), "Stop", stop).build())
            .build()
    }

    private fun refreshNotification() {
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, buildNotification())
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        panel?.let { view ->
            layoutParams?.let { params ->
                params.x = params.x.coerceIn(0, maxX(view))
                params.y = params.y.coerceIn(0, maxY(view))
                snapToNearestEdge(params, view)
                try { windowManager?.updateViewLayout(view, params) } catch (_: Exception) {}
                persistPosition(params)
            }
        }
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        samplingExecutor.shutdownNow()
        // shutdown() drains already-queued position commits instead of discarding them.
        positionPersistenceExecutor.shutdown()
        removePanel()
        windowManager = null
        stopForeground(android.app.Service.STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val ACTION_STOP = "com.spitech.abbie.action.STOP_LIVE_MONITOR"
        const val ACTION_SET_SIZE = "com.spitech.abbie.action.SET_LIVE_MONITOR_SIZE"
        const val ACTION_HIDE = "com.spitech.abbie.action.HIDE_LIVE_MONITOR"
        const val ACTION_SHOW = "com.spitech.abbie.action.SHOW_LIVE_MONITOR"
        const val ACTION_REFRESH = "com.spitech.abbie.action.REFRESH_LIVE_MONITOR"
        const val ACTION_RESET_LAYOUT = "com.spitech.abbie.action.RESET_LIVE_MONITOR_LAYOUT"
        const val EXTRA_SIZE_DP = "size_dp"
        const val KEY_ACTIVE = "active"
        const val KEY_HIDDEN = "hidden"
        private const val CHANNEL = "abbie_live_monitor"
        private const val NOTIFICATION_ID = 2411
        private const val REFRESH_INTERVAL_MS = 1000L
        private const val TOUCH_SLOP_PX = 8
        private val LONG_PRESS_TOKEN = Any()
        private const val EDGE_MARGIN_PX = 8
    }
}
