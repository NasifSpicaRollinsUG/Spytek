package com.spitech.abbie
import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import java.util.Locale
import java.text.SimpleDateFormat
import java.util.Date

/** Device-local data saver dashboard. Saved bytes are estimates against a seven-day app baseline. */
class VisualDataSaverActivity : Activity() {
    private val prefs by lazy { getSharedPreferences(MobileDataGuardService.PREFS, MODE_PRIVATE) }
    private val uiPrefs by lazy { getSharedPreferences("abbie_visual_data_saver", MODE_PRIVATE) }
    private lateinit var content: LinearLayout
    private lateinit var status: TextView
    private lateinit var totalSaved: TextView
    private lateinit var sortButton: Button
    private var sortMode = "saved"
    private var generation = 0
    private data class Entry(val app: android.content.pm.ApplicationInfo, val name: String, val totals: MobileDataUsageStats.Totals?, val foregroundMs: Long?, val peak: MobileDataUsageStats.UsagePeriod?, val withoutSaverBytes: Long?, val withSaverBytes: Long?, val savedBytes: Long?)

    override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(savedInstanceState); sortMode = uiPrefs.getString("sort", "saved") ?: "saved"; render() }
    override fun onResume() { super.onResume(); if (::content.isInitialized) loadApps() }

    private fun render() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(16), dp(16), dp(22))
            background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(0xE9081712.toInt(), 0xF20B2118.toInt(), 0xE9061510.toInt()))
        }
        val scroll = ScrollView(this)
        content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        content.addView(label("VISUAL DATA SAVER", 21f, Color.WHITE, true))
        content.addView(label("Approved foreground apps keep their connection. Background app traffic is routed into Abbie's local VPN sink while this mode is active.", 13f, 0xFFB7D9C7.toInt()).apply { setPadding(0, dp(8), 0, dp(14)) })
        val modeCard = glassCard()
        modeCard.addView(label("DATA SAVER", 12f, 0xFF8CF5B4.toInt(), true))
        val modeRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL }
        modeRow.addView(label("Background traffic restriction", 15f, Color.WHITE, true), LinearLayout.LayoutParams(0, -2, 1f))
        modeRow.addView(Switch(this).apply {
            thumbTintList = android.content.res.ColorStateList.valueOf(0xFF00D878.toInt())
            trackTintList = android.content.res.ColorStateList.valueOf(0x8860D99B.toInt())
            isChecked = prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false)
            setOnCheckedChangeListener { _, enabled ->
                if (enabled && !prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)) {
                    isChecked = false
                    status.text = "Turn on Firewall protection before enabling background traffic restriction."
                    return@setOnCheckedChangeListener
                }
                if (enabled && !isAppMonitorEnabled()) {
                    isChecked = false
                    status.text = "Enable Abbie app approval monitoring first. Android needs it to identify the foreground app."
                    startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                    return@setOnCheckedChangeListener
                }
                val edit = prefs.edit().putBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, enabled)
                if (enabled) edit.putLong(MobileDataGuardService.KEY_DATA_SAVER_STARTED_AT, System.currentTimeMillis())
                    .remove(MobileDataGuardService.KEY_DATA_SAVER_STOPPED_AT)
                else edit.putLong(MobileDataGuardService.KEY_DATA_SAVER_STOPPED_AT, System.currentTimeMillis())
                    .remove(MobileDataGuardService.KEY_FOREGROUND_PACKAGE)
                edit.apply(); reconfigureVpn()
                status.text = if (enabled) "Saver active. Switch to an approved app to give it foreground internet access." else "Saver off. Approved apps use their normal allowed connection."
                loadApps()
            }
        })
        modeCard.addView(modeRow); content.addView(modeCard)
        val summary = glassCard()
        summary.addView(label("TOTAL ESTIMATED DATA SAVED", 11f, 0xFF8CF5B4.toInt(), true))
        totalSaved = label("Calculating…", 28f, Color.WHITE, true).apply { setPadding(0, dp(5), 0, dp(2)) }
        summary.addView(totalSaved)
        summary.addView(label("Compared with each app's preceding seven-day average. Estimate only; Android does not expose exact bytes discarded per app by the VPN.", 11f, 0xFFB7D9C7.toInt()))
        content.addView(summary, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) })
        status = label("", 12f, 0xFFB7D9C7.toInt()).apply { setPadding(0, dp(10), 0, dp(8)) }
        content.addView(status)
        val key = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL }
        key.addView(colorDot(0xFFB6F4D0.toInt())); key.addView(colorDot(0xFF00D878.toInt()).apply { setPadding(dp(5), 0, 0, 0) })
        content.addView(key)
        val heading = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL }
        heading.addView(label("APP ACTIVITY", 15f, Color.WHITE, true), LinearLayout.LayoutParams(0, -2, 1f))
        sortButton = Button(this).apply {
            isAllCaps = false; setTextColor(0xFF8CF5B4.toInt())
            background = rounded(0x2233E88A, 0x8860D99B.toInt())
            text = "Sort · " + when (sortMode) { "mobile" -> "Mobile data"; "time" -> "Foreground time"; "name" -> "App name"; else -> "Estimated saved" }
            setOnClickListener { showSortMenu() }
        }
        heading.addView(sortButton); content.addView(heading)
        content.addView(label("App icons, monthly traffic, foreground time, and estimated savings.", 11f, 0xFFB7D9C7.toInt()).apply { setPadding(0, dp(4), 0, dp(8)) })
        scroll.addView(content); root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f)); setContentView(root); loadApps()
    }

    private fun loadApps() {
        val token = ++generation
        val launch = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = if (Build.VERSION.SDK_INT >= 33) {
            packageManager.queryIntentActivities(launch, android.content.pm.PackageManager.ResolveInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION")
            packageManager.queryIntentActivities(launch, 0)
        }
        val apps = resolved.mapNotNull { info ->
            val app = info.activityInfo?.applicationInfo ?: return@mapNotNull null
            if (app.packageName == packageName) null else app to (info.loadLabel(packageManager)?.toString() ?: app.packageName)
        }.distinctBy { it.first.packageName }
        val hasAccess = MobileDataUsageStats.hasUsageAccess(this)
        val saverStart = prefs.getLong(MobileDataGuardService.KEY_DATA_SAVER_STARTED_AT, 0L)
        val saverEnd = if (prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false)) System.currentTimeMillis() else prefs.getLong(MobileDataGuardService.KEY_DATA_SAVER_STOPPED_AT, 0L).takeIf { it > 0L } ?: System.currentTimeMillis()
        Thread({
            val loaded = apps.map { (app, name) ->
                val totals = if (hasAccess) MobileDataUsageStats.currentMonth(this, app.uid) else null
                val foreground = if (hasAccess) MobileDataUsageStats.foregroundTimeBetween(this, app.packageName, monthStart(), System.currentTimeMillis()) else null
                val peak = if (hasAccess) MobileDataUsageStats.largestMobileUsagePeriod(this, app.uid) else null
                val baseline = if (hasAccess && saverStart > 7L * DAY_MS) MobileDataUsageStats.usageBetween(this, app.uid, saverStart - 7L * DAY_MS, saverStart)?.total else null
                val actual = if (hasAccess && saverStart > 0L && saverEnd >= saverStart) MobileDataUsageStats.usageBetween(this, app.uid, saverStart, saverEnd)?.total else null
                val expectedWithoutSaver = if (baseline != null) {
                    val elapsedDays = (saverEnd - saverStart).coerceAtLeast(0L).toDouble() / DAY_MS
                    (baseline.toDouble() / 7.0 * elapsedDays).toLong().coerceAtLeast(0L)
                } else null
                val sessionSaved = if (expectedWithoutSaver != null && actual != null) (expectedWithoutSaver - actual).coerceAtLeast(0L) else null
                val cumulativeKey = "visual_data_saver_total_${app.packageName}"
                val finalizedKey = "visual_data_saver_finalized_${saverStart}_${app.packageName}"
                var cumulative = prefs.getLong(cumulativeKey, 0L)
                if (sessionSaved != null && saverStart > 0L && saverEnd > saverStart &&
                    !prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false) &&
                    !prefs.getBoolean(finalizedKey, false)
                ) {
                    cumulative += sessionSaved
                    prefs.edit().putLong(cumulativeKey, cumulative).putBoolean(finalizedKey, true).apply()
                }
                val saved = if (sessionSaved != null && prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false)) cumulative + sessionSaved else cumulative.takeIf { it > 0L } ?: sessionSaved
                Entry(app, name, totals, foreground, peak, expectedWithoutSaver, actual, saved)
            }
            runOnUiThread {
                if (token != generation || isFinishing) return@runOnUiThread
                totalSaved.text = if (loaded.any { it.savedBytes != null }) MobileDataUsageStats.format(loaded.mapNotNull { it.savedBytes }.sum()) else "Baseline collecting"
                status.text = when {
                    !hasAccess -> "Grant Android Usage access to view app traffic and foreground duration."
                    !prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false) -> "Turn on Firewall protection to enforce foreground-only routing."
                    prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false) && !isAppMonitorEnabled() -> "App monitoring is off. Saver cannot identify foreground apps."
                    prefs.getBoolean(MobileDataGuardService.KEY_DATA_SAVER_ENABLED, false) -> "Foreground-only routing is active. Background traffic is blocked for apps not currently in use."
                    else -> "Saver is off. Activate it to begin a seven-day comparison baseline."
                }
                renderRows(loaded)
            }
        }, "visual-data-saver").start()
    }

    private fun renderRows(entries: List<Entry>) {
        content.findViewWithTag<LinearLayout>("data-saver-rows")?.let { content.removeView(it) }
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; tag = "data-saver-rows" }
        val sorted = when (sortMode) {
            "mobile" -> entries.sortedByDescending { it.totals?.mobileTotal ?: -1L }
            "time" -> entries.sortedByDescending { it.foregroundMs ?: -1L }
            "name" -> entries.sortedBy { it.name.lowercase(Locale.ROOT) }
            else -> entries.sortedByDescending { it.savedBytes ?: -1L }
        }
        val maxWithoutSaver = entries.maxOfOrNull { it.withoutSaverBytes ?: 0L }?.coerceAtLeast(1L) ?: 1L
        val maxWithSaver = entries.maxOfOrNull { it.withSaverBytes ?: 0L }?.coerceAtLeast(1L) ?: 1L
        sorted.forEach { entry ->
            val card = glassCard()
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL }
            val icon = android.widget.ImageView(this).apply { setImageDrawable(entry.app.loadIcon(packageManager)); scaleType = android.widget.ImageView.ScaleType.FIT_CENTER }
            row.addView(icon, LinearLayout.LayoutParams(dp(42), dp(42)))
            row.addView(label(entry.name, 14f, Color.WHITE, true).apply { setPadding(dp(10), 0, 0, 0) }, LinearLayout.LayoutParams(0, -2, 1f))
            card.addView(row)
            val totals = entry.totals
            card.addView(label("↓ ${MobileDataUsageStats.format(totals?.mobileRx ?: 0L)}   ↑ ${MobileDataUsageStats.format(totals?.mobileTx ?: 0L)}   ·   ${MobileDataUsageStats.format(totals?.total ?: 0L)} total", 11f, 0xFFB7D9C7.toInt()).apply { setPadding(0, dp(7), 0, dp(3)) })
            card.addView(label("Foreground ${entry.foregroundMs?.let { formatDuration(it) } ?: "—"}   ·   this month", 11f, 0xFFB7D9C7.toInt()))
            val peak = entry.peak
            val peakText = if (peak != null && peak.bytes > 0L) {
                val fmt = SimpleDateFormat("d MMM, HH:mm", Locale.getDefault())
                "${fmt.format(Date(peak.start))} – ${fmt.format(Date(peak.end))} · ${formatDuration((peak.end - peak.start).coerceAtLeast(0L))} · ${MobileDataUsageStats.format(peak.bytes)}"
            } else "No recorded mobile-traffic period"
            card.addView(label("Peak window · " + peakText, 10f, 0xFF9CCBB0.toInt()))
            card.addView(label("Estimated saved  ${entry.savedBytes?.let { MobileDataUsageStats.format(it) } ?: "—"}", 12f, 0xFF8CF5B4.toInt(), true).apply { setPadding(0, dp(5), 0, dp(4)) })
            card.addView(progressBar(((entry.withoutSaverBytes ?: 0L).toDouble() / maxWithoutSaver * 100).toInt(), 0xFFB6F4D0.toInt(), "Pale green: estimated usage without saver"))
            card.addView(progressBar(((entry.withSaverBytes ?: 0L).toDouble() / maxWithSaver * 100).toInt(), 0xFF00D878.toInt(), "Bright green: recorded usage with saver"))
            list.addView(card, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(8) })
        }
        content.addView(list)
    }

    private fun showSortMenu() {
        val menu = PopupMenu(this, sortButton)
        listOf("saved" to "Estimated saved", "mobile" to "Mobile data", "time" to "Foreground time", "name" to "App name").forEach { (key, title) ->
            menu.menu.add(title).setOnMenuItemClickListener {
                sortMode = key; uiPrefs.edit().putString("sort", key).apply()
                sortButton.text = "Sort · $title"; loadApps(); true
            }
        }
        sortButton.text = "Sort · " + when (sortMode) { "mobile" -> "Mobile data"; "time" -> "Foreground time"; "name" -> "App name"; else -> "Estimated saved" }
        menu.show()
    }

    private fun isAppMonitorEnabled(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
        return enabled.split(':').any {
            val component = ComponentName.unflattenFromString(it)
            component?.packageName == packageName &&
                component.className == MobileDataGuardAppMonitorService::class.java.name
        }
    }
    private fun reconfigureVpn() {
        if (prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)) {
            val intent = Intent(this, MobileDataGuardService::class.java).setAction(MobileDataGuardService.ACTION_RECONFIGURE_IF_NEEDED)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent) else startService(intent)
        }
    }
    private fun monthStart(): Long = java.util.Calendar.getInstance().apply {
        set(java.util.Calendar.DAY_OF_MONTH, 1); set(java.util.Calendar.HOUR_OF_DAY, 0)
        set(java.util.Calendar.MINUTE, 0); set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0)
    }.timeInMillis
    private fun formatDuration(ms: Long): String {
        val minutes = (ms / 60_000L).coerceAtLeast(0L); val hours = minutes / 60L; val rest = minutes % 60L
        return if (hours > 0) "${hours}h ${rest}m" else "${minutes}m"
    }
    private fun progressBar(value: Int, color: Int, description: String) = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
        contentDescription = description
        max = 100; progress = value.coerceIn(0, 100)
        progressTintList = android.content.res.ColorStateList.valueOf(color)
        progressBackgroundTintList = android.content.res.ColorStateList.valueOf(0x3344AA77); minimumHeight = dp(5)
    }
    private fun colorDot(color: Int) = View(this).apply {
        background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(color) }
        layoutParams = LinearLayout.LayoutParams(dp(9), dp(9))
    }
    private fun glassCard() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; setPadding(dp(13), dp(12), dp(13), dp(12))
        background = rounded(0x2AFFFFFF, 0x668CF5B4.toInt())
    }
    private fun rounded(fill: Int, stroke: Int) = GradientDrawable().apply { setColor(fill); cornerRadius = dp(17).toFloat(); setStroke(dp(1), stroke) }
    private fun label(value: String, size: Float, color: Int, bold: Boolean = false) = TextView(this).apply {
        text = value; textSize = size; setTextColor(color); if (bold) typeface = Typeface.DEFAULT_BOLD
    }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    companion object { private const val DAY_MS = 86_400_000L }
}