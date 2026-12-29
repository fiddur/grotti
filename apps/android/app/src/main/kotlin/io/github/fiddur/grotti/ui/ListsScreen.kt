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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.SignIn
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.ListGroup
import io.github.fiddur.grotti.core.Overview
import io.github.fiddur.grotti.core.WhoseLists
import io.github.fiddur.grotti.core.aboutFor
import io.github.fiddur.grotti.core.inTheOrderOf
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
    val before = remember(found.household?.id) { mutableListOf<ListGroup>() }
    val groups = remember(found) {
        found.groups.inTheOrderOf(before).also {
            before.clear()
            before += it
        }
    }

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        groups.forEach { group ->
            nameOf(group.whose)?.let {
                Text(it, Modifier.padding(start = 4.dp, top = 8.dp).semantics { heading() }, style = Type.group, color = colors.textSoft)
            }
            group.lists.forEach { list ->
                val about = list.aboutFor(
                    found.personId,
                    here.find { it.listId == list.id },
                    found.toLookAt[list.id] ?: 0,
                    now,
                    isShopping = found.trips[list.id]?.let(account.lists.trips::left)?.isZero == false,
                )
                ListCard(list, if (isNarrow()) shortTextOf(about, now) else textOf(about, now), onClick = { onOpen(list.id) })
            }
        }
        when {
            !found.isComplete -> if (found.groups.isEmpty()) {
                Text(readingText(account), Modifier.padding(horizontal = 4.dp, vertical = 12.dp), color = colors.textSoft)
            }

            else -> {
                if (found.groups.isEmpty()) NoLists(account, found, onOpen)
                TextButton(onDeleted, Modifier.heightIn(min = 48.dp)) {
                    Text(stringResource(R.string.deleted_lists), style = Type.strong, color = colors.link)
                }
            }
        }
    }
}

/** The names are only a start, so they are in the language of the phone and can be changed. */
@Composable
private fun NoLists(account: Account, found: Overview, onMade: (listId: String) -> Unit) {
    val starters = listOf(R.string.weekly_shopping, R.string.building_supplies, R.string.pharmacy).map { stringResource(it) }

    Column(Modifier.padding(horizontal = 4.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(R.string.what_to_buy), Modifier.semantics { heading() }, style = Type.display)
        Text(
            found.household?.let { stringResource(R.string.first_list_text, it.name) } ?: stringResource(R.string.first_list_alone),
            Modifier.padding(bottom = 4.dp),
            color = colors.textSoft,
        )
        NewListForm(account, found, onMade, starters = starters)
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
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                FlowRow(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    itemVerticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(list.name, Modifier.padding(end = 10.dp), style = Type.heading)
                    Avatars(list.people)
                }
                Text(
                    about.orEmpty(),
                    style = Type.small,
                    color = colors.textSoft,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
