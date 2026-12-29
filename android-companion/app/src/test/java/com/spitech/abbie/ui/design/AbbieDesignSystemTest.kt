package com.spitech.abbie.ui.design

import org.junit.Assert.assertTrue
import org.junit.Test

class AbbieDesignSystemTest {
    @Test
    fun readableForegroundMaintainsAccessibleContrastAcrossBackgrounds() {
        val backgrounds = listOf(
            0xFF000000.toInt(),
            0xFFFFFFFF.toInt(),
            0xFF777777.toInt(),
            0xFFFFD400.toInt(),
            0xFF087E8B.toInt(),
            0xFF8E44AD.toInt(),
            0xFFB7D9F2.toInt(),
            0xFF17324D.toInt()
        )

        backgrounds.forEach { background ->
            val foreground = AbbieDesignSystem.readableTextColor(background)
            assertTrue(
                "Foreground contrast was too low for background #${background.toUInt().toString(16)}",
                AbbieDesignSystem.contrastRatio(foreground, background) >= 4.5
            )
        }
    }

    @Test
    fun contrastCalculationIsSymmetric() {
        val dark = 0xFF101820.toInt()
        val light = 0xFFF0F4F8.toInt()
        val forward = AbbieDesignSystem.contrastRatio(dark, light)
        val reverse = AbbieDesignSystem.contrastRatio(light, dark)
        assertTrue(kotlin.math.abs(forward - reverse) < 0.0001)
    }
}
