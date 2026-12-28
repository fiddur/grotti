package io.github.fiddur.grotti.ui

import android.widget.Toast
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.StillWaiting
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.Lists
import io.github.fiddur.grotti.inItsLanguage
import io.github.fiddur.grotti.scope
import io.github.fiddur.grotti.sendLater
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import java.io.IOException
import java.util.UUID

/** Changes that are saved here first, and sent when they can be. */
typealias Make = (Lists.() -> Unit) -> Unit

/** What is made is saved also when the person leaves the page, or the app, at once. That it failed is told anywhere. */
@Composable
fun making(account: Account): Make {
    val context = LocalContext.current.applicationContext
    val lifecycle = LocalLifecycleOwner.current.lifecycle

    return { change ->
        context.scope.launch {
            if (!account.make(change)) Toast.makeText(context.inItsLanguage(), R.string.not_saved, Toast.LENGTH_LONG).show()
            account.live.knock()
            if (!lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) context.sendLater(account)
        }
    }
}

/** What only the server can do, so it needs a connection. */
class Asking<Result>(
    val isBusy: Boolean,
    val problem: String?,
    val forget: () -> Unit,
    val ask: (suspend Grotti.() -> Result) -> Unit,
)

/** Outlives a turned phone, and answers to the page as it is by then. */
private class Asked<Result> : ViewModel() {
    var isBusy by mutableStateOf(false)
        private set
    var failure by mutableStateOf<Exception?>(null)
        private set
    var onDone: (Result) -> Unit = {}

    fun forget() {
        failure = null
    }

    fun ask(account: Account, scope: CoroutineScope, work: suspend Grotti.() -> Result) {
        if (isBusy) return
        isBusy = true
        failure = null
        scope.launch {
            try {
                val result = account.grotti.work()
                isBusy = false
                onDone(result)
            } catch (problem: Exception) {
                failure = problem
            } finally {
                isBusy = false
                account.live.knock()
            }
        }
    }
}

/**
 * It goes on when the page is gone, since the server has perhaps done it already. [said] is what a refusal means here,
 * when there is more to say about it than usual.
 */
@Composable
fun <Result> asking(
    account: Account,
    said: Map<RefusalCode, Int> = emptyMap(),
    onDone: (Result) -> Unit,
): Asking<Result> {
    val scope = LocalContext.current.scope
    val key = rememberSaveable { UUID.randomUUID().toString() }
    val asked = viewModel(key = key) { Asked<Result>() }
    SideEffect { asked.onDone = onDone }

    return Asking(asked.isBusy, asked.failure?.let { textOf(it, said) }, asked::forget) { asked.ask(account, scope, it) }
}

/** [isMissing] when there is no browser to open them with. */
class Pages(val isMissing: Boolean, val open: (address: String) -> Unit)

@Composable
fun pages(): Pages {
    val links = LocalUriHandler.current
    var isMissing by remember { mutableStateOf(false) }

    return Pages(isMissing) { address ->
        isMissing = try {
            links.openUri(address)
            false
        } catch (_: IllegalArgumentException) {
            true
        }
    }
}

@Composable
private fun textOf(failure: Exception, said: Map<RefusalCode, Int>): String {
    val refused = refusalIn(failure)?.error

    return stringResource(
        said[refused] ?: when (refused) {
            RefusalCode.NOT_FOUND, RefusalCode.DELETED -> R.string.ask_gone
            RefusalCode.NOT_ALLOWED -> R.string.ask_not_allowed
            RefusalCode.BAD_REQUEST -> R.string.ask_wrong
            RefusalCode.CONFLICT -> R.string.ask_conflict
            RefusalCode.TOO_MANY -> R.string.ask_too_many
            null -> when (failure) {
                is StillWaiting -> R.string.merge_waits
                is IOException -> R.string.ask_no_connection
                else -> R.string.ask_failed
            }

            else -> R.string.ask_failed
        },
    )
}

/** Something for as long as the page is open, also when the phone is turned. It is never written to the phone. */
private class Kept<Value> : ViewModel() {
    val value = mutableStateOf<Value?>(null)
}

@Composable
fun <Value> keeping(): MutableState<Value?> {
    val key = rememberSaveable { UUID.randomUUID().toString() }

    return viewModel(key = key) { Kept<Value>() }.value
}

/** The same for a secret that someone writes. */
private class KeptText : ViewModel() {
    val written = TextFieldState()
}

@Composable
fun keepingText(): TextFieldState {
    val key = rememberSaveable { UUID.randomUUID().toString() }

    return viewModel(key = key) { KeptText() }.written
}

/** What only the server has. [put] is for what it answered to a change. */
class Reading<Value>(
    val value: Value?,
    val problem: String?,
    val isBusy: Boolean,
    val again: () -> Unit,
    val put: (Value) -> Unit,
)

private class Read<Value>(private val account: Account) : ViewModel() {
    private var running: Job? = null
    var value by mutableStateOf<Value?>(null)
        private set
    var failure by mutableStateOf<Exception?>(null)
        private set
    var isBusy by mutableStateOf(false)
        private set

    /** An answer that was on its way before the change is older than this. */
    fun put(changed: Value) {
        running?.cancel()
        value = changed
        failure = null
        isBusy = false
    }

    fun read(work: suspend Grotti.() -> Value) {
        running?.cancel()
        isBusy = true
        running = viewModelScope.launch {
            try {
                val found = account.grotti.work()
                ensureActive()
                value = found
                failure = null
                isBusy = false
            } catch (stopped: CancellationException) {
                throw stopped
            } catch (problem: Exception) {
                failure = problem
                isBusy = false
            }
        }
    }
}

/**
 * Reads when the page is opened or come back to, also from the browser, and when the connection is back. What is [open]
 * can be read by someone who is not signed in, when nobody listens for the connection.
 */
@Composable
fun <Value> reading(
    account: Account,
    vararg keys: Any?,
    open: Boolean = false,
    said: Map<RefusalCode, Int> = emptyMap(),
    read: suspend Grotti.() -> Value,
): Reading<Value> {
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val key = rememberSaveable { UUID.randomUUID().toString() }
    val held = viewModel(key = key) { Read<Value>(account) }
    var visits by remember { mutableIntStateOf(0) }
    val again = { held.read(read) }
    LifecycleResumeEffect(Unit) {
        visits++
        onPauseOrDispose {}
    }
    LaunchedEffect(contact, visits, *keys) { if (visits > 0 && (open || contact == Contact.GOOD)) again() }

    return Reading(held.value, held.failure?.let { textOf(it, said) }, held.isBusy, again, held::put)
}

/** The person sees that what they do has to wait. Not when they are signed out, since that is told by itself. */
val Contact?.isCutOff: Boolean
    get() = this == Contact.NO_CONNECTION || this == Contact.SERVER_TROUBLE
