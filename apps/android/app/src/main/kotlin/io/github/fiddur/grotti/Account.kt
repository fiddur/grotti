package io.github.fiddur.grotti

import android.annotation.SuppressLint
import android.content.SharedPreferences
import androidx.core.content.edit
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.core.EventStream
import io.github.fiddur.grotti.core.Live
import io.github.fiddur.grotti.core.LocalCopy
import io.github.fiddur.grotti.core.PhoneLink
import io.github.fiddur.grotti.core.ServerClock
import io.github.fiddur.grotti.core.SignInAnswer
import io.github.fiddur.grotti.core.SignInStarted
import io.github.fiddur.grotti.core.Sql
import io.github.fiddur.grotti.core.Sync
import io.github.fiddur.grotti.core.TokenAnswer
import io.github.fiddur.grotti.core.TokenDesk
import io.github.fiddur.grotti.core.TokenKeeper
import io.github.fiddur.grotti.core.TokenShelf
import io.github.fiddur.grotti.core.Tokens
import io.github.fiddur.grotti.core.Waiting
import io.github.fiddur.grotti.core.readSignIn
import io.github.fiddur.grotti.core.signInPage
import io.github.fiddur.grotti.core.signedInWith
import io.github.fiddur.grotti.core.startSignIn
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import java.time.Instant
import java.util.UUID

private const val ACCESS = "access"
private const val REFRESH = "refresh"
private const val UNTIL = "until"
private const val STATE = "state"
private const val VERIFIER = "verifier"

/** ENDED: the server has ended the sign-in, but the copy of the lists is still here. */
enum class SignIn { YES, ENDED, NO }

/** How a try to sign in went. */
enum class SigningIn { DONE, DECLINED, NOT_OURS, USED_UP, NO_ANSWER }

@SuppressLint("ApplySharedPref", "UseKtx")
private class SavedTokens(private val saved: SharedPreferences) : TokenShelf {
    override fun read(): Tokens? {
        val access = saved.getString(ACCESS, null) ?: return null
        val refresh = saved.getString(REFRESH, null) ?: return null

        return Tokens(access, refresh, Instant.ofEpochMilli(saved.getLong(UNTIL, 0)))
    }

    override fun save(tokens: Tokens?) {
        val change = saved.edit()
        if (tokens == null) {
            change.remove(ACCESS).remove(REFRESH).remove(UNTIL)
        } else {
            change.putString(ACCESS, tokens.access)
                .putString(REFRESH, tokens.refresh)
                .putLong(UNTIL, tokens.until.toEpochMilli())
        }
        check(change.commit()) { "The sign-in could not be saved" }
    }
}

/** Whoever uses this phone, on the server at [address]: their sign-in, their copy of the lists and what waits. */
class Account(
    private val address: String,
    private val saved: SharedPreferences,
    sql: Sql,
    client: OkHttpClient,
    private val phoneName: String,
) {
    private val desk = TokenDesk(client, address, Instant::now)
    private val keeper = TokenKeeper(SavedTokens(saved), desk, Instant::now, onSignedOut = ::lookAgain)
    val copy = LocalCopy(sql, BuildConfig.VERSION_NAME)
    private val clock = ServerClock(Instant::now, { copy.clock }, { copy.clock = it })
    private val calls = client.signedInWith(keeper).newBuilder().addInterceptor(clock).build()
    val waiting = Waiting(sql, copy, BuildConfig.VERSION_NAME, clock::now, { UUID.randomUUID().toString() })
    val grotti = Grotti(address, BuildConfig.VERSION_NAME, { null }, calls)
    val sync = Sync(copy, waiting, grotti)
    val live = Live(sync::catchUp, EventStream(calls, address)::listen)
    private val current = MutableStateFlow(signInNow())
    val signIn: StateFlow<SignIn> = current

    /** The page for the browser. What was started is saved, since the app may be closed while the browser is open. */
    fun startSignIn(): String {
        val started = startSignIn(address)
        saved.edit {
            putString(STATE, started.state)
            putString(VERIFIER, started.verifier)
        }

        return signInPage(started, SIGNED_IN, phoneName)
    }

    /** What the browser came [back] with. It is only looked at once. */
    suspend fun finishSignIn(back: String): SigningIn {
        val started = started() ?: return SigningIn.NOT_OURS

        return when (val answer = readSignIn(started, back)) {
            is SignInAnswer.Code -> {
                forgetStarted()
                take(desk.withCode(answer.code, started, SIGNED_IN))
            }

            SignInAnswer.Declined -> {
                forgetStarted()
                SigningIn.DECLINED
            }

            SignInAnswer.NotOurs -> SigningIn.NOT_OURS
        }
    }

    suspend fun signInWith(link: PhoneLink): SigningIn = take(desk.withPhoneLink(link.code, phoneName))

    suspend fun signOut() {
        withContext(Dispatchers.IO) { copy.clear() }
        keeper.signOut()
        lookAgain()
    }

    private fun signInNow(): SignIn = when {
        keeper.isSignedIn -> SignIn.YES
        copy.me != null -> SignIn.ENDED
        else -> SignIn.NO
    }

    private fun lookAgain() {
        current.value = signInNow()
    }

    private suspend fun take(answer: TokenAnswer): SigningIn = when (answer) {
        is TokenAnswer.Given -> {
            keeper.signedIn(answer.tokens)
            lookAgain()
            SigningIn.DONE
        }

        TokenAnswer.Refused -> SigningIn.USED_UP
        TokenAnswer.NoAnswer -> SigningIn.NO_ANSWER
    }

    private fun started(): SignInStarted? {
        val state = saved.getString(STATE, null) ?: return null
        val verifier = saved.getString(VERIFIER, null) ?: return null

        return SignInStarted(address, state, verifier)
    }

    private fun forgetStarted() = saved.edit {
        remove(STATE)
        remove(VERIFIER)
    }

    companion object {
        const val SIGNED_IN = "${BuildConfig.APPLICATION_ID}:/signed-in"
    }
}
