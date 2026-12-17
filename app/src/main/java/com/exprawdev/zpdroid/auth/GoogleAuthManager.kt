package com.exprawdev.zpdroid.auth

import androidx.appcompat.app.AppCompatActivity
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialException
import androidx.lifecycle.lifecycleScope
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.launch

class GoogleAuthManager(
    private val activity: AppCompatActivity,
    private val auth: FirebaseAuth
) {
    private val credentialManager =
        CredentialManager.create(activity)

    fun signIn(
        onResult: (Result<FirebaseUser>) -> Unit
    ) {
        activity.lifecycleScope.launch {
            try {
                val resourceId = activity.resources.getIdentifier(
                    "default_web_client_id",
                    "string",
                    activity.packageName
                )

                check(resourceId != 0) {
                    "Firebase configuration is missing."
                }

                val webClientId =
                    activity.getString(resourceId)

                val googleOption = GetGoogleIdOption.Builder()
                    .setServerClientId(webClientId)
                    .setFilterByAuthorizedAccounts(false)
                    .setAutoSelectEnabled(false)
                    .build()

                val request = GetCredentialRequest.Builder()
                    .addCredentialOption(googleOption)
                    .build()

                val response = credentialManager.getCredential(
                    context = activity,
                    request = request
                )

                val credential = GoogleIdTokenCredential.createFrom(
                    response.credential.data
                )

                val firebaseCredential =
                    GoogleAuthProvider.getCredential(
                        credential.idToken,
                        null
                    )

                auth.signInWithCredential(firebaseCredential)
                    .addOnCompleteListener(activity) { task ->

                        if (task.isSuccessful) {
                            val user = auth.currentUser

                            if (user != null) {
                                onResult(Result.success(user))
                            } else {
                                onResult(
                                    Result.failure(
                                        IllegalStateException(
                                            "User session is empty."
                                        )
                                    )
                                )
                            }
                        } else {
                            onResult(
                                Result.failure(
                                    task.exception
                                        ?: Exception("Google login failed.")
                                )
                            )
                        }
                    }

            } catch (error: GetCredentialException) {
                onResult(Result.failure(error))
            } catch (error: Exception) {
                onResult(Result.failure(error))
            }
        }
    }

    fun signOut(onComplete: () -> Unit) {
        auth.signOut()

        activity.lifecycleScope.launch {
            try {
                credentialManager.clearCredentialState(
                    ClearCredentialStateRequest()
                )
            } catch (_: Exception) {
                // Firebase session is already cleared.
            }

            onComplete()
        }
    }
}
