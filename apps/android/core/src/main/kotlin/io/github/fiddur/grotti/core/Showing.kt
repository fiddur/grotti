package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.Measures
import io.github.fiddur.grotti.api.models.Quantity
import java.math.BigDecimal
import java.text.DecimalFormatSymbols
import java.util.Locale
import kotlin.math.abs
import kotlin.math.floor

/** [formFor] tells which form of a plural an amount takes, which only the phone knows for every language. */
data class Showing(val lang: Lang, val measures: Measures, val formFor: (Double) -> String = ::oneOrOther)

private val ranges = mapOf(
    "kg" to (1.0 to Double.POSITIVE_INFINITY),
    "hg" to (1.0 to 10.0),
    "g" to (0.0 to 1000.0),
    "l" to (1.0 to Double.POSITIVE_INFINITY),
    "dl" to (0.5 to 10.0),
    "msk" to (1.0 to 7.0),
    "tsk" to (0.5 to 7.0),
    "krm" to (0.0 to 7.0),
    "cl" to (1.0 to 100.0),
    "ml" to (0.0 to 1000.0),
)

private fun choicesFor(measures: Measures, kind: UnitKind): List<String> = when {
    kind == UnitKind.WEIGHT -> listOf("kg", "g")
    measures == Measures.METRIC -> listOf("l", "ml")
    else -> listOf("l", "dl", "msk", "tsk", "krm")
}

private const val CLOSE = 1e-6
private const val CLOSE_TO_FRACTION = 0.005

private val fractions = listOf(
    0.0 to "",
    1.0 / 8 to "⅛",
    1.0 / 4 to "¼",
    1.0 / 3 to "⅓",
    1.0 / 2 to "½",
    2.0 / 3 to "⅔",
    3.0 / 4 to "¾",
)

private val inFractions = setOf("krm", "tsk", "msk", "dl", "tsp", "tbsp", "cup")

private fun isDecimal(unit: MeasuringUnit?): Boolean =
    unit != null && unit.kind != UnitKind.COUNT && unit.id !in inFractions

private fun asFraction(amount: Double): String? {
    val whole = floor(amount + CLOSE)
    val part = fractions.firstOrNull { (size) -> abs(amount - whole - size) < CLOSE_TO_FRACTION }?.second
    if (part == null || (whole == 0.0 && part.isEmpty())) return null

    return if (whole == 0.0) part else plainNumber(whole) + part
}

private fun plainNumber(amount: Double): String =
    BigDecimal.valueOf(amount).stripTrailingZeros().toPlainString()

private fun rounded(amount: Double): Double = fixed(amount, if (amount >= 100) 0 else if (amount >= 10) 1 else 2)

private fun fits(amount: Double, id: String): Boolean {
    val (from, below) = ranges[id] ?: return true

    return rounded(amount) >= from && rounded(amount) < below
}

private fun isEasy(quantity: Quantity): Boolean =
    quantity.unit !in inFractions ||
        asFraction(quantity.amount) != null ||
        (quantity.unit == "dl" && tidy(quantity.amount * 10) % 1 == 0.0)

private fun inGoodUnit(amount: Double, unit: MeasuringUnit, measures: Measures): Quantity {
    val own = Quantity(amount, unit.id)
    if (unit.kind == UnitKind.COUNT || amount <= 0) return own

    val choices = choicesFor(measures, unit.kind)
    val isWell = fits(amount, unit.id) || (unit.id in inFractions && amount < 1 && asFraction(amount) != null)
    if (isWell && (measures != Measures.METRIC || unit.id in choices)) return own

    return choices.mapNotNull(::findUnit)
        .map { Quantity(amount * unit.gramsOrMl / it.gramsOrMl, it.id) }
        .firstOrNull { fits(it.amount, it.unit.orEmpty()) }
        ?.takeIf(::isEasy)
        ?: own
}

private fun asDecimal(amount: Double, lang: Lang): String {
    val locale = Locale.forLanguageTag(langNamed(lang.value).value)

    return plainNumber(rounded(amount)).replace('.', DecimalFormatSymbols.getInstance(locale).decimalSeparator)
}

fun showNumber(amount: Double, unit: String?, lang: Lang): String {
    val size = abs(amount)
    val text = asFraction(size).takeUnless { isDecimal(unit?.let(::findUnit)) } ?: asDecimal(size, lang)

    return if (amount < 0 && text != "0") "-$text" else text
}

fun showQuantity(quantity: Quantity, showing: Showing): String {
    val size = abs(quantity.amount)
    val known = quantity.unit?.let(::findUnit)
    val (amount, unit) = if (known == null) quantity.copy(amount = size) else inGoodUnit(size, known, showing.measures)
    val number = showNumber(if (quantity.amount < 0) -amount else amount, unit, showing.lang)

    return listOf(number, unitLabel(unit, rounded(amount), showing)).filter(String::isNotEmpty).joinToString(" ")
}

fun showQuantities(quantities: List<Quantity>, showing: Showing): String =
    quantities.joinToString(" + ") { showQuantity(it, showing) }
