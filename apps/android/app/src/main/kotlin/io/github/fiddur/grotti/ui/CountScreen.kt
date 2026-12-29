package io.github.fiddur.grotti.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.RowKeys
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownPantry
import io.github.fiddur.grotti.core.countAgain
import io.github.fiddur.grotti.core.countIn
import io.github.fiddur.grotti.core.countOf
import io.github.fiddur.grotti.core.isSameSpot
import io.github.fiddur.grotti.core.lastCount
import io.github.fiddur.grotti.core.merge.hasId
import io.github.fiddur.grotti.core.merge.isThere
import io.github.fiddur.grotti.core.read
import io.github.fiddur.grotti.core.spotToWrite
import io.github.fiddur.grotti.core.spotsToCount
import io.github.fiddur.grotti.core.stockAt
import io.github.fiddur.grotti.core.toCount
import java.time.Instant
import java.util.UUID

@Composable
fun CountWhichScreen(account: Account, householdId: String, onPlace: (placeId: String?) -> Unit, onBack: () -> Unit) {
    val found by account.here(householdId) { lists.pantry.of(householdId) }
    val shown = found ?: return
    val loose = shown.countIn(null)

    ScrolledPage(stringResource(R.string.count_place), onBack, shown.household.name) {
        Intro(stringResource(R.string.count_which))
        val places = shown.places.map { place ->
            Triple(place.id as String?, place.name, listOf(place.room, thingCount(shown.countIn(place.id))))
        }
        val nowhere = Triple(null, stringResource(R.string.without_place), listOf(thingCount(loose)))
        val all = if (loose > 0 || places.isEmpty()) places + nowhere else places

        ChangingRows(all, { it.first }) { (id, name, about) ->
            GoTo(Icons.pantry, name, about.filter { it.isNotEmpty() }.joinToString()) { onPlace(id) }
        }
    }
}

/** The rows stay where they were when someone came, so that nothing moves under the finger. */
@Composable
fun CountScreen(
    account: Account,
    householdId: String,
    placeId: String?,
    firstSpot: String?,
    onThing: (thingId: String) -> Unit,
    onDone: () -> Unit,
    onBack: () -> Unit,
) {
    val found by account.here(householdId) { lists.pantry.of(householdId) to me }
    val (pantry, me) = found ?: return
    val shown = pantry ?: return
    if (placeId != null && shown.place(placeId) == null) {
        ScrolledPage(stringResource(R.string.count_place), onBack) { Intro(stringResource(R.string.ask_gone)) }
        return
    }

    val first = rememberSaveable { ArrayList(shown.toCount(placeId)) }
    var counted by rememberSaveable { mutableStateOf(emptyList<String>()) }
    var asked by rememberSaveable { mutableStateOf(firstSpot) }
    val rows = remember(shown) {
        (first + shown.toCount(placeId)).mapNotNull(shown::thing).distinctBy { it.id }
            .mapNotNull { thing -> thing.stockAt(placeId)?.let { thing to it } }
    }
    val make = making(account)
    val showing = showing(shown.household.measures)
    val now = nowFor(shown)
    val known = remember { RowKeys() }
    val keys = remember(rows) { known.of(rows.map { (thing) -> listOf(thing.id) + thing.alsoIds }) }
    val count = { id: String -> counted = (counted - id) + id }
    val isCounted = { thing: Thing -> counted.any(thing::hasId) }
    val groups = remember(shown, rows) { shown.spotsToCount(placeId, rows.map { (thing) -> thing.id }) }
    val at = groups.indexOfFirst { (spot) -> asked?.let { isSameSpot(spot, it) } == true }.coerceAtLeast(0)
    val (spot, ids) = groups.getOrNull(at) ?: ("" to rows.map { (thing) -> thing.id })
    val here = rows.zip(keys).filter { (row) -> row.first.id in ids }
    val next = groups.getOrNull(at + 1)?.first

    FullPage(
        bottom = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                key(spot) { MoreThings(shown, placeId, spot, make, count) }
                Row(
                    Modifier.missedWhenPushed(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (next == null) {
                        MainButton(stringResource(R.string.done), onDone, Modifier.weight(1f))
                    } else {
                        PlainButton(stringResource(R.string.done), onDone, Modifier.heightIn(min = 54.dp))
                        MainButton(stringResource(R.string.next_to_count, next), { asked = next }, Modifier.weight(1f))
                    }
                }
            }
        },
    ) {
        PageHeader(nameOfPlace(shown, placeId), stringResource(R.string.count_text), onBack) {
            Text(
                stringResource(
                    R.string.counted_of,
                    here.count { (row) -> isCounted(row.first) },
                    here.size,
                ),
                Modifier.padding(end = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
                style = Type.strong,
                color = colors.textSoft,
            )
        }
        if (groups.isNotEmpty()) {
            SpotsToCount(groups.map { (one, held) -> one to held.all { id -> shown.thing(id)?.let(isCounted) == true } }, spot) { asked = it }
        }
        key(spot) {
            val scroll = rememberLazyListState()

            LazyColumn(
                Modifier.missingWhatJustMoved(scroll, here.map { (_, key) -> key }),
                state = scroll,
                contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 24.dp),
            ) {
                if (spot.isNotEmpty()) item(key = "spot") { InSpot(spot, here.size) }
                itemsIndexed(here, key = { _, (_, key) -> "row $key" }) { at, (row) ->
                    val (thing, stock) = row
                    InCard(at == 0, at == here.lastIndex) {
                        ToCount(thing, stock, me, now, showing, make, { onThing(thing.id) }) { count(thing.id) }
                    }
                }
            }
        }
    }
}

/** One spot at a time, with a check on those where all has been counted. */
@Composable
private fun SpotsToCount(groups: List<Pair<String, Boolean>>, chosen: String, onSpot: (String) -> Unit) {
    val rest = stringResource(R.string.the_rest)

    Chips(
        groups.map { (spot) -> spot to spot.ifEmpty { rest } },
        chosen,
        Modifier.padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
        done = groups.filter { (_, isDone) -> isDone }.associate { (spot) ->
            spot to stringResource(R.string.is_counted_through, spot.ifEmpty { rest })
        },
        onChoose = onSpot,
    )
}

@Composable
private fun InSpot(spot: String, count: Int) = Row(
    Modifier.padding(start = 4.dp, bottom = 12.dp).semantics(mergeDescendants = true) { heading() },
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    SpotMark(spot, isBig = true)
    Text(thingCount(count), style = Type.heading)
}

@Composable
private fun ToCount(
    thing: Thing,
    stock: Stock,
    me: Author?,
    now: Instant,
    showing: Showing,
    make: Make,
    onOpen: () -> Unit,
    onCount: () -> Unit,
) = Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
    val held = holdingStock(thing.id, stock, showing, make, onCount)
    val last = stock.lastCount()

    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).heightIn(min = 48.dp).clickable(role = Role.Button, onClick = onOpen)) {
            Text(thing.name, style = Type.strong)
            Text(
                if (last == null) {
                    stringResource(R.string.not_counted_yet)
                } else {
                    stringResource(R.string.counted_when, whoIs(last.by, me), sinceText(last.at, now, isInside = true))
                },
                style = Type.small,
                color = colors.textSoft,
            )
        }
        AmountField(
            held,
            stringResource(R.string.amount),
            about = stringResource(R.string.amount_of, thing.name),
            isFaint = held.levelOf(stock) == StockLevel.OUT,
        )
    }
    if (held.written.isWrong) Problem(stringResource(R.string.amount_wrong))
    Levels(thing.id, stock, held, thing.name, make, Modifier.fillMaxWidth(), onCount)
}

/** Writing something that is there already counts it again as it was. */
@Composable
private fun MoreThings(
    shown: ShownPantry,
    placeId: String?,
    spot: String,
    make: Make,
    onCount: (thingId: String) -> Unit,
) {
    var text by rememberSaveable { mutableStateOf("") }
    var told by rememberSaveable { mutableStateOf<String?>(null) }
    val written = shown.read(text)
    val now = stringResource(R.string.counted_now, written.name)
    val listed = stringResource(R.string.listed_already, written.name)
    val there = stringResource(R.string.is_there_now, written.name, spot)
    val add = {
        val known = written.known
        val stock = known?.stockAt(placeId)?.takeIf { it.isThere && written.quantity == null }
        val again = if (stock?.level == StockLevel.PLENTY) null else stock?.countAgain()
        val newSpot = shown.spotToWrite(known, placeId, spot)

        when {
            written.name.isEmpty() -> Unit

            known != null && again != null -> {
                make { pantry.countIfThere(known.id, placeId, again, newSpot) }
                onCount(known.id)
                told = now
            }

            known != null && stock != null && newSpot != null -> {
                make { pantry.putInSpot(known.id, placeId, newSpot) }
                told = there
            }

            stock != null -> told = listed

            else -> {
                val id = UUID.randomUUID().toString()
                make { pantry.add(shown.household.id, id, written.name, placeId, countOf(written.quantity), newSpot) }
                onCount(known?.id ?: id)
                told = now
            }
        }
        text = ""
    }

    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Field(
                text,
                {
                    text = it
                    told = null
                },
                Modifier.weight(1f),
                label = if (spot.isEmpty()) stringResource(R.string.more_things) else stringResource(R.string.more_in, spot),
                placeholder = stringResource(R.string.more_things_example),
                onEnter = add,
            )
            PlainButton(stringResource(R.string.add), add, enabled = text.isNotBlank())
        }
        Text(
            told ?: stringResource(R.string.more_things_hint),
            Modifier.padding(horizontal = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
            minLines = 2,
            style = Type.small,
            color = colors.textSoft,
        )
    }
}
