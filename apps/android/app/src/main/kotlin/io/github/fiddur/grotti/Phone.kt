package io.github.fiddur.grotti

import android.content.SharedPreferences
import android.database.SQLException
import androidx.core.content.edit
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.infrastructure.ClientException
import io.github.fiddur.grotti.api.models.FinishRecipeSourceInput
import io.github.fiddur.grotti.api.models.InviteOffer
import io.github.fiddur.grotti.api.models.ReadInviteInput
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.ReleaseNote
import io.github.fiddur.grotti.api.models.VersionInfo
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.Answer
import io.github.fiddur.grotti.core.InstalledApp
import io.github.fiddur.grotti.core.Invitation
import io.github.fiddur.grotti.core.Language
import io.github.fiddur.grotti.core.PhoneLink
import io.github.fiddur.grotti.core.Tokens
import io.github.fiddur.grotti.core.Update
import io.github.fiddur.grotti.core.asPhone
import io.github.fiddur.grotti.core.askNews
import io.github.fiddur.grotti.core.askVersion
import io.github.fiddur.grotti.core.byggvirAnswerIn
import io.github.fiddur.grotti.core.invitationIn
import io.github.fiddur.grotti.core.invitationToOpenIn
import io.github.fiddur.grotti.core.isServerCode
import io.github.fiddur.grotti.core.phoneLinkIn
import io.github.fiddur.grotti.core.serverAddressIn
import io.github.fiddur.grotti.core.serverToOpenIn
import io.github.fiddur.grotti.core.updateFor
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.isActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException

private const val SERVER = "server"
private const val NOT_NOW = "not_now"
private const val ASKED_TO_NOTIFY = "asked_to_notify"
private const val OFFERS_ICA = "offers_ica"
private const val PANTRY_BY_THING = "pantry_by_thing"
private const val LANGUAGE = "language"
private const val TOLD_ANDROID = "told_android"
private const val IS_OWN = "_is_own"
private const val INVITED_TO = "invited_to"
private const val INVITED_BY = "invited_by"
private const val INVITED_IN_BROWSER = "invited_in_browser"

sealed interface Connecting {
    data object NotAnAddress : Connecting

    data object NotACode : Connecting

    data class Failed(val address: String, val answer: Answer) : Connecting

    data object Connected : Connecting

    /** The person signed in to the server that the phone has before this one was reached, so they are asked first. */
    data object HasAnother : Connecting
}

/**
 * [isInBrowser] when the person went on in the browser, and has perhaps used it there. [times] is how often it has been
 * opened, so that it shows again when someone opens it once more.
 */
data class Invited(val by: Invitation, val isInBrowser: Boolean = false, val times: Int = 0)

/** What the server said when it was last asked, and what that means for this app. */
data class Asked(val answer: Answer, val update: Update)

class Phone(
    private val saved: SharedPreferences,
    private val plainHosts: Set<String>,
    private val installed: () -> InstalledApp,
    private val connect: (address: String) -> Grotti,
    private val accountOn: (address: String) -> Account,
    /** The server that the app was downloaded from, which people can sign in to without saying where it is. */
    val cameFrom: String?,
) {
    private val currentServer = MutableStateFlow(saved.getString(SERVER, null))
    private val currentAccount = MutableStateFlow(currentServer.value?.let(accountOn))
    private val lastSigningIn = MutableStateFlow<SigningIn?>(null)
    private val lastAsked = MutableStateFlow<Asked?>(null)
    private val wantedServer = MutableStateFlow<String?>(null)
    private val saidNotNow = MutableStateFlow(saved.getString(NOT_NOW, null))

    private val opening = MutableStateFlow<ToOpen?>(null)
    private val lastByggvirAnswer = MutableStateFlow<FinishRecipeSourceInput?>(null)
    private val lastInvited = MutableStateFlow(savedInvitation())
    private val askedToNotify = MutableStateFlow(saved.getBoolean(ASKED_TO_NOTIFY, false))

    private val icaOffered = MutableStateFlow(saved.getBoolean(OFFERS_ICA, false))
    private val lookingElsewhere = MutableStateFlow(false)

    private val byThing = MutableStateFlow(saved.getBoolean(PANTRY_BY_THING, false))

    private val oneAtATime = Mutex()

    val server: StateFlow<String?> = currentServer
    val asked: StateFlow<Asked?> = lastAsked
    val account: StateFlow<Account?> = currentAccount

    val signingIn: StateFlow<SigningIn?> = lastSigningIn

    /** The hash of the update that someone said "not now" to. */
    val notNow: StateFlow<String?> = saidNotNow

    /** The server that someone wants to connect to, by a button on its web pages. */
    val wanted: StateFlow<String?> = wantedServer

    /** The person wants another server than the one in [cameFrom]. */
    val isLookingElsewhere: StateFlow<Boolean> = lookingElsewhere

    /** Kept until the person has answered it, also while they connect and sign in. */
    val invited: StateFlow<Invited?> = lastInvited

    /** What a notification leads to, until it has been opened. */
    val toOpen: StateFlow<ToOpen?> = opening

    /** Someone has answered a Byggvir in the browser, and the server has not been told yet. */
    val byggvirAnswer: StateFlow<FinishRecipeSourceInput?> = lastByggvirAnswer

    /** The person has answered whether they want notifications, and is not asked again. */
    val hasAskedToNotify: StateFlow<Boolean> = askedToNotify

    /** Whether people may link lists to ICA on the server, as it last said. */
    val offersIca: StateFlow<Boolean> = icaOffered

    /** How the person wants to see the pantry on this phone. Otherwise it is by place. */
    val isPantryByThing: StateFlow<Boolean> = byThing

    /** What the app speaks by itself, before Android 13. */
    var language: Language
        get() = languageIn(LANGUAGE)
        set(value) = keep(LANGUAGE, value)

    /** What Android was last told to speak in the app, from Android 13 on. A phone may be updated from the one to the other. */
    var toldAndroid: Language
        get() = languageIn(TOLD_ANDROID)
        set(value) = keep(TOLD_ANDROID, value)

    private fun languageIn(name: String) =
        Language(saved.getString(name, null).orEmpty(), saved.getBoolean("$name$IS_OWN", false))

    private fun keep(name: String, language: Language) = saved.edit {
        putString(name, language.tag)
        putBoolean("$name$IS_OWN", language.isTheirOwn)
    }

    /** The language that the person wants, or null while that is not known. */
    @OptIn(ExperimentalCoroutinesApi::class)
    val wantedLanguage: Flow<Language?> = currentAccount
        .flatMapLatest { account -> account?.copy?.run { changed.map { language } } ?: flowOf(asPhone) }
        .flowOn(Dispatchers.IO)
        .distinctUntilChanged()

    var isNewServer = false
        private set

    suspend fun connectByCode(scanned: String): Connecting =
        if (isServerCode(scanned, plainHosts) || invitationIn(scanned, plainHosts) != null) {
            connectTo(scanned)
        } else {
            Connecting.NotACode
        }

    /** Someone who came by a button on a page has not chosen the server, so they see its name before they go to it. */
    suspend fun connectTo(written: String, isFromPage: Boolean = false): Connecting {
        val link = phoneLinkIn(written, plainHosts)
        val invitation = invitationIn(written, plainHosts)
        val address = link?.address ?: serverAddressIn(written, plainHosts) ?: return Connecting.NotAnAddress
        val asked = ask(address)
        currentCoroutineContext().ensureActive()
        if (asked.answer !is Answer.Found) return Connecting.Failed(address, asked.answer)

        var giveBack: suspend () -> Unit = {}
        try {
            return oneAtATime.withLock {
                if (address != currentServer.value && isSomeoneHere()) return@withLock Connecting.HasAnother
                val account = accountOn(address)
                val signedIn = link?.let { signInTo(account, it) { tokens -> giveBack = { account.giveBack(tokens) } } }
                isNewServer = link == null && invitation == null && !isFromPage
                useServer(address, account, asked)
                lookElsewhere(false)
                invitation?.let { keep(Invited(it)) }
                lastSigningIn.value = signedIn

                Connecting.Connected
            }
        } finally {
            withContext(NonCancellable) { giveBack() }
        }
    }

    private fun isSomeoneHere() = (currentAccount.value?.signIn?.value ?: SignIn.NO) != SignIn.NO

    /**
     * A code only works once, so signing in with it is always done to its end. When the attempt was stopped meanwhile,
     * nobody may stay signed in to a server that the phone is not connected to.
     */
    private suspend fun signInTo(account: Account, link: PhoneLink, toGiveBack: (Tokens) -> Unit): SigningIn {
        val attempt = currentCoroutineContext()

        return withContext(NonCancellable) {
            val signedIn = account.signInWith(link)
            if (!attempt.isActive) {
                try {
                    account.signOut()?.let(toGiveBack)
                } catch (_: SQLException) {
                    // There was no room to sign out, and the next one who signs in takes over what is left.
                }
                attempt.ensureActive()
            }

            signedIn
        }
    }

    /** From a page in the browser: a server's button that opens the app, or its answer to signing in. */
    suspend fun comeBack(link: String) {
        if (link.startsWith(Account.SIGNED_IN)) finishSignIn(link)
        serverToOpenIn(link, plainHosts)?.let { wantedServer.value = it }
        invitationToOpenIn(link, plainHosts)?.let(::invite)
        byggvirAnswerIn(link, plainHosts)
            ?.takeIf { it.address == currentServer.value }
            ?.let { lastByggvirAnswer.value = it.input }
    }

    fun forgetByggvirAnswer() {
        lastByggvirAnswer.value = null
    }

    fun invite(by: Invitation) {
        keep(Invited(by, times = (lastInvited.value?.times ?: 0) + 1))
        if (by.address != currentServer.value) wantedServer.value = by.address
    }

    /** In a link or a code, to the server that the phone is connected to. */
    fun invitationHere(written: String): Invitation? =
        invitationIn(written, plainHosts)?.takeIf { it.address == currentServer.value }

    /** Null when the invitation does not work any more. Nobody has to be signed in to read it. */
    suspend fun offerIn(by: Invitation, asWhom: Grotti = connect(by.address)): InviteOffer? = try {
        asWhom.invites.readInvite(ReadInviteInput(by.token))
    } catch (failure: ClientException) {
        if (refusalIn(failure)?.error == RefusalCode.NOT_FOUND) null else throw failure
    }

    fun haveGoneToBrowser() {
        lastInvited.value?.let { keep(it.copy(isInBrowser = true)) }
    }

    fun forgetInvitation() = keep(null)

    /** Forgets it, and says so, when it was used in the browser on the way here. One for many still works after that. */
    suspend fun haveUsedInvitation(): Boolean {
        val invited = lastInvited.value ?: return true
        if (!invited.isInBrowser) return false
        val account = currentAccount.value ?: return false
        val isUsed = try {
            offerIn(invited.by, account.grotti).let { it == null || it.isIn == true }
        } catch (stopped: CancellationException) {
            throw stopped
        } catch (_: Exception) {
            false
        }
        if (!isUsed || lastInvited.value?.by != invited.by) return false
        forgetInvitation()

        return true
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

    fun showPantryByThing(isWanted: Boolean) {
        saved.edit { putBoolean(PANTRY_BY_THING, isWanted) }
        byThing.value = isWanted
    }

    fun lookElsewhere(isWanted: Boolean) {
        lookingElsewhere.value = isWanted
    }

    fun forgetWanted() {
        wantedServer.value = null
    }

    /** The person stays with the server they have, so an invitation to another one goes too. */
    fun stayHere() {
        forgetWanted()
        if (lastInvited.value?.by?.address != currentServer.value) forgetInvitation()
    }

    private suspend fun finishSignIn(back: String) = oneAtATime.withLock {
        val account = currentAccount.value ?: return@withLock
        val result = account.finishSignIn(back)
        if (currentAccount.value !== account) return@withLock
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
        askAboutIca()
    }

    /** Until there is an answer, what it said before is good enough. */
    private suspend fun askAboutIca() {
        val account = currentAccount.value ?: return
        val state = try {
            account.askState()
        } catch (_: IOException) {
            return
        }
        if (currentAccount.value === account) haveHeardOfIca(state.offersIca)
    }

    fun haveHeardOfIca(isOffered: Boolean) {
        saved.edit { putBoolean(OFFERS_ICA, isOffered) }
        icaOffered.value = isOffered
    }

    suspend fun news(address: String): List<ReleaseNote>? = askNews(connect(address), BuildConfig.VERSION_NAME)

    fun waitWith(update: Update.Ready) {
        saved.edit { putString(NOT_NOW, update.app.sha256) }
        saidNotNow.value = update.app.sha256
    }

    suspend fun leaveServer(isForAnother: Boolean = false) {
        val account = currentAccount.value
        val tokens = try {
            account?.signOut()
        } catch (_: SQLException) {
            lastSigningIn.value = SigningIn.NOT_SAVED
            return
        }
        lookElsewhere(isForAnother)
        useServer(null, null, null)
        if (tokens != null) account?.giveBack(tokens)
    }

    private suspend fun ask(address: String): Asked {
        val answer = askVersion(connect(address))

        return Asked(answer, if (answer is Answer.Found) updateTo(answer.version) else Update.None)
    }

    private suspend fun updateTo(version: VersionInfo): Update =
        withContext(Dispatchers.IO) { updateFor(installed(), version) }

    private fun savedInvitation(): Invited? {
        val address = saved.getString(INVITED_TO, null) ?: return null
        val token = saved.getString(INVITED_BY, null) ?: return null

        return Invited(Invitation(address, token), saved.getBoolean(INVITED_IN_BROWSER, false))
    }

    private fun keep(invited: Invited?) {
        saved.edit {
            putString(INVITED_TO, invited?.by?.address)
            putString(INVITED_BY, invited?.by?.token)
            putBoolean(INVITED_IN_BROWSER, invited?.isInBrowser == true)
        }
        lastInvited.value = invited
    }

    private fun useServer(address: String?, account: Account?, asked: Asked?) {
        if (address != null && address != lastInvited.value?.by?.address) forgetInvitation()
        if (address != currentServer.value) haveHeardOfIca(false)
        saved.edit { putString(SERVER, address) }
        lastAsked.value = asked
        lastSigningIn.value = null
        currentAccount.value = account
        currentServer.value = address
    }
}
