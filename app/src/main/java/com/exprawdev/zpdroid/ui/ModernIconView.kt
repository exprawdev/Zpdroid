
package com.exprawdev.zpdroid.ui

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.view.View

class ModernIconView(
    context: Context,
    private val type: String,
    private val iconColor: Int = Color.WHITE
) : View(context) {

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = iconColor
        style = Paint.Style.STROKE
        strokeWidth = 2.2f
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)

        val size = minOf(width, height) * 0.72f
        val save = canvas.save()

        canvas.translate(
            (width - size) / 2f,
            (height - size) / 2f
        )
        canvas.scale(size / 48f, size / 48f)

        when (type) {
            "camera" -> drawCamera(canvas)
            "mic" -> drawMic(canvas)
            "keyboard" -> drawKeyboard(canvas)
            "screen" -> drawScreen(canvas)
            "bell" -> drawBell(canvas)
            "settings" -> drawSettings(canvas)
            "location" -> drawLocation(canvas)
            "target" -> drawTarget(canvas)
            "device" -> drawDevice(canvas)
            "battery" -> drawBattery(canvas)
            "wifi" -> drawWifi(canvas)
            "home" -> drawHome(canvas)
            "devices" -> drawDevices(canvas)
            "activity" -> drawActivity(canvas)
            "account" -> drawAccount(canvas)
            "plus" -> drawPlus(canvas)
            "minus" -> drawMinus(canvas)
        }

        canvas.restoreToCount(save)
    }

    private fun drawCamera(c: Canvas) {
        c.drawRoundRect(RectF(5f, 13f, 43f, 39f), 6f, 6f, paint)
        c.drawCircle(24f, 26f, 8f, paint)
        c.drawRoundRect(RectF(13f, 8f, 25f, 14f), 2f, 2f, paint)
    }

    private fun drawMic(c: Canvas) {
        c.drawRoundRect(RectF(18f, 5f, 30f, 31f), 8f, 8f, paint)
        c.drawArc(RectF(11f, 15f, 37f, 39f), 0f, 180f, false, paint)
        c.drawLine(24f, 39f, 24f, 44f, paint)
        c.drawLine(16f, 44f, 32f, 44f, paint)
    }

    private fun drawKeyboard(c: Canvas) {
        c.drawRoundRect(RectF(4f, 10f, 44f, 38f), 5f, 5f, paint)
        for (y in listOf(18f, 26f)) {
            for (x in listOf(12f, 20f, 28f, 36f)) {
                c.drawCircle(x, y, 1.2f, paint)
            }
        }
        c.drawLine(15f, 32f, 33f, 32f, paint)
    }

    private fun drawScreen(c: Canvas) {
        c.drawRoundRect(RectF(4f, 7f, 44f, 35f), 4f, 4f, paint)
        c.drawLine(24f, 35f, 24f, 42f, paint)
        c.drawLine(15f, 42f, 33f, 42f, paint)
    }

    private fun drawBell(c: Canvas) {
        val p = Path().apply {
            moveTo(10f, 34f)
            lineTo(14f, 29f)
            lineTo(14f, 20f)
            cubicTo(14f, 7f, 34f, 7f, 34f, 20f)
            lineTo(34f, 29f)
            lineTo(38f, 34f)
            close()
        }
        c.drawPath(p, paint)
        c.drawArc(RectF(19f, 34f, 29f, 44f), 0f, 180f, false, paint)
    }

    private fun drawSettings(c: Canvas) {
        c.drawCircle(24f, 24f, 9f, paint)
        c.drawCircle(24f, 24f, 3f, paint)

        for (angle in 0..7) {
            val a = Math.toRadians(angle * 45.0)
            val x1 = 24f + (11f * kotlin.math.cos(a)).toFloat()
            val y1 = 24f + (11f * kotlin.math.sin(a)).toFloat()
            val x2 = 24f + (17f * kotlin.math.cos(a)).toFloat()
            val y2 = 24f + (17f * kotlin.math.sin(a)).toFloat()
            c.drawLine(x1, y1, x2, y2, paint)
        }
    }

    private fun drawLocation(c: Canvas) {
        val p = Path().apply {
            moveTo(24f, 44f)
            cubicTo(18f, 35f, 9f, 27f, 9f, 19f)
            cubicTo(9f, 1f, 39f, 1f, 39f, 19f)
            cubicTo(39f, 27f, 30f, 35f, 24f, 44f)
        }
        c.drawPath(p, paint)
        c.drawCircle(24f, 19f, 6f, paint)
    }

    private fun drawTarget(c: Canvas) {
        c.drawCircle(24f, 24f, 17f, paint)
        c.drawCircle(24f, 24f, 9f, paint)
        c.drawCircle(24f, 24f, 2f, paint)
    }

    private fun drawDevice(c: Canvas) {
        c.drawRoundRect(RectF(10f, 4f, 38f, 44f), 4f, 4f, paint)
        c.drawLine(19f, 38f, 29f, 38f, paint)
    }

    private fun drawBattery(c: Canvas) {
        c.drawRoundRect(RectF(5f, 12f, 40f, 36f), 4f, 4f, paint)
        c.drawRect(40f, 19f, 44f, 29f, paint)
        c.drawLine(11f, 24f, 31f, 24f, paint)
    }

    private fun drawWifi(c: Canvas) {
        c.drawArc(RectF(5f, 8f, 43f, 46f), 225f, 90f, false, paint)
        c.drawArc(RectF(12f, 16f, 36f, 40f), 225f, 90f, false, paint)
        c.drawCircle(24f, 38f, 2f, paint)
    }

    private fun drawHome(c: Canvas) {
        val p = Path().apply {
            moveTo(5f, 23f)
            lineTo(24f, 7f)
            lineTo(43f, 23f)
            moveTo(11f, 20f)
            lineTo(11f, 42f)
            lineTo(37f, 42f)
            lineTo(37f, 20f)
        }
        c.drawPath(p, paint)
        c.drawRect(20f, 29f, 28f, 42f, paint)
    }

    private fun drawDevices(c: Canvas) {
        c.drawRoundRect(RectF(4f, 9f, 29f, 39f), 4f, 4f, paint)
        c.drawRoundRect(RectF(31f, 15f, 44f, 39f), 3f, 3f, paint)
        c.drawLine(11f, 33f, 22f, 33f, paint)
    }

    private fun drawActivity(c: Canvas) {
        val p = Path().apply {
            moveTo(4f, 26f)
            lineTo(13f, 26f)
            lineTo(19f, 12f)
            lineTo(27f, 37f)
            lineTo(34f, 20f)
            lineTo(38f, 26f)
            lineTo(44f, 26f)
        }
        c.drawPath(p, paint)
    }

    private fun drawAccount(c: Canvas) {
        c.drawCircle(24f, 16f, 8f, paint)
        c.drawArc(RectF(8f, 26f, 40f, 48f), 180f, 180f, false, paint)
    }

    private fun drawPlus(c: Canvas) {
        c.drawLine(24f, 10f, 24f, 38f, paint)
        c.drawLine(10f, 24f, 38f, 24f, paint)
    }

    private fun drawMinus(c: Canvas) {
        c.drawLine(10f, 24f, 38f, 24f, paint)
    }
}
