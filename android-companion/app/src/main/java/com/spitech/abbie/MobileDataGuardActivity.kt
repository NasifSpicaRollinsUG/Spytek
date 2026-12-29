package com.spitech.abbie

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.view.View
import android.provider.Settings
import android.widget.Button
import android.widget.Switch
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.graphics.Color
import android.graphics.Typeface

class MobileDataGuardActivity : Activity() {
    private val prefs by lazy { getSharedPreferences(MobileDataGuardService.PREFS, MODE_PRIVATE) }
    private lateinit var status: TextView
    private lateinit var appList: LinearLayout
    private var protectionControl: Switch? = null
    private var updatingProtectionControl = false
    private var quotaResumeButton: Button? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATIONS)
        }
    }

    override fun onResume() {
        super.onResume()
        if (::status.isInitialized) {
            updateStatus()
            populateApps()
        }
    }

    private fun render() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(20))
            setBackgroundColor(Color.rgb(10, 12, 24))
        }
        val scroll = ScrollView(this)
        val content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val title = TextView(this).apply {
            text = "MOBILE DATA GUARD"
            textSize = 22f
            setTextColor(Color.WHITE)
            typeface = Typeface.DEFAULT_BOLD
        }
        content.addView(title)
        status = TextView(this).apply {
            textSize = 14f
            setTextColor(Color.rgb(190, 196, 216))
            setPadding(0, dp(12), 0, dp(12))
        }
        content.addView(status)
        val usageCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(Color.rgb(24, 29, 48))
                cornerRadius = dp(18).toFloat()
                setStroke(dp(1), Color.rgb(65, 76, 105))
            }
        }
        usageCard.addView(TextView(this).apply {
            text = "ACCUMULATED MOBILE DATA"
            textSize = 12f
            setTextColor(Color.rgb(155, 177, 255))
            typeface = Typeface.DEFAULT_BOLD
        })
        usageCard.addView(TextView(this).apply {
            text = FloatingAuraDataPlan.appUsageSummary(this@MobileDataGuardActivity)
            textSize = 14f
            setTextColor(Color.WHITE)
            setPadding(0, dp(8), 0, dp(2))
        })
        content.addView(usageCard, LinearLayout.LayoutParams(-1, -2).apply {
            bottomMargin = dp(16)
        })
        val explanation = TextView(this).apply {
            text = "Hybrid firewall\nApps you approve normally bypass Abbie's local VPN; other app internet is blocked. When the data end limit is reached, Abbie overrides the allow-list and pauses all third-party app internet until you Resume or the next plan cycle. The VPN can affect both cellular and Wi-Fi. No traffic is sent to Spi_tech."
            textSize = 14f
            setTextColor(Color.rgb(210, 214, 230))
            setPadding(0, 0, 0, dp(16))
        }
        content.addView(explanation)
        content.addView(TextView(this).apply {
            text = FloatingAuraDataPlan.settingsSummary(this@MobileDataGuardActivity)
            textSize = 13f
            setTextColor(Color.rgb(210, 214, 230))
            setPadding(0, 0, 0, dp(10))
        })
        content.addView(Button(this).apply {
            text = "CONFIGURE MONTHLY DATA PLAN & LIMITS"
            setOnClickListener {
                getSharedPreferences("MainActivity_preferences", MODE_PRIVATE).edit()
                    .putString("abbie_settings_category", "floating")
                    .apply()
                startActivity(
                    Intent(this@MobileDataGuardActivity, MainActivity::class.java)
                        .putExtra(MainActivity.EXTRA_OPEN_SETTINGS, true)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                )
            }
        })
        content.addView(Button(this).apply {
            text = if (MobileDataUsageStats.hasUsageAccess(this@MobileDataGuardActivity)) "Usage access · ENABLED" else "Grant usage access"
            setOnClickListener { startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) }
        })
        content.addView(Button(this).apply {
            text = "Enable app approval monitoring"
            setOnClickListener { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        })
        val protectionRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(0, dp(8), 0, dp(8))
        }
        protectionRow.addView(TextView(this).apply {
            text = "Firewall protection"
            textSize = 15f
            setTextColor(Color.WHITE)
            typeface = Typeface.DEFAULT_BOLD
        }, LinearLayout.LayoutParams(0, -2, 1f))
        val protectionSwitch = Switch(this).apply {
            isChecked = prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)
            setOnCheckedChangeListener { _, enabled ->
                if (!updatingProtectionControl) {
                    if (enabled) requestEnable() else if (prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)) {
                        setProtectionChecked(true)
                        updateStatus("The end limit is holding internet paused. Use Resume data to override it.")
                    } else stopFirewall()
                }
            }
        }
        protectionControl = protectionSwitch
        protectionRow.addView(protectionSwitch)
        content.addView(protectionRow)
        val emergency = TextView(this).apply {
            text = "Emergency restore internet  ›"
            textSize = 12f
            setTextColor(Color.rgb(255, 190, 150))
            setPadding(0, dp(12), 0, dp(12))
            isFocusable = true
            isClickable = true
            setOnClickListener {
                if (prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)) MobileDataQuotaGuard.resume(this@MobileDataGuardActivity)
                else stopFirewall()
                protectionSwitch.isChecked = false
                updateStatus()
            }
        }
        content.addView(emergency)
        quotaResumeButton = Button(this).apply {
            text = "RESUME DATA · OVERRIDE UNTIL NEXT CYCLE"
            visibility = View.GONE
            setOnClickListener {
                MobileDataQuotaGuard.resume(this@MobileDataGuardActivity)
                updateStatus("Internet resumed. The end-limit stop is overridden until the next plan cycle.")
            }
        }
        content.addView(quotaResumeButton)
        val heading = TextView(this).apply {
            text = "APP ALLOW-LIST"
            textSize = 16f
            setTextColor(Color.WHITE)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, dp(22), 0, dp(8))
        }
        content.addView(heading)
        val hint = TextView(this).apply {
            text = "Tick only apps that should keep internet access while protection is active. Changes apply immediately when the firewall is running."
            textSize = 12f
            setTextColor(Color.LTGRAY)
        }
        content.addView(hint)
        appList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        content.addView(appList)
        scroll.addView(content)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        updateStatus()
    }

    private fun populateApps() {
        appList.removeAllViews()
        val launchIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val apps = if (Build.VERSION.SDK_INT >= 33) {
            packageManager.queryIntentActivities(launchIntent, PackageManager.ResolveInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION") packageManager.queryIntentActivities(launchIntent, 0)
        }.mapNotNull { info ->
            val app = info.activityInfo?.applicationInfo ?: return@mapNotNull null
            if (app.packageName == packageName) return@mapNotNull null
            app to (info.loadLabel(packageManager)?.toString() ?: app.packageName)
        }.distinctBy { it.first.packageName }.sortedBy { it.second.lowercase() }

        val allowed = prefs.getStringSet(MobileDataGuardService.KEY_ALLOWED_PACKAGES, emptySet()).orEmpty().toMutableSet()
        val decided = prefs.getStringSet(MobileDataGuardService.KEY_DECIDED_PACKAGES, emptySet()).orEmpty()
        apps.forEach { (app, label) ->
            val check = CheckBox(this).apply {
                text = "$label · " + if (app.packageName in allowed) {
                    if (prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)) "SAVED ALLOW · PAUSED BY DATA LIMIT" else "ALLOWED"
                } else if (app.packageName in decided) "BLOCKED" else "ASK ON FIRST USE"
                textSize = 14f
                setTextColor(Color.WHITE)
                setCompoundDrawablesWithIntrinsicBounds(app.loadIcon(packageManager), null, null, null)
                compoundDrawablePadding = dp(10)
                isChecked = allowed.contains(app.packageName)
                setOnCheckedChangeListener { _, checked ->
                    if (checked) allowed.add(app.packageName) else allowed.remove(app.packageName)
                    val decisions = prefs.getStringSet(MobileDataGuardService.KEY_DECIDED_PACKAGES, emptySet())
                        .orEmpty().toMutableSet().apply { add(app.packageName) }
                    prefs.edit()
                        .putStringSet(MobileDataGuardService.KEY_ALLOWED_PACKAGES, allowed.toSet())
                        .putStringSet(MobileDataGuardService.KEY_DECIDED_PACKAGES, decisions)
                        .apply()
                    text = "$label · " + if (checked) {
                        if (prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)) "SAVED ALLOW · PAUSED BY DATA LIMIT" else "ALLOWED"
                    } else "BLOCKED"
                    if (prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)) {
                        val intent = Intent(this@MobileDataGuardActivity, MobileDataGuardService::class.java)
                            .setAction(MobileDataGuardService.ACTION_RECONFIGURE_IF_NEEDED)
                        startServiceCompat(intent)
                    }
                }
            }
            val card = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            card.addView(check)
            val usageText = TextView(this).apply {
                text = "Loading this month's data usage…"
                textSize = 11f
                setTextColor(Color.rgb(175, 190, 210))
                setPadding(dp(42), 0, 0, dp(8))
            }
            card.addView(usageText)
            // NetworkStatsManager queries are blocking and must not run on Android's UI thread.
            Thread({
                val hasAccess = MobileDataUsageStats.hasUsageAccess(this@MobileDataGuardActivity)
                val usage = if (hasAccess) MobileDataUsageStats.currentMonth(this@MobileDataGuardActivity, app.uid) else null
                val summary = when {
                    !hasAccess -> "Grant Usage access to see this app's totals"
                    usage == null -> "Usage totals unavailable from Android"
                    else -> "Mobile: ↓ " + MobileDataUsageStats.format(usage.mobileRx) +
                        " ↑ " + MobileDataUsageStats.format(usage.mobileTx) +
                        " · Total " + MobileDataUsageStats.format(usage.mobileTotal) +
                        "\nWi-Fi: ↓ " + MobileDataUsageStats.format(usage.wifiRx) +
                        " ↑ " + MobileDataUsageStats.format(usage.wifiTx) +
                        " · Total " + MobileDataUsageStats.format(usage.wifiTotal) +
                        "\nCombined: " + MobileDataUsageStats.format(usage.total)
                }
                runOnUiThread {
                    if (usageText.parent != null) usageText.text = summary
                }
            }, "app-usage-query").start()
            appList.addView(card)
        }
    }

    private fun setProtectionChecked(checked: Boolean) {
        updatingProtectionControl = true
        protectionControl?.isChecked = checked
        updatingProtectionControl = false
    }

    private fun requestEnable() {
        val prepare = VpnService.prepare(this)
        if (prepare != null) startActivityForResult(prepare, REQUEST_VPN)
        else enableFirewall()
    }

    @Deprecated("Android VPN consent callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_VPN) {
            if (resultCode == RESULT_OK) enableFirewall()
            else {
                setProtectionChecked(false)
                updateStatus("VPN permission was not granted. Firewall remains OFF.")
            }
        }
    }

    private fun enableFirewall() {
        prefs.edit().remove(MobileDataGuardService.KEY_ERROR).apply()
        val intent = Intent(this, MobileDataGuardService::class.java)
            .setAction(MobileDataGuardService.ACTION_ENABLE)
        startServiceCompat(intent)
        setProtectionChecked(true)
        updateStatus("Starting firewall…")
    }

    private fun stopFirewall() {
        val intent = Intent(this, MobileDataGuardService::class.java)
            .setAction(MobileDataGuardService.ACTION_STOP)
        startServiceCompat(intent)
        prefs.edit().putBoolean(MobileDataGuardService.KEY_ENABLED, false).remove(MobileDataGuardService.KEY_ERROR).apply()
        setProtectionChecked(false)
        updateStatus("Firewall stopped. Apps can use the normal internet connection.")
    }

    private fun startServiceCompat(intent: Intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent) else startService(intent)
    }

    private fun updateStatus(message: String? = null) {
        if (!::status.isInitialized) return
        val error = prefs.getString(MobileDataGuardService.KEY_ERROR, null)
        val active = prefs.getBoolean(MobileDataGuardService.KEY_ENABLED, false)
        val quotaBlocked = prefs.getBoolean(MobileDataGuardService.KEY_QUOTA_BLOCKED, false)
        quotaResumeButton?.visibility = if (quotaBlocked) android.view.View.VISIBLE else android.view.View.GONE
        if (quotaBlocked && active) setProtectionChecked(true)
        status.text = message ?: when {
            quotaBlocked && !error.isNullOrBlank() -> "END LIMIT PENDING · Firewall needs attention: $error"
            quotaBlocked && !active -> "END LIMIT PENDING · Turn on Firewall protection and approve Abbie VPN access; app internet may not yet be paused."
            quotaBlocked -> "END LIMIT ACTIVE · App internet is paused until you choose Resume."
            !error.isNullOrBlank() -> "FIREWALL STOPPED · $error"
            active -> "PROTECTION ACTIVE · Unapproved apps are blocked."
            else -> "PROTECTION OFF · All apps use the normal connection."
        }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    companion object {
        private const val REQUEST_VPN = 731
        private const val REQUEST_NOTIFICATIONS = 732
    }
}
