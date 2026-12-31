package io.github.fiddur.grotti

import android.annotation.SuppressLint
import android.content.SharedPreferences
import android.database.SQLException
import androidx.core.content.edit
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Me
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.EventStream
import io.github.fiddur.grotti.core.Lists
import io.github.fiddur.grotti.core.Live
import io.github.fiddur.grotti.core.LocalCopy
import io.github.fiddur.grotti.core.Overview
import io.github.fiddur.grotti.core.PhoneLink
import io.github.fiddur.grotti.core.Pictures
import io.github.fiddur.grotti.core.Removed
import io.github.fiddur.grotti.core.ServerClock
import io.github.fiddur.grotti.core.ServerState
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
import io.github.fiddur.grotti.core.askState
import io.github.fiddur.grotti.core.authorOf
import io.github.fiddur.grotti.core.chosen
import io.github.fiddur.grotti.core.inOrder
import io.github.fiddur.grotti.core.overview
import io.github.fiddur.grotti.core.readSignIn
import io.github.fiddur.grotti.core.signInPage
import io.github.fiddur.grotti.core.signedInWith
import io.github.fiddur.grotti.core.startSignIn
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.withContext
import okhttp3.Dispatcher
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Response
import java.io.File
import java.io.IOException
import java.time.Instant
import java.util.UUID
import kotlin.coroutines.cancellation.CancellationException

private const val ADDRESS = "address"
private const val ACCESS = "access"
private const val REFRESH = "refresh"
private const val UNTIL = "until"
private const val STATE = "state"
private const val VERIFIER = "verifier"

/** ENDED: the server has ended it, but the copy of the lists is still here. */
enum class SignIn { YES, ENDED, NO }

enum class SigningIn { DONE, DECLINED, NOT_OURS, OTHER_ADDRESS, USED_UP, NO_ANSWER, NOT_SAVED, TOO_OLD }

@SuppressLint("ApplySharedPref", "UseKtx")
private class SavedTokens(private val saved: SharedPreferences, private val address: String) : TokenShelf {
    private val isOurs: Boolean
        get() = saved.getString(ADDRESS, null) == address

    override fun read(): Tokens? {
        if (!isOurs) return null
        val access = saved.getString(ACCESS, null) ?: return null
        val refresh = saved.getString(REFRESH, null) ?: return null

        return Tokens(access, refresh, Instant.ofEpochMilli(saved.getLong(UNTIL, 0)))
    }

    override fun save(tokens: Tokens?) {
        if (tokens == null && !isOurs) return
        val change = saved.edit()
        if (tokens == null) {
            change.remove(ADDRESS).remove(ACCESS).remove(REFRESH).remove(UNTIL)
        } else {
            change.putString(ADDRESS, address)
                .putString(ACCESS, tokens.access)
                .putString(REFRESH, tokens.refresh)
                .putLong(UNTIL, tokens.until.toEpochMilli())
        }
        if (!change.commit() && tokens != null) throw IOException("The sign-in could not be saved")
    }
}

class StillWaiting : Exception()

class Account(
    val address: String,
    private val saved: SharedPreferences,
    sql: Sql,
    client: OkHttpClient,
    private val phoneName: String,
    folder: File,
) {
    @Volatile
    private var isLeaving = false
    private val own = client.newBuilder().dispatcher(Dispatcher()).build()
    private val tokenDesk = TokenDesk(own, address, Instant::now)
    private val keeper = TokenKeeper(SavedTokens(saved, address), tokenDesk, Instant::now, onSignedOut = ::lookAgain)
    val copy = LocalCopy(sql, BuildConfig.VERSION_NAME)
    private val clock = ServerClock(Instant::now, { copy.clock }, { copy.clock = it })
    private val calls = own.signedInWith(keeper).newBuilder().addInterceptor(clock).addInterceptor(::unlessLeaving).build()
    val waiting = Waiting(sql, copy, BuildConfig.VERSION_NAME, clock::now, { UUID.randomUUID().toString() })
    val lists = Lists(copy, waiting, now = clock::now)
    val grotti = Grotti(address, BuildConfig.VERSION_NAME, { null }, calls)
    val sync = Sync(copy, waiting, grotti)
    val pictures = Pictures(own, address, folder)
    /** Shown at once when someone comes back to the overview. */
    @Volatile
    var overview: Overview? = null
        private set

    /** What was removed last, which every page of its list offers to bring back for a while. */
    val removed = MutableStateFlow<Removed?>(null)

    /** When it was first told that there is no connection, which every page tells of. By the clock that never stops. */
    var cutOffAt: Long? = null
    val live = Live(
        sync::catchUp,
        untold = { withContext(Dispatchers.IO) { copy.untold } },
        haveTold = { told -> save { copy.haveTold(told) } },
        EventStream(calls, address)::listen,
    )
    private val current = MutableStateFlow(signInNow())
    val signIn: StateFlow<SignIn> = current

    /** Changes are saved one after the other, in the order that they were made. */
    private val desk = Dispatchers.IO.limitedParallelism(1)

    /** By the server's clock. */
    fun now(): Instant = clock.now()

    /** As the author of what is done here. */
    val me: Author?
        get() = copy.person?.let(::authorOf)

    fun readOverview(): Overview {
        val all = lists.all()
        val households = copy.households()
        val chosen = households.chosen(copy.chosenHousehold)
        val groups = overview(all.map { it.list }, households, chosen)
        val toLookAt = all.associate { it.list.id to it.toLookAt }
        val trips = all.mapNotNull { (list) -> lists.trips.on(list.id)?.let { list.id to it } }.toMap()

        return Overview(chosen, households.inOrder(), groups, toLookAt, copy.isComplete, copy.person?.id, trips)
            .also { overview = it }
    }

    /** Sends what waits here before something is done with [ids] that only the server can do. */
    suspend fun sendAbout(vararg ids: String) {
        sync.catchUp()
        if (withContext(Dispatchers.IO) { lists.isWaiting(ids.toSet()) }) throw StillWaiting()
    }

    /** Says whether there was room for it on the phone. */
    suspend fun make(change: Lists.() -> Unit): Boolean = save { lists.change() }

    /** It is only a wish, so nothing is said when there is no room for it. */
    suspend fun chooseHousehold(id: String): Boolean = save { copy.chooseHousehold(id) }

    suspend fun save(work: () -> Unit): Boolean = withContext(desk) {
        try {
            work()
            true
        } catch (_: SQLException) {
            false
        }
    }

    fun startSignIn(): String {
        val started = startSignIn(address)
        saved.edit {
            putString(STATE, started.state)
            putString(VERIFIER, started.verifier)
        }

        return signInPage(started, SIGNED_IN, phoneName)
    }

    suspend fun finishSignIn(back: String): SigningIn {
        val started = started() ?: return SigningIn.NOT_OURS

        return when (val answer = readSignIn(started, back)) {
            is SignInAnswer.Code -> {
                forgetStarted()
                take(tokenDesk.withCode(answer.code, started, SIGNED_IN))
            }

            SignInAnswer.Declined -> {
                forgetStarted()
                SigningIn.DECLINED
            }

            SignInAnswer.NotOurs -> SigningIn.NOT_OURS

            SignInAnswer.OtherAddress -> {
                forgetStarted()
                SigningIn.OTHER_ADDRESS
            }
        }
    }

    suspend fun askState(): ServerState = askState(own, address)

    suspend fun signInWith(link: PhoneLink): SigningIn = take(tokenDesk.withPhoneLink(link.code, phoneName))

    /** Forgets everything here at once. The tokens that are left can be given [back] when there is time. */
    suspend fun signOut(): Tokens? {
        isLeaving = true
        own.dispatcher.cancelAll()
        val tokens = try {
            sync.end(keeper::forget)
        } catch (failure: SQLException) {
            isLeaving = false
            throw failure
        }
        forgetStarted()
        pictures.end()

        return tokens
    }

    suspend fun giveBack(tokens: Tokens) = tokenDesk.giveBack(tokens)

    /** A reading that is cut off would otherwise go on with its next question, and leaving waits for it. */
    private fun unlessLeaving(chain: Interceptor.Chain): Response {
        if (isLeaving) throw IOException("The person is leaving this server")

        return chain.proceed(chain.request())
    }

    private fun signInNow(): SignIn = when {
        keeper.isSignedIn -> SignIn.YES
        copy.person != null -> SignIn.ENDED
        else -> SignIn.NO
    }

    private fun lookAgain() {
        current.value = signInNow()
    }

    private suspend fun take(answer: TokenAnswer): SigningIn = when (answer) {
        is TokenAnswer.Given -> startAs(answer.tokens)

        TokenAnswer.Refused -> SigningIn.USED_UP
        TokenAnswer.NoAnswer -> SigningIn.NO_ANSWER
    }

    private suspend fun startAs(tokens: Tokens): SigningIn {
        val whose = whoseAre(tokens)
        val before = copy.person?.id
        val result = try {
            if (sync.startAs(whose.me) { keeper.signedIn(tokens) }) SigningIn.DONE else whose.otherwise
        } catch (_: IOException) {
            SigningIn.NOT_SAVED
        } catch (_: SQLException) {
            SigningIn.NOT_SAVED
        }
        if (copy.person?.id != before) live.forgetSent()
        if (result == SigningIn.NOT_SAVED) keeper.forget()
        if (result != SigningIn.DONE) tokenDesk.giveBack(tokens)
        lookAgain()

        return result
    }

    private data class Whose(val me: Me?, val otherwise: SigningIn = SigningIn.NO_ANSWER)

    private suspend fun whoseAre(tokens: Tokens): Whose = try {
        Whose(Grotti(address, BuildConfig.VERSION_NAME, { tokens.access }, own).me.getMe())
    } catch (stopped: CancellationException) {
        throw stopped
    } catch (failure: Exception) {
        val isTooOld = refusalIn(failure)?.error == RefusalCode.APP_TOO_OLD
        Whose(null, if (isTooOld) SigningIn.TOO_OLD else SigningIn.NO_ANSWER)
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
