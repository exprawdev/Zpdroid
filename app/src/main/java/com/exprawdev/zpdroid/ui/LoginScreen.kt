package com.exprawdev.zpdroid.ui

import android.view.View
import android.widget.LinearLayout

class LoginScreen(
    private val context: android.content.Context
) {

    fun create(
        onGoogleLogin: () -> Unit,
        status: String? = null
    ): View {
        val root = ScreenFactory.createRoot(context)

        root.gravity = ScreenFactory.center()

        val logo = ScreenFactory.text(
            context,
            "Z",
            44f,
            ScreenFactory.WHITE,
            true
        ).apply {
            gravity = ScreenFactory.center()
            background = ScreenFactory.rounded(
                ScreenFactory.BLUE,
                22
            )
        }

        root.addView(
            logo,
            LinearLayout.LayoutParams(
                ScreenFactory.dp(context, 78),
                ScreenFactory.dp(context, 78)
            ).apply {
                gravity = ScreenFactory.center()
            }
        )

        root.addView(
            ScreenFactory.text(
                context,
                "Zpdroid",
                30f,
                ScreenFactory.WHITE,
                true
            ).apply {
                gravity = ScreenFactory.center()
                setPadding(0, 24, 0, 8)
            }
        )

        root.addView(
            ScreenFactory.text(
                context,
                "Your devices, clearly connected.",
                15f,
                ScreenFactory.MUTED
            ).apply {
                gravity = ScreenFactory.center()
            }
        )

        root.addView(
            ScreenFactory.button(
                context,
                "G    Continue with Google",
                ScreenFactory.BLUE,
                onGoogleLogin
            ),
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                ScreenFactory.dp(context, 54)
            ).apply {
                topMargin = ScreenFactory.dp(context, 32)
            }
        )

        if (!status.isNullOrBlank()) {
            root.addView(
                ScreenFactory.text(
                    context,
                    status,
                    13f,
                    ScreenFactory.MUTED
                ).apply {
                    gravity = ScreenFactory.center()
                    setPadding(0, 16, 0, 0)
                }
            )
        }

        return root
    }
}
