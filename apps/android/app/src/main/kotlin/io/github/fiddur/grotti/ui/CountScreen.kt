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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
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
import io.github.fiddur.grotti.core.isAtHome
import io.github.fiddur.grotti.core.merge.hasId
import io.github.fiddur.grotti.core.read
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

        Rows(
            all.map { (id, name, about) ->
                { GoTo(Icons.pantry, name, about.filter { it.isNotEmpty() }.joinToString()) { onPlace(id) } }
            },
        )
    }
}

/** The rows stay where they were when someone came, so that nothing moves under the finger. */
@Composable
fun CountScreen(
    account: Account,
    householdId: String,
    placeId: String?,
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

    FullPage(
        bottom = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                MoreThings(shown, placeId, make, count)
                MainButton(stringResource(R.string.done), onDone, Modifier.fillMaxWidth())
            }
        },
    ) {
        PageHeader(nameOfPlace(shown, placeId), stringResource(R.string.count_text), onBack) {
            Text(
                stringResource(
                    R.string.counted_of,
                    rows.count { (thing) -> counted.any(thing::hasId) },
                    rows.size,
                ),
                Modifier.padding(end = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
                style = Type.strong,
                color = colors.textSoft,
            )
        }
        LazyColumn(contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 24.dp)) {
            itemsIndexed(rows, key = { at, _ -> keys[at] }) { at, (thing, stock) ->
                InCard(at == 0, at == rows.lastIndex) {
                    ToCount(thing, stock, me, now, showing, make, { onThing(thing.id) }) { count(thing.id) }
                }
            }
        }
    }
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
    val (by, at) = stock.countedBy to stock.countedAt

    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).heightIn(min = 48.dp).clickable(role = Role.Button, onClick = onOpen)) {
            Text(thing.name, style = Type.strong)
            Text(
                if (by == null || at == null) {
                    stringResource(R.string.not_counted_yet)
                } else {
                    stringResource(R.string.counted_when, whoIs(by, me), sinceText(at, now, isInside = true))
                },
                style = Type.small,
                color = colors.textSoft,
            )
        }
        AmountField(held, stringResource(R.string.amount), about = stringResource(R.string.amount_of, thing.name))
    }
    if (held.written.isWrong) Problem(stringResource(R.string.amount_wrong))
    Levels(thing.id, stock, held, thing.name, make, Modifier.fillMaxWidth(), onCount)
}

/** Writing something that is there already counts it again as it was. */
@Composable
private fun MoreThings(shown: ShownPantry, placeId: String?, make: Make, onCount: (thingId: String) -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    var told by rememberSaveable { mutableStateOf<String?>(null) }
    val written = shown.read(text)
    val now = stringResource(R.string.counted_now, written.name)
    val listed = stringResource(R.string.listed_already, written.name)
    val add = {
        val known = written.known
        val there = known?.stockAt(placeId)?.takeIf { it.isAtHome && written.quantity == null }
        val again = if (there?.level == StockLevel.PLENTY) null else there?.countAgain()

        when {
            written.name.isEmpty() -> Unit

            known != null && there != null && again == null -> told = listed

            known != null && again != null -> {
                make { pantry.countIfThere(known.id, placeId, again) }
                onCount(known.id)
                told = now
            }

            else -> {
                val id = UUID.randomUUID().toString()
                make { pantry.add(shown.household.id, id, written.name, placeId, countOf(written.quantity)) }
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
                label = stringResource(R.string.more_things),
                placeholder = stringResource(R.string.more_things_example),
                onEnter = add,
            )
            PlainButton(stringResource(R.string.add), add, enabled = text.isNotBlank())
        }
        Text(
            told ?: stringResource(R.string.more_things_hint),
            Modifier.padding(horizontal = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
            style = Type.small,
            color = colors.textSoft,
        )
    }
}
