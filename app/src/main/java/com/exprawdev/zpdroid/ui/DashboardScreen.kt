package com.exprawdev.zpdroid.ui

import android.view.View
import android.widget.LinearLayout

class DashboardScreen(
    private val context: android.content.Context
) {

    fun create(
        displayName: String,
        email: String,
        onSignOut: () -> Unit
    ): View {

        val root = ScreenFactory.createRoot(context)

        root.addView(
            ScreenFactory.text(
                context,
                "Zpdroid",
                28f,
                ScreenFactory.WHITE,
                true
            )
        )

        root.addView(
            ScreenFactory.text(
                context,
                "Dashboard",
                16f,
                ScreenFactory.MUTED
            ).apply {
                setPadding(0, 6, 0, 28)
            }
        )

        val profile = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            background = ScreenFactory.rounded(
                ScreenFactory.SURFACE,
                20
            )
            setPadding(20, 22, 20, 22)
        }

        profile.addView(
            ScreenFactory.text(
                context,
                "Welcome",
                14f,
                ScreenFactory.MUTED
            )
        )

        profile.addView(
            ScreenFactory.text(
                context,
                displayName,
                22f,
                ScreenFactory.WHITE,
                true
            ).apply {
                setPadding(0, 8, 0, 4)
            }
        )

        profile.addView(
            ScreenFactory.text(
                context,
                email,
                14f,
                ScreenFactory.MUTED
            )
        )

        root.addView(
            profile,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )

        root.addView(
            ScreenFactory.text(
                context,
                "Your connected devices will appear here.",
                15f,
                ScreenFactory.MUTED
            ).apply {
                setPadding(0, 28, 0, 24)
            }
        )

        root.addView(
            ScreenFactory.button(
                context,
                "Sign out",
                ScreenFactory.SURFACE,
                onSignOut
            ),
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                ScreenFactory.dp(context, 52)
            )
        )

        return root
    }
}
