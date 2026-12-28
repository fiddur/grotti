package io.github.fiddur.grotti.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.SignIn
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.Overview
import io.github.fiddur.grotti.core.WhoseLists
import io.github.fiddur.grotti.core.aboutFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.Instant

/** What [read] finds on this phone, read again each time something there changes. Null until it has been read. */
@Composable
fun <Read> Account.here(vararg keys: Any?, first: Read? = null, read: Account.() -> Read): State<Read?> {
    val changes by copy.changed.collectAsStateWithLifecycle()

    return produceState(first, this, changes, *keys) { value = withContext(Dispatchers.IO) { read() } }
}

/** Read again when someone comes back to the app, since "today" may be yesterday by then. */
@Composable
fun nowFor(shown: Any?): Instant {
    var visits by remember { mutableIntStateOf(0) }
    LifecycleResumeEffect(Unit) {
        visits++
        onPauseOrDispose {}
    }

    return remember(shown, visits) { Instant.now() }
}

@Composable
fun ListsOverview(
    account: Account,
    found: Overview,
    onOpen: (listId: String) -> Unit,
    onDeleted: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val here by account.live.here.collectAsStateWithLifecycle()
    val now = nowFor(found)

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        found.groups.forEach { group ->
            nameOf(group.whose)?.let {
                Text(it, Modifier.padding(start = 4.dp, top = 8.dp).semantics { heading() }, style = Type.group, color = colors.textSoft)
            }
            group.lists.forEach { list ->
                val about = list.aboutFor(found.personId, here.find { it.listId == list.id }, found.toLookAt[list.id] ?: 0)
                ListCard(list, textOf(about, now), onClick = { onOpen(list.id) })
            }
        }
        when {
            !found.isComplete -> if (found.groups.isEmpty()) {
                Text(readingText(account), Modifier.padding(horizontal = 4.dp, vertical = 12.dp), color = colors.textSoft)
            }

            else -> {
                if (found.groups.isEmpty()) NoLists(account, found.household, onOpen)
                TextButton(onDeleted, Modifier.heightIn(min = 48.dp)) {
                    Text(stringResource(R.string.deleted_lists), style = Type.strong, color = colors.link)
                }
            }
        }
    }
}

/** The names are only a start, so they are in the language of the phone and can be changed. */
@Composable
private fun NoLists(account: Account, household: Household?, onMade: (listId: String) -> Unit) {
    val making = newList(account, onMade)
    val starters = listOf(R.string.weekly_shopping, R.string.building_supplies, R.string.pharmacy).map { stringResource(it) }

    Column(Modifier.padding(horizontal = 4.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(R.string.no_lists), Modifier.semantics { heading() }, style = Type.display)
        Text(
            household?.let { stringResource(R.string.first_list_text, it.name) } ?: stringResource(R.string.first_list_alone),
            color = colors.textSoft,
        )
        Text(stringResource(R.string.start_with), Modifier.padding(top = 8.dp), style = Type.group, color = colors.textSoft)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            starters.forEach { name ->
                PlainButton(name, { making.make(name, household?.id) }, enabled = making.canMake, icon = Icons.plus)
            }
        }
        making.problem?.let { Problem(it) }
        if (making.isCutOff) Text(stringResource(R.string.needs_connection), style = Type.small, color = colors.textSoft)
    }
}

@Composable
fun readingText(account: Account): String {
    val signIn by account.signIn.collectAsStateWithLifecycle()
    val contact by account.live.contact.collectAsStateWithLifecycle()

    return stringResource(
        when (if (signIn == SignIn.ENDED) Contact.SIGNED_OUT else contact) {
            null, Contact.GOOD -> R.string.reading_lists
            Contact.NO_CONNECTION, Contact.SERVER_TROUBLE -> R.string.reading_no_answer
            Contact.SIGNED_OUT -> R.string.reading_signed_out
            Contact.TOO_OLD -> R.string.update_needed
        },
    )
}

/** The household's name is at the top of the screen already. */
@Composable
private fun nameOf(whose: WhoseLists): String? = when (whose) {
    WhoseLists.OfChosen -> null
    WhoseLists.OfUnknown -> stringResource(R.string.household)
    WhoseLists.OnlyMine -> stringResource(R.string.only_me)
    WhoseLists.SharedByMe -> stringResource(R.string.shared_by_you)
    WhoseLists.AsGuest -> stringResource(R.string.as_guest)
}

@Composable
private fun ListCard(list: ListSummary, about: String?, onClick: () -> Unit) =
    Surface(shape = RoundedCornerShape(14.dp), color = colors.surface, contentColor = colors.text) {
        Row(
            Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Dial(list.left, list.ticked)
            FlowRow(
                Modifier.weight(1f),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalArrangement = Arrangement.spacedBy(8.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.padding(end = 10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(list.name, style = Type.heading)
                    if (about != null) Text(about, style = Type.small, color = colors.textSoft)
                }
                Avatars(list.people)
            }
        }
    }
