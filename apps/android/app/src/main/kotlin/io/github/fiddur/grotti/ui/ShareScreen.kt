package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.InviteTarget
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.SetListHouseholdInput
import io.github.fiddur.grotti.core.inOrder

private const val ONLY_ME = ""

/** Those who see it without having been invited to it. */
private val ListSummary.own: List<Person>
    get() = people.filterNot { one -> guests.any { it.person.id == one.id } }

@Composable
fun ShareScreen(account: Account, listId: String, onBack: () -> Unit) {
    val found by account.here(listId) { open(listId) to copy.households().inOrder() }
    val (open, households) = found ?: return
    val list = open.shown?.list

    ScrolledPage(stringResource(R.string.share), onBack, list?.name.orEmpty()) {
        if (list == null) {
            Intro(stringResource(R.string.list_gone_or_hidden))
        } else {
            Seers(account, list, open.household, households, open.me?.accountId)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                GroupName(stringResource(R.string.invite_someone))
                Inviting(account, InviteTarget.LIST, listId = listId)
            }
            Hint(rightsText(list, open.me?.accountId))
        }
    }
}

@Composable
private fun rightsText(list: ListSummary, myId: String?): String {
    val maker = list.madeBy

    return when (maker?.id) {
        null -> stringResource(R.string.list_rights)
        myId -> stringResource(R.string.list_rights_you)
        else -> stringResource(R.string.list_rights_maker, maker.name)
    }
}

@Composable
private fun Seers(account: Account, list: ListSummary, household: Household?, households: List<Household>, myId: String?) {
    val removing = asking<ListSummary>(account) {}
    var isChoosing by rememberSaveable { mutableStateOf(false) }
    val canChange = list.canManage && isOn(account)

    Column {
        GroupName(stringResource(R.string.who_sees_list))
        Rows(
            listOf<@Composable () -> Unit> { Own(list, household, myId, canChange) { isChoosing = true } } +
                list.guests.map { guest ->
                    {
                        Told(
                            guest.person.name,
                            stringResource(R.string.guest_since, dayText(dayOf(guest.joinedAt))),
                            { Avatar(guest.person, 32.dp) },
                            beside = {
                                if (list.canManage) {
                                    TextAction(
                                        stringResource(R.string.remove),
                                        {
                                            removing.ask {
                                                lists.removeGuest(list.id, guest.person.id)
                                                    .also { account.sync.put { take(it) } }
                                            }
                                        },
                                        enabled = canChange && !removing.isBusy,
                                        about = guest.person.name,
                                    )
                                }
                            },
                        )
                    }
                },
        )
        removing.problem?.let { Problem(it) }
    }
    if (isChoosing) {
        Sheet(onClose = { isChoosing = false }) { Whose(account, list, households) { isChoosing = false } }
    }
}

@Composable
private fun Own(list: ListSummary, household: Household?, myId: String?, canChange: Boolean, onChange: () -> Unit) {
    val names = list.own.joinToString { it.name }
    val maker = list.madeBy
    val (title, text) = when {
        household != null -> stringResource(R.string.everyone_in, household.name) to stringResource(R.string.new_members_too, names)
        list.own.size > 1 -> names to null
        maker == null || maker.id == myId -> stringResource(R.string.only_you) to stringResource(R.string.only_maker_text)
        else -> stringResource(R.string.only_maker, maker.name) to stringResource(R.string.only_maker_text)
    }

    Told(title, text, { Drawing(if (list.householdId == null) Icons.lock else Icons.home) }, beside = {
        if (list.canManage) TextAction(stringResource(R.string.change), onChange, enabled = canChange)
    })
}

@Composable
private fun Whose(account: Account, list: ListSummary, households: List<Household>, onDone: () -> Unit) {
    var whose by rememberSaveable { mutableStateOf(list.householdId ?: ONLY_ME) }
    val asking = asking<Unit>(account) { onDone() }

    Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Choice(
            stringResource(R.string.change_who),
            households.map { it.id to stringResource(R.string.everyone_in, it.name) } + (ONLY_ME to stringResource(R.string.only_me)),
            whose,
            enabled = !asking.isBusy,
            onChoose = { whose = it },
        )
        Hint(stringResource(R.string.moving_list_text))
        asking.problem?.let { Problem(it) }
        MainButton(
            stringResource(R.string.save),
            {
                asking.ask {
                    val moved = lists.setListHousehold(list.id, SetListHouseholdInput(whose.takeIf { it != ONLY_ME }))
                    account.sync.put { take(moved) }
                }
            },
            Modifier.fillMaxWidth(),
            enabled = isOn(account) && !asking.isBusy,
        )
    }
}
