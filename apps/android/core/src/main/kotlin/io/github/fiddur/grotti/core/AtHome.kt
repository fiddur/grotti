package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.Count
import io.github.fiddur.grotti.core.merge.compareTimes
import io.github.fiddur.grotti.core.merge.isThere

val Stock.isAtHome: Boolean
    get() = level == StockLevel.SOME || level == StockLevel.PLENTY

/** Somebody has said how much there is of it, or that it never runs out. */
val Thing.isKnownAtHome: Boolean
    get() = stock.isNotEmpty() || alwaysAtHome

fun Thing.stockAt(placeId: String?): Stock? = stock.find { it.placeId == placeId }

/** In the order of the household's places, with what is without a place last. */
fun ShownPantry.inOrder(stock: List<Stock>): List<Stock> {
    val order = places.map { it.id }

    return stock.sortedBy { one -> order.indexOf(one.placeId).let { if (it == -1) order.size else it } }
}

/** Where the thing is now, also when nobody has counted it there. */
fun ShownPantry.stockOf(thing: Thing): List<Stock> = inOrder(thing.stock.filter { it.isThere })

fun Thing.inTotal(): AtHome {
    val there = stock.filter { it.isAtHome }

    return when {
        there.any { it.level == StockLevel.PLENTY } -> AtHome(StockLevel.PLENTY, emptyList())
        there.isNotEmpty() -> AtHome(StockLevel.SOME, addUp(there.flatMap { it.amounts }, gramsPerDl))
        else -> AtHome(if (stock.isEmpty() || stock.any { it.isThere }) StockLevel.NOT_COUNTED else StockLevel.OUT, emptyList())
    }
}

enum class HowLast { COUNTED, PUT_AWAY, USED_UP }

data class LastDone(val by: Author, val at: String, val how: HowLast)

/** Something that was only put in a spot or moved there has not been counted. */
fun Stock.lastCount(): LastDone? {
    val (by, at) = countedBy to countedAt

    return if (countedLevel == StockLevel.NOT_COUNTED || by == null || at == null) null else LastDone(by, at, HowLast.COUNTED)
}

/** What was moved from there is not told, since the place it went to tells it. */
fun Stock.lastDone(): LastDone? {
    usedUp?.let { return LastDone(it.by, it.at, HowLast.USED_UP) }
    val count = lastCount()
    val put = added.lastOrNull { it.amount.let { amount -> amount == null || amount > 0 } }
    if (put != null && (count == null || compareTimes(put.at, count.at) >= 0)) return LastDone(put.by, put.at, HowLast.PUT_AWAY)

    return count
}

/** Nothing is out, and no amount only says that there is some. */
fun countOf(quantity: Quantity?): Count = when {
    quantity == null -> Count(StockLevel.SOME)
    quantity.amount == 0.0 -> Count(StockLevel.OUT)
    else -> Count(StockLevel.SOME, quantity.amount, quantity.unit)
}

/** Null when there are several amounts, since they cannot be counted again as one. */
fun Stock.countAgain(): Count? {
    val amounts = if (level == StockLevel.SOME) amounts else emptyList()

    return if (amounts.size > 1) null else countOf(amounts.firstOrNull())
}

/** What someone is writing as the amount, or has just written, which the phone may not have saved yet. */
data class JustWritten(val quantity: Quantity?)

/**
 * What it means to choose [level] in a place. Saying that there is some keeps the amount that is known, or that was
 * just written instead of it. Null when nothing is new.
 */
fun Stock.chosen(level: StockLevel, written: JustWritten?): Count? = when {
    level != StockLevel.SOME -> Count(level)
    written == null -> countAgain()
    written.quantity?.amount == 0.0 -> Count(StockLevel.SOME)
    else -> countOf(written.quantity)
}

/** Amounts with a plus between them. Null when it is not amounts, and none when nothing is written. */
fun readQuantities(text: String): List<Quantity>? {
    if (text.isBlank()) return emptyList()
    val all = text.split('+').map(::readQuantity)

    return all.filterNotNull().takeIf { it.size == all.size }
}

/** The ids of what is counted in a place: first what is there, and then what has been. */
fun ShownPantry.toCount(placeId: String?): List<String> {
    val (there, gone) = things.filter { it.stockAt(placeId) != null }.partition { it.stockAt(placeId)?.isThere == true }

    return (there + gone).map { it.id }
}

fun ShownPantry.countIn(placeId: String?): Int = things.count { it.stockAt(placeId)?.isThere == true }

private fun namesIn(text: String): List<String> =
    text.split(',').map { it.trim() }.filter { it.isNotEmpty() }.associateBy(::nameKey).values.toList()

/**
 * All other names of a thing after someone has changed them from [before] to [now] with commas between, when [names] is
 * what they are by then. Others may have added some meanwhile, and a name can have a comma of its own.
 */
fun namesAfter(names: List<String>, before: String, now: String): List<String> {
    val had = namesIn(before).toSet()
    val has = namesIn(now).toSet()
    val (taken, left) = names.partition { name ->
        val parts = namesIn(name)

        parts.all { it in had } && parts.any { it !in has }
    }
    val known = (left + left.flatMap(::namesIn)).map(::nameKey).toSet()
    val fromTaken = taken.flatMap(::namesIn).toSet()

    return left + has.filter { (it !in had || it in fromTaken) && nameKey(it) !in known }
}

/** Where things are put when nobody has said anything else. */
class WhereItGoes(private val pantry: ShownPantry) {
    private val usualInSection: Map<String, String> by lazy {
        pantry.things.mapNotNull { thing ->
            val (section, place) = thing.sectionId to placeOf(thing)

            if (section == null || place == null) null else section to place
        }
            .groupBy({ it.first }, { it.second })
            .mapValues { (_, places) -> places.groupingBy { it }.eachCount().maxBy { it.value }.key }
    }

    fun of(item: Item): Goes {
        val thing = pantry.known.of(item)
        if (thing?.skipsPantry == true) return Goes.NotKept

        return Goes.In(
            thing?.let(::placeOf) ?: usualInSection[item.sectionId ?: thing?.sectionId] ?: pantry.places.firstOrNull()?.id,
        )
    }

    fun placeOf(thing: Thing): String? =
        pantry.place(thing.usualPlaceId)?.id ?: pantry.stockOf(thing).firstNotNullOfOrNull { pantry.place(it.placeId)?.id }
}
