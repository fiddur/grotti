package io.github.fiddur.grotti.core.merge

import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockAdded
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.core.addUp
import io.github.fiddur.grotti.core.isSamePersonAs
import io.github.fiddur.grotti.core.quantityOf

data class Count(val level: StockLevel, val amount: Double? = null, val unit: String? = null)

/** Only something that there is some of has an amount. */
fun countedAs(level: StockLevel, amount: Double?, unit: String?): Count =
    if (level == StockLevel.SOME && amount != null) Count(level, amount, unit) else Count(level)

internal fun emptyStock(placeId: String?) = Stock(
    placeId = placeId,
    level = StockLevel.NOT_COUNTED,
    amounts = emptyList(),
    countedAmount = null,
    countedUnit = null,
    countedLevel = StockLevel.NOT_COUNTED,
    countedBy = null,
    countedAt = null,
    added = emptyList(),
    usedUp = null,
    spot = "",
    spotAt = null,
)

/** Also when nobody has counted it, if someone has said that it is there. */
val Stock.isThere: Boolean
    get() = if (level == StockLevel.NOT_COUNTED) countedAt != null || spot.isNotEmpty() else level != StockLevel.OUT

private fun Stock.whatWasPutIn(): List<Quantity?> {
    val counted = listOf(quantityOf(countedAmount, countedUnit)).filter { countedLevel == StockLevel.SOME }

    return counted + added.map { quantityOf(it.amount, it.unit) }
}

private fun Stock.withWhatIsThere(gramsPerDl: Double?): Stock {
    if (countedLevel == StockLevel.PLENTY) return copy(level = StockLevel.PLENTY, amounts = emptyList())

    val all = whatWasPutIn()
    val amounts = all.fold(emptyList<Quantity>()) { there, one ->
        addUp(there + listOfNotNull(one), gramsPerDl).filter { it.amount > 0 }
    }
    val level = when {
        amounts.isNotEmpty() || null in all -> StockLevel.SOME
        countedLevel == StockLevel.NOT_COUNTED -> StockLevel.NOT_COUNTED
        else -> StockLevel.OUT
    }

    return copy(level = level, amounts = amounts)
}

private fun Stock.countText(): List<Any?> = listOf(countedLevel.value, countedAmount, countedUnit, countedBy?.id)

internal fun Stock.counted(made: Made, seq: Long, count: Count): Stock {
    val amount = count.amount.takeIf { count.level == StockLevel.SOME }
    val counted = copy(
        countedLevel = count.level,
        countedAmount = amount,
        countedUnit = count.unit.takeIf { amount != null },
        countedBy = made.by,
        countedAt = made.at,
        added = added.filter { compareTimes(it.at, made.at) > 0 },
    )
    val isLast = countedAt?.let { made.winsOver(seq, it, counted.countText(), countText()) } ?: true

    return if (isLast) counted else this
}

internal fun Stock.withAdded(made: Made, seq: Long, new: StockAdded): Stock {
    val later = countedAt?.let { compareTimes(made.at, it) } ?: 1
    val isCountedByThem = countedBy?.isSamePersonAs(made.by) ?: false
    if (later < 0 || (later == 0 && seq > made.seen && !isCountedByThem)) return this

    return copy(added = (added.filter { it.id != new.id } + new).inOrder({ it.at }, { it.id }))
}

internal fun Stock.withSpot(made: Made, seq: Long, spot: String?): Stock {
    if (spot == null) return this

    val isLast = spotAt?.let { made.winsOver(seq, it, spot, this.spot) } ?: true

    return if (isLast) copy(spot = spot, spotAt = made.at) else this
}

internal fun Stock.emptied(removal: Removal): Stock =
    counted(removal.made, Long.MAX_VALUE, Count(StockLevel.OUT))

internal fun Stock.withAmounts(gramsPerDl: Double?): Stock {
    val there = (usedUp?.let(::emptied) ?: this).withWhatIsThere(gramsPerDl)

    return copy(
        level = there.level,
        amounts = there.amounts,
        usedUp = usedUp.takeIf { there.level == StockLevel.OUT },
    )
}
