package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.ConnectRecipeSourceInput
import io.github.fiddur.grotti.api.models.FinishRecipeSourceInput
import io.github.fiddur.grotti.api.models.RecipeSource
import io.github.fiddur.grotti.api.models.RecipeSourceAnswer
import io.github.fiddur.grotti.api.models.RecipeSourceState
import io.github.fiddur.grotti.api.models.RecipeSources
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.shortAddress
import io.github.fiddur.grotti.core.webAddress
import java.net.URI
import java.time.Duration
import java.time.Instant

@Composable
fun recipeSources(account: Account): Reading<RecipeSources> = reading(account) {
    recipes.listRecipeSources().also { found ->
        account.save { account.copy.keepRecipesOf(found.sources.map { it.id }.toSet()) }
    }
}

class Connecting(val isBusy: Boolean, val problem: String?, val connect: (address: URI) -> Unit)

/** Byggvir asks the person in the browser, which then leads back to [MyByggvirScreen]. */
@Composable
fun connecting(account: Account): Connecting {
    val context = LocalContext.current
    var hasBrowser by rememberSaveable { mutableStateOf(true) }
    val asking = asking<String>(
        account,
        mapOf(
            RefusalCode.NOT_ALLOWED to R.string.byggvir_not_listed,
            RefusalCode.CONFLICT to R.string.byggvir_no_address,
            RefusalCode.OTHER_SERVER_FAILED to R.string.byggvir_failed,
        ),
    ) { hasBrowser = context.openInBrowser(it) }

    return Connecting(asking.isBusy, asking.problem ?: if (hasBrowser) null else stringResource(R.string.no_browser)) { address ->
        asking.ask { recipes.connectRecipeSource(ConnectRecipeSourceInput(address)).url }
    }
}

/** Not when what the server wrote is no address, which it never is. */
fun Connecting.again(source: RecipeSource) {
    webAddress(source.address)?.let(connect)
}

private fun textOf(answer: RecipeSourceAnswer): Int = when (answer) {
    RecipeSourceAnswer.CONNECTED -> R.string.byggvir_answer_connected
    RecipeSourceAnswer.SAID_NO -> R.string.byggvir_answer_said_no
    RecipeSourceAnswer.TOO_LATE -> R.string.byggvir_answer_too_late
    RecipeSourceAnswer.OTHER_PERSON -> R.string.byggvir_answer_other_person
    else -> R.string.byggvir_answer_failed
}

/** Then it was connected the first time, though that answer was lost. */
private fun RecipeSource.isNew(now: Instant): Boolean =
    state == RecipeSourceState.CONNECTED && Instant.parse(connectedAt) > now - Duration.ofMinutes(15)

/** The Byggvirs that someone reads recipes from. Coming back from one of them, this is where it is finished. */
@Composable
fun MyByggvirScreen(phone: Phone, account: Account, onBack: () -> Unit) {
    val sources = recipeSources(account)
    val cameBack by phone.byggvirAnswer.collectAsStateWithLifecycle()
    var answer by rememberSaveable { mutableStateOf<RecipeSourceAnswer?>(null) }
    var untold by keeping<FinishRecipeSourceInput>()
    var isRepeated by rememberSaveable { mutableStateOf(false) }
    val finishing = asking<RecipeSourceAnswer>(
        account,
        mapOf(RefusalCode.OTHER_SERVER_FAILED to R.string.byggvir_answer_failed),
    ) {
        answer = it
        untold = null
        sources.again()
    }
    val finish = { back: FinishRecipeSourceInput ->
        finishing.ask {
            try {
                recipes.finishRecipeSource(back).answer
            } catch (failure: Exception) {
                if (refusalIn(failure) != null) untold = null
                throw failure
            }
        }
    }

    LaunchedEffect(cameBack) {
        val back = cameBack ?: return@LaunchedEffect
        answer = null
        isRepeated = false
        untold = back
        phone.forgetByggvirAnswer()
        finish(back)
    }
    ScrolledPage("Byggvir", onBack) {
        Intro(stringResource(R.string.byggvir_text))
        if (finishing.isBusy) Hint(stringResource(R.string.byggvir_finishing))
        finishing.problem?.let {
            Problem(it)
            untold?.let { back ->
                val again = {
                    isRepeated = true
                    finish(back)
                }
                PlainButton(stringResource(R.string.try_again), again)
            }
        }
        val isSpent = isRepeated && answer == RecipeSourceAnswer.TOO_LATE
        val isDone = isSpent && sources.value?.sources.orEmpty().any { it.isNew(account.now()) }
        (if (isDone) RecipeSourceAnswer.CONNECTED else answer)?.let {
            if (it == RecipeSourceAnswer.CONNECTED) {
                Notice(Icons.check, stringResource(textOf(it)), stringResource(R.string.byggvir_find_now)) {}
            } else {
                Problem(stringResource(textOf(it)))
            }
        }
        Loaded(account, sources) { found ->
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                found.sources.forEach { source ->
                    key(source.id) {
                        Source(account, source, found.canConnect) {
                            answer = null
                            sources.again()
                        }
                    }
                }
                if (found.canConnect) Connect(account, found) else Text(stringResource(R.string.byggvir_off))
            }
        }
    }
}

@Composable
private fun Source(account: Account, source: RecipeSource, canConnect: Boolean, onGone: () -> Unit) {
    var isSure by rememberSaveable { mutableStateOf(false) }
    val connecting = connecting(account)
    val leaving = asking<Unit>(account) {
        isSure = false
        onGone()
    }
    val isConnected = source.state == RecipeSourceState.CONNECTED
    val name = shortAddress(source.address)
    val on = isOn(account)

    Card {
        Text(name, Modifier.semantics { heading() }, style = Type.heading)
        Text(
            stringResource(if (isConnected) R.string.byggvir_connected else R.string.byggvir_sign_in_again),
            style = Type.strong,
            color = if (isConnected) colors.textSoft else colors.warningText,
        )
        Text(
            if (isConnected) {
                stringResource(R.string.byggvir_approved, dayText(dayOf(source.connectedAt)))
            } else {
                stringResource(R.string.byggvir_sign_in_again_text)
            },
        )
        connecting.problem?.let { Problem(it) }
        if (!isConnected && canConnect) {
            MainButton(
                stringResource(R.string.byggvir_again),
                { connecting.again(source) },
                Modifier.fillMaxWidth(),
                enabled = on && !connecting.isBusy,
            )
        }
        TextAction(stringResource(R.string.byggvir_disconnect), { isSure = true }, enabled = on, isWarning = true, about = name)
    }
    if (isSure) {
        Ask(
            name,
            stringResource(R.string.byggvir_disconnect_text),
            stringResource(R.string.byggvir_disconnect),
            stringResource(R.string.cancel),
            onYes = { leaving.ask { recipes.disconnectRecipeSource(source.id) } },
            onNo = {
                leaving.forget()
                isSure = false
            },
            leaving.problem,
            leaving.isBusy,
        )
    }
}

@Composable
private fun Connect(account: Account, found: RecipeSources) {
    val left = found.addresses.filter { address -> found.sources.none { it.address == address } }
    val connecting = connecting(account)
    val focus = LocalFocusManager.current
    var written by rememberSaveable { mutableStateOf("") }
    var chosen by rememberSaveable { mutableStateOf<String?>(null) }
    val pick = chosen?.takeIf { it in left } ?: left.firstOrNull()
    val address = webAddress(if (found.anyAddress) written else pick.orEmpty())
    val canConnect = isOn(account) && !connecting.isBusy && address != null
    val connect = {
        focus.clearFocus()
        if (canConnect) connecting.connect(address)
    }

    when {
        found.anyAddress -> {
            Field(
                written,
                { written = it },
                Modifier.fillMaxWidth(),
                label = stringResource(
                    if (found.sources.isEmpty()) R.string.byggvir_address else R.string.byggvir_connect_another,
                ),
                placeholder = "https://",
                longest = 300,
                kind = KeyboardType.Uri,
                below = stringResource(R.string.byggvir_address_text),
                onEnter = connect,
            )
            if (left.isNotEmpty()) Rows(left.map { one -> { Line(Icons.link, shortAddress(one)) { written = one } } })
        }

        left.isEmpty() -> {
            if (found.addresses.isEmpty()) Text(stringResource(R.string.byggvir_none_listed), color = colors.textSoft)
            return
        }

        else -> {
            Choice(stringResource(R.string.byggvir_which), left.map { it to shortAddress(it) }, pick) { chosen = it }
            Hint(stringResource(R.string.byggvir_address_text))
        }
    }
    connecting.problem?.let { Problem(it) }
    MainButton(
        stringResource(R.string.byggvir_continue),
        connect,
        Modifier.fillMaxWidth(),
        enabled = canConnect,
        icon = Icons.link,
    )
    NeedsConnection(account)
}
