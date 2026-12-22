
package com.exprawdev.zpdroid.ui

import android.content.Context
import android.graphics.*
import android.view.View

class ModernIconView(
    context: Context,
    private val type: String,
    private val iconColor: Int = Color.WHITE
) : View(context) {

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)

    private fun color(hex: String) = Color.parseColor(hex)

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)

        val size = minOf(width, height).toFloat()
        if (size <= 0f) return

        val scale = size / 64f
        val save = canvas.save()

        canvas.translate(
            (width - size) / 2f,
            (height - size) / 2f
        )
        canvas.scale(scale, scale)

        // Soft shadow
        paint.reset()
        paint.isAntiAlias = true
        paint.color = Color.BLACK
        paint.setShadowLayer(7f, 0f, 4f, 0x88000000.toInt())
        canvas.drawRoundRect(
            5f, 5f, 59f, 59f, 17f, 17f, paint
        )
        paint.clearShadowLayer()

        // Glass background
        paint.shader = LinearGradient(
            5f, 5f, 55f, 59f,
            intArrayOf(
                color("#244D83"),
                color("#102C55"),
                color("#07172F")
            ),
            null,
            Shader.TileMode.CLAMP
        )
        canvas.drawRoundRect(
            5f, 5f, 59f, 59f, 17f, 17f, paint
        )
        paint.shader = null

        // Border highlight
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 1.3f
        paint.color = 0x667FDFFF
        canvas.drawRoundRect(
            5f, 5f, 59f, 59f, 17f, 17f, paint
        )
        paint.style = Paint.Style.FILL

        // Icon gradient
        val primary = when (type) {
            "camera" -> "#65DCFF"
            "mic" -> "#55F5D0"
            "keyboard" -> "#C59AFF"
            "screen" -> "#FFD27A"
            "location" -> "#65DCFF"
            "bell", "settings" -> "#A9D8FF"
            else -> "#65DCFF"
        }

        paint.shader = LinearGradient(
            15f, 12f, 48f, 52f,
            intArrayOf(
                color("#FFFFFF"),
                color(primary),
                color("#268BFF")
            ),
            null,
            Shader.TileMode.CLAMP
        )

        paint.style = Paint.Style.FILL
        paint.strokeWidth = 3f
        paint.strokeCap = Paint.Cap.ROUND
        paint.strokeJoin = Paint.Join.ROUND

        drawSymbol(canvas)

        paint.shader = null
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 1.2f
        paint.color = 0x99FFFFFF.toInt()

        // Top reflection
        canvas.drawArc(
            RectF(8f, 8f, 56f, 56f),
            205f, 115f, false, paint
        )

        canvas.restoreToCount(save)
    }

    private fun line(c: Canvas, x1: Float, y1: Float,
                     x2: Float, y2: Float) {
        c.drawLine(x1, y1, x2, y2, paint)
    }

    private fun drawSymbol(c: Canvas) {
        paint.style = Paint.Style.FILL

        when (type) {
            "camera" -> {
                c.drawRoundRect(14f, 23f, 50f, 46f, 6f, 6f, paint)
                c.drawRoundRect(21f, 18f, 34f, 25f, 3f, 3f, paint)
                c.drawCircle(32f, 34f, 8f, paint)

                paint.color = color("#102C55")
                c.drawCircle(32f, 34f, 5f, paint)
                paint.color = Color.WHITE
                c.drawCircle(44f, 28f, 2f, paint)
            }

            "mic" -> {
                c.drawRoundRect(25f, 13f, 39f, 39f, 8f, 8f, paint)
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 4f
                c.drawArc(
                    RectF(18f, 20f, 46f, 48f),
                    0f, 180f, false, paint
                )
                line(c, 32f, 48f, 32f, 53f)
                line(c, 24f, 53f, 40f, 53f)
            }

            "keyboard" -> {
                c.drawRoundRect(12f, 19f, 52f, 45f, 6f, 6f, paint)
                paint.color = color("#493477")
                for (y in listOf(26f, 33f)) {
                    for (x in listOf(20f, 27f, 34f, 41f)) {
                        c.drawRoundRect(
                            x, y, x + 3f, y + 3f, 1f, 1f, paint
                        )
                    }
                }
                paint.color = Color.WHITE
                c.drawRoundRect(24f, 38f, 40f, 41f, 2f, 2f, paint)
            }

            "screen" -> {
                c.drawRoundRect(12f, 14f, 52f, 41f, 5f, 5f, paint)
                c.drawRoundRect(17f, 19f, 47f, 36f, 2f, 2f, paint)
                paint.color = color("#102C55")
                line(c, 32f, 41f, 32f, 49f)
                line(c, 23f, 49f, 41f, 49f)
            }

            "bell" -> {
                val p = Path().apply {
                    moveTo(17f, 43f)
                    lineTo(21f, 37f)
                    lineTo(21f, 28f)
                    cubicTo(21f, 12f, 43f, 12f, 43f, 28f)
                    lineTo(43f, 37f)
                    lineTo(47f, 43f)
                    close()
                }
                c.drawPath(p, paint)
                c.drawCircle(32f, 49f, 4f, paint)
            }

            "settings" -> {
                c.drawCircle(32f, 32f, 17f, paint)
                paint.color = color("#102C55")
                c.drawCircle(32f, 32f, 7f, paint)
                paint.color = Color.WHITE
                c.drawCircle(32f, 32f, 3f, paint)
            }

            "location", "target" -> {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 4f

                if (type == "location") {
                    val p = Path().apply {
                        moveTo(32f, 53f)
                        cubicTo(24f, 42f, 15f, 33f, 15f, 25f)
                        cubicTo(15f, 3f, 49f, 3f, 49f, 25f)
                        cubicTo(49f, 33f, 40f, 42f, 32f, 53f)
                    }
                    c.drawPath(p, paint)
                    c.drawCircle(32f, 25f, 7f, paint)
                } else {
                    c.drawCircle(32f, 32f, 19f, paint)
                    c.drawCircle(32f, 32f, 10f, paint)
                    c.drawCircle(32f, 32f, 3f, paint)
                }
            }

            "device", "devices" -> {
                c.drawRoundRect(19f, 10f, 45f, 53f, 5f, 5f, paint)
                paint.color = color("#102C55")
                c.drawRoundRect(23f, 16f, 41f, 43f, 2f, 2f, paint)
                paint.color = Color.WHITE
                c.drawCircle(32f, 48f, 1.5f, paint)
            }

            "battery" -> {
                c.drawRoundRect(12f, 20f, 49f, 44f, 5f, 5f, paint)
                c.drawRoundRect(49f, 27f, 53f, 37f, 2f, 2f, paint)
                paint.color = color("#102C55")
                c.drawRoundRect(17f, 25f, 42f, 39f, 2f, 2f, paint)
            }

            "wifi" -> {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 4f
                c.drawArc(RectF(10f, 10f, 54f, 54f), 225f, 90f, false, paint)
                c.drawArc(RectF(18f, 19f, 46f, 47f), 225f, 90f, false, paint)
                paint.style = Paint.Style.FILL
                c.drawCircle(32f, 45f, 3f, paint)
            }

            "home" -> {
                val p = Path().apply {
                    moveTo(11f, 30f)
                    lineTo(32f, 12f)
                    lineTo(53f, 30f)
                    lineTo(48f, 30f)
                    lineTo(48f, 51f)
                    lineTo(16f, 51f)
                    lineTo(16f, 30f)
                    close()
                }
                c.drawPath(p, paint)
                paint.color = color("#102C55")
                c.drawRoundRect(27f, 36f, 37f, 51f, 2f, 2f, paint)
            }

            "activity" -> {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 4f
                val p = Path().apply {
                    moveTo(10f, 34f)
                    lineTo(21f, 34f)
                    lineTo(27f, 19f)
                    lineTo(36f, 45f)
                    lineTo(43f, 29f)
                    lineTo(53f, 29f)
                }
                c.drawPath(p, paint)
            }

            "account" -> {
                c.drawCircle(32f, 23f, 10f, paint)
                c.drawOval(RectF(15f, 36f, 49f, 56f), paint)
            }

            "plus" -> {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 4f
                line(c, 32f, 18f, 32f, 46f)
                line(c, 18f, 32f, 46f, 32f)
            }

            "minus" -> {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 4f
                line(c, 18f, 32f, 46f, 32f)
            }
        }
    }
}
