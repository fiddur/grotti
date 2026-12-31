package io.github.fiddur.grotti.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.HouseholdRole
import io.github.fiddur.grotti.api.models.LeaveHouseholdInput
import io.github.fiddur.grotti.api.models.Measures
import io.github.fiddur.grotti.api.models.Member
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.SetMemberRoleInput
import io.github.fiddur.grotti.api.models.UpdateHouseholdInput
import io.github.fiddur.grotti.core.labelsIn
import io.github.fiddur.grotti.core.langNamed

val Household.isRun: Boolean
    get() = role == HouseholdRole.RUNS

@Composable
fun household(account: Account, id: String): Household? {
    val found by account.here(id) { copy.households().find { it.id == id } }

    return found
}

@Composable
private fun nameOf(role: HouseholdRole): String =
    stringResource(if (role == HouseholdRole.RUNS) R.string.runs else R.string.member)

@Composable
private fun nameOf(measures: Measures): String =
    stringResource(if (measures == Measures.METRIC) R.string.metric else R.string.kitchen)

/** The tab with the household, which can be read without a connection. */
@Composable
fun HouseholdTab(household: Household, myId: String?, lead: FromHome, onLeave: () -> Unit) {
    val onOpen = lead.openSettings

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Intro(stringResource(if (household.isRun) R.string.you_run_it else R.string.household_text))
        if (household.isRun) {
            MainButton(
                stringResource(R.string.invite_to_household),
                { onOpen(SettingsPage.InviteToHousehold(household.id)) },
                Modifier.fillMaxWidth(),
                icon = Icons.plus,
            )
        }
        Column {
            GroupName(stringResource(R.string.people))
            Rows(household.members.map { member -> { PersonRow(household, member, myId, onOpen) } })
        }
        Column {
            GroupName(stringResource(R.string.how_it_works))
            Rows(
                listOfNotNull(
                    {
                        val (count, rooms) = household.places.size to household.places.map { it.room }.distinct()
                        GoTo(
                            Icons.pantry,
                            stringResource(R.string.places),
                            when {
                                count == 0 -> stringResource(R.string.none_yet)
                                rooms.any { it.isNotEmpty() } -> rooms.filter { it.isNotEmpty() }.joinToString()
                                else -> household.places.joinToString { it.name }
                            },
                        ) { onOpen(SettingsPage.Places(household.id)) }
                    },
                    {
                        GoTo(Icons.check, stringResource(R.string.always_at_home), stringResource(R.string.always_short)) {
                            lead.openPantry(PantryPage.AlwaysAtHome(household.id))
                        }
                    },
                    {
                        GoTo(
                            Icons.lists,
                            stringResource(R.string.store_order),
                            pluralStringResource(R.plurals.sections, household.sections.size, household.sections.size),
                        ) { onOpen(SettingsPage.StoreOrder(household.id)) }
                    },
                    household.labels?.let { labels ->
                        {
                            val names = labelsIn(langNamed(stringResource(R.string.language_tag)), labels).joinToString { it.name }
                            GoTo(Icons.label, stringResource(R.string.labels), names.ifEmpty { stringResource(R.string.none_yet) }) {
                                onOpen(SettingsPage.Labels(household.id))
                            }
                        }
                    },
                    {
                        GoTo(
                            Icons.home,
                            stringResource(if (household.isRun) R.string.about_household else R.string.measures_short),
                            nameOf(household.measures),
                        ) { onOpen(SettingsPage.AboutHousehold(household.id)) }
                    },
                ),
            )
        }
        Rows(
            listOf {
                GoTo(Icons.plus, stringResource(R.string.start_or_join), stringResource(R.string.household_own)) {
                    onOpen(SettingsPage.StartHousehold)
                }
            },
        )
        Rows(listOf { Line(Icons.leave, stringResource(R.string.leave_household), isWarning = true, onClick = onLeave) })
    }
}

@Composable
private fun PersonRow(household: Household, member: Member, myId: String?, onOpen: (SettingsPage) -> Unit) {
    val person = member.person
    val open = { onOpen(SettingsPage.OneMember(household.id, person.id)) }

    Column(if (household.isRun) Modifier.clickable(role = Role.Button, onClick = open) else Modifier) {
        Told(
            if (person.id == myId) stringResource(R.string.you_too, person.name) else person.name,
            nameOf(member.role),
            { Avatar(person, 36.dp) },
            beside = { if (household.isRun) Drawing(Icons.next, Modifier.padding(end = 8.dp)) },
        )
    }
}

/** Asks again when everyone else has left meanwhile, since leaving then deletes it all. */
@Composable
fun LeaveHousehold(account: Account, household: Household, onClose: () -> Unit) {
    val isLast = household.members.size == 1
    val leaving = asking<Boolean>(account, mapOf(RefusalCode.CONFLICT to R.string.someone_has_to_run)) { hasLeft ->
        if (hasLeft) onClose()
    }

    Ask(
        stringResource(R.string.leave_household),
        stringResource(if (isLast) R.string.leave_last_text else R.string.leave_text),
        yes = stringResource(if (isLast) R.string.leave_and_delete else R.string.leave_household),
        no = stringResource(R.string.cancel),
        onYes = {
            leaving.ask {
                val now = households.getHousehold(household.id)
                val isAsShown = (now.members.size == 1) == isLast
                account.sync.put { show(now) }
                if (isAsShown) {
                    households.leaveHousehold(household.id, LeaveHouseholdInput(andDelete = true).takeIf { isLast })
                    account.sync.put { householdGone(household.id) }
                }

                isAsShown
            }
        },
        onNo = onClose,
        problem = leaving.problem,
        isBusy = leaving.isBusy,
    )
}

@Composable
fun MemberScreen(account: Account, householdId: String, personId: String, onBack: () -> Unit) {
    val household = household(account, householdId)
    val myId by account.here { me?.accountId }
    val member = household?.members?.find { it.person.id == personId }
    var isRemoving by rememberSaveable { mutableStateOf(false) }
    val changing = asking<Household>(account, mapOf(RefusalCode.CONFLICT to R.string.someone_has_to_run)) {}
    val removing = asking<Unit>(account) { onBack() }
    val canChange = household?.isRun == true && isOn(account) && !changing.isBusy

    ScrolledPage(member?.person?.name.orEmpty(), onBack, household?.name.orEmpty()) {
        if (member == null) return@ScrolledPage
        Choice(
            stringResource(R.string.role),
            listOf(HouseholdRole.RUNS, HouseholdRole.MEMBER).map { it to nameOf(it) },
            member.role,
            enabled = canChange,
        ) { role ->
            if (role != member.role) {
                changing.ask {
                    households.setMemberRole(householdId, personId, SetMemberRoleInput(role))
                        .also { account.sync.put { show(it) } }
                }
            }
        }
        Hint(stringResource(R.string.role_text))
        changing.problem?.let { Problem(it) }
        if (household.isRun && personId != myId) {
            PlainButton(
                stringResource(R.string.remove_from_household),
                { isRemoving = true },
                Modifier.fillMaxWidth(),
                enabled = canChange,
            )
        }
        NeedsConnection(account)
    }
    if (isRemoving && member != null) {
        Ask(
            stringResource(R.string.remove_from_household),
            stringResource(R.string.remove_from_household_text, member.person.name),
            yes = stringResource(R.string.remove),
            no = stringResource(R.string.cancel),
            onYes = {
                removing.ask {
                    val left = households.removeMember(householdId, personId)
                    account.sync.put { show(left) }
                }
            },
            onNo = { isRemoving = false },
            problem = removing.problem,
            isBusy = removing.isBusy,
        )
    }
}

@Composable
fun AboutHouseholdScreen(account: Account, householdId: String, onBack: () -> Unit) {
    val household = household(account, householdId)
    val isRun = household?.isRun == true

    ScrolledPage(
        stringResource(if (isRun) R.string.about_household else R.string.measures_short),
        onBack,
        household?.name.orEmpty(),
    ) {
        if (household != null) About(account, household)
    }
}

@Composable
private fun About(account: Account, household: Household) {
    val changing = asking<Household>(account) {}
    val canChange = isOn(account) && !changing.isBusy
    val change = { input: UpdateHouseholdInput ->
        changing.ask {
            households.updateHousehold(household.id, input).also { account.sync.put { show(it) } }
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (household.isRun) {
            NameField(stringResource(R.string.household_name), household.name, canChange) { change(UpdateHouseholdInput(name = it)) }
            Choice(
                stringResource(R.string.measures),
                listOf(Measures.KITCHEN, Measures.METRIC).map { it to nameOf(it) },
                household.measures,
                enabled = canChange,
            ) { if (it != household.measures) change(UpdateHouseholdInput(measures = it)) }
            Hint(stringResource(R.string.measures_text))
            changing.problem?.let { Problem(it) }
            NeedsConnection(account)
        } else {
            Text(stringResource(R.string.measures), style = Type.strong)
            Text(nameOf(household.measures))
        }
    }
}

/** A name that is saved by itself. It follows [before], which others may change, until someone writes. */
@Composable
fun NameField(
    label: String,
    before: String,
    canSave: Boolean,
    below: String? = null,
    canBeEmpty: Boolean = false,
    kind: KeyboardType = KeyboardType.Text,
    onSave: (String) -> Unit,
) {
    var written by rememberSaveable { mutableStateOf<String?>(null) }
    val name = written ?: before
    val isNew = (canBeEmpty || name.isNotBlank()) && name.trim() != before
    val save = { if (isNew && canSave) onSave(name.trim()) }
    LaunchedEffect(before) { if (written?.trim() == before) written = null }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Field(
            name,
            { text -> written = text.takeIf { it != before } },
            Modifier.fillMaxWidth(),
            label = label,
            kind = kind,
            below = below,
            onEnter = save,
        )
        if (isNew) MainButton(stringResource(R.string.save), save, Modifier.fillMaxWidth(), enabled = canSave)
    }
}
