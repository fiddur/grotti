package io.github.fiddur.grotti.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.BuildConfig
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.SigningIn
import io.github.fiddur.grotti.core.Answer
import io.github.fiddur.grotti.core.Update
import io.github.fiddur.grotti.core.hostIn
import io.github.fiddur.grotti.core.sourcePageOf
import io.github.fiddur.grotti.scope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class Whose(val name: String?, val waiting: Int)

@Composable
private fun Version(label: String, version: String, modifier: Modifier = Modifier) =
    Column(modifier) {
        Text(label, style = Type.small, color = colors.textSoft)
        Text(version, style = Type.title)
    }

@Composable
fun Versions(onServer: String?) =
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Version(stringResource(R.string.on_this_phone), BuildConfig.VERSION_NAME, Modifier.weight(1f))
        Version(stringResource(R.string.on_your_server), onServer ?: "–", Modifier.weight(1f))
    }

@Composable
private fun UpdateButton(onUpdate: () -> Unit) =
    MainButton(stringResource(R.string.update_app), onUpdate, Modifier.fillMaxWidth())

@Composable
fun ThisPhoneScreen(phone: Phone, account: Account, address: String, onUpdate: () -> Unit, onBack: () -> Unit) {
    val context = LocalContext.current
    val pages = pages()
    val changes by account.copy.changed.collectAsStateWithLifecycle()
    val whose by produceState(Whose(null, 0), account, changes) {
        value = withContext(Dispatchers.IO) { Whose(account.copy.person?.name, account.lists.waitingCount()) }
    }
    val signingIn by phone.signingIn.collectAsStateWithLifecycle()
    val asked by phone.asked.collectAsStateWithLifecycle()
    val found = (asked?.answer as? Answer.Found)?.version
    var isAsking by rememberSaveable { mutableStateOf(false) }
    val leave: () -> Unit = { context.scope.launch { phone.leaveServer() } }

    val wanted by phone.wanted.collectAsStateWithLifecycle()
    val back = {
        phone.stayHere()
        onBack()
    }

    BackHandler(enabled = wanted != null, onBack = back)
    if (isAsking) {
        Ask(
            stringResource(R.string.leave_server_ask),
            pluralStringResource(R.plurals.leave_server_waiting, whose.waiting, whose.waiting),
            yes = stringResource(R.string.leave_server_yes),
            no = stringResource(R.string.leave_server_no),
            onYes = {
                isAsking = false
                leave()
            },
            onNo = { isAsking = false },
        )
    }
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = 720.dp)) {
            PageHeader(
                stringResource(R.string.this_phone),
                whose.name?.let { stringResource(R.string.signed_in_as, it, hostIn(address)) }
                    ?: stringResource(R.string.connected_to, hostIn(address)),
                back,
            )
            Column(
                Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                wanted?.let { Problem(stringResource(R.string.leave_server_first, hostIn(it), hostIn(address))) }
                Card {
                    Versions(found?.version)
                    if (asked != null && found == null) {
                        Text(stringResource(R.string.server_no_answer), color = colors.textSoft)
                    }
                    when (val update = asked?.update) {
                        is Update.Ready -> UpdateButton(onUpdate)

                        is Update.Needed ->
                            if (update.app == null) {
                                Text(stringResource(R.string.update_missing), color = colors.warningText)
                            } else {
                                UpdateButton(onUpdate)
                            }

                        null, Update.None -> Unit
                    }
                }
                PlainButton(
                    stringResource(R.string.whats_new),
                    onClick = { pages.open("$address/changelog") },
                    modifier = Modifier.fillMaxWidth(),
                )
                found?.let(::sourcePageOf)?.let { page ->
                    PlainButton(
                        stringResource(R.string.source_code),
                        onClick = { pages.open(page) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                PlainButton(
                    stringResource(R.string.privacy),
                    onClick = { pages.open("$address/privacy") },
                    modifier = Modifier.fillMaxWidth(),
                )
                PlainButton(
                    stringResource(R.string.terms),
                    onClick = { pages.open("$address/terms") },
                    modifier = Modifier.fillMaxWidth(),
                )
                if (pages.isMissing) {
                    Text(
                        stringResource(R.string.no_browser),
                        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                        color = colors.warningText,
                    )
                }
                if (signingIn == SigningIn.NOT_SAVED) Problem(stringResource(R.string.not_saved))
                PlainButton(
                    stringResource(R.string.leave_server),
                    onClick = { if (whose.waiting == 0) leave() else isAsking = true },
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    if (whose.waiting == 0) {
                        stringResource(R.string.leave_server_text)
                    } else {
                        pluralStringResource(R.plurals.leave_server_waiting, whose.waiting, whose.waiting)
                    },
                    style = Type.small,
                    color = if (whose.waiting == 0) colors.textSoft else colors.warningText,
                )
            }
        }
    }
}
