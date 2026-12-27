package io.github.fiddur.grotti.ui

import android.widget.Toast
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.Lists
import io.github.fiddur.grotti.scope
import io.github.fiddur.grotti.sendLater
import kotlinx.coroutines.launch
import java.io.IOException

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
class Asking(
    val isBusy: Boolean,
    val problem: String?,
    val forget: () -> Unit,
    val ask: (suspend Grotti.() -> Unit) -> Unit,
)

/** It goes on when the page is gone, since the server has perhaps done it already. */
@Composable
fun asking(account: Account): Asking {
    val scope = LocalContext.current.scope
    var isBusy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<Exception?>(null) }

    return Asking(isBusy, failure?.let { textOf(it) }, forget = { failure = null }) { work ->
        if (isBusy) return@Asking
        isBusy = true
        failure = null
        scope.launch {
            try {
                account.grotti.work()
            } catch (problem: Exception) {
                failure = problem
            } finally {
                isBusy = false
                account.live.knock()
            }
        }
    }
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
