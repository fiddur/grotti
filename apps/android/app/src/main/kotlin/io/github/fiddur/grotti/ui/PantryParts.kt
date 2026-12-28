package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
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
import io.github.fiddur.grotti.core.stockAt
import io.github.fiddur.grotti.core.usualPlaceFor
import java.time.Instant
import java.util.UUID

/** Null cannot be told from nothing chosen in what is saved when the phone turns. */
private const val NOWHERE = ""

/** Something that has just been removed would come back when an amount of it is saved, so it has to be there. */
fun Pantries.countIfThere(thingId: String, placeId: String?, count: Count) {
    if (with(thingId)?.thing(thingId) != null) count(thingId, placeId, count)
}

@Composable
fun holdingStock(thingId: String, stock: Stock, showing: Showing, make: Make, onCount: () -> Unit = {}): AmountHeld =
    holdingAmount(showQuantities(stock.amounts, showing)) { amount ->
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
    stock.level,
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
fun AddToPantry(shown: ShownPantry, name: String, showing: Showing, make: Make, onClose: () -> Unit) {
    var text by rememberSaveable { mutableStateOf(name) }
    var amount by rememberSaveable { mutableStateOf("") }
    var chosen by rememberSaveable { mutableStateOf<String?>(null) }
    var isWrong by rememberSaveable { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    val written = shown.read(text, AmountIn(amount).quantity)
    val places = placesToChoose(shown)
    val placeId = if (chosen == null) shown.usualPlaceFor(written.known) else shown.place(chosen)?.id
    val there = written.known?.stockAt(placeId)?.takeIf { it.isAtHome }
    val save = {
        when {
            text.isBlank() -> Unit

            AmountIn(amount).isWrong -> isWrong = true

            else -> {
                if (there == null || written.quantity != null) {
                    make { pantry.add(shown.household.id, UUID.randomUUID().toString(), written.name, placeId, countOf(written.quantity)) }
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
        Select(stringResource(R.string.place), places, placeId, Modifier.fillMaxWidth()) { chosen = it ?: NOWHERE }
    }
}

/** Asks for a place, and how much. With [needsSome] nothing is not an amount. */
@Composable
fun AskForPlace(
    shown: ShownPantry,
    title: String,
    label: String,
    action: String,
    notIn: List<String?>,
    text: String? = null,
    below: String? = null,
    needsSome: Boolean = false,
    onChoose: (placeId: String?, amount: Quantity?) -> Unit,
    onClose: () -> Unit,
) {
    val places = placesToChoose(shown).filter { (id) -> id !in notIn }
    var chosen by rememberSaveable { mutableStateOf(places.firstOrNull()?.first ?: NOWHERE) }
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
            onChoose(shown.place(chosen)?.id, read.quantity)
            onClose()
        }
    }

    FillIn(title, action, save, onClose, text, problem?.let { stringResource(it) }) {
        Select(label, places, chosen.ifEmpty { null }, Modifier.fillMaxWidth()) { chosen = it ?: NOWHERE }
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
    val where = listOf(shown.place(placeId)?.room.orEmpty(), stock.spot).filter { it.isNotEmpty() }.joinToString()
    val isOut = stock.level == StockLevel.OUT
    val hasElsewhere = placesToChoose(shown).any { (id) -> id != placeId }
    val label =
        if (placeId == null) stringResource(R.string.how_much_without_place) else stringResource(R.string.how_much_in, place)

    Card {
        Column {
            Text(place, Modifier.semantics { heading() }, style = Type.heading)
            if (where.isNotEmpty()) Text(where, style = Type.small, color = colors.textSoft)
        }
        Levels(thingId, stock, held, label, make, Modifier.fillMaxWidth())
        AmountField(held, stringResource(R.string.amount_if_known))
        Text(whoDid(stock, me, now), style = Type.small, color = colors.textSoft)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            PlainButton(
                stringResource(R.string.move_some),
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
            stringResource(R.string.move_thing, thing.name),
            stringResource(R.string.move_to),
            stringResource(R.string.move_some),
            notIn = listOf(placeId),
            text = if (placeId == null) stringResource(R.string.move_from_nowhere) else stringResource(R.string.move_from, place),
            below = stringResource(R.string.move_all_hint),
            needsSome = true,
            onChoose = { toPlaceId, amount -> make { pantry.move(thingId, placeId, toPlaceId, amount) } },
            onClose = { isMoving = false },
        )
    }
}

/** Every place where the thing is or has been, and a way to put some in another. */
@Composable
fun Stocks(shown: ShownPantry, thing: Thing, me: Author?, now: Instant, showing: Showing, make: Make) {
    var isPutting by rememberSaveable { mutableStateOf(false) }
    val taken = thing.stock.map { it.placeId }
    val title = stringResource(if (taken.isEmpty()) R.string.put_somewhere else R.string.put_elsewhere)

    shown.inOrder(thing.stock).forEach { stock ->
        key(stock.placeId) { StockCard(shown, thing, stock, me, now, showing, make) }
    }
    if (taken.isEmpty() || shown.places.any { it.id !in taken }) {
        PlainButton(title, { isPutting = true }, Modifier.fillMaxWidth(), icon = Icons.plus)
    }
    if (isPutting) {
        AskForPlace(
            shown,
            title,
            stringResource(R.string.place),
            stringResource(R.string.add),
            notIn = taken,
            onChoose = { placeId, amount -> make { pantry.count(thing.id, placeId, countOf(amount)) } },
            onClose = { isPutting = false },
        )
    }
}
