package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.infrastructure.ServerException
import io.github.fiddur.grotti.api.models.LangChoice
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.SendTestEmailInput
import io.github.fiddur.grotti.api.models.ServerRole
import io.github.fiddur.grotti.api.models.ServerSettings
import io.github.fiddur.grotti.api.models.UpdateServerSettingsInput
import io.github.fiddur.grotti.api.models.VersionInfo
import io.github.fiddur.grotti.api.models.WhoCanJoin
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.hostIn
import io.github.fiddur.grotti.core.languages
import io.github.fiddur.grotti.core.uriOf
import io.github.fiddur.grotti.core.webAddress
import java.net.URI

private class Overlook(val users: Int, val settings: ServerSettings?, val version: VersionInfo)

@Composable
fun ServerScreen(account: Account, ways: Ways) {
    val pages = pages()
    val overlook = reading(account) {
        val isSuperadmin = me.getMe().role == ServerRole.SUPERADMIN
        Overlook(
            server.listUsers().users.size,
            if (isSuperadmin) server.getServerSettings() else null,
            versions.getVersion(),
        )
    }

    ScrolledPage(stringResource(R.string.the_server), ways.back, hostIn(account.address)) {
        Loaded(account, overlook) { found ->
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                MainButton(
                    stringResource(R.string.invite_user),
                    { ways.open(SettingsPage.InviteToServer) },
                    Modifier.fillMaxWidth(),
                    icon = Icons.plus,
                )
                Rows(
                    listOf {
                        GoTo(
                            Icons.household,
                            stringResource(R.string.users),
                            pluralStringResource(R.plurals.users_count, found.users, found.users),
                        ) { ways.open(SettingsPage.Users) }
                    },
                )
                found.settings?.let { settings ->
                    Column {
                        GroupName(stringResource(R.string.settings))
                        Rows(settingsRows(settings, found.version, ways.open))
                    }
                }
                Hint("${stringResource(R.string.server_version, found.version.version)}. ${stringResource(R.string.free_software)}")
                TextAction(stringResource(R.string.get_source), { pages.open(found.version.sourceUrl.toString()) })
                if (pages.isMissing) Problem(stringResource(R.string.no_browser))
            }
        }
    }
}

@Composable
private fun nameOf(who: WhoCanJoin): String = stringResource(
    when (who) {
        WhoCanJoin.ANYONE -> R.string.join_anyone
        WhoCanJoin.NOBODY -> R.string.join_nobody
        else -> R.string.join_invited
    },
)

@Composable
private fun onOrOff(isOn: Boolean): String = stringResource(if (isOn) R.string.is_on else R.string.is_off)

private fun settingsRows(
    settings: ServerSettings,
    version: VersionInfo,
    open: (SettingsPage) -> Unit,
): List<@Composable () -> Unit> = listOfNotNull(
    { GoTo(Icons.server, stringResource(R.string.this_server), settings.name) { open(SettingsPage.ServerName) } },
    {
        GoTo(Icons.lock, stringResource(R.string.who_can_join), nameOf(settings.whoCanJoin)) {
            open(SettingsPage.WhoJoins)
        }
    },
    {
        val held = listOfNotNull(
            stringResource(R.string.passkey),
            "Google".takeIf { settings.googleOn },
            settings.oidcName.takeIf { settings.oidcOn },
        )
        GoTo(Icons.key, stringResource(R.string.ways), held.joinToString()) { open(SettingsPage.ServerWays) }
    },
    { GoTo(Icons.recipes, "Byggvir", onOrOff(settings.byggvirOn)) { open(SettingsPage.ServerByggvir) } },
    { GoTo(Icons.sync, "ICA", onOrOff(settings.icaOn)) { open(SettingsPage.ServerIca) } },
    {
        GoTo(
            Icons.mail,
            stringResource(R.string.email),
            settings.emailServer.takeIf { settings.emailOn } ?: onOrOff(false),
        ) { open(SettingsPage.ServerEmail) }
    },
    {
        val held = listOfNotNull(
            stringResource(R.string.mcp_short).takeIf { settings.mcpOn },
            stringResource(R.string.apps_word).takeIf { settings.appsOn },
            stringResource(R.string.keys_word).takeIf { settings.keysOn },
        )
        GoTo(
            Icons.app,
            stringResource(R.string.assistants_and_apps),
            held.joinToString().ifEmpty { onOrOff(false) },
        ) { open(SettingsPage.ServerApps) }
    },
    version.androidApp?.let {
        {
            GoTo(Icons.phone, stringResource(R.string.android_app), stringResource(R.string.server_version, version.version)) {
                open(SettingsPage.ServerPhones)
            }
        }
    },
)

/** The settings, and what changes them. What someone else changed meanwhile stays, since only what is changed is sent. */
private class Setting(
    val now: ServerSettings,
    val canChange: Boolean,
    val change: (UpdateServerSettingsInput) -> Unit,
    val changeBy: (suspend Grotti.() -> UpdateServerSettingsInput) -> Unit,
)

@Composable
private fun SettingPage(
    account: Account,
    title: String,
    onBack: () -> Unit,
    said: Map<RefusalCode, Int> = emptyMap(),
    content: @Composable ColumnScope.(Setting) -> Unit,
) {
    val settings = reading(account) { server.getServerSettings() }
    val changing = asking<ServerSettings>(account, said) { settings.put(it) }
    val save = { made: suspend Grotti.() -> UpdateServerSettingsInput ->
        changing.ask { server.updateServerSettings(made()).also { account.sync.doubt() } }
    }

    ScrolledPage(title, onBack, hostIn(account.address)) {
        Loaded(account, settings) { now ->
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                changing.problem?.let { Problem(it) }
                content(
                    Setting(
                        now,
                        isOn(account) && !changing.isBusy,
                        change = { input -> save { input } },
                        changeBy = { made -> save(made) },
                    ),
                )
                NeedsConnection(account)
            }
        }
    }
}

@Composable
fun ServerNameScreen(account: Account, onBack: () -> Unit) =
    SettingPage(account, stringResource(R.string.this_server), onBack) { setting ->
        NameField(stringResource(R.string.name), setting.now.name, setting.canChange) {
            setting.change(UpdateServerSettingsInput(name = it))
        }
        NameField(
            stringResource(R.string.run_by),
            setting.now.runBy.orEmpty(),
            setting.canChange,
            below = stringResource(R.string.run_by_text),
            canBeEmpty = true,
        ) { setting.change(UpdateServerSettingsInput(runBy = it)) }
        NameField(
            stringResource(R.string.contact_email),
            setting.now.contactEmail.orEmpty(),
            setting.canChange,
            below = stringResource(R.string.contact_email_text),
            canBeEmpty = true,
            kind = KeyboardType.Email,
        ) { setting.change(UpdateServerSettingsInput(contactEmail = it)) }
        DefaultLanguage(setting)
    }

@Composable
private fun DefaultLanguage(setting: Setting) = Column {
    val now = setting.now.defaultLang ?: LangChoice.AUTO

    Choice(
        stringResource(R.string.default_language),
        listOf(LangChoice.AUTO to stringResource(R.string.language_of_device)) + languages,
        now,
        enabled = setting.canChange,
    ) { if (it != now) setting.change(UpdateServerSettingsInput(defaultLang = it)) }
    Hint(stringResource(R.string.default_language_text))
}

@Composable
fun WhoJoinsScreen(account: Account, onBack: () -> Unit) =
    SettingPage(account, stringResource(R.string.who_can_join), onBack) { setting ->
        val now = setting.now.whoCanJoin

        Choice(
            stringResource(R.string.new_accounts),
            listOf(WhoCanJoin.INVITED, WhoCanJoin.ANYONE, WhoCanJoin.NOBODY).map { it to nameOf(it) },
            now,
            enabled = setting.canChange,
        ) { if (it != now) setting.change(UpdateServerSettingsInput(whoCanJoin = it)) }
        Hint(stringResource(if (now == WhoCanJoin.NOBODY) R.string.join_nobody_text else R.string.who_can_join_text))
    }

/** Secrets are only given in the browser, and this is where. */
@Composable
private fun InBrowser(account: Account, text: String, hint: String) {
    val pages = pages()

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        PlainButton(text, { pages.open("${account.address}/server/settings") }, Modifier.fillMaxWidth())
        Hint(hint)
        if (pages.isMissing) Problem(stringResource(R.string.no_browser))
    }
}

/** A conflict means one thing when a way is turned on, and another when it is turned off. */
@Composable
fun ServerWaysScreen(account: Account, onBack: () -> Unit) {
    var isTurningOn by rememberSaveable { mutableStateOf(false) }
    val conflict = if (isTurningOn) R.string.not_complete else R.string.lock_yourself_out

    SettingPage(account, stringResource(R.string.ways), onBack, mapOf(RefusalCode.CONFLICT to conflict)) { setting ->
        val now = setting.now
        val turn = { on: Boolean, input: UpdateServerSettingsInput ->
            isTurningOn = on
            setting.change(input)
        }
        val hasGoogle = now.googleClientId != null && now.googleSecretSaved
        val oidcName = now.oidcName
        val oidcAddress = now.oidcAddress
        val hasOidc = oidcName != null && oidcAddress != null && now.oidcClientId != null && now.oidcSecretSaved

        Rows(
            listOf(
                {
                    Told(
                        stringResource(R.string.passkey),
                        stringResource(R.string.passkey_text),
                        { Drawing(Icons.key) },
                        beside = { Text(stringResource(R.string.always_on), style = Type.small, color = colors.textSoft) },
                    )
                },
                {
                    Toggle(
                        "Google",
                        stringResource(if (hasGoogle) R.string.google_text else R.string.set_up_first),
                        now.googleOn,
                        enabled = setting.canChange && (now.googleOn || hasGoogle),
                    ) { turn(it, UpdateServerSettingsInput(googleOn = it)) }
                },
                {
                    Toggle(
                        stringResource(R.string.oidc),
                        if (hasOidc) {
                            stringResource(R.string.oidc_shown, oidcName.orEmpty(), oidcAddress.orEmpty())
                        } else {
                            stringResource(R.string.set_up_first)
                        },
                        now.oidcOn,
                        enabled = setting.canChange && (now.oidcOn || hasOidc),
                    ) { turn(it, UpdateServerSettingsInput(oidcOn = it)) }
                },
            ),
        )
        InBrowser(account, stringResource(R.string.set_up_in_browser), stringResource(R.string.secrets_in_browser))
    }
}

private suspend fun Grotti.listed(): List<String> = server.getServerSettings().byggvirAddresses

@Composable
fun ServerByggvirScreen(account: Account, onBack: () -> Unit) = SettingPage(account, "Byggvir", onBack) { setting ->
    val now = setting.now

    Rows(
        listOf {
            Toggle(
                stringResource(R.string.byggvir_on),
                stringResource(R.string.byggvir_on_text),
                now.byggvirOn,
                enabled = setting.canChange,
            ) { setting.change(UpdateServerSettingsInput(byggvirOn = it)) }
        },
    )
    if (!now.byggvirOn) return@SettingPage
    Choice(
        stringResource(R.string.byggvir_servers),
        listOf(true to stringResource(R.string.byggvir_any), false to stringResource(R.string.byggvir_listed)),
        now.byggvirAnyAddress,
        enabled = setting.canChange,
    ) { if (it != now.byggvirAnyAddress) setting.change(UpdateServerSettingsInput(byggvirAnyAddress = it)) }
    Hint(stringResource(R.string.byggvir_servers_text))
    if (now.byggvirAddresses.isNotEmpty()) {
        Rows(
            now.byggvirAddresses.map { address ->
                {
                    val shown = address.removePrefix("https://")

                    Told(
                        shown,
                        null,
                        { Drawing(Icons.recipes) },
                        beside = {
                            IconAction(
                                Icons.trash,
                                stringResource(R.string.byggvir_remove_server, shown),
                                {
                                    setting.changeBy {
                                        UpdateServerSettingsInput(byggvirAddresses = (listed() - address).map(::uriOf))
                                    }
                                },
                                enabled = setting.canChange,
                            )
                        },
                    )
                }
            },
        )
    }
    AddByggvir(setting)
}

@Composable
private fun AddByggvir(setting: Setting) {
    val addresses = setting.now.byggvirAddresses
    var written by rememberSaveable { mutableStateOf("") }
    var isWrong by rememberSaveable { mutableStateOf(false) }
    val add = {
        val address = webAddress(written)
        isWrong = address == null
        if (address != null && setting.canChange) {
            setting.changeBy { UpdateServerSettingsInput(byggvirAddresses = listed().map(::uriOf) + address) }
        }
    }

    LaunchedEffect(addresses) {
        val added = webAddress(written)?.rawAuthority
        if (addresses.any { webAddress(it)?.rawAuthority.equals(added, ignoreCase = true) }) written = ""
    }
    Card {
        Field(
            written,
            {
                written = it
                isWrong = false
            },
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.byggvir_add_server),
            placeholder = "https://",
            longest = 300,
            isWrong = isWrong,
            kind = KeyboardType.Uri,
            onEnter = add,
        )
        if (isWrong) Problem(stringResource(R.string.ask_wrong))
        PlainButton(
            stringResource(R.string.add),
            add,
            Modifier.fillMaxWidth(),
            enabled = setting.canChange && written.isNotBlank(),
        )
    }
}

@Composable
fun ServerIcaScreen(phone: Phone, account: Account, onBack: () -> Unit) = SettingPage(account, "ICA", onBack) { setting ->
    val isOn = setting.now.icaOn

    LaunchedEffect(isOn) { phone.haveHeardOfIca(isOn) }
    Rows(
        listOf {
            Toggle(stringResource(R.string.ica_on), stringResource(R.string.ica_on_text), isOn, setting.canChange) {
                setting.change(UpdateServerSettingsInput(icaOn = it))
            }
        },
    )
}

@Composable
fun ServerEmailScreen(account: Account, onBack: () -> Unit) = SettingPage(
    account,
    stringResource(R.string.email),
    onBack,
    mapOf(RefusalCode.CONFLICT to R.string.not_complete),
) { setting ->
    val now = setting.now
    val isSetUp = now.emailServer != null && now.emailSender != null

    Intro(stringResource(R.string.email_text))
    Rows(
        listOf {
            Toggle(
                stringResource(R.string.email_on),
                if (isSetUp) "${now.emailServer}, ${now.emailSender}" else stringResource(R.string.set_up_first),
                now.emailOn,
                enabled = setting.canChange && (now.emailOn || isSetUp),
            ) { setting.change(UpdateServerSettingsInput(emailOn = it)) }
        },
    )
    if (now.emailOn) TestEmail(account)
    InBrowser(account, stringResource(R.string.set_up_in_browser), stringResource(R.string.secrets_in_browser))
}

/** [problem] is what the mail server said, when it did not take the test. */
private class Tested(val to: String, val problem: String?)

@Composable
private fun TestEmail(account: Account) {
    val me = reading(account) { me.getMe() }
    var written by rememberSaveable { mutableStateOf<String?>(null) }
    val to = written ?: me.value?.email.orEmpty()
    var tested by keeping<Tested>()
    val testing = asking<Tested>(account) { tested = it }
    val canSend = isOn(account) && !testing.isBusy && to.isNotBlank()
    val send = {
        if (canSend) {
            tested = null
            testing.ask {
                try {
                    server.sendTestEmail(SendTestEmailInput(to.trim()))
                    Tested(to.trim(), null)
                } catch (failure: ServerException) {
                    val refused = refusalIn(failure)?.takeIf { it.error == RefusalCode.OTHER_SERVER_FAILED } ?: throw failure
                    Tested(to.trim(), refused.message.orEmpty())
                }
            }
        }
    }

    Card {
        Text(stringResource(R.string.send_test), Modifier.semantics { heading() }, style = Type.heading)
        Field(
            to,
            { written = it },
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.test_to),
            enterKey = ImeAction.Send,
            kind = KeyboardType.Email,
            onEnter = send,
        )
        testing.problem?.let { Problem(it) }
        tested?.let { done ->
            if (done.problem == null) {
                Text(stringResource(R.string.test_sent, done.to), Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            } else {
                Problem(stringResource(R.string.test_failed, done.problem))
            }
        }
        PlainButton(stringResource(R.string.send_test), send, Modifier.fillMaxWidth(), enabled = canSend)
    }
}

@Composable
fun ServerAppsScreen(account: Account, onBack: () -> Unit) =
    SettingPage(account, stringResource(R.string.assistants_and_apps), onBack) { setting ->
        val now = setting.now

        Rows(
            listOf(
                {
                    Toggle(stringResource(R.string.mcp_on), stringResource(R.string.mcp_on_text), now.mcpOn, setting.canChange) {
                        setting.change(UpdateServerSettingsInput(mcpOn = it))
                    }
                },
                {
                    Toggle(stringResource(R.string.apps_on), stringResource(R.string.apps_on_text), now.appsOn, setting.canChange) {
                        setting.change(UpdateServerSettingsInput(appsOn = it))
                    }
                },
                {
                    Toggle(stringResource(R.string.keys_on), stringResource(R.string.keys_on_text), now.keysOn, setting.canChange) {
                        setting.change(UpdateServerSettingsInput(keysOn = it))
                    }
                },
            ),
        )
    }

@Composable
fun ServerPhonesScreen(account: Account, onBack: () -> Unit) {
    val version = reading(account) { versions.getVersion() }

    SettingPage(account, stringResource(R.string.android_app), onBack) { setting ->
        val now = setting.now

        version.value?.let { Intro(stringResource(R.string.android_text, it.oldestApp)) }
        Rows(
            listOf {
                Toggle(
                    stringResource(R.string.offers_app),
                    stringResource(R.string.offers_app_text),
                    now.offersAndroidApp,
                    enabled = setting.canChange,
                ) { setting.change(UpdateServerSettingsInput(offersAndroidApp = it)) }
            },
        )
        val by = version.value?.version
        if (now.phones.isNotEmpty() && by != null) {
            val same = now.phones.count { it.appVersion == by }
            Hint(stringResource(R.string.phones_same, same.toString(), now.phones.size.toString(), by))
        }
        now.phones.filterNot { it.canSync }.forEach {
            Problem(stringResource(R.string.phone_too_old, it.name, it.appVersion ?: "?"))
        }
    }
}
