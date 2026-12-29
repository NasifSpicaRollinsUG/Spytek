package com.spitech.abbie.ui.design

import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.Color
import android.app.WallpaperManager
import android.os.Build
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.view.Gravity

/**
 * Shared visual language for Abbie.
 *
 * Keep palette decisions here so screens and native components can share the
 * same graphite, teal, silver and slate foundation. Legacy theme identifiers
 * are normalised at the boundary to avoid breaking existing installations.
 */
internal object AbbieDesignSystem {
    private data class Palette(
        val background: Int,
        val surface: Int,
        val tile: Int,
        val text: Int,
        val muted: Int,
        val accent: Int,
        val accentSecondary: Int,
        val border: Int,
        val heroStart: Int,
        val heroEnd: Int
    )

    private val hybrid = Palette(
        background = 0xFF0B1217.toInt(),
        surface = Color.TRANSPARENT,
        tile = Color.TRANSPARENT,
        text = 0xFFF0F6F6.toInt(),
        muted = 0xFF9DAFB5.toInt(),
        accent = 0xFF65DCC8.toInt(),
        accentSecondary = 0xFF9BC9CE.toInt(),
        border = 0x665D9A98.toInt(),
        heroStart = 0xFF245A58.toInt(),
        heroEnd = 0xFF142B35.toInt()
    )

    private val professional = Palette(
        background = 0xFF101820.toInt(),
        surface = Color.TRANSPARENT,
        tile = Color.TRANSPARENT,
        text = 0xFFEAF0F3.toInt(),
        muted = 0xFFA5B2BB.toInt(),
        accent = 0xFF83C8C0.toInt(),
        accentSecondary = 0xFFB3C4CC.toInt(),
        border = 0x665D8588.toInt(),
        heroStart = 0xFF34565A.toInt(),
        heroEnd = 0xFF1A2A36.toInt()
    )

    private val dark = Palette(
        background = 0xFF090D12.toInt(),
        surface = Color.TRANSPARENT,
        tile = Color.TRANSPARENT,
        text = 0xFFF0F2F4.toInt(),
        muted = 0xFFA3ADB7.toInt(),
        accent = 0xFFB9C5D0.toInt(),
        accentSecondary = 0xFF8295A5.toInt(),
        border = 0x667E8D9B.toInt(),
        heroStart = 0xFF394957.toInt(),
        heroEnd = 0xFF151E28.toInt()
    )

    private val samsung = Palette(
        background = 0xFF0D1520.toInt(),
        surface = Color.TRANSPARENT,
        tile = Color.TRANSPARENT,
        text = 0xFFF0F6FC.toInt(),
        muted = 0xFFA6B8CA.toInt(),
        accent = 0xFF86CBFF.toInt(),
        accentSecondary = 0xFF71D8D0.toInt(),
        border = 0x6673A9C7.toInt(),
        heroStart = 0xFF285B78.toInt(),
        heroEnd = 0xFF172A40.toInt()
    )

    @Volatile private var detectedBackground = hybrid.background
    @Volatile private var adaptive = hybrid.copy(
        background = hybrid.background,
        surface = Color.TRANSPARENT,
        tile = Color.TRANSPARENT
    )

    fun normaliseTheme(theme: String?): String = when (theme?.lowercase()) {
        "adaptive", null -> "adaptive"
        "hybrid", "abbie-bright", "futuristic" -> "hybrid"
        "professional" -> "professional"
        "dark" -> "dark"
        "samsung" -> "samsung"
        else -> "adaptive"
    }

    /** Refresh on launch/resume so a saved theme tracks changes to the supplied background. */
    fun refreshBackgroundPalette(context: Context): Boolean {
        val wallpaper = wallpaperPrimaryColor(context)
        val background = sampleBackgroundColor(context) ?: wallpaper ?: hybrid.background
        val seedHsv = FloatArray(3)
        Color.colorToHSV(background, seedHsv)
        val seed = if (seedHsv[1] >= 0.16f) background else wallpaper ?: hybrid.accent
        val nextAdaptive = buildAdaptivePalette(background, seed)
        val changed = background != detectedBackground || nextAdaptive != adaptive
        detectedBackground = background
        adaptive = nextAdaptive
        return changed
    }

    private fun palette(theme: String): Palette {
        val base = when (normaliseTheme(theme)) {
            "professional" -> professional
            "dark" -> dark
            "samsung" -> samsung
            "adaptive" -> adaptive
            else -> hybrid
        }
        if (normaliseTheme(theme) == "adaptive") return base
        val text = readableTextColor(detectedBackground)
        val muted = readableMutedColor(detectedBackground, text)
        val accent = ensureAccentContrast(base.accent, detectedBackground)
        val secondary = ensureAccentContrast(base.accentSecondary, detectedBackground)
        return base.copy(
            background = detectedBackground,
            surface = Color.TRANSPARENT,
            tile = Color.TRANSPARENT,
            text = text,
            muted = muted,
            accent = accent,
            accentSecondary = secondary,
            border = withAlpha(accent, 0x88),
            heroStart = withAlpha(accent, 0x32),
            heroEnd = withAlpha(secondary, 0x24)
        )
    }

    private fun buildAdaptivePalette(background: Int, seed: Int): Palette {
        val text = readableTextColor(background)
        val muted = readableMutedColor(background, text)
        val accent = accentFor(seed, background, 0f)
        val secondary = accentFor(seed, background, 38f)
        return Palette(
            background = background,
            surface = Color.TRANSPARENT,
            tile = Color.TRANSPARENT,
            text = text,
            muted = muted,
            accent = accent,
            accentSecondary = secondary,
            border = withAlpha(accent, 0x88),
            heroStart = withAlpha(accent, 0x32),
            heroEnd = withAlpha(secondary, 0x24)
        )
    }

    private fun sampleBackgroundColor(context: Context): Int? {
        val imageId = context.resources.getIdentifier("abbie_bg", "drawable", context.packageName)
        if (imageId == 0) return null
        val options = BitmapFactory.Options().apply { inSampleSize = 8 }
        val bitmap = try { BitmapFactory.decodeResource(context.resources, imageId, options) } catch (_: Exception) { null }
            ?: return null
        return try {
            var red = 0L
            var green = 0L
            var blue = 0L
            var count = 0L
            val stepX = (bitmap.width / 12).coerceAtLeast(1)
            val stepY = (bitmap.height / 12).coerceAtLeast(1)
            for (y in 0 until bitmap.height step stepY) {
                for (x in 0 until bitmap.width step stepX) {
                    val pixel = bitmap.getPixel(x, y)
                    red += Color.red(pixel)
                    green += Color.green(pixel)
                    blue += Color.blue(pixel)
                    count++
                }
            }
            if (count == 0L) null else Color.rgb((red / count).toInt(), (green / count).toInt(), (blue / count).toInt())
        } catch (_: Exception) {
            null
        } finally {
            bitmap.recycle()
        }
    }

    @Suppress("DEPRECATION")
    private fun wallpaperPrimaryColor(context: Context): Int? {
        if (Build.VERSION.SDK_INT < 27) return null
        return try {
            WallpaperManager.getInstance(context)
                .getWallpaperColors(WallpaperManager.FLAG_SYSTEM)
                ?.primaryColor
                ?.toArgb()
        } catch (_: Exception) {
            null
        }
    }

    private fun accentFor(seed: Int, background: Int, hueOffset: Float): Int {
        val hsv = FloatArray(3)
        Color.colorToHSV(seed, hsv)
        hsv[0] = (hsv[0] + hueOffset) % 360f
        hsv[1] = maxOf(hsv[1], 0.62f)
        val darkBackground = luminance(background) < 0.42
        val candidates = if (darkBackground) {
            (0..18).map { 0.98f - it * 0.04f }
        } else {
            (0..18).map { 0.30f - it * 0.014f }
        }
        for (value in candidates) {
            hsv[2] = value.coerceIn(0.04f, 1f)
            val candidate = Color.HSVToColor(hsv)
            if (contrastRatio(candidate, background) >= 3.0) return candidate
        }
        return if (darkBackground) Color.WHITE else Color.BLACK
    }

    private fun ensureAccentContrast(seed: Int, background: Int): Int {
        if (contrastRatio(seed, background) >= 3.0) return seed
        val hsv = FloatArray(3)
        Color.colorToHSV(seed, hsv)
        val darkBackground = luminance(background) < 0.42
        val values = if (darkBackground) (0..18).map { 0.98f - it * 0.04f }
            else (0..18).map { 0.30f - it * 0.014f }
        for (value in values) {
            hsv[2] = value.coerceIn(0.04f, 1f)
            val candidate = Color.HSVToColor(hsv)
            if (contrastRatio(candidate, background) >= 3.0) return candidate
        }
        return if (darkBackground) Color.WHITE else Color.BLACK
    }

    internal fun readableTextColor(background: Int): Int =
        if (contrastRatio(Color.WHITE, background) >= contrastRatio(Color.BLACK, background)) Color.WHITE else Color.BLACK

    private fun readableMutedColor(background: Int, foreground: Int): Int {
        val candidate = blend(foreground, background, 0.12f)
        return if (contrastRatio(candidate, background) >= 4.5) candidate else foreground
    }

    internal fun contrastRatio(foreground: Int, background: Int): Double {
        fun channel(value: Int): Double {
            val normalized = value / 255.0
            return if (normalized <= 0.04045) normalized / 12.92
                else Math.pow((normalized + 0.055) / 1.055, 2.4)
        }
        fun luminanceOf(color: Int): Double =
            0.2126 * channel((color shr 16) and 0xFF) +
                0.7152 * channel((color shr 8) and 0xFF) +
                0.0722 * channel(color and 0xFF)
        val first = luminanceOf(foreground)
        val second = luminanceOf(background)
        return (maxOf(first, second) + 0.05) / (minOf(first, second) + 0.05)
    }

    private fun luminance(color: Int): Double {
        fun channel(value: Int): Double {
            val normalized = value / 255.0
            return if (normalized <= 0.04045) normalized / 12.92
                else Math.pow((normalized + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(Color.red(color)) +
            0.7152 * channel(Color.green(color)) +
            0.0722 * channel(Color.blue(color))
    }

    private fun withAlpha(color: Int, alpha: Int): Int =
        (color and 0x00FFFFFF) or ((alpha.coerceIn(0, 255)) shl 24)

    fun color(role: String, theme: String): Int {
        val p = palette(theme)
        return when (role) {
            "background" -> p.background
            "surface" -> p.surface
            "tile" -> p.tile
            "text" -> p.text
            "muted" -> p.muted
            "accent", "violet", "heart" -> p.accent
            "accentSecondary" -> p.accentSecondary
            "border" -> p.border
            "heroStart" -> p.heroStart
            "heroEnd" -> p.heroEnd
            else -> p.accent
        }
    }

    fun pageSurface(context: Context, theme: String): Drawable {
        val preferences = context.getSharedPreferences("MainActivity", Context.MODE_PRIVATE)
        val savedUri = preferences.getString("abbie_background_image_uri", null)
        if (!savedUri.isNullOrBlank()) {
            try {
                val uri = android.net.Uri.parse(savedUri)
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                context.contentResolver.openInputStream(uri)?.use {
                    BitmapFactory.decodeStream(it, null, bounds)
                }
                val targetWidth = context.resources.displayMetrics.widthPixels.coerceAtLeast(1)
                val targetHeight = context.resources.displayMetrics.heightPixels.coerceAtLeast(1)
                var sampleSize = 1
                while (bounds.outWidth / sampleSize > targetWidth * 2 ||
                    bounds.outHeight / sampleSize > targetHeight * 2) {
                    sampleSize *= 2
                }
                val options = BitmapFactory.Options().apply { inSampleSize = sampleSize }
                val bitmap = context.contentResolver.openInputStream(uri)?.use {
                    BitmapFactory.decodeStream(it, null, options)
                }
                if (bitmap != null) {
                    val photo = BitmapDrawable(context.resources, bitmap).apply { gravity = Gravity.FILL }
                    // A light dark veil preserves legibility while leaving the photo visible
                    // through the app's transparent glass cards and controls.
                    return LayerDrawable(arrayOf(photo, ColorDrawable(0x44060D14)))
                }
            } catch (_: Exception) {
                // A removed SD card or revoked document permission falls back safely.
            }
        }
        val imageId = context.resources.getIdentifier("abbie_bg", "drawable", context.packageName)
        val bitmap = if (imageId != 0) {
            try { BitmapFactory.decodeResource(context.resources, imageId) } catch (_: Exception) { null }
        } else null
        if (bitmap == null) return ColorDrawable(color("background", theme))
        return BitmapDrawable(context.resources, bitmap).apply { gravity = Gravity.FILL }
    }

    fun glassSurface(context: Context, theme: String, radiusDp: Float): GradientDrawable {
        val density = context.resources.displayMetrics.density
        return GradientDrawable().apply {
            setColor(Color.TRANSPARENT)
            cornerRadius = radiusDp * density
            setStroke(density.toInt().coerceAtLeast(1), color("border", theme))
        }
    }

    fun heroSurface(context: Context, theme: String, radiusDp: Float): GradientDrawable {
        val density = context.resources.displayMetrics.density
        return GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(color("heroStart", theme), color("heroEnd", theme))
        ).apply {
            cornerRadius = radiusDp * density
            setStroke(density.toInt().coerceAtLeast(1), color("accent", theme))
        }
    }

    fun actionSurface(context: Context, theme: String): GradientDrawable {
        val density = context.resources.displayMetrics.density
        val accent = color("accent", theme)
        val edge = blend(accent, Color.WHITE, 0.12f)
        return GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(withAlpha(accent, 0x18), Color.TRANSPARENT)
        ).apply {
            cornerRadius = 15f * density
            setStroke(density.toInt().coerceAtLeast(1), withAlpha(edge, 0x99))
        }
    }

    fun statusPill(context: Context, theme: String): GradientDrawable {
        val density = context.resources.displayMetrics.density
        return GradientDrawable().apply {
            setColor(Color.TRANSPARENT)
            cornerRadius = 18f * density
            setStroke(density.toInt().coerceAtLeast(1), color("accent", theme))
        }
    }

    private fun blend(from: Int, to: Int, amount: Float): Int {
        val t = amount.coerceIn(0f, 1f)
        val inverse = 1f - t
        return Color.argb(
            (Color.alpha(from) * inverse + Color.alpha(to) * t).toInt(),
            (Color.red(from) * inverse + Color.red(to) * t).toInt(),
            (Color.green(from) * inverse + Color.green(to) * t).toInt(),
            (Color.blue(from) * inverse + Color.blue(to) * t).toInt()
        )
    }
}
