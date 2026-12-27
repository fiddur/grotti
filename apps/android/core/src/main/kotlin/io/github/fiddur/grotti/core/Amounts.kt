package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Bought
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockLevel
import java.math.BigDecimal
import java.math.RoundingMode

// The same as packages/shared/src/amounts.ts. The files in amount-cases/ hold both to it.

private const val PIECES = "st"
private const val ROUNDED_AWAY = 0.01
private val foreign = setOf("tsp", "tbsp", "floz", "cup", "oz", "lb")

internal fun fixed(amount: Double, decimals: Int): Double =
    BigDecimal(amount).setScale(decimals, RoundingMode.HALF_UP).toDouble()

internal fun tidy(amount: Double): Double = fixed(amount, 6)

/** One amount of a kind that can be added: the key says what it can be added to. */
private data class Sum(val key: String, val amount: Double, val unit: String?, val size: Double)

private data class Measured(val unit: MeasuringUnit, val amount: Double) {
    fun inGrams(gramsPerDl: Double): Double =
        amount * unit.gramsOrMl * (if (unit.kind == UnitKind.VOLUME) gramsPerDl / 100 else 1.0)
}

private fun sumOf(amounts: List<Double>): Double = amounts.sorted().fold(0.0) { sum, amount -> sum + amount }

private fun largest(found: List<MeasuringUnit>): MeasuringUnit? {
    val among = found.filter { it.id !in foreign }.ifEmpty { found }

    return units.filter { it in among }.maxByOrNull { it.gramsOrMl }
}

private fun sumInOneUnit(key: String, found: List<Measured>): List<Sum> {
    val unit = largest(found.map { it.unit }) ?: return emptyList()
    val amount = sumOf(found.map { it.amount * it.unit.gramsOrMl }) / unit.gramsOrMl

    return listOf(Sum(key, amount, unit.id, unit.gramsOrMl))
}

private fun sumMeasures(measured: List<Measured>, gramsPerDl: Double?): List<Sum> {
    val weights = measured.filter { it.unit.kind == UnitKind.WEIGHT }
    val volumes = measured.filter { it.unit.kind == UnitKind.VOLUME }
    if (weights.isEmpty() || volumes.isEmpty() || gramsPerDl == null) {
        return sumInOneUnit("weight", weights) + sumInOneUnit("volume", volumes)
    }

    fun grams(some: List<Measured>) = sumOf(some.map { it.inGrams(gramsPerDl) })
    val asVolume = tidy(grams(volumes)) > tidy(grams(weights))
    val unit = largest((if (asVolume) volumes else weights).map { it.unit }) ?: return emptyList()

    return listOf(
        Sum(
            key = if (asVolume) "volume" else "weight",
            amount = grams(measured) / Measured(unit, 1.0).inGrams(gramsPerDl),
            unit = unit.id,
            size = unit.gramsOrMl,
        ),
    )
}

private fun spellingOf(texts: List<String>): String? =
    texts.map { it.trim() }.minOrNull()?.let { findUnit(it)?.id ?: it }

private data class Known(val amount: Double, val key: String, val text: String?, val unit: MeasuringUnit?)

private fun sums(quantities: List<Quantity>, gramsPerDl: Double?): List<Sum> {
    val known = quantities.map { (amount, unit) ->
        val key = unitKey(unit)
        Known(amount, key ?: PIECES, unit.takeIf { key != null }, unit?.let(::findUnit))
    }
    val measured = known.mapNotNull { one ->
        one.unit?.takeIf { it.kind != UnitKind.COUNT }?.let { Measured(it, one.amount) }
    }
    val counted = known.filter { it.unit == null || it.unit.kind == UnitKind.COUNT }
    val keys = counted.map { it.key }.distinct().sortedWith(compareBy({ it != PIECES }, { it }))

    return sumMeasures(measured, gramsPerDl?.takeIf { it > 0 }) + keys.map { key ->
        val same = counted.filter { it.key == key }
        Sum(key, sumOf(same.map { it.amount }), spellingOf(same.mapNotNull { it.text }), 1.0)
    }
}

private fun quantitiesOf(found: List<Sum>): List<Quantity> = found.map { Quantity(tidy(it.amount), it.unit) }

fun addUp(quantities: List<Quantity>, gramsPerDl: Double?): List<Quantity> =
    quantitiesOf(sums(quantities, gramsPerDl))

private fun inUnitOf(goal: Sum, other: Sum, gramsPerDl: Double?): Double = when {
    goal.key == other.key -> other.amount * other.size / goal.size

    gramsPerDl == null || gramsPerDl <= 0 -> 0.0

    goal.key == "weight" && other.key == "volume" -> other.amount * other.size * gramsPerDl / 100 / goal.size

    goal.key == "volume" && other.key == "weight" -> other.amount * other.size * 100 / gramsPerDl / goal.size

    else -> 0.0
}

private data class Covered(val need: Sum, val have: Double, val left: Double)

private fun cover(needed: List<Quantity>, there: List<Quantity>, gramsPerDl: Double?): List<Covered> {
    val found = sums(there, gramsPerDl)

    return sums(needed, gramsPerDl).map { need ->
        val have = maxOf(0.0, sumOf(found.map { inUnitOf(need, it, gramsPerDl) }))
        val left = need.amount - have

        Covered(need, have, if (left <= need.amount * ROUNDED_AWAY) 0.0 else left)
    }
}

private fun leftOf(covered: List<Covered>): List<Quantity> =
    quantitiesOf(covered.map { it.need.copy(amount = it.left) }).filter { it.amount > 0 }

fun takeAway(needed: List<Quantity>, there: List<Quantity>, gramsPerDl: Double?): List<Quantity> =
    leftOf(cover(needed, there, gramsPerDl))

internal fun quantityOf(amount: Double?, unit: String?): Quantity? = amount?.let { Quantity(it, unit) }

/** What there is of a thing in one place. */
data class AtHome(val level: StockLevel, val amounts: List<Quantity>)

val Stock.atHome: AtHome
    get() = AtHome(level, amounts)

private fun countedAtHome(stock: List<AtHome>, gramsPerDl: Double?): List<Quantity> =
    stock.filter { it.level == StockLevel.SOME }
        .flatMap { quantitiesUntidied(sums(it.amounts, gramsPerDl)) }
        .filter { it.amount > 0 }

private fun quantitiesUntidied(found: List<Sum>): List<Quantity> = found.map { Quantity(it.amount, it.unit) }

private fun isPlenty(stock: List<AtHome>): Boolean = stock.any { it.level == StockLevel.PLENTY }

data class ToBuy(val total: List<Quantity>, val toBuy: List<Quantity>, val enough: Boolean)

data class OnTheList(
    val parts: List<ItemPart>,
    val bought: List<Bought>,
    val stock: List<AtHome>,
    val gramsPerDl: Double?,
)

private data class LeftOfNeeds(val quantities: List<Quantity>, val covered: Boolean)

private fun leftOfNeeds(item: OnTheList, needs: List<ItemPart>): LeftOfNeeds {
    if (isPlenty(item.stock) || item.bought.any { it.amount == null }) return LeftOfNeeds(emptyList(), true)

    val bought = item.bought.mapNotNull { quantityOf(it.amount, it.unit) }.filter { it.amount > 0 }
    val there = bought + countedAtHome(item.stock, item.gramsPerDl)
    val needed = needs.mapNotNull { quantityOf(it.amount, it.unit) }
    if (needed.isEmpty()) return LeftOfNeeds(emptyList(), there.isNotEmpty())

    val quantities = takeAway(needed, there, item.gramsPerDl)

    return LeftOfNeeds(quantities, quantities.isEmpty())
}

fun whatToBuy(item: OnTheList): ToBuy {
    val isWritten = item.parts.any { it.kind == ItemPartKind.TOTAL }
    val (allNeeds, others) = item.parts.partition { it.kind == ItemPartKind.NEED }
    val needs = if (isWritten) emptyList() else allNeeds
    val left = leftOfNeeds(item, needs)

    return ToBuy(
        total = addUp((others + needs).mapNotNull { quantityOf(it.amount, it.unit) }, item.gramsPerDl),
        toBuy = addUp(others.mapNotNull { quantityOf(it.amount, it.unit) } + left.quantities, item.gramsPerDl),
        enough = needs.isNotEmpty() && others.isEmpty() && left.covered,
    )
}
