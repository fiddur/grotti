package io.github.fiddur.grotti.ui

import android.widget.Toast
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.Lists
import io.github.fiddur.grotti.scope
import io.github.fiddur.grotti.sendLater
import kotlinx.coroutines.CoroutineScope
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
            if (!account.make(change)) Toast.makeText(context, R.string.not_saved, Toast.LENGTH_LONG).show()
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

/** It goes on when the page is gone, since the server has perhaps done it already. */
@Composable
fun <Result> asking(account: Account, onDone: (Result) -> Unit): Asking<Result> {
    val scope = LocalContext.current.scope
    val key = rememberSaveable { UUID.randomUUID().toString() }
    val asked = viewModel(key = key) { Asked<Result>() }
    SideEffect { asked.onDone = onDone }

    return Asking(asked.isBusy, asked.failure?.let { textOf(it) }, asked::forget) { asked.ask(account, scope, it) }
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
private fun textOf(failure: Exception): String = stringResource(
    when (refusalIn(failure)?.error) {
        RefusalCode.NOT_FOUND, RefusalCode.DELETED -> R.string.ask_gone
        RefusalCode.NOT_ALLOWED -> R.string.ask_not_allowed
        null -> if (failure is IOException) R.string.ask_no_connection else R.string.ask_failed
        else -> R.string.ask_failed
    },
)

/** The person sees that what they do has to wait. Not when they are signed out, since that is told by itself. */
val Contact?.isCutOff: Boolean
    get() = this == Contact.NO_CONNECTION || this == Contact.SERVER_TROUBLE
