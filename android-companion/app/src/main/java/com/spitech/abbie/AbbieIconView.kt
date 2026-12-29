package com.spitech.abbie

import android.content.Context
import android.util.AttributeSet
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.LinearGradient
import android.graphics.RadialGradient
import android.graphics.Shader
import android.view.View

/**
 * Compact, shaded 3D-style object illustrations for Abbie's native UI.
 * Home shortcut artwork is drawn as layered, volumetric forms rather than
 * thin glyphs. The parent tile supplies the coloured circular pedestal.
 */
class AbbieIconView(context: Context, private val kind: String) : View(context) {
    constructor(context: Context) : this(context, "abbie")
    constructor(context: Context, attrs: AttributeSet?) : this(context, "abbie")
    constructor(context: Context, attrs: AttributeSet?, defStyleAttr: Int) : this(context, "abbie")

    private val p = Paint(Paint.ANTI_ALIAS_FLAG)
    private val rect = RectF()
    private val path = Path()
    private val density = resources.displayMetrics.density

    init {
        setLayerType(LAYER_TYPE_SOFTWARE, null)
        contentDescription = when (kind.lowercase()) {
            "home" -> "Three-dimensional isometric home"
            "more" -> "Three-dimensional stacked application tiles"
            "vpn", "commands" -> "Three-dimensional VPN security tunnel"
            "battery" -> "Three-dimensional battery"
            "network" -> "Three-dimensional Wi-Fi router"
            "phone" -> "Three-dimensional smartphone"
            "security" -> "Three-dimensional security shield"
            "spi_tech" -> "Three-dimensional Spi_tech integrated circuit chip"
            "activity" -> "Three-dimensional activity waveform"
            else -> kind
        }
    }

    private fun solid(color: Int, style: Paint.Style = Paint.Style.FILL, width: Float = 1f) {
        p.shader = null
        p.color = color
        p.style = style
        p.strokeWidth = width
        p.strokeCap = Paint.Cap.ROUND
        p.strokeJoin = Paint.Join.ROUND
        p.clearShadowLayer()
    }

    private fun linear(x0: Float, y0: Float, x1: Float, y1: Float, vararg colors: Int) {
        p.shader = LinearGradient(x0, y0, x1, y1, colors, null, Shader.TileMode.CLAMP)
        p.style = Paint.Style.FILL
        p.clearShadowLayer()
    }

    private fun radial(cx: Float, cy: Float, radius: Float, vararg colors: Int) {
        p.shader = RadialGradient(cx, cy, radius, colors, null, Shader.TileMode.CLAMP)
        p.style = Paint.Style.FILL
        p.clearShadowLayer()
    }

    private fun rounded(c: Canvas, l: Float, t: Float, r: Float, b: Float, radius: Float) {
        rect.set(l, t, r, b)
        c.drawRoundRect(rect, radius, radius, p)
    }

    /** Extruded solid: dark offset sidewall, shaded front face, and a fine rim highlight. */
    private fun extruded(c: Canvas, shape: Path, dx: Float, dy: Float, side: Int, top: IntArray) {
        c.save()
        c.translate(dx, dy)
        solid(side)
        c.drawPath(shape, p)
        c.restore()
        linear(12f, 8f, 54f, 58f, *top)
        p.setShadowLayer(2.2f, 0.7f, 2.2f, 0x99000000.toInt())
        c.drawPath(shape, p)
        p.clearShadowLayer()
        solid(0x66FFFFFF, Paint.Style.STROKE, 0.9f)
        c.drawPath(shape, p)
    }

    private fun tube(c: Canvas, shape: Path, width: Float, dark: Int, colors: IntArray) {
        solid(dark, Paint.Style.STROKE, width + 3.2f)
        c.drawPath(shape, p)
        linear(10f, 10f, 52f, 52f, *colors)
        p.style = Paint.Style.STROKE
        p.strokeWidth = width
        p.strokeCap = Paint.Cap.ROUND
        p.strokeJoin = Paint.Join.ROUND
        p.setShadowLayer(2f, 0.5f, 1.5f, 0x99000000.toInt())
        c.drawPath(shape, p)
        p.clearShadowLayer()
        solid(0x99FFFFFF.toInt(), Paint.Style.STROKE, maxOf(0.8f, width * 0.13f))
        c.drawPath(shape, p)
    }

    private fun drawBattery(c: Canvas) {
        // Metallic terminal and deep casing.
        linear(44f, 21f, 53f, 42f, 0xFFE8F5FA.toInt(), 0xFF557080.toInt(), 0xFF1D3546.toInt())
        rounded(c, 44f, 23f, 55f, 41f, 4f)
        path.reset()
        path.moveTo(9f, 19f); path.lineTo(43f, 19f); path.quadTo(49f, 19f, 49f, 25f)
        path.lineTo(49f, 39f); path.quadTo(49f, 45f, 43f, 45f); path.lineTo(9f, 45f)
        path.quadTo(4f, 45f, 4f, 39f); path.lineTo(4f, 25f); path.quadTo(4f, 19f, 9f, 19f); path.close()
        extruded(c, path, 0f, 4f, 0xFF102C39.toInt(), intArrayOf(0xFFF4FFFF.toInt(), 0xFF66E7D2.toInt(), 0xFF159C91.toInt()))
        // Recessed glass window and luminous charge core.
        linear(8f, 22f, 43f, 42f, 0xFF132D3B.toInt(), 0xFF071A28.toInt())
        rounded(c, 9f, 24f, 42f, 40f, 3f)
        linear(10f, 24f, 36f, 39f, 0xFFB9FFF0.toInt(), 0xFF37D6B4.toInt(), 0xFF078D83.toInt())
        rounded(c, 11f, 26f, 35f, 38f, 2f)
        linear(12f, 26f, 28f, 32f, 0x99FFFFFF.toInt(), 0x00FFFFFF)
        rounded(c, 12f, 26f, 27f, 29f, 1.5f)
        solid(0x66FFFFFF, Paint.Style.STROKE, 1f)
        rounded(c, 7f, 21f, 46f, 43f, 5f)
    }

    private fun drawNetwork(c: Canvas) {
        // A small isometric Wi-Fi router: raised chassis, metallic antennas,
        // luminous signal rings and individual front-panel status lenses.
        val signalBounds = listOf(
            RectF(15f, 3f, 49f, 42f) to 7f,
            RectF(22f, 11f, 42f, 36f) to 5.5f
        )
        signalBounds.forEach { (bounds, width) ->
            solid(0xAA0A2B48.toInt(), Paint.Style.STROKE, width + 2f)
            c.drawArc(bounds, 215f, 110f, false, p)
            linear(bounds.left, bounds.top, bounds.right, bounds.bottom,
                0xFFFFFFFF.toInt(), 0xFF9CEAFF.toInt(), 0xFF278BE8.toInt())
            p.style = Paint.Style.STROKE
            p.strokeWidth = width
            p.strokeCap = Paint.Cap.ROUND
            c.drawArc(bounds, 215f, 110f, false, p)
        }

        // Antennas recede behind the body and have separate metallic bevels.
        val antennaPath = Path().apply {
            moveTo(26f, 43f); lineTo(23f, 15f)
            moveTo(67f, 43f); lineTo(73f, 15f)
        }
        solid(0xFF142B3D.toInt(), Paint.Style.STROKE, 5.5f)
        c.drawPath(antennaPath, p)
        linear(20f, 14f, 74f, 44f, 0xFFFFFFFF.toInt(), 0xFF9AB8C9.toInt(), 0xFF314D62.toInt())
        p.style = Paint.Style.STROKE
        p.strokeWidth = 2.6f
        p.strokeCap = Paint.Cap.ROUND
        c.drawPath(antennaPath, p)
        p.style = Paint.Style.FILL
        solid(0xFFD9F5FF.toInt())
        c.drawCircle(23f, 15f, 2.2f, p)
        c.drawCircle(73f, 15f, 2.2f, p)

        // Soft cast shadow beneath the router.
        p.shader = RadialGradient(49f, 76f, 38f,
            intArrayOf(0xAA020A13.toInt(), 0x44020A13, 0x00020A13), null, Shader.TileMode.CLAMP)
        rect.set(8f, 61f, 92f, 82f)
        c.drawOval(rect, p)
        p.shader = null

        // Dark extruded lower shell.
        path.reset()
        path.moveTo(11f, 48f); path.lineTo(48f, 34f); path.lineTo(88f, 49f)
        path.lineTo(88f, 62f); path.lineTo(49f, 78f); path.lineTo(11f, 63f); path.close()
        c.save(); c.translate(0f, 4f)
        linear(11f, 48f, 88f, 75f, 0xFF152E43.toInt(), 0xFF071522.toInt(), 0xFF020A12.toInt())
        c.drawPath(path, p)
        c.restore()

        // Top plate and front bevel form a clearly visible three-quarter view.
        path.reset()
        path.moveTo(11f, 48f); path.lineTo(48f, 34f); path.lineTo(88f, 49f)
        path.lineTo(49f, 64f); path.close()
        linear(22f, 34f, 80f, 64f, 0xFFE9FBFF.toInt(), 0xFF72BDEB.toInt(), 0xFF21547C.toInt())
        p.setShadowLayer(2.8f, 1f, 2f, 0xAA020A13.toInt())
        c.drawPath(path, p); p.clearShadowLayer()

        path.reset()
        path.moveTo(49f, 64f); path.lineTo(88f, 49f); path.lineTo(88f, 62f)
        path.lineTo(49f, 78f); path.close()
        linear(49f, 63f, 88f, 78f, 0xFF3D789C.toInt(), 0xFF12334C.toInt())
        c.drawPath(path, p)

        path.reset()
        path.moveTo(11f, 48f); path.lineTo(49f, 64f); path.lineTo(49f, 78f)
        path.lineTo(11f, 63f); path.close()
        linear(11f, 48f, 49f, 78f, 0xFF315D78.toInt(), 0xFF0B2639.toInt())
        c.drawPath(path, p)

        // Polished top bevel and vents.
        solid(0xAAE5FAFF.toInt(), Paint.Style.STROKE, 0.85f)
        path.reset(); path.moveTo(15f, 48f); path.lineTo(48f, 36f); path.lineTo(82f, 49f); c.drawPath(path, p)
        linear(29f, 43f, 66f, 56f, 0xFF183C55.toInt(), 0xFF071B2B.toInt())
        for (i in 0..3) {
            rect.set(34f + i * 7f, 46f + i * 2.6f, 37f + i * 7f, 47.6f + i * 2.6f)
            c.drawRoundRect(rect, 1f, 1f, p)
        }
        // Raised status lamps.
        for (i in 0..3) {
            radial(28f + i * 8f, 59f + i * 3f, 3.8f,
                0xFFFFFFFF.toInt(), if (i == 0) 0xFF54F0C0.toInt() else 0xFF64BDEB.toInt(), 0xFF175078.toInt())
            c.drawCircle(28f + i * 8f, 59f + i * 3f, 1.8f, p)
        }
    }

    private fun drawVpn(c: Canvas) {
        // A dimensional shield enclosing a secure tunnel and a polished lock.
        path.reset()
        path.moveTo(32f, 4f); path.lineTo(55f, 12f); path.lineTo(53f, 34f)
        path.cubicTo(52f, 48f, 42f, 57f, 32f, 62f)
        path.cubicTo(21f, 57f, 12f, 48f, 11f, 34f); path.lineTo(9f, 12f); path.close()
        extruded(c, path, 1.4f, 4f, 0xFF0B3044.toInt(),
            intArrayOf(0xFFF1FFFF.toInt(), 0xFF5DDBD0.toInt(), 0xFF167F91.toInt()))
        path.reset()
        path.moveTo(32f, 11f); path.lineTo(48f, 16f); path.lineTo(47f, 34f)
        path.cubicTo(46f, 44f, 39f, 51f, 32f, 55f)
        path.cubicTo(24f, 51f, 18f, 44f, 17f, 34f); path.lineTo(16f, 16f); path.close()
        linear(17f, 12f, 47f, 52f, 0xFFB9FFF7.toInt(), 0xFF1CB6B0.toInt(), 0xFF075B70.toInt())
        c.drawPath(path, p)

        // Tunnel mouth: a recessed elliptical aperture with illuminated inner depth.
        rect.set(22f, 22f, 43f, 43f)
        linear(20f, 22f, 43f, 43f, 0xFF061B2A.toInt(), 0xFF113E54.toInt(), 0xFF061421.toInt())
        c.drawOval(rect, p)
        solid(0xFF8FFFF0.toInt(), Paint.Style.STROKE, 2f)
        c.drawOval(rect, p)
        rect.set(27f, 26f, 38f, 39f)
        radial(31f, 28f, 13f, 0xFFBFFFF7.toInt(), 0xFF22C5C0.toInt(), 0xFF06394B.toInt())
        c.drawOval(rect, p)
        solid(0xCCFFFFFF.toInt(), Paint.Style.STROKE, 0.8f)
        c.drawArc(22f, 22f, 43f, 43f, 205f, 125f, false, p)

        // Raised lock sits forward of the tunnel aperture.
        linear(35f, 39f, 50f, 57f, 0xFFFEFFFF.toInt(), 0xFF9EC7D4.toInt(), 0xFF3C687D.toInt())
        rect.set(37f, 38f, 51f, 54f)
        c.drawRoundRect(rect, 3.5f, 3.5f, p)
        rect.set(40f, 31f, 48f, 43f)
        solid(0xFF0B3A4B.toInt(), Paint.Style.STROKE, 3f)
        c.drawArc(rect, 180f, 180f, false, p)
        solid(0xFFFFFFFF.toInt())
        c.drawCircle(44f, 45f, 1.7f, p)
        linear(42f, 46f, 46f, 51f, 0xFFFFFFFF.toInt(), 0xFF5DD7CC.toInt())
        path.reset(); path.moveTo(44f, 46f); path.lineTo(42f, 51f); path.lineTo(46f, 51f); path.close()
        c.drawPath(path, p)
    }

    private fun drawHome(c: Canvas) {
        // Isometric home with a raised roof, deep wall surfaces and lit windows.
        path.reset()
        path.moveTo(8f, 31f); path.lineTo(31f, 12f); path.lineTo(57f, 27f)
        path.lineTo(57f, 54f); path.lineTo(33f, 65f); path.lineTo(8f, 51f); path.close()
        c.save(); c.translate(0f, 4f)
        linear(8f, 31f, 57f, 65f, 0xFF122638.toInt(), 0xFF07121F.toInt())
        c.drawPath(path, p); c.restore()

        // Left wall.
        path.reset(); path.moveTo(8f, 31f); path.lineTo(33f, 45f); path.lineTo(33f, 65f)
        path.lineTo(8f, 51f); path.close()
        linear(8f, 31f, 33f, 65f, 0xFFE5F6FF.toInt(), 0xFF789BB3.toInt(), 0xFF36536A.toInt())
        c.drawPath(path, p)
        // Right wall.
        path.reset(); path.moveTo(33f, 45f); path.lineTo(57f, 27f); path.lineTo(57f, 54f)
        path.lineTo(33f, 65f); path.close()
        linear(33f, 27f, 57f, 65f, 0xFF7CB0C8.toInt(), 0xFF24465D.toInt(), 0xFF102638.toInt())
        c.drawPath(path, p)
        // Roof is a raised diamond with a bevel.
        path.reset(); path.moveTo(4f, 31f); path.lineTo(31f, 7f); path.lineTo(62f, 25f)
        path.lineTo(33f, 47f); path.close()
        linear(8f, 8f, 61f, 46f, 0xFFFFFFFF.toInt(), 0xFF8BD9E7.toInt(), 0xFF246D83.toInt())
        p.setShadowLayer(2.5f, 1f, 2.5f, 0xAA000000.toInt()); c.drawPath(path, p); p.clearShadowLayer()
        solid(0xAAFFFFFF.toInt(), Paint.Style.STROKE, 0.9f); c.drawPath(path, p)
        // Door and inset windows.
        path.reset(); path.moveTo(36f, 47f); path.lineTo(45f, 43f); path.lineTo(45f, 58f)
        path.lineTo(36f, 62f); path.close()
        linear(36f, 43f, 45f, 62f, 0xFF163B52.toInt(), 0xFF071725.toInt())
        c.drawPath(path, p)
        path.reset(); path.moveTo(15f, 37f); path.lineTo(23f, 42f); path.lineTo(23f, 51f)
        path.lineTo(15f, 47f); path.close()
        linear(15f, 37f, 23f, 51f, 0xFFFFFFFF.toInt(), 0xFF78E1F2.toInt(), 0xFF287BA1.toInt())
        c.drawPath(path, p)
        solid(0xFFFFFFFF.toInt()); c.drawCircle(42f, 53f, 1f, p)
    }

    private fun drawMore(c: Canvas) {
        // Three offset glass modules on an isometric floating pedestal.
        val tiles = listOf(
            floatArrayOf(13f, 21f, 30f, 13f, 43f, 21f, 26f, 30f),
            floatArrayOf(31f, 33f, 48f, 25f, 63f, 34f, 46f, 42f),
            floatArrayOf(12f, 43f, 30f, 34f, 46f, 43f, 28f, 52f)
        )
        tiles.forEachIndexed { index, points ->
            path.reset()
            path.moveTo(points[0], points[1]); path.lineTo(points[2], points[3])
            path.lineTo(points[4], points[5]); path.lineTo(points[6], points[7]); path.close()
            c.save(); c.translate(0f, 3f)
            solid(0xFF071521.toInt()); c.drawPath(path, p)
            c.restore()
            val colors = when (index) {
                0 -> intArrayOf(0xFFFFFFFF.toInt(), 0xFF8CE9DB.toInt(), 0xFF247C86.toInt())
                1 -> intArrayOf(0xFFFFFFFF.toInt(), 0xFF9BD5FF.toInt(), 0xFF2869A1.toInt())
                else -> intArrayOf(0xFFFFFFFF.toInt(), 0xFFC6B8FF.toInt(), 0xFF6650A9.toInt())
            }
            linear(12f, 13f, 63f, 52f, *colors)
            p.setShadowLayer(2.5f, 0f, 1.5f, 0xAA000000.toInt())
            c.drawPath(path, p); p.clearShadowLayer()
            solid(0x99FFFFFF.toInt(), Paint.Style.STROKE, 0.85f)
            c.drawPath(path, p)
        }
        // Tiny metal registration studs.
        listOf(24f to 21f, 48f to 34f, 28f to 43f).forEach { (x, y) ->
            radial(x, y, 3.6f, 0xFFFFFFFF.toInt(), 0xFF9CF3EA.toInt(), 0xFF247A89.toInt())
            c.drawCircle(x, y, 1.2f, p)
        }
    }

    private fun drawPhone(c: Canvas) {
        // Tilted handset body with a visible metallic bevel.
        c.save()
        c.rotate(-8f, 32f, 32f)
        rect.set(14f, 4f, 51f, 61f)
        linear(12f, 6f, 51f, 60f, 0xFFE9F7FF.toInt(), 0xFF7899B3.toInt(), 0xFF263D58.toInt())
        p.setShadowLayer(4f, 2f, 4f, 0xCC000000.toInt())
        c.drawRoundRect(rect, 8f, 8f, p)
        p.clearShadowLayer()
        rect.set(16f, 5f, 49f, 58f)
        linear(14f, 6f, 48f, 58f, 0xFFB9D9EE.toInt(), 0xFF42617F.toInt(), 0xFF152A43.toInt())
        c.drawRoundRect(rect, 7f, 7f, p)
        rect.set(18f, 8f, 47f, 55f)
        linear(18f, 8f, 46f, 55f, 0xFF294C70.toInt(), 0xFF10243E.toInt(), 0xFF071526.toInt())
        c.drawRoundRect(rect, 5f, 5f, p)
        // Glossy screen reflection.
        path.reset()
        path.moveTo(20f, 10f); path.lineTo(43f, 10f); path.lineTo(27f, 39f); path.lineTo(20f, 39f); path.close()
        linear(20f, 10f, 43f, 39f, 0x66FFFFFF, 0x00FFFFFF)
        c.drawPath(path, p)
        radial(32f, 43f, 20f, 0xFF64DDF2.toInt(), 0xFF277FC4.toInt(), 0xFF132E56.toInt())
        c.drawCircle(32f, 42f, 8f, p)
        solid(0xFFB9F7FF.toInt())
        c.drawCircle(32f, 42f, 3f, p)
        linear(26f, 7f, 38f, 9f, 0xFFD8F1FF.toInt(), 0xFF526E83.toInt())
        rounded(c, 27f, 7f, 36f, 8.5f, 1f)
        solid(0x99FFFFFF.toInt(), Paint.Style.STROKE, 0.8f)
        rect.set(16f, 5f, 49f, 58f); c.drawRoundRect(rect, 7f, 7f, p)
        c.restore()
    }

    private fun drawSecurity(c: Canvas) {
        path.reset()
        path.moveTo(32f, 5f); path.cubicTo(39f, 9f, 47f, 11f, 55f, 13f)
        path.lineTo(53f, 35f); path.cubicTo(52f, 47f, 43f, 55f, 32f, 61f)
        path.cubicTo(21f, 55f, 12f, 47f, 11f, 35f); path.lineTo(9f, 13f); path.close()
        extruded(c, path, 1.5f, 4f, 0xFF075B43.toInt(), intArrayOf(0xFFE8FFF5.toInt(), 0xFF5BE6B0.toInt(), 0xFF07865F.toInt()))
        // Raised inner inset.
        path.reset()
        path.moveTo(32f, 12f); path.cubicTo(39f, 15f, 44f, 17f, 48f, 18f)
        path.lineTo(46f, 35f); path.cubicTo(45f, 44f, 39f, 50f, 32f, 55f)
        path.cubicTo(25f, 50f, 19f, 44f, 18f, 35f); path.lineTo(16f, 18f); path.close()
        linear(16f, 14f, 46f, 52f, 0xFFBFFFF0.toInt(), 0xFF16B985.toInt(), 0xFF056044.toInt())
        c.drawPath(path, p)
        // Sculpted checkmark, dark extrusion then polished face.
        path.reset()
        path.moveTo(21f, 32f); path.lineTo(28f, 39f); path.lineTo(43f, 23f)
        tube(c, path, 5.5f, 0xFF06452F.toInt(), intArrayOf(0xFFFFFFFF.toInt(), 0xFFE5FFF5.toInt(), 0xFF83F5C5.toInt()))
    }

    private fun drawSpiTech(c: Canvas) {
        // Premium isometric IC package: metallic leads, graphite body and a
        // luminous cyan circuit die. All geometry is authored in the 64px
        // design space so it remains crisp at the Home tile's compact size.

        // Fine metallic pins on the four sides, drawn first so they tuck
        // naturally beneath the chip package.
        val pinBright = 0xFFE8F7FA.toInt()
        val pinMid = 0xFF7895A4.toInt()
        val pinDark = 0xFF263E50.toInt()
        for (i in 0..3) {
            val offset = i * 8f
            // Upper and lower pin banks follow the package's perspective.
            val xTop = 21f + offset
            path.reset()
            path.moveTo(xTop, 13f - offset * 0.18f)
            path.lineTo(xTop - 2f, 7f - offset * 0.18f)
            path.lineTo(xTop + 1f, 6f - offset * 0.18f)
            path.lineTo(xTop + 4f, 12f - offset * 0.18f)
            path.close()
            linear(xTop - 2f, 6f, xTop + 4f, 14f, pinBright, pinMid, pinDark)
            c.drawPath(path, p)

            val xBottom = 25f + offset
            path.reset()
            path.moveTo(xBottom, 34f + offset * 0.12f)
            path.lineTo(xBottom - 1f, 41f + offset * 0.12f)
            path.lineTo(xBottom + 2f, 42f + offset * 0.12f)
            path.lineTo(xBottom + 4f, 35f + offset * 0.12f)
            path.close()
            linear(xBottom - 1f, 34f, xBottom + 4f, 43f, pinBright, pinMid, pinDark)
            c.drawPath(path, p)
        }
        for (i in 0..3) {
            val y = 18f + i * 7f
            // Left-side leads.
            path.reset()
            path.moveTo(15f - (y - 18f) * 0.12f, y)
            path.lineTo(7f - (y - 18f) * 0.12f, y + 2f)
            path.lineTo(7f - (y - 18f) * 0.12f, y + 5f)
            path.lineTo(16f - (y - 18f) * 0.12f, y + 3f)
            path.close()
            linear(7f, y, 16f, y + 5f, pinBright, pinMid, pinDark)
            c.drawPath(path, p)

            // Right-side leads.
            path.reset()
            path.moveTo(48f + (y - 18f) * 0.12f, y - 2f)
            path.lineTo(57f + (y - 18f) * 0.12f, y)
            path.lineTo(57f + (y - 18f) * 0.12f, y + 3f)
            path.lineTo(49f + (y - 18f) * 0.12f, y + 1f)
            path.close()
            linear(48f, y - 2f, 58f, y + 4f, pinBright, pinMid, pinDark)
            c.drawPath(path, p)
        }

        // Deep package sidewall creates the unmistakable 3D thickness.
        path.reset()
        path.moveTo(13f, 17f); path.lineTo(40f, 8f); path.lineTo(54f, 20f)
        path.lineTo(54f, 43f); path.lineTo(27f, 54f); path.lineTo(13f, 42f); path.close()
        c.save()
        c.translate(0f, 4f)
        linear(12f, 18f, 54f, 52f, 0xFF071522.toInt(), 0xFF142C3D.toInt(), 0xFF020A12.toInt())
        c.drawPath(path, p)
        c.restore()

        // Top bevel: an asymmetric polished graphite plate.
        path.reset()
        path.moveTo(13f, 17f); path.lineTo(40f, 8f); path.lineTo(54f, 20f)
        path.lineTo(27f, 30f); path.close()
        linear(18f, 8f, 48f, 30f, 0xFF8398A8.toInt(), 0xFF354B5C.toInt(), 0xFF101F2D.toInt())
        p.setShadowLayer(3.5f, 1f, 3f, 0xCC000000.toInt())
        c.drawPath(path, p)
        p.clearShadowLayer()
        solid(0xFFA8C0CD.toInt(), Paint.Style.STROKE, 0.9f)
        c.drawPath(path, p)

        // Recessed inner plate with a cool, glassy edge.
        path.reset()
        path.moveTo(18f, 17f); path.lineTo(39f, 10f); path.lineTo(49f, 20f)
        path.lineTo(27f, 27f); path.close()
        linear(19f, 12f, 47f, 26f, 0xFF263F52.toInt(), 0xFF0B1C2B.toInt(), 0xFF06111D.toInt())
        c.drawPath(path, p)

        // Circuit traces radiate from the central silicon die.
        val traceColor = 0xFF43DCE0.toInt()
        val traceDark = 0xFF087F91.toInt()
        val traces = listOf(
            floatArrayOf(27f, 20f, 22f, 18f, 22f, 15f),
            floatArrayOf(31f, 19f, 31f, 14f, 36f, 12f),
            floatArrayOf(35f, 21f, 42f, 19f, 44f, 21f),
            floatArrayOf(29f, 23f, 25f, 25f, 22f, 23f),
            floatArrayOf(36f, 23f, 40f, 25f, 43f, 24f)
        )
        for (points in traces) {
            path.reset()
            path.moveTo(points[0], points[1])
            path.lineTo(points[2], points[3])
            path.lineTo(points[4], points[5])
            solid(traceDark, Paint.Style.STROKE, 2.2f)
            c.drawPath(path, p)
            solid(traceColor, Paint.Style.STROKE, 0.9f)
            c.drawPath(path, p)
            solid(0xFFB8FFFF.toInt())
            c.drawCircle(points[4], points[5], 1.15f, p)
        }

        // Central silicon die: raised, cyan-lit square with a crisp inner core.
        path.reset()
        path.moveTo(27f, 16f); path.lineTo(36f, 13f); path.lineTo(42f, 19f)
        path.lineTo(32f, 23f); path.close()
        linear(27f, 14f, 41f, 23f, 0xFFE5FFFF.toInt(), 0xFF42DCE0.toInt(), 0xFF087C91.toInt())
        p.setShadowLayer(4f, 0f, 1f, 0xCC20DDE5.toInt())
        c.drawPath(path, p)
        p.clearShadowLayer()
        solid(0xFFB8FFFF.toInt(), Paint.Style.STROKE, 0.8f)
        c.drawPath(path, p)

        path.reset()
        path.moveTo(30f, 17f); path.lineTo(35f, 15.5f); path.lineTo(39f, 19f)
        path.lineTo(33f, 21f); path.close()
        linear(30f, 16f, 38f, 21f, 0xFFFFFFFF.toInt(), 0xFF9CFFFF.toInt(), 0xFF21AEBB.toInt())
        c.drawPath(path, p)

        // Small specular glints reinforce the machined-metal finish.
        solid(0xCCFFFFFF.toInt(), Paint.Style.STROKE, 0.7f)
        c.drawLine(17f, 17f, 39f, 10f, p)
        solid(0xFFB9FFFF.toInt())
        c.drawCircle(32f, 18.5f, 1.1f, p)
    }

    private fun drawActivity(c: Canvas) {
        // A stepped luminous waveform with deep extruded columns beneath it.
        val bars = listOf(12f to 26f, 22f to 17f, 32f to 43f, 42f to 23f, 52f to 29f)
        for ((x, top) in bars) {
            linear(x, top, x + 7f, 51f, 0xFFFFFFFF.toInt(), 0xFFBBA8FF.toInt(), 0xFF6546C9.toInt())
            rounded(c, x, top + 3f, x + 7f, 52f, 3f)
            linear(x, top, x + 7f, top + 15f, 0xFFFFFFFF.toInt(), 0xFF8C7BFF.toInt(), 0xFF4930A7.toInt())
            rounded(c, x - 1f, top, x + 6f, top + 6f, 2.5f)
        }
        path.reset()
        path.moveTo(5f, 33f); path.lineTo(17f, 33f); path.lineTo(24f, 18f)
        path.lineTo(32f, 47f); path.lineTo(40f, 27f); path.lineTo(46f, 33f); path.lineTo(59f, 33f)
        tube(c, path, 4.5f, 0xFF30206E.toInt(), intArrayOf(0xFFFFFFFF.toInt(), 0xFFE2D9FF.toInt(), 0xFF8E7BFF.toInt()))
        // Small specular bead at the waveform peak.
        radial(24f, 18f, 6f, 0xFFFFFFFF.toInt(), 0xFFB8A8FF.toInt(), 0xFF7659E8.toInt())
        c.drawCircle(24f, 18f, 3f, p)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val save = canvas.save()
        val side = minOf(width, height).toFloat()
        if (side <= 0f) return
        canvas.translate((width - side) / 2f, (height - side) / 2f)
        canvas.scale(side / 64f, side / 64f)
        when (kind.lowercase()) {
            "home" -> drawHome(canvas)
            "more" -> drawMore(canvas)
            "vpn", "commands" -> drawVpn(canvas)
            "battery" -> drawBattery(canvas)
            "network" -> drawNetwork(canvas)
            "phone" -> drawPhone(canvas)
            "security" -> drawSecurity(canvas)
            "spi_tech" -> drawSpiTech(canvas)
            "activity" -> drawActivity(canvas)
            else -> drawLegacy(canvas)
        }
        p.shader = null
        p.clearShadowLayer()
        canvas.restoreToCount(save)
    }

    /** Existing non-home glyphs remain available and visually unchanged in purpose. */
    private fun drawLegacy(c: Canvas) {
        val scale = 2f
        c.save()
        c.scale(scale, scale)
        val accent = 0xFFB9F7EE.toInt()
        solid(accent, Paint.Style.STROKE, 2.2f)
        when (kind.lowercase()) {

            "voice" -> { rect.set(10f, 5f, 22f, 20f); c.drawRoundRect(rect, 6f, 6f, p); rect.set(6f, 9f, 26f, 27f); c.drawArc(rect, 0f, 180f, false, p); c.drawLine(16f, 27f, 16f, 30f, p); c.drawLine(11f, 30f, 21f, 30f, p) }
            "dashboard" -> { rect.set(4f, 4f, 28f, 28f); c.drawRoundRect(rect, 3f, 3f, p); c.drawLine(16f, 5f, 16f, 27f, p); c.drawLine(5f, 16f, 27f, 16f, p); c.drawCircle(16f, 16f, 4f, p) }
            "apps" -> for (y in 0..2) for (x in 0..2) { rect.set(x * 9f + 4f, y * 9f + 4f, x * 9f + 9f, y * 9f + 9f); c.drawRoundRect(rect, 1.5f, 1.5f, p) }
            "data" -> { c.drawLine(6f, 25f, 6f, 18f, p); c.drawLine(13f, 25f, 13f, 11f, p); c.drawLine(20f, 25f, 20f, 15f, p); c.drawLine(27f, 25f, 27f, 6f, p); c.drawLine(4f, 27f, 29f, 27f, p) }
            "abbie" -> { c.drawCircle(16f, 16f, 11f, p); c.drawCircle(16f, 16f, 6f, p); c.drawCircle(16f, 16f, 1.8f, p) }
            "settings" -> { c.drawCircle(16f, 16f, 5f, p); for (a in 0..7) { val angle = Math.toRadians(a * 45.0); c.drawLine(16f + kotlin.math.cos(angle).toFloat() * 8f, 16f + kotlin.math.sin(angle).toFloat() * 8f, 16f + kotlin.math.cos(angle).toFloat() * 12f, 16f + kotlin.math.sin(angle).toFloat() * 12f, p) } }
            "files" -> { path.reset(); path.moveTo(3f, 9f); path.lineTo(13f, 9f); path.lineTo(16f, 12f); path.lineTo(29f, 12f); path.lineTo(27f, 26f); path.lineTo(5f, 26f); path.close(); c.drawPath(path, p) }
            else -> { c.drawCircle(16f, 16f, 10f, p); c.drawCircle(16f, 16f, 3f, p) }
        }
        c.restore()
    }
}
