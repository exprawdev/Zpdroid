package com.exprawdev.zpdroid.ui

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog

class DashboardScreen(
    private val context: Context
) {

    private val navy = Color.rgb(3, 12, 34)
    private val white = Color.WHITE
    private val muted = Color.rgb(178, 204, 239)
    private val blue = Color.rgb(0, 126, 255)

    private fun dp(value: Int): Int =
        (value * context.resources.displayMetrics.density).toInt()

    private fun text(
        value: String,
        size: Float,
        color: Int = white,
        bold: Boolean = false
    ): TextView {
        return TextView(context).apply {
            text = value
            textSize = size
            setTextColor(color)
            if (bold) setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER_VERTICAL
        }
    }

    private fun gradient(
        colors: IntArray,
        stroke: Int = blue,
        radius: Int = 20
    ): GradientDrawable {
        return GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            colors
        ).apply {
            cornerRadius = dp(radius).toFloat()
            setStroke(dp(1), stroke)
        }
    }

    private fun toast(message: String) {
        Toast.makeText(
            context,
            message,
            Toast.LENGTH_SHORT
        ).show()
    }

    fun create(
        displayName: String,
        email: String,
        onSignOut: () -> Unit
    ): View {

        val root = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(navy)
        }

        val scroll = ScrollView(context).apply {
            clipToPadding = false
            isFillViewport = false
        }

        val content = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(10), 0, dp(16))
        }

        content.addView(
            header(),
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                -2
            ).apply {
                leftMargin = dp(14)
                rightMargin = dp(14)
            }
        )

        // Full-width map: no outer border and no side margins.
        content.addView(
            mapCard(),
            marginParams(300, 12, 0)
        )

        content.addView(
            deviceCard(),
            marginParams(84, 12)
        )

        val firstRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
        }

        firstRow.addView(
            featureCard(
                "◉",
                "Remote Camera",
                "Remote camera access",
                intArrayOf(
                    Color.rgb(0, 125, 255),
                    Color.rgb(5, 35, 100)
                )
            ),
            LinearLayout.LayoutParams(0, dp(140), 1f).apply {
                rightMargin = dp(7)
            }
        )

        firstRow.addView(
            featureCard(
                "♫",
                "Sound Around",
                "Ambient sound access",
                intArrayOf(
                    Color.rgb(0, 180, 145),
                    Color.rgb(0, 65, 75)
                )
            ),
            LinearLayout.LayoutParams(0, dp(140), 1f).apply {
                leftMargin = dp(7)
            }
        )

        content.addView(
            firstRow,
            marginParams(140, 12)
        )

        val secondRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
        }

        secondRow.addView(
            featureCard(
                "▦",
                "Typed Texts",
                "Text activity",
                intArrayOf(
                    Color.rgb(151, 35, 255),
                    Color.rgb(55, 0, 120)
                )
            ),
            LinearLayout.LayoutParams(0, dp(140), 1f).apply {
                rightMargin = dp(7)
            }
        )

        secondRow.addView(
            featureCard(
                "▣",
                "Live Screen",
                "Screen sharing",
                intArrayOf(
                    Color.rgb(255, 145, 0),
                    Color.rgb(135, 45, 0)
                )
            ),
            LinearLayout.LayoutParams(0, dp(140), 1f).apply {
                leftMargin = dp(7)
            }
        )

        content.addView(
            secondRow,
            marginParams(140, 12)
        )

        content.addView(
            liveLocationCard(),
            marginParams(110, 14)
        )

        scroll.addView(content)

        root.addView(
            scroll,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        )

        root.addView(
            bottomNavigation(
                displayName,
                email,
                onSignOut
            )
        )

        return root
    }

    private fun header(): View {
        val row = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(5), 0, dp(8))
        }

        val logo = text("Z", 38f, Color.CYAN, true).apply {
            gravity = Gravity.CENTER
            background = gradient(
                intArrayOf(
                    Color.rgb(0, 65, 145),
                    Color.rgb(0, 15, 55)
                ),
                Color.CYAN,
                22
            )
        }

        row.addView(
            logo,
            LinearLayout.LayoutParams(dp(62), dp(66))
        )

        val brand = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), 0, 0, 0)
        }

        brand.addView(text("ZPDROID", 25f, white, true))
        brand.addView(
            text("SMART DEVICE CONTROL", 10f, muted, true)
        )

        row.addView(
            brand,
            LinearLayout.LayoutParams(0, -2, 1f)
        )

        row.addView(
            text("♟", 25f).apply {
                gravity = Gravity.CENTER
                setOnClickListener {
                    toast("No new notifications.")
                }
            },
            LinearLayout.LayoutParams(dp(42), dp(55))
        )

        row.addView(
            text("⚙", 29f).apply {
                gravity = Gravity.CENTER
                setOnClickListener {
                    toast("Settings coming soon.")
                }
            },
            LinearLayout.LayoutParams(dp(48), dp(55))
        )

        return row
    }

    private fun mapCard(): View {
        val frame = FrameLayout(context).apply {
            setBackgroundColor(Color.TRANSPARENT)
            clipToOutline = false
            elevation = 0f
        }

        val map = MapPreviewView(context)

        // Map touches both screen edges.
        frame.addView(
            map,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        val live = text(
            "▣  Live Location  ›",
            15f,
            Color.rgb(0, 50, 120),
            true
        ).apply {
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                cornerRadius = dp(30).toFloat()
            }
            setPadding(dp(16), dp(10), dp(16), dp(10))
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

        val target = text("◎", 30f, navy, true).apply {
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                shape = GradientDrawable.OVAL
            }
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

        val zoom = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                cornerRadius = dp(14).toFloat()
            }
        }

        zoom.addView(
            text("+", 30f, navy, true).apply {
                gravity = Gravity.CENTER
                setOnClickListener {
                    map.zoomIn()
                }
            },
            LinearLayout.LayoutParams(dp(52), dp(48))
        )

        zoom.addView(
            text("−", 30f, navy, true).apply {
                gravity = Gravity.CENTER
                setOnClickListener {
                    map.zoomOut()
                }
            },
            LinearLayout.LayoutParams(dp(52), dp(48))
        )

        frame.addView(
            zoom,
            FrameLayout.LayoutParams(
                -2,
                -2,
                Gravity.END or Gravity.CENTER_VERTICAL
            ).apply {
                setMargins(0, 0, dp(14), dp(42))
            }
        )

        val address = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(10), dp(12), dp(10))
            background = GradientDrawable().apply {
                setColor(0xD91A2D48.toInt())
                cornerRadius = dp(18).toFloat()
            }

            addView(
                text(
                    "⌖  Device location unavailable",
                    14f,
                    white,
                    true
                )
            )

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

    private fun deviceCard(): View {
        val row = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = gradient(
                intArrayOf(
                    Color.rgb(7, 35, 78),
                    Color.rgb(2, 17, 48)
                ),
                Color.rgb(0, 115, 255),
                24
            )
            setPadding(dp(14), dp(10), dp(12), dp(10))
        }

        val left = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
        }

        left.addView(
            text("●  Device Status", 14f, muted)
        )

        left.addView(
            text("No device connected", 17f, white, true)
        )

        row.addView(
            left,
            LinearLayout.LayoutParams(0, -2, 1f)
        )

        val divider = View(context).apply {
            setBackgroundColor(0x665A8ACB)
        }

        row.addView(
            divider,
            LinearLayout.LayoutParams(dp(1), dp(48))
        )

        row.addView(
            text("▣  —", 17f, white, true).apply {
                gravity = Gravity.CENTER
                setPadding(dp(12), 0, dp(8), 0)
            }
        )

        row.addView(
            text("⌁  Wi-Fi", 14f, Color.CYAN, true).apply {
                gravity = Gravity.CENTER
            }
        )

        return row
    }

    private fun featureCard(
        icon: String,
        title: String,
        description: String,
        colors: IntArray
    ): View {

        val card = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(9), dp(10), dp(8), dp(10))
            background = gradient(colors, colors[0], 22)
            elevation = dp(3).toFloat()

            setOnClickListener {
                toast("$title requires device connection and permission.")
            }
        }

        val iconBox = TextView(context).apply {
            text = icon
            textSize = 39f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)

            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(0x553FFFFF)
                setStroke(dp(1), 0x88FFFFFF.toInt())
            }
        }

        card.addView(
            iconBox,
            LinearLayout.LayoutParams(dp(70), dp(70))
        )

        val labels = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(9), 0, 0, 0)
        }

        labels.addView(
            text(title, 15f, white, true)
        )

        labels.addView(
            text(description, 11f, Color.rgb(225, 238, 255))
        )

        card.addView(
            labels,
            LinearLayout.LayoutParams(0, -2, 1f)
        )

        card.addView(
            text("›", 30f, white, true).apply {
                gravity = Gravity.CENTER
            }
        )

        return card
    }

    private fun liveLocationCard(): View {
        val row = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(14), dp(12), dp(12), dp(12))

            background = gradient(
                intArrayOf(
                    Color.rgb(0, 100, 220),
                    Color.rgb(0, 35, 105)
                ),
                Color.CYAN,
                22
            )

            setOnClickListener {
                toast("Live Location requires a connected device.")
            }
        }

        row.addView(
            text("🗺", 42f).apply {
                gravity = Gravity.CENTER
            },
            LinearLayout.LayoutParams(dp(76), dp(72))
        )

        val labels = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), 0, 0, 0)
        }

        labels.addView(
            text("Live Location", 20f, white, true)
        )

        labels.addView(
            text(
                "Track device location in real time",
                12f,
                muted
            )
        )

        row.addView(
            labels,
            LinearLayout.LayoutParams(0, -2, 1f)
        )

        row.addView(
            text("›", 30f, white, true)
        )

        return row
    }

    private fun bottomNavigation(
        displayName: String,
        email: String,
        onSignOut: () -> Unit
    ): View {

        val bar = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER

            background = gradient(
                intArrayOf(
                    Color.rgb(5, 25, 62),
                    Color.rgb(2, 10, 32)
                ),
                Color.rgb(0, 90, 220),
                30
            )

            setPadding(0, dp(8), 0, dp(10))
        }

        val items = listOf(
            Triple("⌂", "Home", true),
            Triple("▣", "Devices", false),
            Triple("▥", "Activity", false),
            Triple("●", "Account", false)
        )

        items.forEach { item ->

            val tab = LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(0, dp(5), 0, dp(5))

                setOnClickListener {
                    when (item.second) {
                        "Home" -> toast("Home")

                        "Devices" ->
                            toast("Devices coming soon.")

                        "Activity" ->
                            toast("Activity coming soon.")

                        "Account" ->
                            showAccount(
                                displayName,
                                email,
                                onSignOut
                            )
                    }
                }
            }

            tab.addView(
                text(
                    item.first,
                    29f,
                    if (item.third) Color.CYAN else muted,
                    true
                ).apply {
                    gravity = Gravity.CENTER
                }
            )

            tab.addView(
                text(
                    item.second,
                    13f,
                    if (item.third) Color.CYAN else muted,
                    true
                ).apply {
                    gravity = Gravity.CENTER
                }
            )

            bar.addView(
                tab,
                LinearLayout.LayoutParams(0, dp(66), 1f)
            )
        }

        return bar
    }

    private fun showAccount(
        displayName: String,
        email: String,
        onSignOut: () -> Unit
    ) {
        AlertDialog.Builder(context)
            .setTitle("Zpdroid Account")
            .setMessage("$displayName\n$email")
            .setPositiveButton("Sign out") { _, _ ->
                onSignOut()
            }
            .setNegativeButton("Close", null)
            .show()
    }

    private fun marginParams(
        height: Int,
        top: Int = 0,
        horizontal: Int = 14
    ): LinearLayout.LayoutParams {
        return LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(height)
        ).apply {
            topMargin = dp(top)
            leftMargin = dp(horizontal)
            rightMargin = dp(horizontal)
        }
    }
}
