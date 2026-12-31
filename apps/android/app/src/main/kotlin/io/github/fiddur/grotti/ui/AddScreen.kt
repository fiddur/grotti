package io.github.fiddur.grotti.ui

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Suggestion
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.Lying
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
import java.util.UUID

/** As many as the longest hint takes on a phone, so that what is below stays in its place. */
private const val HINT_LINES = 2

/** On a phone on its side, the keyboard leaves no room for the heading. */
private val LOW = 260.dp

/** The phone has suggestions of its own for when it cannot ask. */
@Composable
private fun suggested(account: Account, listId: String, wanted: String, onList: Int = 0): State<Suggested?> =
    askingAbout(account, nameKey(wanted), listId, onList) { key ->
        Suggested(key, account.grotti.items.suggestThings(listId, key.ifEmpty { null }).suggestions)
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

/** Also which thing it is, when another of these has the same name. */
@Composable
private fun List<Suggestion>.aboutOne(known: Suggestion, showing: Showing): String =
    listOfNotNull(toldApart(known), aboutOften(known, showing).ifEmpty { null }).joinToString()

@Composable
private fun aboutMatch(shown: ShownList, known: Suggestion, written: WrittenItem, showing: Showing): String {
    val item = shown.itemOf(known)
        ?: return aboutOften(known, showing).ifEmpty {
            stringResource(if (known.isFromIca == true) R.string.ica_goods else R.string.bought_before)
        }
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

/** Those that were shown stay in their places while someone adds one after another. */
@Composable
private fun oftenBought(account: Account, shown: ShownList): List<Suggestion> {
    val asked by suggested(account, shown.list.id, "", shown.items.size)
    val before = remember { mutableListOf<Suggestion>() }

    return remember(shown, asked) {
        shown.oftenBought(asked?.things.orEmpty(), before.toList()).also {
            before.clear()
            before += it
        }
    }
}

@Composable
fun OftenBought(account: Account, open: OpenList, shown: ShownList, onAdd: (WrittenItem, thingId: String?) -> Unit) {
    val showing = showing(open.household?.measures)
    val often = oftenBought(account, shown)
    if (often.isEmpty()) return

    Column {
        GroupName(stringResource(R.string.often_bought))
        Rows(
            often.map { known ->
                {
                    val isAdded = shown.itemOf(known) != null
                    val about = if (isAdded) stringResource(R.string.on_list_already) else often.aboutOne(known, showing)
                    Offer(known.name, about, "", isAdded) { onAdd(WrittenItem(known.name, null, null), known.thingId) }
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

/** Beside each other in one row, so that there is room for the list. */
@Composable
private fun OftenInARow(
    often: List<Suggestion>,
    shown: ShownList,
    showing: Showing,
    onAdd: (WrittenItem, thingId: String?) -> Unit,
) =
    Column {
        GroupName(stringResource(R.string.often_bought))
        Row(
            Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            often.forEach { known ->
                Often(known.name, often.aboutOne(known, showing), isOnList = shown.itemOf(known) != null) {
                    onAdd(WrittenItem(known.name, null, null), known.thingId)
                }
            }
        }
    }

@Composable
private fun Often(name: String, about: String, isOnList: Boolean, onAdd: () -> Unit) {
    val onListAlready = stringResource(R.string.on_list_already)

    Surface(shape = RoundedCornerShape(14.dp), color = if (isOnList) colors.chip else colors.surface, contentColor = colors.text) {
        Row(
            Modifier
                .clickable(enabled = !isOnList, role = Role.Button, onClick = onAdd)
                .semantics { if (isOnList) stateDescription = onListAlready }
                .heightIn(min = 52.dp)
                .padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Drawing(if (isOnList) Icons.check else Icons.plus)
            Column {
                Text(name, style = Type.strong)
                if (about.isNotEmpty()) Text(about, style = Type.small, color = colors.textSoft)
            }
        }
    }
}

@Composable
private fun Hint(added: String) = Text(
    if (added.isEmpty()) stringResource(R.string.add_hint) else stringResource(R.string.added_now, added),
    Modifier.padding(start = 4.dp, top = 8.dp, end = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
    color = colors.textSoft,
    minLines = HINT_LINES,
    maxLines = HINT_LINES,
    overflow = TextOverflow.Ellipsis,
)

/**
 * Stays open after each thing, since there is often one more. The list is shown meanwhile, with what was added first, and
 * all of it is in its section when this is left.
 */
@Composable
fun AddScreen(
    account: Account,
    listId: String,
    onItem: (itemId: String) -> Unit,
    onPutAway: (itemIds: List<String>) -> Unit,
    onLabels: (householdId: String) -> Unit,
    onBack: () -> Unit,
) {
    val found by account.opened(listId)
    val open = found ?: return
    val shown = open.shown
    val make = making(account)
    val showing = showing(open.household?.measures)
    val focus = remember { FocusRequester() }
    var text by rememberSaveable { mutableStateOf("") }
    var added by rememberSaveable { mutableStateOf("") }
    var ids by rememberSaveable { mutableStateOf(emptyList<String>()) }
    val written = readItem(text)
    val add = { item: WrittenItem, thingId: String? ->
        if (item.name.isNotEmpty()) {
            val id = UUID.randomUUID().toString()
            make { add(listId, item, thingId, id) }
            text = ""
            added = item.name
            ids = listOf(id) + ids
        }
    }

    val selection = selecting(account, open, make, onPutAway, onLabels)
    val covered = remember { Covered() }
    val lying = remember { Lying(SystemClock::elapsedRealtime) }

    FullPage(
        Modifier.touchesShopping(account, listId, open.beganAt),
        bottom = selection.bar,
        isGreenBottom = selection.bar != null,
    ) {
        if (shown == null) {
            PageHeader(stringResource(R.string.lists), "", onBack)
            Said(stringResource(R.string.list_gone_or_hidden))
            return@FullPage
        }
        LaunchedEffect(Unit) { focus.requestFocus() }
        val often = oftenBought(account, shown)
        BoxWithConstraints(Modifier.weight(1f).missedWhereItLay(lying).missedWhenNew(selection.closed)) {
            val isLow = maxHeight < LOW * LocalDensity.current.fontScale
            Column {
                if (!isLow) PageHeader(stringResource(R.string.add_to, shown.list.name), "", onBack)
                Field(
                    text,
                    {
                        text = it
                        added = ""
                    },
                    Modifier.fillMaxWidth().padding(horizontal = 12.dp).focusRequester(focus),
                    label = stringResource(R.string.add),
                    placeholder = stringResource(R.string.add_example),
                    onEnter = { add(readItem(text), null) },
                )
                val shows = written.name.isEmpty() to often.map { it.name }
                Column(Modifier.weight(1f).missedWhenItMoves(shows)) {
                    if (written.name.isEmpty()) {
                        ItemsOnList(
                            account,
                            open,
                            shown,
                            make,
                            isElsewhere = false,
                            covered.height,
                            selection.rows,
                            onClear = null,
                            onPutAway = {},
                            onItem,
                            ids,
                            first = Message("first") {
                                Column {
                                    Hint(added)
                                    if (often.isNotEmpty()) OftenInARow(often, shown, showing, add)
                                }
                            },
                            acts = selection.acts,
                        )
                    } else {
                        Column(
                            Modifier
                                .verticalScroll(rememberScrollState())
                                .padding(start = 12.dp, top = 12.dp, end = 12.dp, bottom = 24.dp),
                        ) {
                            Offers(account, shown, written, showing, add)
                        }
                    }
                }
            }
            OnTop(listOfNotNull(selection.told), covered, lying)
        }
    }
}
