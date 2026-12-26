
private fun deviceCard(): View {
    val row = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL

        background = gradient(
            intArrayOf(
                Color.rgb(10, 39, 82),
                Color.rgb(3, 17, 46)
            ),
            Color.rgb(35, 105, 190),
            22
        )

        setPadding(dp(16), dp(11), dp(14), dp(11))
        elevation = dp(3).toFloat()
    }

    // Device information
    val left = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
    }

    val heading = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
    }

    heading.addView(
        ModernIconView(context, "device", cyan),
        LinearLayout.LayoutParams(dp(20), dp(20))
    )

    heading.addView(
        text("DEVICE STATUS", 11f, muted, true).apply {
            setPadding(dp(8), 0, 0, 0)
        }
    )

    left.addView(heading)

    val connection = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(0, dp(5), 0, 0)
    }

    val statusDot = View(context).apply {
        background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.rgb(255, 166, 65))
        }
    }

    connection.addView(
        statusDot,
        LinearLayout.LayoutParams(dp(8), dp(8))
    )

    connection.addView(
        text("Not connected", 15f, white, true).apply {
            setPadding(dp(8), 0, 0, 0)
        }
    )

    left.addView(connection)

    row.addView(
        left,
        LinearLayout.LayoutParams(0, -2, 1f)
    )

    // Subtle divider
    row.addView(
        View(context).apply {
            setBackgroundColor(0x557AA9DD)
        },
        LinearLayout.LayoutParams(dp(1), dp(43))
    )

    // Battery panel
    val batteryPanel = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        setPadding(dp(13), dp(5), dp(5), dp(5))

        background = GradientDrawable().apply {
            setColor(0x332B70B8)
            cornerRadius = dp(13).toFloat()
            setStroke(dp(1), 0x557ABEFF)
        }
    }

    val batteryRow = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER

        addView(
            ModernIconView(context, "battery", cyan),
            LinearLayout.LayoutParams(dp(23), dp(23))
        )

        addView(
            text("—", 16f, white, true).apply {
                setPadding(dp(6), 0, 0, 0)
            }
        )
    }

    batteryPanel.addView(batteryRow)

    batteryPanel.addView(
        text("BATTERY", 9f, muted, true).apply {
            gravity = Gravity.CENTER
            setPadding(0, dp(2), 0, 0)
        }
    )

    row.addView(batteryPanel)

    return row
}
