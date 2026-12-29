package com.spitech.abbie

import android.app.Activity
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import java.io.File
import java.io.FileOutputStream

/**
 * Per-category, offline voice-clip manager. Imported audio is copied into private app storage;
 * no external storage permission or persistent document grant is required.
 */
class NotificationSoundSettingsActivity : Activity() {
    private data class Category(val key: String, val title: String, val detail: String)
    private val categories = listOf(
        Category("messages_social", "Messages & social apps", "Incoming message and social-app alerts."),
        Category("email_events", "Email & calendar", "New email and calendar reminders."),
        Category("system_other", "System & other apps", "Downloads, app updates and general system alerts."),
        Category("battery_low", "Low battery", "Low-battery and battery milestone warnings."),
        Category("charging", "Charging & unplugged", "Charger connected, disconnected and charge milestones."),
        Category("battery_health", "Battery health & temperature", "Overheating and battery-health warnings."),
        Category("alarms_calls", "Alarms & calls", "Alarm notifications and call-related alerts."),
        Category("network", "Network & connectivity", "Wi-Fi, mobile network and Bluetooth changes."),
        Category("hourly", "Hourly greetings", "Abbie's hourly check-ins."),
        Category("welcome", "Welcome announcements", "Welcome and app-open announcements."),
        Category("general", "General announcements", "Any event without a more specific category.")
    )
    private val prefs by lazy { getSharedPreferences(PREFS, MODE_PRIVATE) }
    private var player: MediaPlayer? = null
    private var pendingCategory: String? = null
    private lateinit var content: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(18), dp(18), dp(24))
            background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(0xF20B211A.toInt(), 0xE90A1713.toInt())
            )
        }
        val title = TextView(this).apply {
            text = "Notification voice library"
            textSize = 23f
            setTextColor(Color.WHITE)
            typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD)
        }
        root.addView(title)
        root.addView(TextView(this).apply {
            text = "Import a recorded voice clip for each category. Clips are stored privately and play offline; Android Text-to-Speech is not used."
            textSize = 13f
            setTextColor(0xFFB7D2C5.toInt())
            setPadding(0, dp(7), 0, dp(14))
        })
        val enabled = android.widget.Switch(this).apply {
            text = "Use my recorded voice clips"
            setTextColor(Color.WHITE)
            isChecked = prefs.getBoolean(KEY_ENABLED, true)
            setOnCheckedChangeListener { _, checked -> prefs.edit().putBoolean(KEY_ENABLED, checked).apply() }
        }
        root.addView(enabled)
        val scroll = ScrollView(this).apply { clipToPadding = false }
        content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        scroll.addView(content)
        categories.forEach { category -> addCategory(category) }
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        val close = Button(this).apply {
            text = "Done"
            setTextColor(0xFF063B28.toInt())
            setBackgroundColor(0xFF69E6B2.toInt())
            setOnClickListener { finish() }
        }
        root.addView(close, LinearLayout.LayoutParams(-1, dp(48)).apply { topMargin = dp(12) })
        setContentView(root)
    }

    private fun addCategory(category: Category) {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(13), dp(14), dp(13))
            background = GradientDrawable().apply {
                setColor(0x3028A878)
                setStroke(dp(1), 0x665CE6AD)
                cornerRadius = dp(18).toFloat()
            }
        }
        val heading = TextView(this).apply {
            text = category.title
            textSize = 16f
            setTextColor(Color.WHITE)
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
        card.addView(heading)
        card.addView(TextView(this).apply {
            text = category.detail
            textSize = 12f
            setTextColor(0xFFB7D2C5.toInt())
            setPadding(0, dp(3), 0, dp(8))
        })
        val selected = TextView(this).apply {
            textSize = 12f
            setTextColor(0xFF83E8BB.toInt())
        }
        fun refresh() {
            val file = clipFile(category.key)
            selected.text = if (file.isFile) "Assigned: ${file.name}" else "No custom clip · default sound cue will be used"
        }
        refresh()
        card.addView(selected)
        val actions = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        actions.addView(actionButton("Import") { chooseClip(category.key) }, LinearLayout.LayoutParams(0, dp(42), 1f))
        actions.addView(actionButton("Preview") {
            val file = clipFile(category.key)
            if (file.isFile) play(file) else toast("Import a recording for this category first.")
        }, LinearLayout.LayoutParams(0, dp(42), 1f).apply { leftMargin = dp(6) })
        actions.addView(actionButton("Reset") {
            clipFile(category.key).delete()
            refresh()
            toast("Default sound restored.")
        }, LinearLayout.LayoutParams(0, dp(42), 1f).apply { leftMargin = dp(6) })
        card.addView(actions)
        content.addView(card, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(10) })
    }

    private fun actionButton(label: String, action: () -> Unit) = Button(this).apply {
        text = label
        textSize = 12f
        setTextColor(0xFFBFFFE0.toInt())
        background = GradientDrawable().apply {
            setColor(0x4435C98A)
            setStroke(dp(1), 0x885CE6AD.toInt())
            cornerRadius = dp(12).toFloat()
        }
        setOnClickListener { action() }
    }

    private fun chooseClip(category: String) {
        pendingCategory = category
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "audio/*"
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        @Suppress("DEPRECATION")
        startActivityForResult(intent, REQUEST_AUDIO)
    }

    @Deprecated("Uses the platform document picker for broad Android compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_AUDIO || resultCode != RESULT_OK) return
        val uri = data?.data ?: return
        val category = pendingCategory ?: return
        pendingCategory = null
        try {
            val target = clipFile(category)
            contentResolver.openInputStream(uri).use { input ->
                requireNotNull(input) { "Android could not open this audio file." }
                FileOutputStream(target).use { output ->
                    val buffer = ByteArray(16 * 1024)
                    var total = 0L
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        require(total <= MAX_BYTES) { "Choose an audio file smaller than 20 MB." }
                        output.write(buffer, 0, count)
                    }
                }
            }
            prefs.edit().putString(keyFor(category), target.name).apply()
            recreate()
            toast("Voice clip imported and assigned.")
        } catch (error: Exception) {
            clipFile(category).delete()
            toast(error.message ?: "Could not import this recording.")
        }
    }

    private fun play(file: File) {
        stopPlayer()
        try {
            player = MediaPlayer().apply {
                setAudioAttributes(AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build())
                setDataSource(file.absolutePath)
                setOnCompletionListener { stopPlayer() }
                setOnErrorListener { _, _, _ -> stopPlayer(); toast("This audio file could not be played."); true }
                prepare()
                start()
            }
        } catch (_: Exception) {
            stopPlayer()
            toast("This audio file could not be played.")
        }
    }

    private fun stopPlayer() {
        try { player?.stop() } catch (_: Exception) {}
        try { player?.release() } catch (_: Exception) {}
        player = null
    }

    override fun onDestroy() {
        stopPlayer()
        super.onDestroy()
    }

    private fun clipFile(category: String) = File(filesDir, "notification_voice_${category}.audio")
    private fun keyFor(category: String) = "notification_voice_${category}"
    private fun toast(message: String) = android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_SHORT).show()
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    companion object {
        const val PREFS = "MainActivity_preferences"
        const val KEY_ENABLED = "recorded_notification_voices_enabled"
        const val REQUEST_AUDIO = 7214
        const val MAX_BYTES = 20L * 1024L * 1024L

        fun playForCategory(context: android.content.Context, category: String): Boolean {
            val prefs = context.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE)
            if (!prefs.getBoolean(KEY_ENABLED, true)) return false
            val key = when {
                category.contains("battery_health") || category.contains("temperature") -> "battery_health"
                category.contains("battery") && (category.contains("low") || category.contains("milestone")) -> "battery_low"
                category.contains("charg") || category.contains("unplug") -> "charging"
                category.contains("alarm") || category.contains("call") -> "alarms_calls"
                category.contains("message") || category.contains("social") -> "messages_social"
                category.contains("email") || category.contains("calendar") || category.contains("event") -> "email_events"
                category.contains("network") || category.contains("wifi") || category.contains("bluetooth") -> "network"
                category.contains("hourly") -> "hourly"
                category.contains("welcome") || category.contains("unlock") || category.contains("app_open") -> "welcome"
                category.contains("system") || category.contains("download") -> "system_other"
                else -> category
            }
            val file = File(context.filesDir, "notification_voice_${key}.audio")
            if (!file.isFile || file.length() <= 0L) return false
            return try {
                val attributes = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
                val media = MediaPlayer()
                media.setAudioAttributes(attributes)
                media.setDataSource(file.absolutePath)
                media.setOnCompletionListener { it.release() }
                media.setOnErrorListener { failedPlayer, _, _ -> failedPlayer.release(); true }
                media.prepare()
                media.start()
                true
            } catch (_: Exception) { false }
        }
    }
}
