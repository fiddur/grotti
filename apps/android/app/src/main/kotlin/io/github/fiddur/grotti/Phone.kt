package io.github.fiddur.grotti

import android.content.SharedPreferences
import android.database.SQLException
import androidx.core.content.edit
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.ReleaseNote
import io.github.fiddur.grotti.api.models.VersionInfo
import io.github.fiddur.grotti.core.Answer
import io.github.fiddur.grotti.core.InstalledApp
import io.github.fiddur.grotti.core.Update
import io.github.fiddur.grotti.core.askNews
import io.github.fiddur.grotti.core.askVersion
import io.github.fiddur.grotti.core.isServerCode
import io.github.fiddur.grotti.core.phoneLinkIn
import io.github.fiddur.grotti.core.serverAddressIn
import io.github.fiddur.grotti.core.serverToOpenIn
import io.github.fiddur.grotti.core.updateFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.withContext

private const val SERVER = "server"
private const val NOT_NOW = "not_now"
private const val ASKED_TO_NOTIFY = "asked_to_notify"

sealed interface Connecting {
    data object NotAnAddress : Connecting

    data object NotACode : Connecting

    data class Failed(val address: String, val answer: Answer) : Connecting

    data object Connected : Connecting
}

/** What the server said when it was last asked, and what that means for this app. */
data class Asked(val answer: Answer, val update: Update)

class Phone(
    private val saved: SharedPreferences,
    private val plainHosts: Set<String>,
    private val installed: () -> InstalledApp,
    private val connect: (address: String) -> Grotti,
    private val accountOn: (address: String) -> Account,
) {
    private val currentServer = MutableStateFlow(saved.getString(SERVER, null))
    private val currentAccount = MutableStateFlow(currentServer.value?.let(accountOn))
    private val lastSigningIn = MutableStateFlow<SigningIn?>(null)
    private val lastAsked = MutableStateFlow<Asked?>(null)
    private val wantedServer = MutableStateFlow<String?>(null)
    private val saidNotNow = MutableStateFlow(saved.getString(NOT_NOW, null))

    private val opening = MutableStateFlow<ToOpen?>(null)
    private val askedToNotify = MutableStateFlow(saved.getBoolean(ASKED_TO_NOTIFY, false))

    val server: StateFlow<String?> = currentServer
    val asked: StateFlow<Asked?> = lastAsked
    val account: StateFlow<Account?> = currentAccount

    val signingIn: StateFlow<SigningIn?> = lastSigningIn

    /** The hash of the update that someone said "not now" to. */
    val notNow: StateFlow<String?> = saidNotNow

    /** The server that someone wants to connect to, by a button on its web pages. */
    val wanted: StateFlow<String?> = wantedServer

    /** What a notification leads to, until it has been opened. */
    val toOpen: StateFlow<ToOpen?> = opening

    /** The person has answered whether they want notifications, and is not asked again. */
    val hasAskedToNotify: StateFlow<Boolean> = askedToNotify

    var isNewServer = false
        private set

    suspend fun connectByCode(scanned: String): Connecting =
        if (isServerCode(scanned, plainHosts)) connectTo(scanned) else Connecting.NotACode

    /** Someone who came by a button on a page has not chosen the server, so they see its name before they go to it. */
    suspend fun connectTo(written: String, isFromPage: Boolean = false): Connecting {
        val link = phoneLinkIn(written, plainHosts)
        val address = link?.address ?: serverAddressIn(written, plainHosts) ?: return Connecting.NotAnAddress
        val asked = ask(address)
        currentCoroutineContext().ensureActive()
        if (asked.answer !is Answer.Found) return Connecting.Failed(address, asked.answer)
        val account = accountOn(address)
        val signedIn = link?.let { account.signInWith(it) }
        isNewServer = link == null && !isFromPage
        useServer(address, account, asked)
        lastSigningIn.value = signedIn

        return Connecting.Connected
    }

    /** From a page in the browser: a server's button that opens the app, or its answer to signing in. */
    suspend fun comeBack(link: String) {
        if (link.startsWith(Account.SIGNED_IN)) finishSignIn(link)
        serverToOpenIn(link, plainHosts)?.let { wantedServer.value = it }
    }

    fun open(what: ToOpen) {
        opening.value = what
    }

    fun haveOpened() {
        opening.value = null
    }

    fun haveAskedToNotify() {
        saved.edit { putBoolean(ASKED_TO_NOTIFY, true) }
        askedToNotify.value = true
    }

    fun forgetWanted() {
        wantedServer.value = null
    }

    private suspend fun finishSignIn(back: String) {
        val account = currentAccount.value ?: return
        val result = account.finishSignIn(back)
        if (currentAccount.value !== account) return
        if (result != SigningIn.NOT_OURS || account.signIn.value != SignIn.YES) lastSigningIn.value = result
    }

    fun forgetSigningIn() {
        lastSigningIn.value = null
    }

    suspend fun askServer() {
        val address = currentServer.value ?: return
        val asked = ask(address)
        if (currentServer.value != address) return

        val known = lastAsked.value?.update ?: Update.None
        lastAsked.value = if (asked.answer is Answer.Found) asked else asked.copy(update = known)
    }

    suspend fun news(address: String): List<ReleaseNote>? = askNews(connect(address), BuildConfig.VERSION_NAME)

    fun waitWith(update: Update.Ready) {
        saved.edit { putString(NOT_NOW, update.app.sha256) }
        saidNotNow.value = update.app.sha256
    }

    suspend fun leaveServer() {
        val account = currentAccount.value
        val tokens = try {
            account?.signOut()
        } catch (_: SQLException) {
            lastSigningIn.value = SigningIn.NOT_SAVED
            return
        }
        useServer(null, null, null)
        if (tokens != null) account?.giveBack(tokens)
    }

    private suspend fun ask(address: String): Asked {
        val answer = askVersion(connect(address))

        return Asked(answer, if (answer is Answer.Found) updateTo(answer.version) else Update.None)
    }

    private suspend fun updateTo(version: VersionInfo): Update =
        withContext(Dispatchers.IO) { updateFor(installed(), version) }

    private fun useServer(address: String?, account: Account?, asked: Asked?) {
        saved.edit { putString(SERVER, address) }
        lastAsked.value = asked
        lastSigningIn.value = null
        currentAccount.value = account
        currentServer.value = address
    }
}
