package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Place
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.Count

/**
 * An amount in a field. It follows what others change until someone writes, and never undoes them. What was written is
 * sent once, also when it is not shown yet.
 */
data class AmountWritten(
    val text: String,
    val settled: String = text,
    val isSent: Boolean = false,
    val isWrong: Boolean = false,
) {
    /** When the amount becomes [now]. */
    fun follow(now: String): AmountWritten = if (text == settled || text.trim() == now) AmountWritten(now) else this

    /** When the level becomes another. What was sent has done its work then, but what is being written stays. */
    fun followLevel(now: String): AmountWritten = if (text == settled && isSent) AmountWritten(now) else this

    fun write(text: String): AmountWritten = copy(text = text)

    /** When they are done with it. What is to be sent comes with it, and is null when nothing is. */
    fun done(now: String): Pair<AmountWritten, JustWritten?> {
        val wanted = text.trim()
        val amount = readQuantity(wanted)

        return when {
            text == settled && isSent -> copy(isWrong = false) to null
            text == settled || wanted == now -> AmountWritten(now) to null
            wanted.isNotEmpty() && amount == null -> copy(isWrong = true) to null
            else -> AmountWritten(text, isSent = true) to JustWritten(amount)
        }
    }

    /** What [level] becomes when what stands in the field is saved, for an amount that is [now]. */
    fun levelOver(level: StockLevel, now: String): StockLevel {
        val wanted = text.trim()
        val amount = readQuantity(wanted)
        val isOnItsWay = if (text == settled) isSent else wanted != now

        return if (isOnItsWay && (amount != null || wanted.isEmpty())) countOf(amount).level else level
    }

    /** After something else was chosen instead of an amount, when it was [now]. */
    fun emptied(now: String): AmountWritten = AmountWritten("", isSent = now.isNotEmpty())

    /**
     * When someone chooses [level] for [stock] beside the field, perhaps with something in it that has not been sent, or
     * that is not shown yet. Null instead of a count when there is nothing to send.
     */
    fun choose(level: StockLevel, stock: Stock, now: String): Pair<AmountWritten, Count?> {
        if (level != StockLevel.SOME) return emptied(now) to Count(level)
        val justSent = if (text == settled && isSent) JustWritten(readQuantity(text)) else null
        val (after, written) = done(now)

        return after to if (after.isWrong) null else stock.chosen(level, written ?: justSent)
    }
}

/** Something for the pantry, as someone writes it. [known] is the thing that already has the name. */
data class ThingWritten(val name: String, val known: Thing?, val quantity: Quantity?)

/** The name can have an amount in it, unless there is one in [amount] or a thing that is called just that. */
fun ShownPantry.read(text: String, amount: Quantity? = null): ThingWritten {
    known.named(text)?.let { return ThingWritten(it.name, it, amount) }
    val read = readItem(text)
    val inName = read.amount?.let { Quantity(it, read.unit) }
    val sameName = known.named(read.name)

    return if (amount == null && inName != null) {
        ThingWritten(sameName?.name ?: read.name, sameName, inName)
    } else {
        ThingWritten(sameName?.name ?: text.trim(), sameName, amount)
    }
}

/** The place that is offered first for something new, or for more of what is [known]. */
fun ShownPantry.usualPlaceFor(known: Thing?): String? =
    known?.let { WhereItGoes(this).placeOf(it) } ?: places.firstOrNull()?.id

/** A place with its room, when another one has the same name. */
fun List<Place>.fullName(place: Place): String =
    if (place.room.isNotEmpty() && any { it.id != place.id && it.name == place.name }) "${place.name}, ${place.room}" else place.name
