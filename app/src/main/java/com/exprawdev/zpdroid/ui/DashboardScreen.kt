
private fun mapCard(): View {
    val frame = FrameLayout(context).apply {
        setBackgroundColor(Color.TRANSPARENT)
        clipToOutline = false
        elevation = 0f
    }

    val map = MapPreviewView(context)

    frame.addView(
        map,
        FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        )
    )

    val live = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
        setPadding(dp(14), dp(8), dp(14), dp(8))

        background = GradientDrawable().apply {
            setColor(Color.WHITE)
            cornerRadius = dp(30).toFloat()
        }

        addView(
            ModernIconView(
                context,
                "location",
                Color.rgb(0, 100, 210)
            ),
            LinearLayout.LayoutParams(dp(19), dp(19))
        )

        addView(
            text(
                "Live Location  ›",
                14f,
                Color.rgb(0, 50, 120),
                true
            ).apply {
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(7), 0, 0, 0)
            }
        )
    }

    frame.addView(
        live,
        FrameLayout.LayoutParams(
            -2,
            dp(42),
            Gravity.TOP or Gravity.START
        ).apply {
            setMargins(dp(16), dp(18), 0, 0)
        }
    )

    val target = FrameLayout(context).apply {
        background = GradientDrawable().apply {
            setColor(Color.WHITE)
            shape = GradientDrawable.OVAL
        }

        addView(
            ModernIconView(context, "target", navy),
            FrameLayout.LayoutParams(
                dp(29),
                dp(29),
                Gravity.CENTER
            )
        )

        setOnClickListener {
            toast("Connect a device to see its location.")
        }
    }

    frame.addView(
        target,
        FrameLayout.LayoutParams(
            dp(48),
            dp(48),
            Gravity.TOP or Gravity.END
        ).apply {
            setMargins(0, dp(16), dp(14), 0)
        }
    )

    val address = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(10), dp(12), dp(10))

        background = GradientDrawable().apply {
            setColor(0xD91A2D48.toInt())
            cornerRadius = dp(18).toFloat()
        }

        val firstLine = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        firstLine.addView(
            ModernIconView(context, "location", cyan),
            LinearLayout.LayoutParams(dp(19), dp(19))
        )

        firstLine.addView(
            text(
                "Device location unavailable",
                14f,
                white,
                true
            ).apply {
                setPadding(dp(8), 0, 0, 0)
            }
        )

        addView(firstLine)

        addView(
            text(
                "Connect a device to view its location",
                12f,
                muted
            )
        )
    }

    frame.addView(
        address,
        FrameLayout.LayoutParams(
            -1,
            -2,
            Gravity.BOTTOM
        ).apply {
            setMargins(dp(12), 0, dp(12), dp(12))
        }
    )

    return frame
}
