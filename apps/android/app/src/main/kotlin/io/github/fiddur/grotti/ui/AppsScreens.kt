package io.github.fiddur.grotti.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.infrastructure.ClientException
import io.github.fiddur.grotti.api.models.AppKind
import io.github.fiddur.grotti.api.models.AppOptions
import io.github.fiddur.grotti.api.models.ConnectedApp
import io.github.fiddur.grotti.api.models.NewApiKey
import io.github.fiddur.grotti.api.models.Picked
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.Right
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.Reach
import io.github.fiddur.grotti.core.changesIn
import io.github.fiddur.grotti.core.everyRight
import io.github.fiddur.grotti.core.gives
import io.github.fiddur.grotti.core.hostIn
import io.github.fiddur.grotti.core.instantOf
import io.github.fiddur.grotti.core.newKey
import io.github.fiddur.grotti.core.reachOf
import io.github.fiddur.grotti.core.usesHouseholds
import io.github.fiddur.grotti.core.usesLists
import io.github.fiddur.grotti.core.with
import io.github.fiddur.grotti.core.without
import java.time.Instant
import java.time.ZoneId

private class RightTexts(@param:StringRes val name: Int, @param:StringRes val text: Int)

/** What an app can be given. The one that is missing here is only for Grotti's own apps. */
private val rightTexts = mapOf(
    Right.LISTS_COLON_READ to RightTexts(R.string.right_lists_read, R.string.right_lists_read_text),
    Right.LISTS_COLON_ADD to RightTexts(R.string.right_lists_add, R.string.right_lists_add_text),
    Right.LISTS_COLON_WRITE to RightTexts(R.string.right_lists_write, R.string.right_lists_write_text),
    Right.PANTRY_COLON_READ to RightTexts(R.string.right_pantry_read, R.string.right_pantry_read_text),
    Right.PANTRY_COLON_WRITE to RightTexts(R.string.right_pantry_write, R.string.right_pantry_write_text),
    Right.RECIPES_COLON_READ to RightTexts(R.string.right_recipes_read, R.string.right_recipes_read_text),
    Right.HOUSEHOLDS_COLON_WRITE to RightTexts(R.string.right_households_write, R.string.right_households_write_text),
    Right.SERVER_COLON_WRITE to RightTexts(R.string.right_server_write, R.string.right_server_write_text),
    Right.PEOPLE_COLON_ACT to RightTexts(R.string.right_people_act, R.string.right_people_act_text),
)

private val summaries = listOf(
    listOf(
        Right.LISTS_COLON_WRITE to R.string.sum_lists_write,
        Right.LISTS_COLON_ADD to R.string.sum_lists_add,
        Right.LISTS_COLON_READ to R.string.sum_lists_read,
    ),
    listOf(
        Right.PANTRY_COLON_WRITE to R.string.sum_pantry_write,
        Right.PANTRY_COLON_READ to R.string.sum_pantry_read,
    ),
    listOf(Right.HOUSEHOLDS_COLON_WRITE to R.string.sum_households_write),
)

private val shortSummaries = listOf(
    Right.RECIPES_COLON_READ to R.string.sum_recipes_read,
    Right.SERVER_COLON_WRITE to R.string.sum_server_write,
    Right.PEOPLE_COLON_ACT to R.string.sum_people_act,
)

@Composable
private fun counted(every: Boolean, picked: List<Picked>, all: Int, none: Int, some: Int): String = when {
    every -> stringResource(all)
    picked.isEmpty() -> stringResource(none)
    picked.size == 1 -> picked.single().name
    else -> pluralStringResource(some, picked.size, picked.size)
}

@Composable
private fun mayDo(app: ConnectedApp): List<String> {
    val lists = counted(app.everyList, app.lists, R.string.all_lists, R.string.no_lists, R.plurals.some_lists)
    val households = counted(
        app.everyHousehold,
        app.households,
        R.string.all_households,
        R.string.no_households,
        R.plurals.some_households,
    )
    val done = summaries.mapNotNull { kind ->
        kind.firstOrNull { (right) -> app.rights.gives(right) }?.let { (right, text) ->
            stringResource(text, if (listOf(right).usesLists) lists else households)
        }
    } + shortSummaries.filter { (right) -> app.rights.gives(right) }.map { (_, text) -> stringResource(text) }

    return done.ifEmpty { listOf(stringResource(R.string.sum_nothing)) }
}

@Composable
private fun lastUsed(at: String?): String {
    if (at == null) return stringResource(R.string.used_never)
    val today = Instant.now().atZone(ZoneId.systemDefault()).toLocalDate()
    val day = instantOf(at).atZone(ZoneId.systemDefault()).toLocalDate()

    return when {
        day >= today -> stringResource(R.string.used_today)
        day == today.minusDays(1) -> stringResource(R.string.used_yesterday)
        else -> stringResource(R.string.used_on, dayText(day))
    }
}

@Composable
private fun summaryOf(app: ConnectedApp): String {
    val parts = when (app.kind) {
        AppKind.PHONE ->
            listOfNotNull(
                stringResource(R.string.own_app),
                app.appVersion?.let { stringResource(R.string.version_of_app, it) },
            )

        AppKind.KEY -> listOf(stringResource(R.string.api_key)) + mayDo(app)

        else -> mayDo(app)
    }

    return "${parts.joinToString().replaceFirstChar(Char::uppercase)}. ${lastUsed(app.lastUsedAt)}"
}

private fun iconOf(kind: AppKind) = when (kind) {
    AppKind.PHONE -> Icons.phone
    AppKind.KEY -> Icons.key
    AppKind.ASSISTANT -> Icons.assistant
    else -> Icons.app
}

private class Connected(val apps: List<ConnectedApp>, val options: AppOptions, val reference: String)

@Composable
fun AppsScreen(account: Account, ways: Ways) {
    val pages = pages()
    val connected = reading(account) {
        val source = versions.getVersion().sourceUrl
        Connected(me.listConnectedApps().apps, me.getAppOptions(), "$source/blob/main/docs/API.md")
    }
    var ending by rememberSaveable { mutableStateOf<String?>(null) }

    ScrolledPage(stringResource(R.string.assistants_and_apps), ways.back, hostIn(account.address)) {
        Intro(stringResource(R.string.assistants_and_apps_text))
        Loaded(account, connected) { found ->
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                if (found.options.mcpOn) {
                    ToCopy(stringResource(R.string.mcp_address), "${found.options.address ?: account.address}/mcp")
                }
                if (found.apps.isNotEmpty()) {
                    Rows(found.apps.map { { AppRow(account, it, ways.open) { ending = it.id } } })
                }
                if (found.options.keysOn) {
                    PlainButton(
                        stringResource(R.string.new_key),
                        { ways.open(SettingsPage.NewKey) },
                        Modifier.fillMaxWidth(),
                        icon = Icons.plus,
                    )
                }
                TextAction(stringResource(R.string.api_reference), { pages.open(found.reference) })
                if (pages.isMissing) Problem(stringResource(R.string.no_browser))
            }
        }
    }
    connected.value?.apps?.find { it.id == ending }?.let { app ->
        EndApp(account, app, onClose = { ending = null }) {
            ending = null
            connected.again()
        }
    }
}

@Composable
private fun AppRow(account: Account, app: ConnectedApp, onOpen: (SettingsPage) -> Unit, onEnd: () -> Unit) {
    if (app.kind == AppKind.PHONE) {
        Told(
            app.name,
            summaryOf(app),
            { Drawing(iconOf(app.kind)) },
            beside = { TextAction(stringResource(R.string.sign_out), onEnd, enabled = isOn(account), about = app.name) },
        )
    } else {
        GoTo(iconOf(app.kind), app.name, summaryOf(app)) { onOpen(SettingsPage.OneApp(app.id)) }
    }
}

@Composable
private fun EndApp(account: Account, app: ConnectedApp, onClose: () -> Unit, onEnded: () -> Unit) {
    val ending = asking<Unit>(account) { onEnded() }

    Ask(
        stringResource(if (app.kind == AppKind.PHONE) R.string.sign_out_app else R.string.remove_way, app.name),
        stringResource(R.string.stops_at_once),
        yes = stringResource(if (app.kind == AppKind.PHONE) R.string.sign_out else R.string.remove),
        no = stringResource(R.string.keep),
        onYes = { ending.ask { me.disconnectApp(app.id) } },
        onNo = onClose,
        problem = ending.problem,
        isBusy = ending.isBusy,
    )
}

/** The app that is changed, as it was when the person began. It is null when it is not connected any more. */
private class Changing(val app: ConnectedApp?, val options: AppOptions)

private suspend fun Grotti.changing(appId: String) =
    Changing(me.listConnectedApps().apps.find { it.id == appId && it.kind != AppKind.PHONE }, me.getAppOptions())

@Composable
fun AppScreen(account: Account, appId: String, onBack: () -> Unit) {
    val found = reading(account) { changing(appId) }
    var begun by keeping<Changing>()
    val app = begun?.app
    LaunchedEffect(found.value) { if (begun == null) begun = found.value }

    if (app == null) {
        ScrolledPage(stringResource(R.string.assistants_and_apps), onBack, hostIn(account.address)) {
            Loaded(account, found) {
                if (it.app == null) {
                    Card {
                        Text(stringResource(R.string.app_gone), style = Type.heading)
                        Text(stringResource(R.string.app_gone_text))
                    }
                }
            }
        }
    } else {
        begun?.let { ChangeApp(account, app, it.options, onBack) { fresh -> begun = fresh } }
    }
}

private fun isOutdated(failure: ClientException): Boolean =
    refusalIn(failure)?.error.let { it == RefusalCode.NOT_ALLOWED || it == RefusalCode.NOT_FOUND }

@Composable
private fun ChangeApp(
    account: Account,
    app: ConnectedApp,
    options: AppOptions,
    onBack: () -> Unit,
    onOutdated: (Changing) -> Unit,
) {
    val before = reachOf(app)
    var kept by keeping<Reach>()
    val reach = kept ?: before
    var wasOutdated by rememberSaveable { mutableStateOf(false) }
    var isEnding by rememberSaveable { mutableStateOf(false) }
    val saving = asking<Changing?>(account) { fresh ->
        if (fresh == null) {
            onBack()
        } else {
            wasOutdated = true
            kept = null
            onOutdated(fresh)
        }
    }
    val save = {
        saving.ask {
            try {
                me.updateConnectedApp(app.id, changesIn(before, reach))
                null
            } catch (failure: ClientException) {
                if (isOutdated(failure)) changing(app.id) else throw failure
            }
        }
    }

    ScrolledPage(
        app.name,
        onBack,
        app.address ?: hostIn(account.address),
        bottom = {
            MainButton(
                stringResource(R.string.save),
                save,
                Modifier.fillMaxWidth(),
                enabled = isOn(account) && !saving.isBusy && reach.cleaned != before.cleaned,
            )
        },
    ) {
        if (wasOutdated) Problem(stringResource(R.string.choices_changed))
        saving.problem?.let { Problem(it) }
        ReachForm(stringResource(R.string.it_may), (options.rights + app.rights).everyRight(), options, reach) { kept = it }
        PlainButton(
            stringResource(R.string.remove),
            { isEnding = true },
            Modifier.fillMaxWidth(),
            enabled = isOn(account),
        )
        NeedsConnection(account)
    }
    if (isEnding) EndApp(account, app, onClose = { isEnding = false }, onEnded = onBack)
}

@Composable
fun NewKeyScreen(account: Account, onBack: () -> Unit) {
    val options = reading(account) { me.getAppOptions() }
    var name by rememberSaveable { mutableStateOf("") }
    var kept by keeping<Reach>()
    var made by keeping<NewApiKey>()
    val reach = kept ?: Reach(listOf(Right.LISTS_COLON_READ))
    val making = asking<NewApiKey>(account) { made = it }
    val new = made

    if (new != null) {
        ScrolledPage(
            stringResource(R.string.key_made),
            onBack,
            new.app.name,
            bottom = { MainButton(stringResource(R.string.done), onBack, Modifier.fillMaxWidth()) },
        ) {
            Text(stringResource(R.string.key_made_text))
            ToCopy(new.app.name, new.key, secret = true)
            Hint(stringResource(R.string.key_use))
        }

        return
    }
    val isReady = options.value?.keysOn == true && name.isNotBlank() && reach.rights.isNotEmpty()
    ScrolledPage(
        stringResource(R.string.new_key),
        onBack,
        hostIn(account.address),
        bottom = {
            MainButton(
                stringResource(R.string.make_key),
                { making.ask { me.createApiKey(newKey(name, reach)) } },
                Modifier.fillMaxWidth(),
                enabled = isReady && isOn(account) && !making.isBusy,
            )
        },
    ) {
        Intro(stringResource(R.string.new_key_text))
        Loaded(account, options) { found ->
            if (!found.keysOn) {
                Text(stringResource(R.string.keys_switched_off))
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    making.problem?.let { Problem(it) }
                    Field(
                        name,
                        { name = it },
                        Modifier.fillMaxWidth(),
                        label = stringResource(R.string.key_name),
                        below = stringResource(R.string.key_name_text),
                        longest = 100,
                        onEnter = {},
                    )
                    ReachForm(stringResource(R.string.it_may), found.rights.everyRight(), found, reach) { kept = it }
                }
            }
        }
    }
}

@Composable
private fun ReachForm(title: String, asks: List<Right>, options: AppOptions, reach: Reach, onChange: (Reach) -> Unit) =
    Column {
        GroupName(title)
        Rows(
            asks.mapNotNull { right -> rightTexts[right]?.let { right to it } }.map { (right, texts) ->
                {
                    Toggle(stringResource(texts.name), stringResource(texts.text), reach.rights.gives(right)) { on ->
                        onChange(reach.copy(rights = if (on) reach.rights.with(right) else reach.rights.without(right)))
                    }
                }
            },
        )
        if (reach.rights.usesLists) PickLists(options, reach, onChange)
        if (reach.rights.usesHouseholds) PickHouseholds(options, reach, onChange)
    }

private fun Set<String>.having(id: String, on: Boolean) = if (on) this + id else this - id

@Composable
private fun PickLists(options: AppOptions, reach: Reach, onChange: (Reach) -> Unit) = Column {
    GroupName(stringResource(R.string.on_these_lists))
    Rows(
        listOf {
            Tick(stringResource(R.string.every_list), stringResource(R.string.every_list_text), reach.everyList) {
                onChange(reach.copy(everyList = it))
            }
        },
    )
    if (reach.everyList) return@Column
    options.lists.groupBy { it.householdName }.toList().sortedBy { (household) -> household == null }
        .forEach { (household, lists) ->
            GroupName(household ?: stringResource(R.string.only_mine))
            Rows(
                lists.map { list ->
                    {
                        Tick(list.name, null, list.id in reach.listIds) {
                            onChange(reach.copy(listIds = reach.listIds.having(list.id, it)))
                        }
                    }
                },
            )
        }
    if (reach.listIds.isEmpty()) {
        Hint(stringResource(if (options.lists.isEmpty()) R.string.no_lists_yet else R.string.pick_a_list))
    }
}

@Composable
private fun PickHouseholds(options: AppOptions, reach: Reach, onChange: (Reach) -> Unit) = Column {
    GroupName(stringResource(R.string.with_these_households))
    val all: @Composable () -> Unit = {
        Tick(
            stringResource(R.string.every_household),
            stringResource(R.string.every_household_text),
            reach.everyHousehold,
        ) { onChange(reach.copy(everyHousehold = it)) }
    }
    val each = options.households.map<Picked, @Composable () -> Unit> { household ->
        {
            Tick(household.name, null, household.id in reach.householdIds) {
                onChange(reach.copy(householdIds = reach.householdIds.having(household.id, it)))
            }
        }
    }
    Rows(listOf(all) + if (reach.everyHousehold) emptyList() else each)
    if (!reach.everyHousehold && reach.householdIds.isEmpty()) {
        Hint(stringResource(if (options.households.isEmpty()) R.string.no_households_yet else R.string.pick_a_household))
    }
}
