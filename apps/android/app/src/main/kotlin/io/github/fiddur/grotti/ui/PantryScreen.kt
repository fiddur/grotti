package io.github.fiddur.grotti.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.AddPlaceInput
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.OnList
import io.github.fiddur.grotti.core.PantryOrder
import io.github.fiddur.grotti.core.PantryRow
import io.github.fiddur.grotti.core.SameOrder
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownPantry
import io.github.fiddur.grotti.core.atHome
import io.github.fiddur.grotti.core.byPlace
import io.github.fiddur.grotti.core.clearable
import io.github.fiddur.grotti.core.inTotal
import io.github.fiddur.grotti.core.isKnownAtHome
import io.github.fiddur.grotti.core.merge.hasId
import io.github.fiddur.grotti.core.nameKey
import io.github.fiddur.grotti.core.ofHousehold
import io.github.fiddur.grotti.core.rooms
import io.github.fiddur.grotti.core.showQuantities

private data class PantryNow(
    val shown: ShownPantry?,
    val toBuy: Map<String, List<OnList>>,
    val me: Author?,
    val listToPutAway: String?,
    val lists: List<ListSummary>,
    val addsTo: String?,
)

/** [listToPutAway] is one with something ticked, for a pantry that has nothing in it yet. */
private fun Account.pantryNow(householdId: String): PantryNow {
    val shown = lists.pantry.of(householdId)
    val isEmpty = shown?.things.orEmpty().none { it.isKnownAtHome }
    val lists = copy.lists().filter { it.householdId == householdId && isEmpty }

    return PantryNow(
        shown,
        this.lists.pantry.toBuy(householdId),
        me,
        lists.firstOrNull { this.lists.list(it.id)?.clearable?.isNotEmpty() == true }?.id,
        copy.lists().ofHousehold(householdId),
        copy.listToAddTo(householdId),
    )
}

/** Where the pantry leads. */
class FromPantry(
    val open: (PantryPage) -> Unit,
    val openSettings: (SettingsPage) -> Unit,
    val openLists: () -> Unit,
)

@Composable
fun PantryTab(
    phone: Phone,
    account: Account,
    household: Household,
    lead: FromPantry,
    modifier: Modifier,
    top: @Composable (actions: @Composable () -> Unit) -> Unit,
) {
    val now by account.here(household.id) { pantryNow(household.id) }
    val shown = now?.shown
    val isEmpty = shown != null && shown.things.none { it.isKnownAtHome }
    val isLate = now != null && isDrawn()

    Box(modifier) {
        key(isEmpty) {
            Box(Modifier.missedWhenPushed(isLate)) {
                when {
                    shown == null -> TopAnd({ top {} }) { item { if (now != null) Said(readingText(account)) } }
                    isEmpty -> EmptyPantry(account, shown, now?.listToPutAway, lead) { top {} }
                    else -> now?.let { Filled(phone, account, shown, it, lead, top) }
                }
            }
        }
    }
}

/** [order] is what the places of the rows in [rest] come from. */
@Composable
fun TopAnd(top: @Composable () -> Unit, order: Any? = null, search: String = "", rest: LazyListScope.() -> Unit) {
    val place = rememberLazyListState()

    LazyColumn(
        Modifier.fillMaxSize().missingWhatJustMoved(place, order, search),
        state = place,
        contentPadding = PaddingValues(bottom = 24.dp + LocalCovered.current),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item(key = "top") { top() }
        rest()
    }
}

val wide = Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(horizontal = 16.dp)

/** A row of a card in a long list, which only draws the rows that are on the screen. */
@Composable
fun InCard(isFirst: Boolean, isLast: Boolean, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val top = if (isFirst) 14.dp else 0.dp
    val bottom = if (isLast) 14.dp else 0.dp

    Surface(modifier, RoundedCornerShape(top, top, bottom, bottom), color = colors.surface, contentColor = colors.text) {
        Column {
            content()
            if (!isLast) HorizontalDivider(color = colors.line)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Where(where: List<Whereabouts>) =
    FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        where.forEach { (_, name, spot, howMuch) ->
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(name, style = Type.small, color = colors.textSoft)
                if (spot.isNotEmpty()) SpotMark(spot, Modifier.weight(1f, fill = false))
                if (howMuch.isNotEmpty()) Text(howMuch, style = Type.small, color = colors.textSoft)
            }
        }
    }

/** What is [beside] the row is not a part of what opens the thing. */
@Composable
fun ThingRow(
    name: String,
    about: List<String>,
    amount: String,
    isKnown: Boolean,
    where: List<Whereabouts> = emptyList(),
    beside: @Composable () -> Unit = {},
    onOpen: () -> Unit,
) = Row(verticalAlignment = Alignment.CenterVertically) {
    Row(
        Modifier
            .weight(1f)
            .clickable(role = Role.Button, onClick = onOpen)
            .heightIn(min = 60.dp)
            .padding(horizontal = 16.dp, vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(name, style = Type.strong)
            if (where.isNotEmpty()) Where(where)
            about.forEach {
                Text(it, style = Type.small, color = colors.textSoft, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        Text(
            amount,
            Modifier.widthIn(max = 170.dp),
            style = if (isKnown) Type.strong else Type.body,
            color = if (isKnown) colors.text else colors.textSoft,
            textAlign = TextAlign.End,
        )
    }
    beside()
}

private class InPantry(
    val shown: ShownPantry,
    val now: PantryNow,
    val showing: Showing,
    val isCutOff: Boolean,
    val adding: AddingTo,
    val onThing: (Thing) -> Unit,
    val onFold: (placeId: String, spot: String) -> Unit,
    val onCount: (placeId: String, spot: String) -> Unit,
    val onPutIn: (placeId: String, spot: String) -> Unit,
)

/** As wide as the mark of a spot, and what is around it. */
private val underSpot = Modifier.padding(start = 46.dp)

/** As high when it is open, so that a second tap does not land on what came below. */
@Composable
private fun SpotRow(row: PantryRow.OfSpot, onFold: () -> Unit) = Row(
    Modifier
        .fillMaxWidth()
        .clickable(role = Role.Button, onClick = onFold)
        .semantics {
            val fold = {
                onFold()
                true
            }
            if (row.isOpen) collapse(action = fold) else expand(action = fold)
        }
        .heightIn(min = 60.dp)
        .padding(horizontal = 16.dp, vertical = 9.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    SpotMark(row.spot, isBig = true)
    Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
        val hidden = Modifier.alpha(0f).clearAndSetSemantics {}

        Text(row.names.joinToString(" · "), if (row.isOpen) hidden else Modifier)
        if (row.isOpen || row.names.isEmpty()) Text(thingCount(row.names.size), style = Type.small, color = colors.textSoft)
    }
    Drawing(if (row.isOpen) Icons.up else Icons.down)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MoreInSpot(spot: String, onCount: () -> Unit, onPutIn: () -> Unit) =
    FlowRow(underSpot.padding(horizontal = 4.dp, vertical = 4.dp)) {
        QuietButton(stringResource(R.string.count_exactly, spot), onCount, icon = Icons.check)
        QuietButton(stringResource(R.string.put_more_in, spot), onPutIn, icon = Icons.plus)
    }

@Composable
private fun ByPlaceRow(all: InPantry, row: PantryRow) = when (row) {
    is PantryRow.OfRoom -> GroupName(row.room.ifEmpty { stringResource(R.string.no_room) }, wide)

    is PantryRow.OfPlace -> InCard(isFirst = true, row.isLast, wide.padding(top = 10.dp)) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                row.place?.name ?: stringResource(R.string.without_place),
                Modifier.weight(1f).semantics { heading() },
                style = Type.heading,
            )
            Text(thingCount(row.count), style = Type.small, color = colors.textSoft)
        }
    }

    is PantryRow.OfSpot -> InCard(isFirst = false, row.isLast, wide) { SpotRow(row) { all.onFold(row.placeId, row.spot) } }

    is PantryRow.MoreInSpot -> InCard(isFirst = false, row.isLast, wide) {
        MoreInSpot(row.spot, { all.onCount(row.placeId, row.spot) }) { all.onPutIn(row.placeId, row.spot) }
    }

    is PantryRow.OfThing -> InCard(isFirst = false, row.isLast, wide) {
        val (thing, placeId, stock) = row
        val about =
            aboutThing(all.shown, thing, placeId, all.now.toBuy[thing.id].orEmpty(), all.now.me, all.isCutOff)

        Box(if (row.spot.isEmpty()) Modifier else underSpot) {
            ThingRow(thing.name, listOfNotNull(about), textOf(stock.atHome, all.showing), stock.atHome.hasAmount) { all.onThing(thing) }
        }
    }
}

@Composable
private fun InAllRow(all: InPantry, thing: Thing) {
    val total = thing.inTotal()
    val onLists = all.now.toBuy[thing.id].orEmpty()
    val told = onLists.filterNot { all.adding.canUndo(it.item) }
    val lists = told.map { (list, item) ->
        listOf(list.name, showQuantities(item.total, all.showing)).filter { it.isNotEmpty() }.joinToString()
    }
    val about = if (lists.isEmpty()) emptyList() else listOf(stringResource(R.string.on_lists, lists.joinToString(" + ")))
    val amount = when {
        thing.alwaysAtHome -> stringResource(R.string.always_at_home)
        thing.stock.isEmpty() -> stringResource(R.string.not_at_home_yet)
        else -> textOf(total, all.showing)
    }

    ThingRow(
        thing.name,
        about,
        amount,
        !thing.alwaysAtHome && total.hasAmount,
        whereabouts(all.shown, thing, all.showing),
        beside = { AddOrUndo(all.adding, thing, onLists) },
    ) { all.onThing(thing) }
}

private fun LazyListScope.things(all: InPantry, things: List<Thing>) =
    itemsIndexed(things, key = { _, thing -> "in all ${thing.id}" }) { at, thing ->
        InCard(at == 0, at == things.lastIndex, wide) { InAllRow(all, thing) }
    }

private fun LazyListScope.byPlace(all: InPantry, rows: List<PantryRow>) =
    items(rows, key = { it.key }, contentType = { it::class }) { ByPlaceRow(all, it) }

@Composable
private fun NeedsALook(kept: List<Thing>, me: Author?, onThing: (Thing) -> Unit) = Column(wide) {
    GroupName(stringResource(R.string.needs_a_look))
    ChangingRows(kept, { it.id }) { thing ->
        ThingRow(thing.name, listOfNotNull(keptText(thing, me)), "", false) { onThing(thing) }
    }
}

/** What needed a look when the pantry was opened is told first, and what comes later last, so that it pushes nothing down. */
@Composable
private fun Filled(
    phone: Phone,
    account: Account,
    shown: ShownPantry,
    now: PantryNow,
    lead: FromPantry,
    top: @Composable (actions: @Composable () -> Unit) -> Unit,
) {
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val isByThing by phone.isPantryByThing.collectAsStateWithLifecycle()
    val showing = showing(shown.household.measures)
    val focus = LocalFocusManager.current
    val make = making(account)
    var wanted by rememberSaveable(shown.household.id) { mutableStateOf("") }
    var adding by rememberSaveable { mutableStateOf<ToAdd?>(null) }
    val householdId = shown.household.id
    val look = pantryLook(householdId)
    val room = shown.rooms.takeIf { it.size > 1 }?.find { it == look.room }
    val isSearching = nameKey(wanted).isNotEmpty()
    val seen by remember(shown, wanted, isByThing, room) {
        derivedStateOf { if (isSearching) found(shown, wanted, look) else allOf(shown, isByThing, look, room) }
    }
    val order = remember(householdId) { PantryOrder() }
    val (things, rows) = remember(shown, seen, nameKey(wanted), room, look.sorting) {
        order.of(shown, seen.things, seen.rows, listOf(nameKey(wanted), room, look.sorting))
    }
    val all = InPantry(
        shown,
        now,
        showing,
        contact.isCutOff,
        addingTo(account, householdId, now.lists, now.addsTo, make),
        onThing = { lead.open(PantryPage.OneThing(it.id)) },
        onFold = { placeId, spot -> look.fold(placeId, spot, placeId in seen.spotsFound) },
        onCount = { placeId, spot -> lead.open(PantryPage.CountPlace(householdId, placeId, spot)) },
        onPutIn = { placeId, spot -> adding = ToAdd(placeId = placeId, spot = spot) },
    )
    val allKept = shown.things.filter { it.kept != null }
    val firstKept = remember(householdId) { allKept.map { it.id } }
    val (kept, keptLater) = allKept.partition { thing -> firstKept.any(thing::hasId) }

    val header: @Composable () -> Unit = {
        top { Actions(onCount = { lead.open(PantryPage.CountWhich(householdId)) }, onAdd = { adding = ToAdd() }) }
    }

    Box(Modifier.fillMaxSize()) {
        TopAnd(header, listOf(isSearching, kept, keptLater, things, rows.map { it.key }), wanted) {
            item(key = "search") {
                Field(
                    wanted,
                    { wanted = it },
                    wide,
                    label = stringResource(R.string.where_is_it),
                    placeholder = stringResource(R.string.search_pantry),
                    enterKey = ImeAction.Search,
                    onEnter = { focus.clearFocus() },
                )
            }
            if (!isSearching) {
                item(key = "view") { View(shown, isByThing, phone::showPantryByThing, room, onRoom = { look.room = it }) }
                if (kept.isNotEmpty()) item(key = "kept") { NeedsALook(kept, now.me, all.onThing) }
            } else {
                item(key = "space") { Box(Modifier.padding(top = 12.dp)) }
            }
            if (things.isNotEmpty()) item(key = "tools") { PantryTools(all.adding, look.takeIf { !isSearching }) }
            things(all, things)
            byPlace(all, rows)
            if (!isSearching && keptLater.isNotEmpty()) item(key = "kept later") { NeedsALook(keptLater, now.me, all.onThing) }
            if (isSearching && things.isEmpty() && rows.isEmpty()) {
                item(key = "nothing") {
                    Column(wide, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(stringResource(R.string.nothing_called, wanted.trim()), color = colors.textSoft)
                        PlainButton(
                            stringResource(R.string.add_named, wanted.trim()),
                            { adding = ToAdd(wanted.trim()) },
                            icon = Icons.plus,
                        )
                    }
                }
            }
        }
    }
    adding?.let { AddToPantry(shown, it, showing, make, order::puts) { adding = null } }
}

@Composable
private fun View(
    shown: ShownPantry,
    isByThing: Boolean,
    onByThing: (Boolean) -> Unit,
    room: String?,
    onRoom: (String?) -> Unit,
) {
    val views: @Composable (Modifier) -> Unit = { modifier ->
        Segments(
            listOf(false to stringResource(R.string.by_place), true to stringResource(R.string.by_thing)),
            isByThing,
            modifier,
            onChoose = onByThing,
        )
    }
    val chips: @Composable (Modifier) -> Unit = { modifier ->
        if (shown.rooms.size > 1) {
            val rooms = shown.rooms.map { it to it.ifEmpty { stringResource(R.string.no_room) } }

            Chips(listOf(null to stringResource(R.string.every_room)) + rooms, room, modifier, end = 16.dp, onChoose = onRoom)
        }
    }
    val row = Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(start = 16.dp, top = 10.dp, bottom = 10.dp)

    if (LocalDensity.current.fontScale > LARGE_TEXT) {
        Column(row, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            views(Modifier.fillMaxWidth().padding(end = 16.dp))
            chips(Modifier)
        }
    } else {
        Row(row, horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            views(Modifier.width(IntrinsicSize.Max))
            chips(Modifier.weight(1f))
        }
    }
}

/** From here the ways to look at the pantry do not have room beside each other. */
private const val LARGE_TEXT = 1.3f

private val ROOMY = 700.dp

/** What someone does with the pantry as a whole. */
@Composable
private fun Actions(onCount: () -> Unit, onAdd: () -> Unit) {
    val density = LocalDensity.current
    val width = with(density) { LocalWindowInfo.current.containerSize.width.toDp() }
    val isRoomy = width >= ROOMY * density.fontScale

    Row(Modifier.padding(horizontal = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        TopAction(Icons.count, stringResource(R.string.count_place), isRoomy, onCount)
        TopAction(Icons.plus, stringResource(R.string.add_to_pantry), isRoomy, onAdd)
    }
}

private val starters = listOf(
    R.string.place_fridge,
    R.string.place_larder,
    R.string.place_freezer,
    R.string.place_spices,
    R.string.place_cellar,
)

@Composable
private fun EmptyPantry(
    account: Account,
    shown: ShownPantry,
    listToPutAway: String?,
    lead: FromPantry,
    top: @Composable () -> Unit,
) {
    val household = shown.household
    val showing = showing(household.measures)
    val make = making(account)
    var isAdding by rememberSaveable { mutableStateOf(false) }

    TopAnd(top) {
        item(key = "empty") {
            Column(wide, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Intro(stringResource(R.string.pantry_empty_text))
                if (household.isRun) WhereYouKeepFood(account, shown) { lead.openSettings(SettingsPage.OnePlace(household.id)) }
                Column(Modifier.missedWhenPushed()) {
                    GroupName(stringResource(R.string.fill_it))
                    Rows(
                        listOf(
                            {
                                GoTo(Icons.lists, stringResource(R.string.fill_shopping), stringResource(R.string.fill_shopping_text)) {
                                    if (listToPutAway == null) lead.openLists() else lead.open(PantryPage.PutAway(listToPutAway))
                                }
                            },
                            {
                                GoTo(Icons.check, stringResource(R.string.fill_shelf), stringResource(R.string.fill_shelf_text)) {
                                    lead.open(PantryPage.CountWhich(household.id))
                                }
                            },
                            {
                                GoTo(Icons.plus, stringResource(R.string.fill_one), stringResource(R.string.fill_one_text)) {
                                    isAdding = true
                                }
                            },
                        ),
                    )
                }
            }
        }
    }
    if (isAdding) AddToPantry(shown, ToAdd(), showing, make, onClose = { isAdding = false })
}

@Composable
private fun WhereYouKeepFood(account: Account, shown: ShownPantry, onAnother: () -> Unit) {
    val asking = asking<Unit>(account) {}
    val canAdd = isOn(account) && !asking.isBusy
    val there = shown.places.map { Starter(it.id, it.name, it.room, true) }
    val offers = starters.map { stringResource(it) }.map { Starter(nameKey(it), it, "", false) }
        .filter { offer -> there.none { nameKey(it.name) == nameKey(offer.name) } }
    val order = remember { SameOrder<Starter> { listOf(it.id, nameKey(it.name)) } }
    val isLate = isDrawn()

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        GroupName(stringResource(R.string.where_keep_food))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            order.of(there + offers).forEach { (id, name, room, isThere) ->
                key(id) {
                    Box(Modifier.missedWhenPushed(isLate)) {
                        if (isThere) {
                            PlaceThere(name, room)
                        } else {
                            PlainButton(
                                name,
                                {
                                    asking.ask {
                                        val added = pantry.addPlace(shown.household.id, AddPlaceInput(name))
                                        account.sync.put { show(added) }
                                    }
                                },
                                enabled = canAdd,
                                icon = Icons.plus,
                            )
                        }
                    }
                }
            }
            PlainButton(
                stringResource(R.string.another_place),
                onAnother,
                Modifier.missedWhenPushed(),
                enabled = canAdd,
                icon = Icons.plus,
            )
        }
        asking.problem?.let { Problem(it) }
        NeedsConnection(account)
    }
}

private data class Starter(val id: String, val name: String, val room: String, val isThere: Boolean)

/** As large as the button that made the place, so that no other one moves when it takes its place. */
@Composable
private fun PlaceThere(name: String, room: String) = Row(
    Modifier.heightIn(min = 50.dp).padding(ButtonDefaults.ContentPadding),
    verticalAlignment = Alignment.CenterVertically,
) {
    Drawing(Icons.check, Modifier.padding(end = 8.dp))
    Text(listOf(name, room).filter { it.isNotEmpty() }.joinToString(), style = Type.strong)
}
