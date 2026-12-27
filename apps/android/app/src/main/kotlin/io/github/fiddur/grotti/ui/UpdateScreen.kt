package io.github.fiddur.grotti.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.text.format.Formatter
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.BuildConfig
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.UpdateProblem
import io.github.fiddur.grotti.Updater
import io.github.fiddur.grotti.Updating
import io.github.fiddur.grotti.api.models.AndroidApp
import io.github.fiddur.grotti.api.models.ReleaseNote
import io.github.fiddur.grotti.core.Answer
import io.github.fiddur.grotti.core.Update
import io.github.fiddur.grotti.core.hostIn
import kotlinx.coroutines.launch

@Composable
private fun Notice(title: String, text: String, buttons: @Composable () -> Unit) =
    Surface(
        Modifier.fillMaxWidth().padding(bottom = 12.dp).semantics { liveRegion = LiveRegionMode.Polite },
        shape = RoundedCornerShape(14.dp),
        color = colors.chip,
        contentColor = colors.text,
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Drawing(Icons.download, size = 24.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(title, style = Type.heading)
                    Text(text)
                }
            }
            buttons()
        }
    }

@Composable
fun UpdateNotice(update: Update, notNow: String?, onUpdate: () -> Unit, onNotNow: (Update.Ready) -> Unit) =
    when (update) {
        Update.None -> Unit

        is Update.Ready -> if (update.app.sha256 != notNow) {
            Notice(
                stringResource(R.string.update_ready),
                if (update.version == BuildConfig.VERSION_NAME) {
                    stringResource(R.string.update_ready_build, update.version)
                } else {
                    stringResource(R.string.update_ready_text, update.version, BuildConfig.VERSION_NAME)
                },
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    MainButton(stringResource(R.string.update_app), onUpdate, Modifier.weight(1f))
                    PlainButton(stringResource(R.string.not_now), { onNotNow(update) }, Modifier.weight(1f))
                }
            }
        } else {
            Unit
        }

        is Update.Needed -> Notice(
            stringResource(R.string.update_needed),
            stringResource(R.string.update_needed_text),
        ) {
            if (update.app == null) {
                Text(stringResource(R.string.update_missing))
            } else {
                MainButton(stringResource(R.string.update_now), onUpdate, Modifier.fillMaxWidth())
            }
        }
    }

@Composable
private fun Page(
    title: String,
    below: String,
    onBack: () -> Unit,
    buttons: @Composable ColumnScope.() -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) =
    Column(Modifier.fillMaxSize().safeDrawingPadding(), horizontalAlignment = Alignment.CenterHorizontally) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).widthIn(max = 720.dp)) {
            PageHeader(title, below, onBack)
            Column(
                Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
                content = content,
            )
        }
        Column(
            Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            content = buttons,
        )
    }

@Composable
private fun Reassurance(title: String, text: String) =
    Card {
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Drawing(Icons.lock)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = Type.strong)
                Text(text, style = Type.small, color = colors.textSoft)
            }
        }
    }

@Composable
private fun News(version: String, notes: List<ReleaseNote>) {
    val inSwedish = stringResource(R.string.news_language) == "sv"

    Card {
        Text(
            stringResource(R.string.update_new_in, version),
            Modifier.semantics { heading() },
            style = Type.heading,
        )
        notes.forEach { note ->
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Drawing(Icons.check, size = 20.dp)
                Text(if (inSwedish) note.sv else note.en, Modifier.weight(1f))
            }
        }
    }
}

private fun textOf(problem: UpdateProblem): Int = when (problem) {
    UpdateProblem.NO_ANSWER -> R.string.update_no_answer
    UpdateProblem.BROKEN -> R.string.update_broken
    UpdateProblem.NO_ROOM -> R.string.update_no_room
    UpdateProblem.OTHER_APP -> R.string.update_other_app
    UpdateProblem.REFUSED -> R.string.update_refused
}

@Composable
private fun Progress(text: String, part: Float?) =
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(text, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = Type.strong)
        val look = Modifier.fillMaxWidth()
        if (part == null) {
            LinearProgressIndicator(look, color = colors.controlOn, trackColor = colors.sunken)
        } else {
            LinearProgressIndicator({ part }, look, color = colors.controlOn, trackColor = colors.sunken)
        }
    }

@Composable
private fun UpdateButtons(app: AndroidApp, updating: Updating, onStart: () -> Unit, onAnswer: (Intent) -> Unit) =
    when (updating) {
        is Updating.Downloading -> Progress(stringResource(R.string.update_downloading), updating.part)

        Updating.Installing -> Progress(stringResource(R.string.update_installing), null)

        is Updating.Asking -> {
            Text(stringResource(R.string.update_confirm_text))
            MainButton(
                stringResource(R.string.update_confirm),
                { onAnswer(updating.question) },
                Modifier.fillMaxWidth(),
            )
        }

        Updating.No, is Updating.Stopped -> {
            if (updating is Updating.Stopped) {
                Text(
                    stringResource(textOf(updating.problem)),
                    Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    color = colors.warningText,
                )
            }
            MainButton(stringResource(R.string.update_download), onStart, Modifier.fillMaxWidth())
            Text(
                stringResource(
                    R.string.update_size,
                    Formatter.formatShortFileSize(LocalContext.current, app.propertySize.toLong()),
                ),
                style = Type.small,
                color = colors.textSoft,
            )
        }
    }

private fun Context.openInstallSetting() {
    val here = "package:$packageName".toUri()
    try {
        startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, here))
    } catch (_: ActivityNotFoundException) {
        startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, here))
    }
}

@Composable
private fun Step(number: Int, text: String, below: @Composable () -> Unit = {}) =
    Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Box(Modifier.size(28.dp).background(colors.chip, CircleShape), contentAlignment = Alignment.Center) {
            Text("$number", style = Type.strong)
        }
        Column(Modifier.weight(1f).padding(top = 2.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(text, style = Type.strong)
            below()
        }
    }

@Composable
private fun AllowScreen(onNotNow: () -> Unit) {
    val context = LocalContext.current

    Page(
        stringResource(R.string.allow_title),
        stringResource(R.string.allow_first),
        onBack = onNotNow,
        buttons = {
            MainButton(stringResource(R.string.allow_button), context::openInstallSetting, Modifier.fillMaxWidth())
            PlainButton(stringResource(R.string.not_now), onNotNow, Modifier.fillMaxWidth())
        },
    ) {
        Text(stringResource(R.string.allow_text), color = colors.textSoft)
        Card {
            Step(1, stringResource(R.string.allow_open))
            Step(2, stringResource(R.string.allow_switch, stringResource(R.string.app_name))) {
                Text(stringResource(R.string.allow_source), style = Type.small, color = colors.textSoft)
            }
            Step(3, stringResource(R.string.allow_return))
        }
        Reassurance(stringResource(R.string.allow_signed), stringResource(R.string.allow_signed_text))
    }
}

@Composable
fun UpdateScreen(phone: Phone, updater: Updater, address: String, onBack: () -> Unit) {
    val context = LocalContext.current
    val asked by phone.asked.collectAsStateWithLifecycle()
    val updating by updater.state.collectAsStateWithLifecycle()
    val news by produceState<List<ReleaseNote>?>(null, address) { value = phone.news(address) }
    val scope = rememberCoroutineScope()
    var asking by remember { mutableStateOf(false) }
    var wanted by rememberSaveable { mutableStateOf(false) }
    var allowed by remember { mutableStateOf(updater.isAllowed()) }
    val app = when (val update = asked?.update) {
        is Update.Ready -> update.app
        is Update.Needed -> update.app
        else -> null
    }

    LifecycleResumeEffect(updater) {
        allowed = updater.isAllowed()
        onPauseOrDispose { }
    }
    LaunchedEffect(wanted, allowed, app) {
        if (wanted && allowed && app != null) {
            wanted = false
            updater.start(address, app)
        }
    }
    LaunchedEffect(updating) {
        val now = updating
        if (now == Updating.Stopped(UpdateProblem.BROKEN)) phone.askServer()
        if (now is Updating.Asking && !now.shown) {
            updater.questionShown()
            context.startActivity(now.question)
        }
    }

    if (wanted && !allowed) return AllowScreen(onNotNow = { wanted = false })

    val onServer = (asked?.answer as? Answer.Found)?.version?.version

    Page(
        stringResource(R.string.update_title),
        stringResource(R.string.update_from, hostIn(address)),
        onBack,
        buttons = {
            val known = asked
            when {
                app != null ->
                    UpdateButtons(app, updating, onStart = { wanted = true }, onAnswer = context::startActivity)

                known == null || asking -> Progress(stringResource(R.string.connecting), null)

                known.update is Update.Needed -> Text(stringResource(R.string.update_missing))

                known.answer is Answer.Found -> Text(stringResource(R.string.update_latest), color = colors.textSoft)

                else -> {
                    Text(stringResource(R.string.server_no_answer), color = colors.warningText)
                    MainButton(
                        stringResource(R.string.try_again),
                        onClick = {
                            asking = true
                            scope.launch {
                                phone.askServer()
                                asking = false
                            }
                        },
                        Modifier.fillMaxWidth(),
                    )
                }
            }
        },
    ) {
        Card { Versions(onServer) }
        news?.takeIf { it.isNotEmpty() }?.let { News(onServer.orEmpty(), it) }
        Reassurance(stringResource(R.string.update_safe), stringResource(R.string.update_safe_text))
    }
}
