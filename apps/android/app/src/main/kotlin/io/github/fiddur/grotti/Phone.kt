package io.github.fiddur.grotti

import android.content.SharedPreferences
import androidx.core.content.edit
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.ReleaseNote
import io.github.fiddur.grotti.api.models.VersionInfo
import io.github.fiddur.grotti.core.Answer
import io.github.fiddur.grotti.core.InstalledApp
import io.github.fiddur.grotti.core.Update
import io.github.fiddur.grotti.core.askNews
import io.github.fiddur.grotti.core.askVersion
import io.github.fiddur.grotti.core.phoneLinkIn
import io.github.fiddur.grotti.core.serverAddressIn
import io.github.fiddur.grotti.core.updateFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.withContext

private const val SERVER = "server"
private const val NOT_NOW = "not_now"

sealed interface Connecting {
    data object NotAnAddress : Connecting

    data object NotACode : Connecting

    data class Failed(val address: String, val answer: Answer) : Connecting

    data object Connected : Connecting
}

/** What the server said when it was last asked, and what that means for this app. */
data class Asked(val answer: Answer, val update: Update)

/** What this phone knows: which server it uses, who uses it there, and whether that server has a newer app. */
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
    private val saidNotNow = MutableStateFlow(saved.getString(NOT_NOW, null))

    val server: StateFlow<String?> = currentServer
    val asked: StateFlow<Asked?> = lastAsked
    val account: StateFlow<Account?> = currentAccount

    /** How the last try to sign in went, until the next one. */
    val signingIn: StateFlow<SigningIn?> = lastSigningIn

    /** The hash of the update that someone said "not now" to. */
    val notNow: StateFlow<String?> = saidNotNow

    /** The person has just chosen the server, so the next step is to sign in. */
    var isNewServer = false
        private set

    /** What the camera saw has to be a link from the web app. */
    suspend fun connectByCode(scanned: String): Connecting =
        if (phoneLinkIn(scanned, plainHosts) == null) Connecting.NotACode else connectTo(scanned)

    /** Connects to the server at an address, or by a link from the web app, which also signs the person in. */
    suspend fun connectTo(written: String): Connecting {
        val link = phoneLinkIn(written, plainHosts)
        val address = link?.address ?: serverAddressIn(written, plainHosts) ?: return Connecting.NotAnAddress
        val asked = ask(address)
        if (asked.answer !is Answer.Found) return Connecting.Failed(address, asked.answer)
        isNewServer = true
        useServer(address, asked)
        if (link != null) lastSigningIn.value = currentAccount.value?.signInWith(link)

        return Connecting.Connected
    }

    /** The browser came [back] from the sign-in page. */
    suspend fun finishSignIn(back: String) {
        val account = currentAccount.value ?: return
        val result = account.finishSignIn(back)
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
        useServer(null, null)
        account?.signOut()
    }

    private suspend fun ask(address: String): Asked {
        val answer = askVersion(connect(address))

        return Asked(answer, if (answer is Answer.Found) updateTo(answer.version) else Update.None)
    }

    private suspend fun updateTo(version: VersionInfo): Update =
        withContext(Dispatchers.IO) { updateFor(installed(), version) }

    private fun useServer(address: String?, asked: Asked?) {
        saved.edit { putString(SERVER, address) }
        lastAsked.value = asked
        lastSigningIn.value = null
        currentAccount.value = address?.let(accountOn)
        currentServer.value = address
    }
}
