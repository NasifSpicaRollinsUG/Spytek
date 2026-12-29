package com.spitech.abbie

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.net.Uri
import android.provider.Settings

/**
 * Central inventory of Android capabilities. This is deliberately a capability
 * map, not a request-everything permission grabber: each feature is enabled only
 * when its Android permission/role is actually required and the owner chooses it.
 */
object CapabilityRegistry {
    enum class State { GRANTED, NEEDS_PERMISSION, SETTINGS_REQUIRED }

    data class Capability(
        val id: String,
        val title: String,
        val description: String,
        val state: State,
        val actionLabel: String,
        val intent: Intent? = null,
        val permission: String? = null
    )

    fun snapshot(context: Context): List<Capability> {
        fun runtime(id: String, title: String, description: String, permission: String) =
            Capability(
                id, title, description,
                if (context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) State.GRANTED else State.NEEDS_PERMISSION,
                "Allow", permission = permission
            )

        fun special(id: String, title: String, description: String, granted: Boolean, label: String, intent: Intent) =
            Capability(id, title, description, if (granted) State.GRANTED else State.SETTINGS_REQUIRED, label, intent)

        val notificationAccess = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
            ?.let { it.split(":").any { item -> item.contains(context.packageName) } } == true
        val accessibilityAccess = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
            ?.let { it.split(":").any { item -> item.contains(context.packageName) } } == true
        val overlayAllowed = Settings.canDrawOverlays(context)
        val batteryExempt = (context.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager)
            .isIgnoringBatteryOptimizations(context.packageName)
        val notificationPermission = if (Build.VERSION.SDK_INT < 33) null else Manifest.permission.POST_NOTIFICATIONS
        val notificationPermissionGranted = notificationPermission == null ||
            context.checkSelfPermission(notificationPermission) == PackageManager.PERMISSION_GRANTED

        return listOf(
            Capability(
                "notification_display", "Display notifications",
                "Allows the floating aura's hide, restore and stop actions to remain available in the notification shade.",
                if (notificationPermissionGranted) State.GRANTED else State.NEEDS_PERMISSION,
                "Allow", permission = notificationPermission
            ),
            runtime("phone_state", "Cellular signal", "Read signal strength for the Floating Aura signal hand.", Manifest.permission.READ_PHONE_STATE),
            runtime("location", "Bluetooth discovery", "Android 10 and earlier require location permission to discover nearby Bluetooth devices. Abbie does not use this for location tracking.", Manifest.permission.ACCESS_FINE_LOCATION),
            runtime("camera", "Flashlight detection", "Detect when the phone flashlight is switched on or off for optional device announcements. Abbie does not capture photos or video.", Manifest.permission.CAMERA),
            special("notifications", "Notification access", "Allow Abbie to announce app names and alert types. Notification message content is not read.", notificationAccess, "Open settings", Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)),
            special("accessibility", "Accessibility", "Optional: enables Abbie's lock-screen workflow. It does not bypass your PIN, password or biometrics.", accessibilityAccess, "Open settings", Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)),
            special("overlay", "Display over other apps", "Show Abbie's Floating Aura controls when requested.", overlayAllowed, "Open settings", Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}"))),
            special("battery", "Background operation", "Battery optimization may affect background availability; Android may still stop services.", batteryExempt, "Open settings", Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)),
        )
    }
}
