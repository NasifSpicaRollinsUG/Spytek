package com.spitech.abbie

import android.app.Activity
import android.app.usage.UsageStatsManager
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import android.content.res.ColorStateList
import android.graphics.Color
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.Switch
import android.widget.TextView
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.widget.PopupMenu
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.Calendar
import java.text.NumberFormat

/**
 * Native Abbie Network-tab panel for Mobile Data Guard.
 * App rows use translucent surfaces and consistent launcher icon dimensions.
 */
private class MonthlyUsageGraph(
    context: android.content.Context,
    private val accent: Int,
    private val muted: Int
) : View(context) {
    private val density = resources.displayMetrics.density
    private val line = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val fill = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val grid = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val text = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private var values: List<Long> = emptyList()

    fun setData(data: List<Long>) {
        values = data
        invalidate()
    }

    override fun onDraw(canvas: android.graphics.Canvas) {
        super.onDraw(canvas)
        val left = 8f * density
        val right = width - 8f * density
        val top = 12f * density
        val bottom = height - 24f * density
        val chartHeight = (bottom - top).coerceAtLeast(1f)
        val chartWidth = (right - left).coerceAtLeast(1f)
        grid.color = 0x33888888
        grid.strokeWidth = 1f * density
        for (i in 0..3) {
            val y = top + chartHeight * i / 3f
            canvas.drawLine(left, y, right, y, grid)
        }
        text.color = muted
        text.textSize = 9f * density
        text.typeface = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.NORMAL)
        canvas.drawText("1", left, height - 5f * density, text)
        if (values.isEmpty()) {
            text.textSize = 11f * density
            canvas.drawText("No monthly usage data to plot", left, top + chartHeight / 2f, text)
            return
        }
        val maxValue = (values.maxOrNull() ?: 0L).coerceAtLeast(1L).toFloat()
        val points = values.mapIndexed { index, value ->
            val x = left + if (values.size <= 1) 0f else chartWidth * index / (values.size - 1f)
            val y = bottom - chartHeight * (value.toFloat() / maxValue).coerceIn(0f, 1f)
            android.graphics.PointF(x, y)
        }
        val path = android.graphics.Path().apply {
            moveTo(points.first().x, bottom)
            points.forEach { lineTo(it.x, it.y) }
            lineTo(points.last().x, bottom)
            close()
        }
        fill.shader = android.graphics.LinearGradient(0f, top, 0f, bottom,
            intArrayOf((accent and 0x00FFFFFF) or 0x5533B5E5, 0x0033B5E5),
            null, android.graphics.Shader.TileMode.CLAMP)
        canvas.drawPath(path, fill)
        fill.shader = null
        line.color = accent
        line.style = android.graphics.Paint.Style.STROKE
        line.strokeWidth = 2.5f * density
        line.strokeCap = android.graphics.Paint.Cap.ROUND
        line.strokeJoin = android.graphics.Paint.Join.ROUND
        val curve = android.graphics.Path().apply {
            moveTo(points.first().x, points.first().y)
            for (i in 1 until points.size) lineTo(points[i].x, points[i].y)
        }
        canvas.drawPath(curve, line)
        line.style = android.graphics.Paint.Style.FILL
        points.forEachIndexed { index, point ->
            if (index == points.lastIndex || index % 5 == 0) {
                line.color = accent
                canvas.drawCircle(point.x, point.y, 3f * density, line)
            }
        }
        text.color = muted
        text.textSize = 9f * density
        val last = values.size.toString()
        canvas.drawText(last, right - text.measureText(last), height - 5f * density, text)
    }
}

class MobileDataGuardPanel(
    private val host: Activity,
    private val textColor: Int,
    private val mutedColor: Int,
    private val accentColor: Int,
    private val borderColor: Int,
    private val glassBackground: android.graphics.drawable.Drawable,
    private val onConfigurePlan: () -> Unit
) : LinearLayout(host) {
    private val prefs = host.getSharedPreferences(MobileDataGuardService.PREFS, Activity.MODE_PRIVATE)
    private lateinit var status: TextView
    private lateinit var appList: LinearLayout
    private lateinit var protectionSwitch: Switch
    private lateinit var resumeRow: LinearLayout
    private lateinit var sortButton: TextView
    private lateinit var protectionCard: LinearLayout
    private lateinit var protectionState: TextView
    private lateinit var blockedPacketsValue: TextView
    private lateinit var blockedBytesValue: TextView
    private lateinit var activeAppsValue: TextView
    private lateinit var reportSubtitle: TextView
    private lateinit var scanButton: Button
    private lateinit var timelineList: LinearLayout
    private lateinit var timelineProtectionState: TextView
    private lateinit var timelineProtectionDetail: TextView
    private lateinit var timelineContainer: LinearLayout
    private lateinit var appsContainer: LinearLayout
    private lateinit var timelineTabButton: TextView
    private lateinit var appsTabButton: TextView
    private var selectedDashboardTab = TAB_TIMELINE
    private var updatingSwitch = false

    private val dashboardHandler = Handler(Looper.getMainLooper())
    private val dashboardRefresh = object : Runnable {
        override fun run() {
            updateStatus()
            updatePrivacyDashboard()
            dashboardHandler.postDelayed(this, 2_000L)
        }
    }
    private var sortMode = host.getSharedPreferences("mobile_data_guard_ui", Activity.MODE_PRIVATE)
        .getString(KEY_SORT_MODE, SORT_NAME) ?: SORT_NAME
    private var appEntries: List<AppUsageEntry> = emptyList()
    private var loadGeneration = 0

    private data class AppUsageEntry(
        val app: android.content.pm.ApplicationInfo,
        val name: String,
        val totals: MobileDataUsageStats.Totals? = null,
        val peak: MobileDataUsageStats.UsagePeriod? = null,
        val lastUsed: Long? = null
    )

    init {
        orientation = VERTICAL
        setPadding(dp(8), dp(8), dp(8), dp(8))
        background = glassBackground

        // Large green privacy switch, matching the reference design.
        protectionCard = LinearLayout(host).apply {
            orientation = HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            background = GradientDrawable().apply {
                setColor(PRIVACY_GREEN)
                cornerRadius = dp(24).toFloat()
            }
        }
        val protectionCopy = LinearLayout(host).apply { orientation = VERTICAL }
        protectionCopy.addView(label("Privacy protection", 17f, PRIVACY_DARK, true))
        protectionState = label("", 14f, PRIVACY_DARK)
        protectionState.setPadding(0, dp(3), 0, 0)
        protectionCopy.addView(protectionState)
        protectionCard.addView(protectionCopy, LayoutParams(0, -2, 1f))
        protectionSwitch = Switch(host).apply {
            thumbTintList = ColorStateList.valueOf(Color.WHITE)
            trackTintList = ColorStateList.valueOf(PRIVACY_SWITCH_TRACK)
            isChecked = prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)
            contentDescription = "Turn Abbie VPN privacy protection on or off"
            setOnCheckedChangeListener { _, enabled ->
                if (!updatingSwitch) {
                    if (enabled) requestEnable()
                    else if (prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)) {
                        setProtectionChecked(true)
                        updateStatus("The data limit is holding internet paused. Use Resume data to override it.")
                    } else stopFirewall()
                }
            }
        }
        protectionCard.addView(protectionSwitch)
        addView(protectionCard, LayoutParams(-1, -2).apply { bottomMargin = dp(10) })

        status = label("", 12f, mutedColor)
        status.setPadding(dp(4), dp(2), dp(4), dp(10))
        addView(status)

        // Report scan refreshes Android's local app-usage history and VPN packet counters.
        val reportCard = glassCard()
        val reportRow = LinearLayout(host).apply {
            orientation = HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
        }
        val reportCopy = LinearLayout(host).apply { orientation = VERTICAL }
        reportCopy.addView(label("Privacy report", 17f, textColor, true))
        reportSubtitle = label("Today's local protection activity", 11f, mutedColor)
        reportSubtitle.setPadding(0, dp(3), 0, 0)
        reportCopy.addView(reportSubtitle)
        reportRow.addView(reportCopy, LayoutParams(0, -2, 1f))
        scanButton = pillButton("Scan") { scanReport() }
        reportRow.addView(scanButton)
        reportCard.addView(reportRow)
        addView(reportCard, LayoutParams(-1, -2).apply { bottomMargin = dp(10) })

        // The headline figure is a real count of IP packets discarded by the VPN sink,
        // not an estimated HTTP-request count.
        val summaryCard = LinearLayout(host).apply {
            orientation = VERTICAL
            setPadding(dp(18), dp(16), dp(18), dp(16))
            background = GradientDrawable().apply {
                setColor(PRIVACY_GREEN)
                cornerRadius = dp(24).toFloat()
            }
        }
        summaryCard.addView(label("BLOCKED PACKETS", 11f, PRIVACY_DARK, true))
        blockedPacketsValue = label("0", 42f, PRIVACY_DARK, true).apply {
            setPadding(0, dp(5), 0, dp(1))
        }
        summaryCard.addView(blockedPacketsValue)
        blockedBytesValue = label("0 B discarded by Abbie VPN today", 12f, PRIVACY_DARK)
        summaryCard.addView(blockedBytesValue)
        activeAppsValue = label("Usage access is needed for the app timeline", 12f, PRIVACY_DARK, true)
        activeAppsValue.setPadding(0, dp(12), 0, 0)
        summaryCard.addView(activeAppsValue)
        addView(summaryCard, LayoutParams(-1, -2).apply { bottomMargin = dp(12) })

        val tabRow = LinearLayout(host).apply {
            orientation = HORIZONTAL
            gravity = android.view.Gravity.CENTER
            setPadding(0, dp(3), 0, dp(12))
        }
        timelineTabButton = dashboardTabButton("Timeline", true) { selectDashboardTab(TAB_TIMELINE) }
        appsTabButton = dashboardTabButton("Apps", false) { selectDashboardTab(TAB_APPS) }
        tabRow.addView(timelineTabButton, LayoutParams(0, dp(42), 1f).apply { rightMargin = dp(6) })
        tabRow.addView(appsTabButton, LayoutParams(0, dp(42), 1f).apply { leftMargin = dp(6) })
        addView(tabRow)

        timelineContainer = LinearLayout(host).apply { orientation = VERTICAL }
        timelineContainer.addView(label("Protection timeline", 16f, textColor, true))
        timelineContainer.addView(label("Apps used today · newest activity first", 11f, mutedColor).apply {
            setPadding(0, dp(3), 0, dp(9))
        })
        val privacyEvent = LinearLayout(host).apply {
            orientation = HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(dp(3), dp(4), dp(3), dp(9))
        }
        privacyEvent.addView(label("⛨", 21f, PRIVACY_GREEN, true), LayoutParams(dp(36), dp(36)))
        val privacyEventCopy = LinearLayout(host).apply { orientation = VERTICAL }
        timelineProtectionState = label("", 13f, textColor, true)
        timelineProtectionDetail = label("", 10f, mutedColor)
        timelineProtectionDetail.setPadding(0, dp(2), 0, 0)
        privacyEventCopy.addView(timelineProtectionState)
        privacyEventCopy.addView(timelineProtectionDetail)
        privacyEvent.addView(privacyEventCopy, LayoutParams(0, -2, 1f))
        timelineContainer.addView(privacyEvent)
        timelineList = LinearLayout(host).apply { orientation = VERTICAL }
        timelineContainer.addView(timelineList)
        addView(timelineContainer)

        appsContainer = LinearLayout(host).apply {
            orientation = VERTICAL
            visibility = View.GONE
        }
        appsContainer.addView(label("App permissions", 16f, textColor, true))
        appsContainer.addView(label("Choose which apps may bypass Abbie's local VPN firewall.", 11f, mutedColor).apply {
            setPadding(0, dp(3), 0, dp(9))
        })

        val controlsCard = glassCard()
        val controlsExpanded = prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)
        val controlsHeader = LinearLayout(host).apply {
            orientation = HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            isClickable = true
            isFocusable = true
            contentDescription = "Show or hide tools and firewall controls"
        }
        val controlsHeaderCopy = LinearLayout(host).apply {
            orientation = VERTICAL
            addView(label("Tools & protection", 13f, textColor, true))
            addView(label(
                if (prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false))
                    "Data limit active · recovery controls available"
                else "Plans, permissions and firewall recovery",
                10f, mutedColor
            ).apply { setPadding(0, dp(2), 0, 0) })
        }
        controlsHeader.addView(controlsHeaderCopy, LayoutParams(0, -2, 1f))
        val controlsToggle = label(if (controlsExpanded) "HIDE  −" else "SHOW  +", 10f, PRIVACY_GREEN, true).apply {
            gravity = android.view.Gravity.CENTER
            setPadding(dp(9), dp(7), dp(9), dp(7))
            background = dashboardTabBackground(controlsExpanded)
        }
        controlsHeader.addView(controlsToggle)
        controlsCard.addView(controlsHeader)

        val controlsContent = LinearLayout(host).apply {
            orientation = VERTICAL
            visibility = if (controlsExpanded) View.VISIBLE else View.GONE
            setPadding(0, dp(10), 0, 0)
        }
        controlsContent.addView(compactActionRow(
            "Monthly data plan",
            "Manage your billing cycle and data limits.",
            "Manage",
            onAction = onConfigurePlan
        ))
        addCompactDivider(controlsContent)
        val usageAccessGranted = MobileDataUsageStats.hasUsageAccess(host)
        controlsContent.addView(compactActionRow(
            "Usage access",
            if (usageAccessGranted) "Android usage history is available." else "Required for app activity and usage details.",
            if (usageAccessGranted) "Granted" else "Grant"
        ) { host.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) })
        addCompactDivider(controlsContent)
        controlsContent.addView(compactActionRow(
            "App approval monitoring",
            "Review Abbie's accessibility permission.",
            "Open"
        ) { host.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) })
        addCompactDivider(controlsContent)
        controlsContent.addView(compactActionRow(
            "Visual data saver",
            if (prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false))
                "On · foreground app only" else "Off · no foreground-app override",
            "Manage"
        ) { host.startActivity(Intent(host, VisualDataSaverActivity::class.java)) })
        addCompactDivider(controlsContent)
        controlsContent.addView(compactActionRow(
            "Emergency restore",
            "Stop the local VPN and return apps to normal routing.",
            "Restore",
            danger = true
        ) {
            if (prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)) MobileDataQuotaGuard.resume(host)
            else stopFirewall()
            setProtectionChecked(false)
            updateStatus()
            updatePrivacyDashboard()
        })
        resumeRow = compactActionRow(
            "Data-limit pause",
            "Resume internet until the next plan cycle.",
            "Resume"
        ) {
            MobileDataQuotaGuard.resume(host)
            updateStatus("Internet resumed. The end-limit stop is overridden until the next plan cycle.")
            updatePrivacyDashboard()
        }.apply { visibility = View.GONE }
        controlsContent.addView(resumeRow)
        controlsCard.addView(controlsContent)
        controlsHeader.setOnClickListener {
            val expanded = controlsContent.visibility != View.VISIBLE
            controlsContent.visibility = if (expanded) View.VISIBLE else View.GONE
            controlsToggle.text = if (expanded) "HIDE  −" else "SHOW  +"
            controlsToggle.background = dashboardTabBackground(expanded)
        }
        appsContainer.addView(controlsCard, LayoutParams(-1, -2).apply { bottomMargin = dp(8) })

        val appHeader = LinearLayout(host).apply {
            orientation = HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(0, dp(10), 0, dp(6))
        }
        appHeader.addView(label("ALL INSTALLED APPS", 14f, textColor, true), LayoutParams(0, -2, 1f))
        sortButton = compactActionChip("Sort: Name") { showSortMenu() }.apply {
            textSize = 11f
        }
        appHeader.addView(sortButton)
        appsContainer.addView(appHeader)
        appsContainer.addView(label(
            "Tick apps that may keep internet access while protection is active. Unticked apps remain routed into Abbie's packet-blocking VPN.",
            11f, mutedColor
        ).apply { setPadding(0, 0, 0, dp(8)) })
        appList = LinearLayout(host).apply { orientation = VERTICAL }
        appsContainer.addView(appList)
        addView(appsContainer)

        updateStatus()
        updatePrivacyDashboard()
        populateApps()
    }

    fun onVpnPermissionResult(resultCode: Int) {
        if (resultCode == Activity.RESULT_OK) enableFirewall()
        else {
            setProtectionChecked(false)
            updateStatus("VPN permission was not granted. Firewall remains OFF.")
        }
    }

    fun refresh() {
        updateStatus()
        updatePrivacyDashboard()
        populateApps()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        dashboardHandler.removeCallbacks(dashboardRefresh)
        dashboardHandler.post(dashboardRefresh)
    }

    override fun onDetachedFromWindow() {
        dashboardHandler.removeCallbacks(dashboardRefresh)
        super.onDetachedFromWindow()
    }

    private fun glassCard() = LinearLayout(host).apply {
        orientation = VERTICAL
        setPadding(dp(14), dp(13), dp(14), dp(12))
        background = GradientDrawable().apply {
            setColor(0x24FFFFFF)
            cornerRadius = dp(18).toFloat()
            setStroke(dp(1), (borderColor and 0x00FFFFFF) or 0x44888888)
        }
    }

    private fun loadMonthlyOverview(value: TextView, graph: MonthlyUsageGraph) {
        if (!MobileDataUsageStats.hasUsageAccess(host)) {
            value.text = "Usage access needed"
            graph.setData(emptyList())
            return
        }
        Thread({
            val daily = MobileDataUsageStats.currentMonthDaily(host)
            val total = daily?.sumOf { it.bytes }
            host.runOnUiThread {
                if (daily == null) {
                    value.text = "Usage unavailable"
                    graph.setData(emptyList())
                } else {
                    value.text = MobileDataUsageStats.format(total ?: 0L)
                    graph.setData(daily.map { it.bytes })
                }
            }
        }, "guard-monthly-graph").start()
    }

    private fun showSortMenu() {
        val menu = PopupMenu(host, sortButton)
        val options = listOf(SORT_NAME to "Name", SORT_MOBILE to "Mobile data", SORT_TOTAL to "Total data", SORT_ALLOWED to "Allowed first")
        options.forEach { (key, title) -> menu.menu.add(title).setOnMenuItemClickListener {
            sortMode = key
            host.getSharedPreferences("mobile_data_guard_ui", Activity.MODE_PRIVATE).edit().putString(KEY_SORT_MODE, key).apply()
            sortButton.text = "Sort: $title"
            renderAppRows()
            true
        } }
        menu.show()
    }

    private fun populateApps(onComplete: (() -> Unit)? = null) {
        val generation = ++loadGeneration
        appList.removeAllViews()
        appList.addView(label("Loading installed apps and Android usage buckets…", 12f, mutedColor))
        val launch = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = if (Build.VERSION.SDK_INT >= 33) {
            host.packageManager.queryIntentActivities(launch, android.content.pm.PackageManager.ResolveInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION") host.packageManager.queryIntentActivities(launch, 0)
        }
        val hasUsageAccess = MobileDataUsageStats.hasUsageAccess(host)
        val apps = resolved.mapNotNull { info ->
            val app = info.activityInfo?.applicationInfo ?: return@mapNotNull null
            if (app.packageName == host.packageName) return@mapNotNull null
            AppUsageEntry(
                app,
                info.loadLabel(host.packageManager)?.toString() ?: app.packageName
            )
        }.distinctBy { it.app.packageName }

        if (!hasUsageAccess) {
            appEntries = apps
            host.runOnUiThread {
                if (generation == loadGeneration) {
                    renderAppRows()
                    renderTimeline()
                    updatePrivacyDashboard()
                    onComplete?.invoke()
                }
            }
            return
        }
        Thread({
            // UsageStatsManager performs a system query. Keep it, along with per-app
            // network-usage lookups, off the main thread so opening VPN stays smooth.
            val todayUsage = loadTodayUsageByPackage()
            val loaded = apps.map { entry ->
                val totals = MobileDataUsageStats.currentMonth(host, entry.app.uid)
                val peak = MobileDataUsageStats.largestMobileUsagePeriod(host, entry.app.uid)
                entry.copy(
                    totals = totals,
                    peak = peak,
                    lastUsed = todayUsage[entry.app.packageName]
                )
            }
            host.runOnUiThread {
                if (generation == loadGeneration) {
                    appEntries = loaded
                    renderAppRows()
                    renderTimeline()
                    updatePrivacyDashboard()
                    onComplete?.invoke()
                }
            }
        }, "guard-app-usage").start()
    }

    private fun loadTodayUsageByPackage(): Map<String, Long> {
        if (!MobileDataUsageStats.hasUsageAccess(host)) return emptyMap()
        val now = System.currentTimeMillis()
        val start = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        return try {
            val manager = host.getSystemService(android.content.Context.USAGE_STATS_SERVICE) as UsageStatsManager
            manager.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, now)
                .filter { it.lastTimeUsed >= start && it.lastTimeUsed <= now }
                .groupBy { it.packageName }
                .mapValues { (_, records) -> records.maxOf { it.lastTimeUsed } }
        } catch (_: Exception) {
            emptyMap()
        }
    }

    private fun scanReport() {
        scanButton.isEnabled = false
        scanButton.text = "Scanning…"
        reportSubtitle.text = "Refreshing local Android activity and VPN counters…"
        updateStatus()
        updatePrivacyDashboard()
        populateApps {
            scanButton.isEnabled = true
            scanButton.text = "Scan"
            reportSubtitle.text = "Updated " + SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date())
        }
    }

    private fun updatePrivacyDashboard() {
        val snapshot = MobileDataGuardMetrics.today(host)
        blockedPacketsValue.text = NumberFormat.getIntegerInstance().format(snapshot.blockedPackets)
        blockedBytesValue.text = MobileDataUsageStats.format(snapshot.blockedBytes) +
            " discarded by Abbie VPN today"
        val appsToday = appEntries.count { (it.lastUsed ?: 0L) > 0L }
        activeAppsValue.text = if (MobileDataUsageStats.hasUsageAccess(host)) {
            appsToday.toString() + (if (appsToday == 1) " app active today" else " apps active today")
        } else {
            "Grant Usage access to populate the app timeline"
        }
    }

    private fun selectDashboardTab(tab: String) {
        selectedDashboardTab = tab
        val showTimeline = tab == TAB_TIMELINE
        timelineContainer.visibility = if (showTimeline) View.VISIBLE else View.GONE
        appsContainer.visibility = if (showTimeline) View.GONE else View.VISIBLE
        timelineTabButton.background = dashboardTabBackground(showTimeline)
        timelineTabButton.setTextColor(if (showTimeline) PRIVACY_TAB_SELECTED else mutedColor)
        appsTabButton.background = dashboardTabBackground(!showTimeline)
        appsTabButton.setTextColor(if (showTimeline) mutedColor else PRIVACY_TAB_SELECTED)
    }

    private fun dashboardTabButton(title: String, selected: Boolean, action: () -> Unit) =
        TextView(host).apply {
            text = title
            textSize = 13f
            gravity = android.view.Gravity.CENTER
            setTypeface(Typeface.DEFAULT, Typeface.BOLD)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            setTextColor(if (selected) PRIVACY_TAB_SELECTED else mutedColor)
            background = dashboardTabBackground(selected)
            isFocusable = true
            isClickable = true
            setOnClickListener { action() }
        }

    private fun dashboardTabBackground(selected: Boolean) = GradientDrawable().apply {
        cornerRadius = dp(22).toFloat()
        setColor(if (selected) 0x2238C879 else Color.TRANSPARENT)
        setStroke(dp(1), if (selected) PRIVACY_TAB_SELECTED else (mutedColor and 0x66FFFFFF))
    }

    private fun renderTimeline() {
        timelineList.removeAllViews()
        if (!MobileDataUsageStats.hasUsageAccess(host)) {
            timelineList.addView(label(
                "Android Usage Access is needed to build a reliable app timeline. Grant access from the Apps tab.",
                12f, mutedColor
            ).apply { setPadding(0, dp(8), 0, dp(12)) })
            return
        }
        val observed = appEntries
            .filter { (it.lastUsed ?: 0L) > 0L }
            .sortedByDescending { it.lastUsed ?: 0L }
        if (observed.isEmpty()) {
            timelineList.addView(label(
                "No app activity has been recorded for today yet. Abbie will show apps here as Android reports their use.",
                12f, mutedColor
            ).apply { setPadding(0, dp(8), 0, dp(12)) })
            return
        }

        observed.forEachIndexed { index, entry ->
            val allowed = isAllowedByCurrentPolicy(entry.app.packageName)
            val row = LinearLayout(host).apply {
                orientation = HORIZONTAL
                gravity = android.view.Gravity.TOP
                setPadding(0, dp(3), 0, dp(8))
            }
            val time = SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(entry.lastUsed ?: 0L))
            row.addView(label(time, 10f, mutedColor, true).apply {
                gravity = android.view.Gravity.CENTER_VERTICAL
                setPadding(0, dp(13), dp(5), 0)
            }, LayoutParams(dp(58), -2))

            val markerColumn = LinearLayout(host).apply {
                orientation = VERTICAL
                gravity = android.view.Gravity.CENTER_HORIZONTAL
            }
            markerColumn.addView(label("●", 13f, PRIVACY_GREEN, true).apply {
                gravity = android.view.Gravity.CENTER
            }, LayoutParams(dp(18), dp(28)))
            if (index < observed.lastIndex) {
                markerColumn.addView(View(host).apply {
                    setBackgroundColor(0x6685C978)
                }, LayoutParams(dp(2), dp(57)))
            }
            row.addView(markerColumn, LayoutParams(dp(22), -2))

            val item = glassCard()
            val itemRow = LinearLayout(host).apply {
                orientation = HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
            }
            val icon = ImageView(host).apply {
                setImageDrawable(entry.app.loadIcon(host.packageManager))
                scaleType = ImageView.ScaleType.FIT_CENTER
            }
            itemRow.addView(icon, LayoutParams(dp(38), dp(38)).apply { rightMargin = dp(10) })
            val copy = LinearLayout(host).apply { orientation = VERTICAL }
            copy.addView(label(entry.name, 14f, textColor, true))
            val statusText = if (allowed) "Internet allowed · current rule" else "Blocked by firewall · current rule"
            copy.addView(label(statusText, 10f, if (allowed) PRIVACY_GREEN_DARK else mutedColor).apply {
                setPadding(0, dp(3), 0, 0)
            })
            entry.totals?.let {
                copy.addView(label(
                    "This month: mobile " + MobileDataUsageStats.format(it.mobileTotal) +
                        " · Wi-Fi " + MobileDataUsageStats.format(it.wifiTotal),
                    9f, mutedColor
                ).apply { setPadding(0, dp(3), 0, 0) })
            }
            itemRow.addView(copy, LayoutParams(0, -2, 1f))
            item.addView(itemRow)
            row.addView(item, LayoutParams(0, -2, 1f))
            timelineList.addView(row, LayoutParams(-1, -2))
        }
    }

    private fun isAllowedByCurrentPolicy(packageName: String): Boolean {
        if (!prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)) return true
        val configuredAllowed = prefs.getStringSet(
            MobileDataGuardService.KEY_ALLOWED_PACKAGES, emptySet()
        ).orEmpty()
        val effectiveAllowed = MobileDataGuardPolicy.effectiveAllowedPackages(
            configuredAllowed,
            quotaBlocked = prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false),
            dataSaverEnabled = prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false),
            foregroundPackage = prefs.getString(MobileDataGuardService.KEY_FOREGROUND_PACKAGE, null)
        )
        // Keep the timeline's explanation identical to the VPN's real routing policy,
        // including Android Settings/permission surfaces that are always excluded.
        return !MobileDataGuardPolicy.shouldBeBlocked(packageName, effectiveAllowed, host.packageName)
    }

    private fun renderAppRows() {
        appList.removeAllViews()
        val title = when (sortMode) {
            SORT_MOBILE -> "Mobile data"
            SORT_TOTAL -> "Total data"
            SORT_ALLOWED -> "Allowed first"
            else -> "Name"
        }
        sortButton.text = "Sort: $title"
        val allowed = prefs.getStringSet(MobileDataGuardService.KEY_ALLOWED_PACKAGES, emptySet()).orEmpty()
        val decided = prefs.getStringSet(MobileDataGuardService.KEY_DECIDED_PACKAGES, emptySet()).orEmpty()
        val quotaBlocked = prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)
        val sorted = when (sortMode) {
            SORT_MOBILE -> appEntries.sortedByDescending { it.totals?.mobileTotal ?: -1L }
            SORT_TOTAL -> appEntries.sortedByDescending { it.totals?.total ?: -1L }
            SORT_ALLOWED -> appEntries.sortedWith(compareByDescending<AppUsageEntry> { it.app.packageName in allowed }.thenBy { it.name.lowercase(Locale.ROOT) })
            else -> appEntries.sortedBy { it.name.lowercase(Locale.ROOT) }
        }
        val maxTotal = appEntries.maxOfOrNull { it.totals?.total ?: 0L }?.coerceAtLeast(1L) ?: 1L

        sorted.forEach { entry ->
            val packageName = entry.app.packageName
            val isConfiguredAllowed = packageName in allowed
            val isQuotaPaused = isConfiguredAllowed && quotaBlocked
            val statusLabel = when {
                isQuotaPaused -> "PAUSED BY DATA LIMIT"
                isConfiguredAllowed -> "ALLOWED"
                packageName in decided -> "BLOCKED"
                else -> "ASK ON FIRST USE"
            }
            val statusColor = when {
                isConfiguredAllowed && !isQuotaPaused -> PRIVACY_GREEN
                isQuotaPaused -> 0xFFD5A84B.toInt()
                packageName in decided -> mutedColor
                else -> 0xFFC2A36B.toInt()
            }
            val statusFill = when {
                isConfiguredAllowed && !isQuotaPaused -> 0x2279C96B
                isQuotaPaused -> 0x22D5A84B
                packageName in decided -> 0x1EFFFFFF
                else -> 0x1EC2A36B
            }

            // Use the same glass surface and icon scale as the Timeline cards.
            val item = glassCard()
            val identityRow = LinearLayout(host).apply {
                orientation = HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
            }
            val icon = ImageView(host).apply {
                setImageDrawable(entry.app.loadIcon(host.packageManager))
                scaleType = ImageView.ScaleType.FIT_CENTER
                contentDescription = "${entry.name} app icon"
            }
            identityRow.addView(icon, LayoutParams(dp(38), dp(38)).apply {
                rightMargin = dp(11)
            })

            val identityCopy = LinearLayout(host).apply {
                orientation = VERTICAL
                gravity = android.view.Gravity.CENTER_VERTICAL
            }
            identityCopy.addView(label(entry.name, 14f, textColor, true))
            val lastUsedText = entry.lastUsed?.takeIf { it > 0L }?.let { lastUsed ->
                "Last active today · " + SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(lastUsed))
            } ?: "No activity recorded today"
            identityCopy.addView(label(lastUsedText, 10f, mutedColor).apply {
                setPadding(0, dp(3), 0, 0)
            })
            identityRow.addView(identityCopy, LayoutParams(0, -2, 1f))

            val permission = CheckBox(host).apply {
                isChecked = isConfiguredAllowed
                buttonTintList = ColorStateList.valueOf(PRIVACY_GREEN)
                contentDescription = if (isConfiguredAllowed)
                    "Disable internet allowance for ${entry.name}"
                else "Allow internet access for ${entry.name}"
                setPadding(dp(4), dp(4), 0, dp(4))
                setOnCheckedChangeListener { _, checked ->
                    val currentAllowed = prefs.getStringSet(
                        MobileDataGuardService.KEY_ALLOWED_PACKAGES, emptySet()
                    ).orEmpty().toMutableSet()
                    if (checked) currentAllowed.add(packageName) else currentAllowed.remove(packageName)
                    val decisions = prefs.getStringSet(
                        MobileDataGuardService.KEY_DECIDED_PACKAGES, emptySet()
                    ).orEmpty().toMutableSet().apply { add(packageName) }
                    prefs.edit()
                        .putStringSet(MobileDataGuardService.KEY_ALLOWED_PACKAGES, currentAllowed.toSet())
                        .putStringSet(MobileDataGuardService.KEY_DECIDED_PACKAGES, decisions)
                        .apply()
                    if (prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)) {
                        startServiceCompat(
                            Intent(host, MobileDataGuardService::class.java)
                                .setAction(MobileDataGuardService.ACTION_RECONFIGURE_IF_NEEDED)
                        )
                    }
                    renderAppRows()
                    renderTimeline()
                }
            }
            identityRow.addView(permission, LayoutParams(dp(42), dp(44)))
            item.addView(identityRow)

            val statusRow = LinearLayout(host).apply {
                orientation = HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                setPadding(dp(49), dp(7), 0, dp(5))
            }
            statusRow.addView(TextView(host).apply {
                text = statusLabel
                textSize = 9f
                setTypeface(Typeface.DEFAULT, Typeface.BOLD)
                setTextColor(statusColor)
                setPadding(dp(8), dp(4), dp(8), dp(4))
                background = GradientDrawable().apply {
                    cornerRadius = dp(10).toFloat()
                    setColor(statusFill)
                    setStroke(dp(1), (statusColor and 0x00FFFFFF) or 0x33000000)
                }
                contentDescription = "Permission status: $statusLabel"
            })
            item.addView(statusRow)

            val totals = entry.totals
            if (!MobileDataUsageStats.hasUsageAccess(host)) {
                item.addView(label(
                    "Usage access is off · grant it in Tools & protection to view mobile and Wi-Fi details.",
                    10f, mutedColor
                ).apply { setPadding(dp(49), dp(3), 0, 0) })
            } else if (totals == null) {
                item.addView(label(
                    "Monthly usage totals are not available from Android.",
                    10f, mutedColor
                ).apply { setPadding(dp(49), dp(3), 0, 0) })
            } else {
                val share = ((totals.total.toDouble() / maxTotal) * 100.0).toInt().coerceIn(0, 100)
                val usageHeader = LinearLayout(host).apply {
                    orientation = HORIZONTAL
                    gravity = android.view.Gravity.CENTER_VERTICAL
                    setPadding(dp(49), dp(5), 0, dp(3))
                }
                usageHeader.addView(label("THIS MONTH", 9f, mutedColor, true), LayoutParams(0, -2, 1f))
                usageHeader.addView(label(
                    MobileDataUsageStats.format(totals.total), 12f, textColor, true
                ))
                item.addView(usageHeader)

                item.addView(ProgressBar(host, null, android.R.attr.progressBarStyleHorizontal).apply {
                    max = 100
                    progress = share
                    progressTintList = ColorStateList.valueOf(accentColor)
                    progressBackgroundTintList = ColorStateList.valueOf(0x33FFFFFF)
                    minimumHeight = dp(5)
                    contentDescription = "$share percent of the highest-usage app"
                }, LayoutParams(-1, dp(5)).apply {
                    leftMargin = dp(49)
                    topMargin = dp(2)
                    bottomMargin = dp(7)
                })

                fun usageMetric(title: String, value: String): LinearLayout =
                    LinearLayout(host).apply {
                        orientation = VERTICAL
                        setPadding(dp(9), dp(7), dp(9), dp(7))
                        background = GradientDrawable().apply {
                            cornerRadius = dp(11).toFloat()
                            setColor(0x14FFFFFF)
                            setStroke(dp(1), (borderColor and 0x00FFFFFF) or 0x22888888)
                        }
                        addView(label(title, 9f, mutedColor, true))
                        addView(label(value, 11f, textColor, true).apply {
                            setPadding(0, dp(2), 0, 0)
                        })
                    }
                val metrics = LinearLayout(host).apply {
                    orientation = HORIZONTAL
                    setPadding(dp(49), 0, 0, 0)
                }
                metrics.addView(usageMetric("MOBILE DATA", MobileDataUsageStats.format(totals.mobileTotal)),
                    LayoutParams(0, -2, 1f))
                metrics.addView(View(host), LayoutParams(dp(7), 1))
                metrics.addView(usageMetric("WI-FI DATA", MobileDataUsageStats.format(totals.wifiTotal)),
                    LayoutParams(0, -2, 1f))
                item.addView(metrics)

                val peak = entry.peak
                val periodText = if (peak != null && peak.bytes > 0L) {
                    val formatter = SimpleDateFormat("d MMM, HH:mm", Locale.getDefault())
                    val start = formatter.format(Date(peak.start))
                    val end = formatter.format(Date(peak.end))
                    val duration = formatDuration((peak.end - peak.start).coerceAtLeast(0L))
                    "Largest usage window · $start – $end ($duration) · ${MobileDataUsageStats.format(peak.bytes)}"
                } else {
                    "No individual mobile-usage window reported this month."
                }
                item.addView(label(periodText, 9f, mutedColor).apply {
                    setPadding(dp(49), dp(7), 0, 0)
                })
                item.addView(label(
                    "Relative bar scale: share of the highest-usage app ($share%).",
                    9f, mutedColor
                ).apply { setPadding(dp(49), dp(2), 0, 0) })
            }

            appList.addView(item, LayoutParams(-1, -2).apply {
                bottomMargin = dp(8)
            })
        }
    }

    private fun formatDuration(milliseconds: Long): String {
        val minutes = (milliseconds / 60_000L).coerceAtLeast(1L)
        val hours = minutes / 60L
        val remainder = minutes % 60L
        return when {
            hours > 0L && remainder > 0L -> "${hours}h ${remainder}m"
            hours > 0L -> "${hours}h"
            else -> "${minutes}m"
        }
    }

    private fun requestEnable() {
        val consent = VpnService.prepare(host)
        if (consent != null) host.startActivityForResult(consent, REQUEST_VPN)
        else enableFirewall()
    }

    private fun enableFirewall() {
        prefs.edit().remove(MobileDataGuardService.KEY_ERROR).apply()
        startServiceCompat(Intent(host, MobileDataGuardService::class.java).setAction(MobileDataGuardService.ACTION_ENABLE))
        setProtectionChecked(true)
        updateStatus("Starting firewall…")
    }

    private fun stopFirewall() {
        startServiceCompat(Intent(host, MobileDataGuardService::class.java).setAction(MobileDataGuardService.ACTION_STOP))
        prefs.edit().putBoolean(MobileDataGuardService.KEY_ENABLED, false).remove(MobileDataGuardService.KEY_ERROR).apply()
        setProtectionChecked(false)
        updateStatus("Firewall stopped. Apps can use the normal internet connection.")
    }

    private fun startServiceCompat(intent: Intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) host.startForegroundService(intent) else host.startService(intent)
    }

    private fun setProtectionChecked(checked: Boolean) {
        updatingSwitch = true
        protectionSwitch.isChecked = checked
        updatingSwitch = false
    }

    private fun updateStatus(message: String? = null) {
        val error = prefs.getString(MobileDataGuardService.KEY_ERROR, null)
        val active = prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)
        val blocked = prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)
        resumeRow.visibility = if (blocked) View.VISIBLE else View.GONE
        if (blocked && active) setProtectionChecked(true)
        protectionState.text = when {
            blocked && active -> "On · Data limit protection is active"
            active -> "On"
            else -> "Off"
        }
        protectionCard.background = GradientDrawable().apply {
            setColor(if (active) PRIVACY_GREEN else 0xFF55585A.toInt())
            cornerRadius = dp(24).toFloat()
        }
        protectionState.setTextColor(if (active) PRIVACY_DARK else Color.WHITE)
        protectionCard.getChildAt(0).let { view ->
            (view as? LinearLayout)?.getChildAt(0)?.let { title ->
                (title as? TextView)?.setTextColor(if (active) PRIVACY_DARK else Color.WHITE)
            }
        }
        timelineProtectionState.text = if (active) "Privacy On" else "Privacy Off"
        timelineProtectionDetail.text = when {
            blocked && active -> "Data limit protection is holding app internet paused."
            active -> "Abbie VPN is blocking traffic from apps outside your allow-list."
            else -> "Protection is off · apps use their normal internet connection."
        }
        val statusMessage = message ?: when {
            blocked && !error.isNullOrBlank() -> "END LIMIT PENDING · Firewall needs attention: $error"
            blocked && !active -> "END LIMIT PENDING · Turn on Firewall protection and approve Abbie VPN access; app internet may not yet be paused."
            blocked -> "END LIMIT ACTIVE · App internet is paused until you choose Resume."
            !error.isNullOrBlank() -> "FIREWALL STOPPED · $error"
            else -> null
        }
        status.text = statusMessage.orEmpty()
        status.visibility = if (statusMessage.isNullOrBlank()) View.GONE else View.VISIBLE
    }

    private fun label(value: String, size: Float, color: Int, bold: Boolean = false) = TextView(host).apply {
        text = value
        textSize = size
        setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    private fun pillButton(value: String, action: () -> Unit) = Button(host).apply {
        text = value
        isAllCaps = false
        textSize = 13f
        setTextColor(PRIVACY_DARK)
        setPadding(dp(18), dp(8), dp(18), dp(8))
        background = GradientDrawable().apply {
            setColor(Color.WHITE)
            cornerRadius = dp(24).toFloat()
        }
        setOnClickListener { action() }
    }

    private fun compactActionRow(
        title: String,
        detail: String,
        actionLabel: String,
        danger: Boolean = false,
        onAction: () -> Unit
    ) = LinearLayout(host).apply {
        orientation = HORIZONTAL
        gravity = android.view.Gravity.CENTER_VERTICAL
        setPadding(0, dp(8), 0, dp(8))
        minimumHeight = dp(52)

        val copy = LinearLayout(host).apply { orientation = VERTICAL }
        copy.addView(label(title, 13f, textColor, true))
        copy.addView(label(detail, 10f, mutedColor).apply {
            setPadding(0, dp(2), dp(8), 0)
        })
        addView(copy, LayoutParams(0, -2, 1f))
        addView(compactActionChip(actionLabel, danger, onAction))
    }

    private fun compactActionChip(
        value: String,
        danger: Boolean = false,
        action: () -> Unit
    ) = TextView(host).apply {
        text = value
        textSize = 11f
        gravity = android.view.Gravity.CENTER
        setTypeface(Typeface.DEFAULT, Typeface.BOLD)
        setPadding(dp(11), dp(7), dp(11), dp(7))
        setTextColor(if (danger) 0xFFFFA0A0.toInt() else accentColor)
        background = GradientDrawable().apply {
            cornerRadius = dp(18).toFloat()
            setColor(if (danger) 0x22FF6666 else 0x22FFFFFF)
            setStroke(dp(1), if (danger) 0x66FF8C8C else 0x55888888)
        }
        isClickable = true
        isFocusable = true
        contentDescription = value
        setOnClickListener { action() }
    }

    private fun addCompactDivider(parent: LinearLayout) {
        parent.addView(View(host).apply {
            setBackgroundColor(0x22FFFFFF)
        }, LayoutParams(-1, dp(1)))
    }

    private fun dp(value: Int) = (value * host.resources.displayMetrics.density).toInt()

    companion object {
        private const val TAB_TIMELINE = "timeline"
        private const val TAB_APPS = "apps"
        private const val PRIVACY_GREEN = 0xFF79C96B.toInt()
        private const val PRIVACY_DARK = 0xFF12351C.toInt()
        private const val PRIVACY_GREEN_DARK = 0xFF3E9A4D.toInt()
        private const val PRIVACY_SWITCH_TRACK = 0x883E7D43.toInt()
        private const val PRIVACY_TAB_SELECTED = 0xFF53C982.toInt()
        const val REQUEST_VPN = 731
        private const val KEY_SORT_MODE = "sort_mode"
        private const val SORT_NAME = "name"
        private const val SORT_MOBILE = "mobile"
        private const val SORT_TOTAL = "total"
        private const val SORT_ALLOWED = "allowed"
    }
}
