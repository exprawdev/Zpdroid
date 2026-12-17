package com.exprawdev.zpdroid

import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import com.exprawdev.zpdroid.auth.GoogleAuthManager
import com.exprawdev.zpdroid.ui.DashboardScreen
import com.exprawdev.zpdroid.ui.LoginScreen
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser

class MainActivity : AppCompatActivity() {

    private lateinit var auth: FirebaseAuth
    private lateinit var googleAuth: GoogleAuthManager

    private var loginStatus: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        FirebaseApp.initializeApp(this)

        auth = FirebaseAuth.getInstance()

        googleAuth = GoogleAuthManager(
            activity = this,
            auth = auth
        )

        render(auth.currentUser)
    }

    private fun render(user: FirebaseUser?) {

        if (user == null) {
            setContentView(
                LoginScreen(this).create(
                    onGoogleLogin = ::startGoogleLogin,
                    status = loginStatus
                )
            )
        } else {
            setContentView(
                DashboardScreen(this).create(
                    displayName = user.displayName ?: "Zpdroid User",
                    email = user.email.orEmpty(),
                    onSignOut = ::signOut
                )
            )
        }
    }

    private fun startGoogleLogin() {

        loginStatus = "Connecting to Google..."

        render(null)

        googleAuth.signIn { result ->

            result.onSuccess { user ->
                loginStatus = null
                render(user)
            }

            result.onFailure { error ->
                loginStatus = error.localizedMessage
                    ?: "Unable to sign in. Please try again."

                render(null)
            }
        }
    }

    private fun signOut() {

        googleAuth.signOut {
            loginStatus = null
            render(null)
        }
    }
}
