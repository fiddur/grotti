package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.ListSort
import io.github.fiddur.grotti.api.models.SeenAs
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.clearable

/** An older app could also choose the order in the store, which is by name here until someone shops. */
val ListSort.shown: ListSort
    get() = if (this == ListSort.STORE) ListSort.NAME else this

val sorts = listOf(
    ListSort.NAME to R.string.sort_name,
    ListSort.ADDED to R.string.sort_added,
)

@Composable
private fun seenBy(open: OpenList, shown: ShownList): String {
    val people = shown.list.people
    val household = open.household

    return when {
        household != null -> {
            val count = household.members.size
            val members = household.members.map { it.person.id }.toSet()
            val guests = shown.list.guests.map { it.person }.filter { it.id !in members }
            val inHousehold = pluralStringResource(R.plurals.people_in, count, household.name, count)

            (listOf(inHousehold) + guests.map { it.name }).joinToString()
        }
        people.size < 2 -> stringResource(R.string.nobody_else)
        else -> people.joinToString { it.name }
    }
}

/** Where the menu of a list leads. */
class ListLeads(
    val onSettings: () -> Unit,
    val onShare: () -> Unit,
    val onIca: () -> Unit,
    val onPutAway: () -> Unit,
    val onRecipes: () -> Unit,
)

@Composable
fun ListMenu(
    account: Account,
    open: OpenList,
    shown: ShownList,
    chosen: InMenu?,
    onChoose: (InMenu?) -> Unit,
    make: Make,
    lead: ListLeads,
    offersIca: Boolean,
    onLeft: () -> Unit,
) {
    val list = shown.list
    val close = { onChoose(null) }
    val asking = asking<Unit>(account) {
        close()
        onLeft()
    }
    val choose = { next: InMenu? ->
        asking.forget()
        onChoose(next)
    }
    val leave = { how: InMenu ->
        asking.ask {
            if (how == InMenu.DELETE) lists.deleteList(list.id) else lists.leaveList(list.id)
            account.sync.put { listGone(list.id) }
        }
    }
    val ticked = shown.clearable

    when (chosen) {
        null -> Unit

        InMenu.MENU -> Sheet(close) { Menu(account, open, shown, ticked.size, choose, lead, offersIca) }

        InMenu.CLEAR -> Ask(
            stringResource(R.string.clear_ticked),
            pluralStringResource(R.plurals.clear_ticked_count, ticked.size, ticked.size),
            yes = stringResource(R.string.clear),
            no = stringResource(R.string.cancel),
            onYes = {
                if (ticked.isNotEmpty()) make { clear(list.id, ticked.map { it.id }) }
                close()
            },
            onNo = close,
        )

        InMenu.DELETE, InMenu.LEAVE -> {
            val isDeleting = chosen == InMenu.DELETE
            val title = stringResource(if (isDeleting) R.string.delete_list else R.string.leave_list)

            Ask(
                title,
                stringResource(if (isDeleting) R.string.delete_list_ask else R.string.leave_list_ask, list.name),
                yes = title,
                no = stringResource(R.string.cancel),
                onYes = { leave(chosen) },
                onNo = close,
                problem = asking.problem,
                isBusy = asking.isBusy,
            )
        }
    }
}

@Composable
private fun Menu(
    account: Account,
    open: OpenList,
    shown: ShownList,
    ticked: Int,
    onChoose: (InMenu?) -> Unit,
    lead: ListLeads,
    offersIca: Boolean,
) {
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val isOn = contact == Contact.GOOD
    val waits = stringResource(R.string.needs_connection)
    val list = shown.list
    val sort = sorts.firstOrNull { it.first == list.sort.shown }?.let { stringResource(it.second) }

    Column {
        Title(list.name, Modifier.padding(start = 20.dp, end = 20.dp, bottom = 10.dp))
        Line(Icons.lists, stringResource(R.string.name_and_sorting), if (isOn) sort else waits, enabled = isOn) {
            onChoose(null)
            lead.onSettings()
        }
        HorizontalDivider(color = colors.line)
        GoTo(Icons.share, stringResource(R.string.who_sees_it), seenBy(open, shown)) {
            onChoose(null)
            lead.onShare()
        }
        HorizontalDivider(color = colors.line)
        if (offersIca || list.icaName != null) {
            GoTo(Icons.sync, "ICA", icaLine(list)) {
                onChoose(null)
                lead.onIca()
            }
            HorizontalDivider(color = colors.line)
        }
        Line(
            Icons.recipes,
            stringResource(R.string.add_from_recipe),
            if (isOn) stringResource(R.string.add_from_recipe_text) else waits,
            enabled = isOn,
        ) {
            onChoose(null)
            lead.onRecipes()
        }
        HorizontalDivider(color = colors.line)
        if (open.hasPantry) {
            Line(
                Icons.pantry,
                stringResource(R.string.put_away),
                stringResource(if (ticked == 0) R.string.clear_nothing else R.string.put_away_line),
                enabled = ticked > 0,
            ) {
                onChoose(null)
                lead.onPutAway()
            }
            HorizontalDivider(color = colors.line)
        }
        Line(
            Icons.check,
            stringResource(R.string.clear_ticked),
            if (ticked == 0) {
                stringResource(R.string.clear_nothing)
            } else {
                pluralStringResource(R.plurals.clear_ticked_count, ticked, ticked)
            },
            enabled = ticked > 0,
        ) { onChoose(InMenu.CLEAR) }
        if (list.canManage) {
            HorizontalDivider(color = colors.line)
            Line(
                Icons.trash,
                stringResource(R.string.delete_list),
                if (isOn) stringResource(R.string.delete_list_text) else waits,
                enabled = isOn,
                isWarning = true,
            ) { onChoose(InMenu.DELETE) }
        }
        if (list.seenAs == SeenAs.GUEST) {
            HorizontalDivider(color = colors.line)
            Line(
                Icons.leave,
                stringResource(R.string.leave_list),
                if (isOn) stringResource(R.string.leave_list_text) else waits,
                enabled = isOn,
                isWarning = true,
            ) { onChoose(InMenu.LEAVE) }
        }
    }
}
