package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Suggestion
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.Matching
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.Suggested
import io.github.fiddur.grotti.core.WrittenItem
import io.github.fiddur.grotti.core.addUp
import io.github.fiddur.grotti.core.howOften
import io.github.fiddur.grotti.core.itemOf
import io.github.fiddur.grotti.core.matching
import io.github.fiddur.grotti.core.nameKey
import io.github.fiddur.grotti.core.oftenBought
import io.github.fiddur.grotti.core.readItem
import io.github.fiddur.grotti.core.showQuantities
import io.github.fiddur.grotti.core.toldApart
import kotlinx.coroutines.delay
import kotlin.coroutines.cancellation.CancellationException
import kotlin.time.Duration.Companion.milliseconds

private val BETWEEN_LETTERS = 150.milliseconds

/** Nothing is told when it fails, since the phone has suggestions of its own. */
@Composable
private fun suggested(account: Account, listId: String, wanted: String, onList: Int = 0): State<Suggested?> {
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val key = nameKey(wanted)

    return produceState(null, account, listId, key, onList, contact) {
        if (contact != Contact.GOOD) return@produceState
        if (key.isNotEmpty()) delay(BETWEEN_LETTERS)
        try {
            value = Suggested(key, account.grotti.items.suggestThings(listId, key.ifEmpty { null }).suggestions)
        } catch (stopped: CancellationException) {
            throw stopped
        } catch (_: Exception) {
            return@produceState
        }
    }
}

@Composable
private fun aboutOften(known: Suggestion, showing: Showing): String {
    val often = known.boughtEveryDays?.let { textOf(howOften(it)) }
    val atHome = when {
        known.atHome.isNotEmpty() -> stringResource(R.string.at_home, showQuantities(known.atHome, showing))
        known.level == StockLevel.OUT -> stringResource(R.string.not_at_home)
        known.level == StockLevel.PLENTY -> stringResource(R.string.plenty_at_home)
        else -> null
    }

    return listOfNotNull(often, atHome).joinToString()
}

@Composable
private fun aboutMatch(shown: ShownList, known: Suggestion, written: WrittenItem, showing: Showing): String {
    val item = shown.itemOf(known)
        ?: return aboutOften(known, showing).ifEmpty { stringResource(R.string.bought_before) }
    val has = showQuantities(item.total, showing)
    val more = written.amount

    return when {
        has.isEmpty() -> stringResource(R.string.on_list_already)

        more == null -> stringResource(R.string.on_list_with, has)

        else -> stringResource(
            R.string.on_list_becomes,
            has,
            showQuantities(addUp(item.total + Quantity(more, written.unit), null), showing),
        )
    }
}

@Composable
private fun Offer(name: String, about: String, amount: String, isAdded: Boolean = false, onAdd: () -> Unit) =
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(enabled = !isAdded, role = Role.Button, onClick = onAdd)
            .heightIn(min = 60.dp)
            .padding(horizontal = 16.dp, vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Drawing(if (isAdded) Icons.check else Icons.plus)
        Column(Modifier.weight(1f)) {
            Text(name, style = Type.strong)
            if (about.isNotEmpty()) Text(about, style = Type.small, color = colors.textSoft)
        }
        if (amount.isNotEmpty()) {
            Text(
                "+ $amount",
                Modifier.background(colors.highlight, CircleShape).padding(horizontal = 12.dp, vertical = 4.dp),
                style = Type.strong,
            )
        }
    }

/** Each of [rows] with a line between. */
@Composable
fun Rows(rows: List<@Composable () -> Unit>) =
    Surface(Modifier.fillMaxWidth(), RoundedCornerShape(14.dp), color = colors.surface, contentColor = colors.text) {
        Column {
            rows.forEachIndexed { at, row ->
                if (at > 0) HorizontalDivider(color = colors.line)
                row()
            }
        }
    }

@Composable
fun OftenBought(account: Account, open: OpenList, shown: ShownList, onAdd: (WrittenItem, thingId: String?) -> Unit) {
    val asked by suggested(account, shown.list.id, "", shown.items.size)
    val showing = showing(open.household?.measures)
    val before = remember { mutableListOf<Suggestion>() }
    val often = remember(shown, asked) {
        shown.oftenBought(asked?.things.orEmpty(), before.toList()).also {
            before.clear()
            before += it
        }
    }
    if (often.isEmpty()) return

    Column {
        GroupName(stringResource(R.string.often_bought))
        Rows(
            often.map { known ->
                {
                    val isAdded = shown.itemOf(known) != null
                    val about = listOfNotNull(often.toldApart(known), aboutOften(known, showing).ifEmpty { null }).joinToString()
                    Offer(known.name, if (isAdded) stringResource(R.string.on_list_already) else about, "", isAdded) { onAdd(WrittenItem(known.name, null, null), known.thingId) }
                }
            },
        )
    }
}

@Composable
private fun Offers(
    account: Account,
    shown: ShownList,
    written: WrittenItem,
    showing: Showing,
    onAdd: (WrittenItem, thingId: String?) -> Unit,
) {
    val asked by suggested(account, shown.list.id, written.name)
    val before = remember { arrayOfNulls<Matching>(1) }
    val matching = remember(shown, written.name, asked) {
        shown.matching(written.name, asked, before[0]).also { before[0] = it }
    }
    val all = listOfNotNull(matching.same) + matching.others
    val amount = written.amount?.let { showQuantities(listOf(Quantity(it, written.unit)), showing) }.orEmpty()
    fun offer(known: Suggestion): @Composable () -> Unit = {
        val about = listOfNotNull(all.toldApart(known), aboutMatch(shown, known, written, showing)).joinToString()
        Offer(known.name, about, amount) {
            onAdd(written.copy(name = known.name), known.thingId)
        }
    }
    val asWritten = matching.same?.let(::offer) ?: {
        Offer(stringResource(R.string.quoted, written.name), stringResource(R.string.add_as_written), amount) {
            onAdd(written, null)
        }
    }

    Rows(listOf(asWritten) + matching.others.map(::offer))
}

/** Stays open after each thing, since there is often one more. */
@Composable
fun AddScreen(account: Account, listId: String, onBack: () -> Unit) {
    val found by account.here(listId) { open(listId) }
    val open = found ?: return
    val shown = open.shown
    val make = making(account)
    val showing = showing(open.household?.measures)
    val focus = remember { FocusRequester() }
    var text by rememberSaveable { mutableStateOf("") }
    var added by rememberSaveable { mutableStateOf("") }
    val written = readItem(text)
    val add = { item: WrittenItem, thingId: String? ->
        if (item.name.isNotEmpty()) {
            make { add(listId, item, thingId) }
            text = ""
            added = item.name
        }
    }

    FullPage {
        if (shown == null) {
            PageHeader(stringResource(R.string.lists), "", onBack)
            Said(stringResource(R.string.list_gone_or_hidden))
            return@FullPage
        }
        LaunchedEffect(Unit) { focus.requestFocus() }
        PageHeader(stringResource(R.string.add_to, shown.list.name), "", onBack)
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 12.dp, end = 12.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Field(
                text,
                {
                    text = it
                    added = ""
                },
                Modifier.fillMaxWidth().focusRequester(focus),
                label = stringResource(R.string.add),
                placeholder = stringResource(R.string.add_example),
                onEnter = { add(readItem(text), null) },
            )
            Text(
                when {
                    added.isNotEmpty() -> stringResource(R.string.added_now, added)
                    written.name.isEmpty() -> stringResource(R.string.add_hint)
                    else -> ""
                },
                Modifier.padding(horizontal = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
                color = colors.textSoft,
                minLines = 2,
            )
            if (written.name.isEmpty()) {
                OftenBought(account, open, shown, add)
            } else {
                Offers(account, shown, written, showing, add)
            }
        }
    }
}
