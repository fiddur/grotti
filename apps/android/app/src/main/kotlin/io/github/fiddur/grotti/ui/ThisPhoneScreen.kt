package io.github.fiddur.grotti.ui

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
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.BuildConfig
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.core.Answer
import io.github.fiddur.grotti.core.Update
import io.github.fiddur.grotti.core.hostIn
import io.github.fiddur.grotti.core.sourcePageOf
import io.github.fiddur.grotti.scope
import kotlinx.coroutines.launch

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
fun ThisPhoneScreen(phone: Phone, address: String, onUpdate: () -> Unit, onBack: () -> Unit) {
    val context = LocalContext.current
    val links = LocalUriHandler.current
    val asked by phone.asked.collectAsStateWithLifecycle()
    val found = (asked?.answer as? Answer.Found)?.version
    var noBrowser by remember { mutableStateOf(false) }
    val open = { page: String ->
        try {
            links.openUri(page)
        } catch (_: IllegalArgumentException) {
            noBrowser = true
        }
    }

    Column(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = 720.dp)) {
            PageHeader(
                stringResource(R.string.this_phone),
                stringResource(R.string.connected_to, hostIn(address)),
                onBack,
            )
            Column(
                Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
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
                    onClick = { open("$address/changelog") },
                    modifier = Modifier.fillMaxWidth(),
                )
                found?.let(::sourcePageOf)?.let { page ->
                    PlainButton(
                        stringResource(R.string.source_code),
                        onClick = { open(page) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (noBrowser) {
                    Text(
                        stringResource(R.string.no_browser),
                        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                        color = colors.warningText,
                    )
                }
                PlainButton(
                    stringResource(R.string.leave_server),
                    onClick = { context.scope.launch { phone.leaveServer() } },
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(stringResource(R.string.leave_server_text), style = Type.small, color = colors.textSoft)
            }
        }
    }
}
