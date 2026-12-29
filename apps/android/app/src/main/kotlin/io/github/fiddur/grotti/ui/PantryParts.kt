package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.Pantries
import io.github.fiddur.grotti.core.SameOrder
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownPantry
import io.github.fiddur.grotti.core.atHome
import io.github.fiddur.grotti.core.countOf
import io.github.fiddur.grotti.core.inOrder
import io.github.fiddur.grotti.core.isAtHome
import io.github.fiddur.grotti.core.merge.Count
import io.github.fiddur.grotti.core.read
import io.github.fiddur.grotti.core.readQuantity
import io.github.fiddur.grotti.core.showQuantities
import io.github.fiddur.grotti.core.spotIn
import io.github.fiddur.grotti.core.spotsIn
import io.github.fiddur.grotti.core.stockAt
import io.github.fiddur.grotti.core.usualPlaceFor
import java.io.Serializable
import java.time.Instant
import java.util.UUID

/** Null cannot be told from nothing chosen in what is saved when the phone turns. */
private const val NOWHERE = ""

/** Something that has just been removed would come back when an amount of it is saved, so it has to be there. */
fun Pantries.countIfThere(thingId: String, placeId: String?, count: Count, spot: String? = null) {
    if (with(thingId)?.thing(thingId) != null) count(thingId, placeId, count, spot)
}

/** What there is to choose between in the place, when [spot] is what it is now. */
@Composable
fun spotChoice(shown: ShownPantry, placeId: String?, spot: String, onChoose: (String) -> Unit) =
    SpotChoice(nameOfPlace(shown, placeId), if (placeId == null) emptyList() else shown.spotsIn(placeId), spot, onChoose)

/** Something to add to the pantry, perhaps to a place that someone has chosen already. */
data class ToAdd(val name: String = "", val placeId: String? = null, val spot: String? = null) : Serializable

@Composable
fun holdingStock(thingId: String, stock: Stock, showing: Showing, make: Make, onCount: () -> Unit = {}): AmountHeld =
    holdingAmount(showQuantities(stock.amounts, showing), stock.level) { amount ->
        onCount()
        make { pantry.countIfThere(thingId, stock.placeId, countOf(amount)) }
    }

/** Whether there is plenty, some or nothing. Some of it keeps the amount in [held]. */
@Composable
fun Levels(
    thingId: String,
    stock: Stock,
    held: AmountHeld,
    about: String,
    make: Make,
    modifier: Modifier = Modifier,
    onCount: () -> Unit = {},
) = Segments(
    listOf(StockLevel.PLENTY, StockLevel.SOME, StockLevel.OUT).map { it to nameOf(it) },
    held.levelOf(stock),
    modifier,
    about,
) { level ->
    held.choose(level, stock)?.let { count ->
        onCount()
        make { pantry.countIfThere(thingId, stock.placeId, count) }
    }
}

/** Nothing at all is an amount that is not known. */
private class AmountIn(text: String) {
    val quantity = readQuantity(text)
    val isWrong = quantity == null && text.isNotBlank()
}

@Composable
private fun AmountToFill(text: String, below: String?, onText: (String) -> Unit, onEnter: () -> Unit) =
    Field(
        text,
        onText,
        Modifier.fillMaxWidth(),
        label = stringResource(R.string.amount_if_known),
        longest = LONGEST_AMOUNT,
        below = below,
        onEnter = onEnter,
    )

@Composable
fun AddToPantry(
    shown: ShownPantry,
    first: ToAdd,
    showing: Showing,
    make: Make,
    onPut: (thingId: String, placeId: String?) -> Unit = { _, _ -> },
    onClose: () -> Unit,
) {
    var text by rememberSaveable { mutableStateOf(first.name) }
    var amount by rememberSaveable { mutableStateOf("") }
    var chosen by rememberSaveable { mutableStateOf(first.placeId) }
    var chosenSpot by rememberSaveable { mutableStateOf(first.spot) }
    var isWrong by rememberSaveable { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    val written = shown.read(text, AmountIn(amount).quantity)
    val places = placesToChoose(shown)
    val placeId = if (chosen == null) shown.usualPlaceFor(written.known) else shown.place(chosen)?.id
    val there = written.known?.stockAt(placeId)?.takeIf { it.isAtHome }
    val ownSpot = written.known?.spotIn(placeId).orEmpty()
    val spot = chosenSpot ?: ownSpot
    val newSpot = spot.takeIf { it != ownSpot && placeId != null }
    val save = {
        when {
            text.isBlank() -> Unit

            AmountIn(amount).isWrong -> isWrong = true

            else -> {
                val known = written.known
                if (known == null || there == null || written.quantity != null) {
                    val id = UUID.randomUUID().toString()
                    onPut(known?.id ?: id, placeId)
                    make { pantry.add(shown.household.id, id, written.name, placeId, countOf(written.quantity), newSpot) }
                } else if (newSpot != null) {
                    onPut(known.id, placeId)
                    make { pantry.putInSpot(known.id, placeId, newSpot) }
                }
                onClose()
            }
        }
    }

    LaunchedEffect(Unit) { focus.requestFocus() }
    FillIn(
        stringResource(R.string.add_to_pantry),
        stringResource(R.string.add),
        save,
        onClose,
        problem = if (isWrong) stringResource(R.string.amount_wrong) else null,
        canDo = text.isNotBlank(),
    ) {
        Field(text, { text = it }, Modifier.fillMaxWidth().focusRequester(focus), label = stringResource(R.string.what_is_it), onEnter = save)
        AmountToFill(
            amount,
            there?.let { stringResource(R.string.replaces_amount, textOf(it.atHome, showing)) },
            {
                amount = it
                isWrong = false
            },
            save,
        )
        Select(stringResource(R.string.place), places, placeId, Modifier.fillMaxWidth()) {
            chosen = it ?: NOWHERE
            chosenSpot = null
        }
        SpotField(written.name, spotChoice(shown, placeId, spot) { chosenSpot = it })
    }
}

/** Asks for a place, and how much. With [needsSome] nothing is not an amount. */
@Composable
private fun AskForPlace(
    shown: ShownPantry,
    thing: Thing,
    title: String,
    label: String,
    action: String,
    notIn: List<String?>,
    text: String? = null,
    below: String? = null,
    needsSome: Boolean = false,
    onChoose: (placeId: String?, spot: String?, amount: Quantity?) -> Unit,
    onClose: () -> Unit,
) {
    val places = placesToChoose(shown).filter { (id) -> id !in notIn }
    var chosen by rememberSaveable { mutableStateOf(places.firstOrNull()?.first ?: NOWHERE) }
    var spot by rememberSaveable { mutableStateOf<String?>(null) }
    val placeId = shown.place(chosen)?.id
    var amount by rememberSaveable { mutableStateOf("") }
    var problem by rememberSaveable { mutableStateOf<Int?>(null) }
    val save = {
        val read = AmountIn(amount)
        problem = when {
            read.isWrong -> R.string.amount_wrong
            needsSome && read.quantity?.amount == 0.0 -> R.string.move_nothing
            else -> null
        }
        if (problem == null) {
            onChoose(placeId, spot.takeIf { placeId != null }, read.quantity)
            onClose()
        }
    }

    FillIn(title, action, save, onClose, text, problem?.let { stringResource(it) }) {
        Select(label, places, chosen.ifEmpty { null }, Modifier.fillMaxWidth()) {
            chosen = it ?: NOWHERE
            spot = null
        }
        SpotField(thing.name, spotChoice(shown, placeId, spot ?: thing.spotIn(placeId)) { spot = it })
        AmountToFill(
            amount,
            below,
            {
                amount = it
                problem = null
            },
            save,
        )
    }
}

/** How much there is of a thing in one place. */
@Composable
private fun StockCard(shown: ShownPantry, thing: Thing, stock: Stock, me: Author?, now: Instant, showing: Showing, make: Make) {
    val thingId = thing.id
    var isMoving by rememberSaveable { mutableStateOf(false) }
    val held = holdingStock(thingId, stock, showing, make)
    val placeId = stock.placeId
    val place = nameOfPlace(shown, placeId)
    val room = shown.place(placeId)?.room.orEmpty()
    val from = listOf(place, stock.spot).filter { it.isNotEmpty() }.joinToString(" ")
    val isOut = stock.level == StockLevel.OUT
    val hasElsewhere = placesToChoose(shown).any { (id) -> id != placeId }
    val label =
        if (placeId == null) stringResource(R.string.how_much_without_place) else stringResource(R.string.how_much_in, place)

    Card {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(place, Modifier.semantics { heading() }, style = Type.heading)
                if (room.isNotEmpty()) Text(room, style = Type.small, color = colors.textSoft)
            }
            if (placeId != null) {
                SpotButton(
                    thing.name,
                    spotChoice(shown, placeId, stock.spot) { spot -> make { pantry.putInSpot(thingId, placeId, spot) } },
                    text = stringResource(R.string.amount_stays, thing.name),
                    isMark = true,
                )
            }
        }
        Levels(thingId, stock, held, label, make, Modifier.fillMaxWidth())
        AmountField(held, stringResource(R.string.amount_if_known), isFaint = held.levelOf(stock) == StockLevel.OUT)
        Text(whoDid(stock, me, now), style = Type.small, color = colors.textSoft)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            PlainButton(
                stringResource(R.string.move_it),
                {
                    held.save()
                    isMoving = true
                },
                Modifier.weight(1f),
                enabled = !isOut && hasElsewhere,
                icon = Icons.move,
            )
            PlainButton(
                stringResource(R.string.used_up),
                {
                    held.empty()
                    make { pantry.useUp(thingId, placeId) }
                },
                Modifier.weight(1f),
                enabled = !isOut,
            )
        }
    }
    if (isMoving) {
        AskForPlace(
            shown,
            thing,
            stringResource(R.string.move_thing, thing.name),
            stringResource(R.string.move_to),
            stringResource(R.string.move_it),
            notIn = listOf(placeId),
            text = if (placeId == null) stringResource(R.string.move_from_nowhere) else stringResource(R.string.move_from, from),
            below = stringResource(R.string.move_all_hint),
            needsSome = true,
            onChoose = { toPlaceId, spot, amount -> make { pantry.move(thingId, placeId, toPlaceId, amount, spot) } },
            onClose = { isMoving = false },
        )
    }
}

/** Every place where the thing is or has been, and a way to put some in another. */
@Composable
fun Stocks(shown: ShownPantry, thing: Thing, me: Author?, now: Instant, showing: Showing, make: Make) {
    var isPutting by rememberSaveable { mutableStateOf(false) }
    val taken = thing.stock.map { it.placeId }
    val order = remember { SameOrder<Stock> { listOf(it.placeId.orEmpty()) } }
    val isLate = isDrawn()
    val title = stringResource(if (taken.isEmpty()) R.string.put_somewhere else R.string.put_elsewhere)

    order.of(shown.inOrder(thing.stock)).forEach { stock ->
        key(stock.placeId) {
            Box(Modifier.missedWhenPushed(isLate)) { StockCard(shown, thing, stock, me, now, showing, make) }
        }
    }
    if (taken.isEmpty() || shown.places.any { it.id !in taken }) {
        PlainButton(title, { isPutting = true }, Modifier.fillMaxWidth().missedWhenPushed(isLate), icon = Icons.plus)
    }
    if (isPutting) {
        AskForPlace(
            shown,
            thing,
            title,
            stringResource(R.string.place),
            stringResource(R.string.add),
            notIn = taken,
            onChoose = { placeId, spot, amount -> make { pantry.count(thing.id, placeId, countOf(amount), spot) } },
            onClose = { isPutting = false },
        )
    }
}
