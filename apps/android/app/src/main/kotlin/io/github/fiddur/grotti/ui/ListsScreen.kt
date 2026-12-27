package io.github.fiddur.grotti.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.SignIn
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.core.AboutList
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.LastChanged
import io.github.fiddur.grotti.core.ListGroup
import io.github.fiddur.grotti.core.WhoseLists
import io.github.fiddur.grotti.core.aboutFor
import io.github.fiddur.grotti.core.lastChanged
import io.github.fiddur.grotti.core.overview
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/** What [read] finds on this phone, read again each time something there changes. Null until it has been read. */
@Composable
fun <Read> Account.here(vararg keys: Any?, read: Account.() -> Read): State<Read?> {
    val changes by copy.changed.collectAsStateWithLifecycle()

    return produceState(null, this, changes, *keys) { value = withContext(Dispatchers.IO) { read() } }
}

private data class Overview(val groups: List<ListGroup>, val isComplete: Boolean, val personId: String?)

@Composable
fun ListsOverview(account: Account, onOpen: (ListSummary) -> Unit, modifier: Modifier = Modifier) {
    val found by account.here { Overview(overview(lists.all(), copy.households()), copy.isComplete, copy.person?.id) }
    val (groups, isComplete, personId) = found ?: return

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        groups.forEach { group ->
            Text(nameOf(group.whose), Modifier.padding(start = 4.dp, top = 8.dp).semantics { heading() }, style = Type.group, color = colors.textSoft)
            group.lists.forEach { ListCard(it, it.aboutFor(personId), onClick = { onOpen(it) }) }
        }
        if (groups.isEmpty()) NoLists(isComplete, account)
    }
}

@Composable
private fun NoLists(isComplete: Boolean, account: Account) =
    Column(Modifier.padding(horizontal = 4.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (isComplete) {
            Text(stringResource(R.string.no_lists), Modifier.semantics { heading() }, style = Type.display)
            Text(stringResource(R.string.no_lists_text), color = colors.textSoft)
        } else {
            Text(readingText(account), color = colors.textSoft)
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

@Composable
private fun nameOf(whose: WhoseLists): String = when (whose) {
    is WhoseLists.Of -> whose.household ?: stringResource(R.string.household)
    WhoseLists.OnlyMine -> stringResource(R.string.only_me)
    WhoseLists.AsGuest -> stringResource(R.string.as_guest)
}

@Composable
private fun ListCard(list: ListSummary, about: AboutList, onClick: () -> Unit) =
    Surface(shape = RoundedCornerShape(14.dp), color = colors.surface, contentColor = colors.text) {
        Row(
            Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Dial(list.left, list.ticked)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(list.name, style = Type.heading)
                textOf(about)?.let { Text(it, style = Type.small, color = colors.textSoft) }
            }
            Avatars(list.people)
        }
    }

@Composable
fun textOf(about: AboutList): String? = when (about) {
    AboutList.NobodyElse -> stringResource(R.string.nobody_else)

    is AboutList.Others -> about.names.let { names ->
        when (names.size) {
            1 -> stringResource(R.string.one_too, names[0])
            2 -> stringResource(R.string.two_too, names[0], names[1])
            else -> pluralStringResource(R.plurals.many_too, names.size - 1, names[0], names.size - 1)
        }
    }

    is AboutList.Changed -> changedText(lastChanged(about.at, Instant.now(), ZoneId.systemDefault()))

    AboutList.Nothing -> null
}

@Composable
private fun changedText(changed: LastChanged): String = when (changed) {
    LastChanged.Today -> stringResource(R.string.changed_today)

    LastChanged.Yesterday -> stringResource(R.string.changed_yesterday)

    is LastChanged.On ->
        if (changed.isThisWeek) {
            stringResource(R.string.changed_on_day, inWords(changed.day, DateTimeFormatter.ofPattern("EEEE")))
        } else {
            stringResource(R.string.changed_on_date, inWords(changed.day, DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG)))
        }
}

@Composable
private fun inWords(day: LocalDate, format: DateTimeFormatter): String =
    day.format(format.withLocale(Locale.forLanguageTag(stringResource(R.string.date_language))))
