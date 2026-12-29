package io.github.fiddur.grotti.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.input.clearText
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.ToOpen
import io.github.fiddur.grotti.api.models.ConnectIcaInput
import io.github.fiddur.grotti.api.models.IcaLink
import io.github.fiddur.grotti.api.models.IcaLinkState
import io.github.fiddur.grotti.api.models.IcaList
import io.github.fiddur.grotti.api.models.IcaStatus
import io.github.fiddur.grotti.api.models.IcaUnknown
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.IcaWaitsFor
import io.github.fiddur.grotti.core.MyIca
import io.github.fiddur.grotti.core.isFromPantry
import io.github.fiddur.grotti.core.linkTo
import io.github.fiddur.grotti.core.mayStopIca
import io.github.fiddur.grotti.core.namedAs
import io.github.fiddur.grotti.core.of

private fun textOf(state: IcaLinkState): Int = when (state) {
    IcaLinkState.IN_STEP -> R.string.ica_in_step
    IcaLinkState.SIGN_IN_AGAIN -> R.string.ica_stopped
    else -> R.string.ica_waiting
}

/** What the menu of a list says about ICA. */
@Composable
fun icaLine(list: ListSummary): String {
    val there = list.icaName ?: return stringResource(R.string.ica_line)
    val goesWith = stringResource(R.string.ica_goes_with, there)
    val state = list.icaState?.takeIf { it != IcaLinkState.IN_STEP } ?: return goesWith

    return "$goesWith. ${stringResource(textOf(state))}"
}

/** What the account page says about ICA. */
@Composable
fun textOf(ica: MyIca): String = when {
    ica.mustSignInAgain -> stringResource(R.string.ica_stopped)
    ica.links.isEmpty() -> stringResource(R.string.ica_short)
    else -> stringResource(R.string.ica_goes_with, ica.links.joinToString { it.icaName })
}

@Composable
private fun lastTimes(link: IcaLink): String {
    val now = nowFor(link)
    val fetched = link.lastFetchedAt ?: return stringResource(R.string.ica_nothing_yet)
    val sent = link.lastSentAt ?: return stringResource(R.string.ica_fetched, momentText(fetched, now))

    return stringResource(R.string.ica_sent_fetched, momentText(sent, now), momentText(fetched, now))
}

/** Over a list whose changes do not reach ICA until someone has signed in there. The page about ICA tells the rest. */
@Composable
fun IcaWaits(who: IcaWaitsFor, onSignIn: () -> Unit) =
    Surface(
        Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
        RoundedCornerShape(14.dp),
        color = colors.surface,
        contentColor = colors.warningText,
        shadowElevation = if (LocalIsOnTop.current) 6.dp else 0.dp,
        border = BorderStroke(1.dp, colors.line),
    ) {
        Row(
            Modifier.heightIn(min = 48.dp).padding(start = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Drawing(Icons.sync, size = 20.dp)
            Text(
                when (who) {
                    IcaWaitsFor.You -> stringResource(R.string.ica_again)
                    is IcaWaitsFor.Other ->
                        who.name?.let { stringResource(R.string.ica_waits_for, it) } ?: stringResource(R.string.ica_again_other)
                },
                Modifier.weight(1f).padding(top = 6.dp, end = if (who is IcaWaitsFor.Other) 14.dp else 0.dp, bottom = 6.dp),
                style = Type.small.copy(fontWeight = FontWeight.SemiBold),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (who == IcaWaitsFor.You) {
                val said = stringResource(R.string.ica_sign_in)
                TextButton(onSignIn, Modifier.heightIn(min = 48.dp).semantics { contentDescription = said }) {
                    Text(stringResource(R.string.sign_in), style = Type.strong, color = colors.link)
                }
            }
        }
    }

private class AboutIca(val list: ListSummary?, val personId: String?, val seesPantry: Boolean)

/** How one list goes with one in ICA, or the way there: signing in, and choosing which. */
@Composable
fun IcaScreen(account: Account, listId: String, ways: Ways) {
    val onBack = ways.back
    val found by account.here(listId) {
        val list = lists.list(listId)?.list
        AboutIca(list, me?.id, copy.households().any { it.id == list?.householdId })
    }
    val about = found ?: return
    val list = about.list
    val status = reading(account, list?.icaName, list?.icaState) { ica.getIcaStatus() }
    val now = status.value
    val link = now?.links?.find { it.listId == listId }

    when {
        list == null -> ScrolledPage("ICA", onBack) { Intro(stringResource(R.string.list_gone_or_hidden)) }

        now != null && link == null && now.available && now.signedIn ->
            Choosing(account, list, onBack, onSignedOut = status.again) { status.put(now.copy(links = now.links + it)) }

        else -> ScrolledPage(
            if (list.icaName == null) stringResource(R.string.ica_link_to) else "ICA",
            onBack,
            list.name,
        ) {
            Loaded(account, status) {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    if (!it.available) Problem(stringResource(R.string.ica_off))
                    if (link != null) {
                        Linked(account, list, link, about.personId, it, status.put, status.again, onStopped = onBack) {
                            NotKnown(link.notPlaced.orEmpty(), listId, about.seesPantry, ways.openItem)
                        }
                    } else if (it.available) {
                        Intro(stringResource(R.string.ica_link_text))
                        SignInToIca(account, status.put)
                    }
                }
            }
        }
    }
}

/** What is written is only sent on, and never saved, neither here nor on the server. */
@Composable
private fun SignInToIca(account: Account, onSignedIn: (IcaStatus) -> Unit) {
    val focus = LocalFocusManager.current
    var number by keeping<String>()
    val password = keepingText()
    val signingIn = asking<IcaStatus>(
        account,
        mapOf(
            RefusalCode.BAD_REQUEST to R.string.ica_no_number,
            RefusalCode.NOT_ALLOWED to R.string.ica_wrong,
            RefusalCode.TOO_MANY to R.string.ica_too_many,
            RefusalCode.CONFLICT to R.string.ica_off,
            RefusalCode.OTHER_SERVER_FAILED to R.string.ica_failed,
        ),
    ) {
        number = null
        password.clearText()
        onSignedIn(it)
    }
    val given = ConnectIcaInput(number.orEmpty().trim(), password.text.toString())
    val canSignIn = isOn(account) && !signingIn.isBusy && given.personalNumber.isNotEmpty() && given.password.isNotEmpty()
    val signIn = {
        focus.clearFocus()
        if (canSignIn) signingIn.ask { ica.connectIca(given) }
    }

    Card {
        Field(
            number.orEmpty(),
            { number = it },
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.ica_personal_number),
            placeholder = stringResource(R.string.ica_personal_number_example),
            longest = 13,
            enterKey = ImeAction.Next,
            kind = KeyboardType.Number,
            onEnter = { focus.moveFocus(FocusDirection.Next) },
        )
        SecretField(
            password,
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.ica_password),
            below = stringResource(R.string.ica_password_text),
            onEnter = signIn,
        )
        Point(Icons.lock, null, stringResource(R.string.ica_password_once))
        signingIn.problem?.let { Problem(it) }
        MainButton(stringResource(R.string.ica_sign_in), signIn, Modifier.fillMaxWidth(), enabled = canSignIn)
    }
    NeedsConnection(account)
    Hint(stringResource(R.string.ica_not_official))
}

@Composable
private fun Point(icon: ImageVector, title: String?, text: String) =
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Drawing(icon)
        Column(Modifier.weight(1f)) {
            if (title != null) Text(title, style = Type.strong)
            Text(text, style = if (title == null) Type.small else Type.body, color = colors.textSoft)
        }
    }

@Composable
private fun WhatGoesWhere(first: String? = null) = Card {
    val both = stringResource(R.string.ica_both_ways_text)

    Point(Icons.sync, stringResource(R.string.ica_both_ways), if (first == null) both else "$both $first")
    Point(Icons.lock, stringResource(R.string.ica_stays), stringResource(R.string.ica_stays_text))
}

@Composable
private fun Choosing(
    account: Account,
    list: ListSummary,
    onBack: () -> Unit,
    onSignedOut: () -> Unit,
    onLinked: (IcaLink) -> Unit,
) {
    val there = reading(account, said = mapOf(RefusalCode.OTHER_SERVER_FAILED to R.string.ica_failed)) {
        try {
            ica.listIcaLists().lists
        } catch (failure: Exception) {
            if (refusalIn(failure)?.error == RefusalCode.CONFLICT) onSignedOut()
            throw failure
        }
    }
    var picked by rememberSaveable { mutableStateOf<String?>(null) }
    val linking = asking<IcaLink>(
        account,
        mapOf(RefusalCode.CONFLICT to R.string.ica_taken, RefusalCode.OTHER_SERVER_FAILED to R.string.ica_failed),
        onLinked,
    )
    val found = there.value
    val chosen = if (picked == null) found?.namedAs(list.name) else found?.find { it.id == picked }

    ScrolledPage(
        stringResource(R.string.ica_link_to),
        onBack,
        list.name,
        bottom = {
            MainButton(
                stringResource(R.string.ica_link),
                { linking.ask { ica.linkIcaList(list.id, list.linkTo(chosen)) } },
                Modifier.fillMaxWidth(),
                enabled = found != null && isOn(account) && !linking.isBusy,
                icon = Icons.link,
            )
        },
    ) {
        Loaded(account, there) { lists ->
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                linking.problem?.let { Problem(it) }
                Which(list, lists, chosen) { picked = it }
                WhatGoesWhere(
                    if (chosen == null || chosen.itemCount == 0) {
                        stringResource(R.string.ica_first_empty)
                    } else {
                        stringResource(R.string.ica_first, chosen.name)
                    },
                )
                if (list.people.size > 1) Hint(stringResource(R.string.ica_everyone, list.name))
            }
        }
    }
}

private const val NEW = ""

@Composable
private fun Which(list: ListSummary, there: List<IcaList>, chosen: IcaList?, onPick: (String) -> Unit) = Choice(
    stringResource(R.string.ica_which, list.name),
    there.map { it.id to it.name } + (NEW to stringResource(R.string.ica_new)),
    chosen?.id ?: NEW,
    below = there.associate {
        it.id to if (it.itemCount == 0) {
            stringResource(R.string.ica_left_none)
        } else {
            pluralStringResource(R.plurals.ica_left, it.itemCount, it.itemCount)
        }
    } + (NEW to stringResource(R.string.ica_new_text, list.name)),
    onChoose = onPick,
)

@Composable
private fun Mark(state: IcaLinkState) {
    val isInStep = state == IcaLinkState.IN_STEP

    Text(
        stringResource(textOf(state)),
        Modifier.background(if (isInStep) colors.chip else colors.highlight, CircleShape).padding(horizontal = 12.dp, vertical = 4.dp),
        style = Type.small,
        color = if (isInStep) colors.text else colors.warningText,
    )
}

private fun IcaUnknown.placeToChange(listId: String, seesPantry: Boolean): ToOpen? {
    if (!isFromPantry(seesPantry)) return ToOpen.OnList(listId, itemId)

    return thingId?.takeIf { seesPantry }?.let { ToOpen.InPantry(it) }
}

/**
 * What ICA does not recognise, so that it cannot say where in the store it is. What has another name on the list than in
 * ICA got that from the pantry, and is changed there by those who see it.
 */
@Composable
private fun NotKnown(items: List<IcaUnknown>, listId: String, seesPantry: Boolean, onOpen: (ToOpen) -> Unit) {
    if (items.isEmpty()) return
    val (inPantry, onList) = items.partition { it.isFromPantry(seesPantry) }
    val placeOf = { one: IcaUnknown -> one.placeToChange(listId, seesPantry) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.ica_not_known), Modifier.semantics { heading() }, style = Type.heading)
        NotKnownIn(onList, R.string.ica_not_known_text, Icons.lists, placeOf, onOpen)
        NotKnownIn(inPantry, R.string.ica_not_known_pantry_text, Icons.pantry, placeOf, onOpen)
    }
}

@Composable
private fun NotKnownIn(
    items: List<IcaUnknown>,
    @StringRes text: Int,
    icon: ImageVector,
    placeOf: (IcaUnknown) -> ToOpen?,
    onOpen: (ToOpen) -> Unit,
) {
    if (items.isEmpty()) return

    Hint(stringResource(text))
    Rows(
        items.map { one ->
            {
                val there = if (one.nameThere == one.name) null else stringResource(R.string.ica_got_name, one.nameThere)
                val place = placeOf(one)
                if (place == null) Line(icon, one.name, there, onClick = null) else GoTo(icon, one.name, there) { onOpen(place) }
            }
        },
    )
}

@Composable
private fun Linked(
    account: Account,
    list: ListSummary,
    link: IcaLink,
    personId: String?,
    status: IcaStatus,
    onChanged: (IcaStatus) -> Unit,
    onFailed: () -> Unit,
    onStopped: () -> Unit,
    notKnown: @Composable () -> Unit,
) {
    val isMine = link.through.id == personId
    val mustSignIn = status.available && link.state == IcaLinkState.SIGN_IN_AGAIN

    Card {
        Mark(link.state)
        Text(stringResource(R.string.ica_goes_with_there, link.icaName), Modifier.semantics { heading() }, style = Type.heading)
        Text(if (isMine) stringResource(R.string.ica_through_you) else stringResource(R.string.ica_through, link.through.name))
        Text(lastTimes(link), color = colors.textSoft)
        if (mustSignIn) {
            Text(
                if (isMine) {
                    stringResource(R.string.ica_again_text)
                } else {
                    stringResource(R.string.ica_again_other_text, link.through.name)
                },
            )
        } else if (status.available) {
            SyncNow(account, list.id, onFailed) { synced ->
                onChanged(status.copy(links = status.links.map { if (it.listId == synced.listId) synced else it }))
            }
        }
    }
    if (mustSignIn && isMine) {
        SignInToIca(account, onChanged)
    } else {
        notKnown()
        WhatGoesWhere()
        Hint(stringResource(R.string.ica_when_put_away))
    }
    Stop(account, list, link, personId, onStopped)
}

/** When it fails, the state of the link has perhaps changed too. */
@Composable
private fun SyncNow(account: Account, listId: String, onFailed: () -> Unit, onSynced: (IcaLink) -> Unit) {
    val syncing = asking<IcaLink>(
        account,
        mapOf(RefusalCode.CONFLICT to R.string.ica_again_other, RefusalCode.OTHER_SERVER_FAILED to R.string.ica_failed),
        onSynced,
    )
    val sync = {
        syncing.ask {
            try {
                ica.syncIcaNow(listId)
            } catch (failure: Exception) {
                onFailed()
                throw failure
            }
        }
    }

    syncing.problem?.let { Problem(it) }
    PlainButton(
        stringResource(R.string.ica_sync_now),
        sync,
        Modifier.fillMaxWidth(),
        enabled = isOn(account) && !syncing.isBusy,
        icon = Icons.sync,
    )
}

@Composable
private fun Stop(account: Account, list: ListSummary, link: IcaLink, personId: String?, onStopped: () -> Unit) {
    val stopping = asking<Unit>(account) { onStopped() }

    if (!list.mayStopIca(link.through, personId)) {
        Hint(stringResource(R.string.ica_stop_who, link.through.name))
        return
    }
    Column {
        stopping.problem?.let { Problem(it) }
        TextAction(
            stringResource(R.string.ica_stop),
            { stopping.ask { ica.unlinkIcaList(list.id) } },
            enabled = isOn(account) && !stopping.isBusy,
            isWarning = true,
        )
        Hint(stringResource(R.string.ica_stop_text), Modifier.padding(start = 8.dp))
    }
}

private class MyLists(val all: List<ListSummary>, val personId: String?)

/** Someone's own sign-in to ICA, and the lists that go through it. */
@Composable
fun MyIcaScreen(account: Account, ways: Ways) {
    val known by account.here { MyLists(lists.all().map { it.list }, me?.id) }
    val mine = known ?: return
    val status = reading(account, mine.all.map { it.icaState to it.icaName }) { ica.getIcaStatus() }

    ScrolledPage("ICA", ways.back) {
        Intro(stringResource(R.string.ica_account_text))
        Loaded(account, status) { now ->
            val ica = now.of(mine.personId)

            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                if (!now.available) Problem(stringResource(R.string.ica_off))
                if (now.available && ica.mustSignInAgain) {
                    Notice(Icons.sync, stringResource(R.string.ica_again), stringResource(R.string.ica_notice_again_text)) {}
                }
                if (now.available && !now.signedIn) SignInToIca(account, status.put)
                val pairs = ica.links.mapNotNull { link -> mine.all.find { it.id == link.listId }?.let { it to link } }
                if (pairs.isNotEmpty()) Rows(pairs.map { (list, link) -> { Pair(list, link, ways.open) } })
                if (now.available && now.signedIn) Free(mine.all.filter { it.icaName == null }, ica.links.isEmpty(), ways.open)
                if (now.signedIn || ica.links.isNotEmpty()) SignOut(account, status.again)
            }
        }
    }
}

@Composable
private fun Pair(list: ListSummary, link: IcaLink, open: (SettingsPage) -> Unit) = GoTo(
    Icons.lists,
    stringResource(R.string.ica_pair, list.name, link.icaName),
    "${stringResource(textOf(link.state))}. ${lastTimes(link)}",
) { open(SettingsPage.IcaOfList(list.id)) }

@Composable
private fun Free(lists: List<ListSummary>, isFirst: Boolean, open: (SettingsPage) -> Unit) {
    if (lists.isEmpty()) return

    Column {
        GroupName(stringResource(if (isFirst) R.string.ica_link_one else R.string.ica_link_another))
        Rows(lists.map { list -> { GoTo(Icons.link, list.name, null) { open(SettingsPage.IcaOfList(list.id)) } } })
    }
}

@Composable
private fun SignOut(account: Account, onSignedOut: () -> Unit) {
    var isSure by rememberSaveable { mutableStateOf(false) }
    val leaving = asking<Unit>(account) {
        isSure = false
        onSignedOut()
    }

    TextAction(stringResource(R.string.ica_sign_out), { isSure = true }, enabled = isOn(account), isWarning = true)
    if (isSure) {
        Ask(
            stringResource(R.string.ica_sign_out),
            stringResource(R.string.ica_sign_out_text),
            stringResource(R.string.ica_sign_out),
            stringResource(R.string.cancel),
            onYes = { leaving.ask { ica.disconnectIca() } },
            onNo = {
                leaving.forget()
                isSure = false
            },
            leaving.problem,
            leaving.isBusy,
        )
    }
}
