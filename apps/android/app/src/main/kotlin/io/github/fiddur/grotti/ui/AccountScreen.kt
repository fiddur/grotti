package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.BuildConfig
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.LangChoice
import io.github.fiddur.grotti.api.models.Me
import io.github.fiddur.grotti.api.models.OneTimeLink
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.ServerRole
import io.github.fiddur.grotti.api.models.SignIn
import io.github.fiddur.grotti.api.models.SignIns
import io.github.fiddur.grotti.api.models.UpdateMeInput
import io.github.fiddur.grotti.core.ServerState
import io.github.fiddur.grotti.core.Update
import io.github.fiddur.grotti.core.hostIn
import io.github.fiddur.grotti.core.instantOf
import io.github.fiddur.grotti.core.languages
import io.github.fiddur.grotti.core.of
import kotlinx.coroutines.delay
import java.time.Duration
import java.time.Instant

@Composable
fun AccountScreen(phone: Phone, account: Account, ways: Ways, onThisPhone: () -> Unit) {
    val mine = reading(account) { me.getMe() }
    val byggvirs = recipeSources(account)
    val ica = reading(account) { this.ica.getIcaStatus() }
    val here by account.here { me }
    val asked by phone.asked.collectAsStateWithLifecycle()
    val role = mine.value?.role
    val isAdmin = role == ServerRole.ADMIN || role == ServerRole.SUPERADMIN
    val hasByggvir = byggvirs.value?.let { it.canConnect || it.sources.isNotEmpty() } == true
    val hasUpdate = asked?.update?.let { it != Update.None } == true

    ScrolledPage(mine.value?.name ?: here?.name.orEmpty(), ways.back, hostIn(account.address)) {
        val rows = listOf<@Composable () -> Unit>(
            {
                GoTo(Icons.account, stringResource(R.string.you_name), stringResource(R.string.name_and_language)) {
                    ways.open(SettingsPage.You)
                }
            },
            {
                GoTo(Icons.key, stringResource(R.string.ways), stringResource(R.string.ways_short)) {
                    ways.open(SettingsPage.MyWays)
                }
            },
            {
                GoTo(Icons.app, stringResource(R.string.assistants_and_apps), stringResource(R.string.apps_short)) {
                    ways.open(SettingsPage.MyApps)
                }
            },
        )
        val byggvir = @Composable {
            GoTo(Icons.recipes, "Byggvir", stringResource(R.string.byggvir_short)) { ways.open(SettingsPage.MyByggvir) }
        }

        val myIca = ica.value?.of(here?.id)?.takeIf { it.hasAnything }
        val icaRow = myIca?.let {
            @Composable {
                GoTo(Icons.sync, "ICA", textOf(it)) { ways.open(SettingsPage.MyIca) }
            }
        }
        val others = listOfNotNull(byggvir.takeIf { hasByggvir }, icaRow)

        Rows(rows)
        if (others.isNotEmpty()) Rows(others)
        if (isAdmin) {
            Rows(
                listOf {
                    GoTo(
                        Icons.server,
                        stringResource(R.string.the_server),
                        stringResource(if (role == ServerRole.SUPERADMIN) R.string.users_and_settings else R.string.users),
                    ) { ways.open(SettingsPage.Server) }
                },
            )
        }
        Rows(
            listOf(
                {
                    GoTo(
                        Icons.phone,
                        stringResource(R.string.this_phone),
                        if (hasUpdate) {
                            stringResource(R.string.update_waits)
                        } else {
                            stringResource(R.string.version_and_sign_out, BuildConfig.VERSION_NAME)
                        },
                        onThisPhone,
                    )
                },
                {
                    GoTo(Icons.scan, stringResource(R.string.other_phone), stringResource(R.string.other_phone_short)) {
                        ways.open(SettingsPage.OtherPhone)
                    }
                },
            ),
        )
        mine.problem?.let { Problem(it) }
    }
}

@Composable
fun YouScreen(account: Account, onBack: () -> Unit) {
    val found = reading(account) { me.getMe() to account.askState() }
    val changing = asking<Me>(account) { changed -> found.value?.let { (_, state) -> found.put(changed to state) } }
    val canChange = isOn(account) && !changing.isBusy
    val change = { input: UpdateMeInput ->
        changing.ask { this.me.updateMe(input).also { account.sync.put { belongsTo(it) } } }
    }

    ScrolledPage(stringResource(R.string.you_name), onBack, hostIn(account.address)) {
        Loaded(account, found) { (now, state) ->
            Column {
                if (now.pictureFrom != null) OwnPicture(now, state.google, canChange) { ask ->
                    changing.ask { ask().also { account.sync.put { belongsTo(it) } } }
                }
                NameField(stringResource(R.string.name), now.name, canChange, below = stringResource(R.string.name_text)) {
                    change(UpdateMeInput(name = it))
                }
                Choice(
                    stringResource(R.string.language),
                    listOf(LangChoice.AUTO to nameOfNone(state.defaultLang)) + languages,
                    now.ownLanguage,
                    enabled = canChange,
                ) { if (it != now.ownLanguage) change(UpdateMeInput(lang = it)) }
            }
        }
        Hint(stringResource(R.string.language_text))
        changing.problem?.let { Problem(it) }
    }
}

@Composable
private fun textOf(way: SignIn, state: ServerState?, now: Instant): String {
    val used = way.lastUsedAt

    return when {
        !way.works -> stringResource(R.string.way_stopped)
        way.kind == "google" -> "Google"
        way.kind != "passkey" -> state?.oidc ?: way.kind
        used == null -> stringResource(R.string.passkey_made, sinceText(way.createdAt, now, isInside = true))
        else -> stringResource(R.string.passkey_used, sinceText(used, now, isInside = true))
    }
}

/** New ways are added in the browser, since the app never gets to see a passkey. */
@Composable
fun WaysScreen(account: Account, onBack: () -> Unit) {
    val context = LocalContext.current
    val ways = reading(account) { me.listSignIns() to account.askState() }
    var hasBrowser by rememberSaveable { mutableStateOf(true) }
    var removing by rememberSaveable { mutableStateOf<String?>(null) }
    val asking = asking<SignIns>(account, mapOf(RefusalCode.CONFLICT to R.string.last_way)) { left ->
        ways.value?.let { (_, state) -> ways.put(left to state) }
        removing = null
    }

    ScrolledPage(
        stringResource(R.string.ways),
        onBack,
        hostIn(account.address),
        bottom = {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                MainButton(
                    stringResource(R.string.add_way),
                    { hasBrowser = context.openInBrowser("${account.address}/account") },
                    Modifier.fillMaxWidth(),
                    icon = Icons.plus,
                )
                Hint(stringResource(R.string.add_way_text))
            }
        },
    ) {
        Intro(stringResource(R.string.ways_text))
        Loaded(account, ways) { (held, state) ->
            val now = nowFor(held)
            if (held.signIns.isNotEmpty()) Rows(
                held.signIns.map { way ->
                    {
                        Told(
                            way.name,
                            textOf(way, state, now),
                            { Drawing(if (way.kind == "passkey") Icons.key else Icons.household) },
                            beside = {
                                TextAction(
                                    stringResource(R.string.remove),
                                    {
                                        asking.forget()
                                        removing = way.id
                                    },
                                    enabled = isOn(account),
                                    about = way.name,
                                )
                            },
                        )
                    }
                },
            )
        }
        if (!hasBrowser) Problem(stringResource(R.string.no_browser))
    }
    ways.value?.first?.signIns?.find { it.id == removing }?.let { way ->
        Ask(
            stringResource(R.string.remove_way, way.name),
            stringResource(if (way.kind == "passkey") R.string.remove_passkey_text else R.string.remove_way_text),
            yes = stringResource(R.string.remove),
            no = stringResource(R.string.cancel),
            onYes = { asking.ask { me.removeSignIn(way.id) } },
            onNo = { removing = null },
            problem = asking.problem,
            isBusy = asking.isBusy,
        )
    }
}

@Composable
fun OtherPhoneScreen(account: Account, onBack: () -> Unit) {
    var link by keeping<OneTimeLink>()
    var isOld by remember { mutableStateOf(false) }
    val making = asking<OneTimeLink>(account) { link = it }
    val now = link

    LaunchedEffect(now) {
        if (now != null) {
            isOld = false
            delay(Duration.between(account.now(), instantOf(now.expiresAt)).toMillis())
            isOld = true
        }
    }
    ScrolledPage(stringResource(R.string.other_phone), onBack, hostIn(account.address)) {
        Intro(stringResource(R.string.other_phone_text))
        Card {
            if (now != null && !isOld) {
                Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                    Code(now.url, stringResource(R.string.other_phone))
                }
            } else {
                if (now != null) {
                    Text(stringResource(R.string.code_old), Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                }
                making.problem?.let { Problem(it) }
                MainButton(
                    stringResource(if (now == null) R.string.show_code else R.string.new_code),
                    { making.ask { me.makePhoneLink() } },
                    Modifier.fillMaxWidth(),
                    enabled = isOn(account) && !making.isBusy,
                )
                NeedsConnection(account)
            }
        }
        Hint(stringResource(R.string.get_app_on_other, "${account.address}/app"))
    }
}
