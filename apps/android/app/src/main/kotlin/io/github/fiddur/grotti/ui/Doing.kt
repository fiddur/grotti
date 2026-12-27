package io.github.fiddur.grotti.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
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
import kotlin.coroutines.cancellation.CancellationException

/** Changes that are saved here first, and sent when they can be. */
class Making(val problem: String?, val make: (Lists.() -> Unit) -> Unit)

/** What is made is saved also when the person leaves the page, or the app, at once. */
@Composable
fun making(account: Account): Making {
    val context = LocalContext.current
    var isFull by remember { mutableStateOf(false) }

    return Making(if (isFull) stringResource(R.string.not_saved) else null) { change ->
        context.scope.launch {
            isFull = !account.make(change)
            if (account.live.isStaying) account.live.knock() else context.sendLater(account)
        }
    }
}

/** What only the server can do, so it needs a connection. */
class Asking(val isBusy: Boolean, val problem: String?, val ask: (suspend Grotti.() -> Unit) -> Unit)

@Composable
fun asking(account: Account): Asking {
    val scope = rememberCoroutineScope()
    var isBusy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<Exception?>(null) }

    return Asking(isBusy, failure?.let { textOf(it) }) { work ->
        if (isBusy) return@Asking
        isBusy = true
        failure = null
        scope.launch {
            try {
                account.grotti.work()
            } catch (stopped: CancellationException) {
                throw stopped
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
