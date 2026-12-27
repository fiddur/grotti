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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.core.LastChanged
import io.github.fiddur.grotti.core.ListGroup
import io.github.fiddur.grotti.core.WhoseLists
import io.github.fiddur.grotti.core.lastChanged
import io.github.fiddur.grotti.core.overview
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

/** What [read] finds on this phone, read again each time something there changes. Null until it has been read. */
@Composable
fun <Read> Account.here(vararg keys: Any?, read: Account.() -> Read): State<Read?> {
    val changes by copy.changed.collectAsStateWithLifecycle()

    return produceState(null, this, changes, *keys) { value = withContext(Dispatchers.IO) { read() } }
}

private data class Overview(val groups: List<ListGroup>, val isComplete: Boolean)

@Composable
fun ListsOverview(account: Account, onOpen: (ListSummary) -> Unit, modifier: Modifier = Modifier) {
    val found by account.here { Overview(overview(lists.all(), copy.households()), copy.isComplete) }
    val (groups, isComplete) = found ?: return

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        groups.forEach { group ->
            Text(nameOf(group.whose), Modifier.padding(start = 4.dp, top = 8.dp).semantics { heading() }, style = Type.group, color = colors.textSoft)
            group.lists.forEach { ListCard(it, onClick = { onOpen(it) }) }
        }
        if (groups.isEmpty()) NoLists(isComplete)
    }
}

@Composable
private fun NoLists(isComplete: Boolean) =
    Column(Modifier.padding(horizontal = 4.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (isComplete) {
            Text(stringResource(R.string.no_lists), Modifier.semantics { heading() }, style = Type.display)
            Text(stringResource(R.string.no_lists_text), color = colors.textSoft)
        } else {
            Text(stringResource(R.string.reading_lists), color = colors.textSoft)
        }
    }

@Composable
private fun nameOf(whose: WhoseLists): String = when (whose) {
    is WhoseLists.Of -> whose.household
    WhoseLists.OnlyMine -> stringResource(R.string.only_me)
    WhoseLists.AsGuest -> stringResource(R.string.as_guest)
}

@Composable
private fun ListCard(list: ListSummary, onClick: () -> Unit) =
    Surface(shape = RoundedCornerShape(14.dp), color = colors.surface, contentColor = colors.text) {
        Row(
            Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Dial(list.left, list.ticked)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(list.name, style = Type.heading)
                about(list)?.let { Text(it, style = Type.small, color = colors.textSoft) }
            }
            Avatars(list.people)
        }
    }

@Composable
fun about(list: ListSummary): String? {
    val guests = list.guests.map { it.person.name }

    return when {
        list.people.size <= 1 -> stringResource(R.string.nobody_else)
        guests.size == 1 -> stringResource(R.string.one_too, guests[0])
        guests.size == 2 -> stringResource(R.string.two_too, guests[0], guests[1])
        guests.size > 2 -> pluralStringResource(R.plurals.many_too, guests.size - 1, guests[0], guests.size - 1)
        else -> list.latest?.let { changedText(lastChanged(it.at, Instant.now(), ZoneId.systemDefault())) }
    }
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
    day.format(format.withLocale(LocalConfiguration.current.locales[0]))
