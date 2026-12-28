package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.hasId
import java.io.Serializable

/** What someone has changed on a row of the shopping. Null is as it was offered. */
data class ChosenRow(val text: String? = null, val goes: Goes? = null) : Serializable {
    operator fun plus(later: ChosenRow) = ChosenRow(later.text ?: text, later.goes ?: goes)
}

/** The rows that someone has changed, by the id that the item had then, in the order they were changed. */
class ChosenRows(private val byId: List<Pair<String, ChosenRow>> = emptyList()) : Serializable {
    /** Two items can have become one meanwhile, and then the latest choice counts. */
    fun of(item: Item): ChosenRow = byId.filter { (id) -> item.hasId(id) }.fold(ChosenRow()) { all, (_, one) -> all + one }

    fun with(item: Item, change: ChosenRow) =
        ChosenRows(byId.filterNot { (id) -> item.hasId(id) } + (item.id to (of(item) + change)))
}

/** [quantities] is null when [text] is not an amount. */
data class RowToPut(val item: Item, val thing: Thing?, val goes: Goes, val text: String, val quantities: List<Quantity>?) {
    val isKept: Boolean
        get() = goes is Goes.In

    val isWrong: Boolean
        get() = isKept && quantities == null

    /** From something that says how much it takes, so that it is good to see beside what was bought. */
    val isForSomething: Boolean
        get() = item.parts.any { it.kind != ItemPartKind.ADDED && it.kind != ItemPartKind.TOTAL }

    fun ready() = ToPutAway(item, goes, quantities.orEmpty())
}

/** Each thing goes where it was the last time, with the amount that was to be bought, until someone says otherwise. */
fun ShownPantry.toPutAway(items: List<Item>, chosen: ChosenRows, showing: Showing): List<RowToPut> {
    val offered = WhereItGoes(this)

    return items.map { item ->
        val wanted = item.toBuy.ifEmpty { item.total }
        val bought = showQuantities(wanted, showing)
        val (text, goes) = chosen.of(item)
        val place = if (goes is Goes.In && place(goes.placeId) == null) Goes.In(null) else goes

        RowToPut(
            item,
            known.of(item),
            place ?: offered.of(item),
            text ?: bought,
            if (text == null || text.trim() == bought) wanted else readQuantities(text),
        )
    }
}
