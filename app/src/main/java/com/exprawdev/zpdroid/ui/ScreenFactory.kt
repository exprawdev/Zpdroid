package com.exprawdev.zpdroid.ui

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

object ScreenFactory {

    const val BACKGROUND = 0xFF08111F.toInt()
    const val SURFACE = 0xFF111E31.toInt()
    const val BLUE = 0xFF397DFF.toInt()
    const val WHITE = Color.WHITE
    const val MUTED = 0xFFA7B5C9.toInt()

    fun createRoot(context: Context): LinearLayout {
        return LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(BACKGROUND)
            setPadding(
                dp(context, 24),
                dp(context, 32),
                dp(context, 24),
                dp(context, 24)
            )
        }
    }

    fun text(
        context: Context,
        value: String,
        size: Float,
        color: Int,
        bold: Boolean = false
    ): TextView {
        return TextView(context).apply {
            text = value
            textSize = size
            setTextColor(color)

            if (bold) {
                setTypeface(typeface, android.graphics.Typeface.BOLD)
            }
        }
    }

    fun button(
        context: Context,
        label: String,
        color: Int,
        action: () -> Unit
    ): Button {
        return Button(context).apply {
            text = label
            textSize = 15f
            isAllCaps = false
            setTextColor(WHITE)
            background = rounded(color, 16)
            setOnClickListener { action() }
        }
    }

    fun rounded(
        color: Int,
        radius: Int
    ): GradientDrawable {
        return GradientDrawable().apply {
            setColor(color)
            cornerRadius = radius.toFloat() * 2
        }
    }

    fun dp(context: Context, value: Int): Int {
        return (
            value * context.resources.displayMetrics.density
        ).toInt()
    }

    fun center(): Int = Gravity.CENTER
}
