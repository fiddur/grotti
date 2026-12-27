package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Quantity

// The same as packages/shared/src/written.ts. amount-cases/read.json and read-quantity.json hold both to it.

private val glyphs = mapOf("½" to 1.0 / 2, "⅓" to 1.0 / 3, "⅔" to 2.0 / 3, "¼" to 1.0 / 4, "¾" to 3.0 / 4, "⅛" to 1.0 / 8)
private val GLYPHS = glyphs.keys.joinToString("")
private val NUMBER =
    "[0-9]+/[0-9]+|(?:[0-9]{1,3}(?: [0-9]{3})+|[0-9]+)(?:[.,][0-9]+)?(?: ?[$GLYPHS]| [0-9]+/[0-9]+)?|[$GLYPHS]"

private val start = Regex(
    "^(?:(?:ca\\.?|cirka|about) )?($NUMBER)(?: ?(-|–|—|to|till) ?($NUMBER))?( ?)",
    RegexOption.IGNORE_CASE,
)
private val number = Regex("^(?:$NUMBER)$")
private val whole = Regex("^([0-9 ]*[0-9](?:[.,][0-9]+)?)?(?: ?([$GLYPHS])| ([0-9]+/[0-9]+))?$")
private val firstWords = listOf(Regex("^([^ ]+ [^ ]+)(?: (.*))?$"), Regex("^([^ ]+)(?: (.*))?$"))
private val of = Regex("^of (?=.)", RegexOption.IGNORE_CASE)
private val times = Regex("^[x×] (.+)$", RegexOption.IGNORE_CASE)
private val startsName = Regex("^[\\p{L}\"'(]")
private val startsUnit = Regex("^\\p{L}")

private const val LARGEST = 1_000_000.0
private const val LARGEST_PART = 16
private const val LONGEST_UNIT = 40

private fun MatchResult.group(number: Int): String? = groups[number]?.value

private fun partOf(text: String): Double? {
    val (over, under) = text.replaceFirst(',', '.').split('/').let { it[0].toDouble() to it.getOrNull(1)?.toDouble() }
    if (under == null) return over

    return if (over < under && under <= LARGEST_PART) over / under else null
}

fun readNumber(text: String): Double? {
    val line = oneLine(text)
    if (!number.matches(line)) return null
    val found = whole.find(line) ?: return partOf(line)
    val before = partOf(found.group(1)?.replace(" ", "") ?: "0") ?: return null
    val part = found.group(3)?.let { partOf(it) ?: return null } ?: 0.0

    return before + (glyphs[found.group(2)] ?: 0.0) + part
}

private data class Started(val amount: Double, val rest: String, val isApart: Boolean)

private fun highest(low: Double, between: String?, high: Double): Double =
    if (between == "-" && low % 1 == 0.0 && low > 0 && high < 1) low + high else maxOf(low, high)

private fun readStart(line: String): Started? {
    val found = start.find(line) ?: return null
    val from = readNumber(found.group(1) ?: return null) ?: return null
    val to = found.group(3)?.let { readNumber(it) ?: return null } ?: from
    val amount = highest(from, found.group(2), to)
    if (amount > LARGEST) return null

    return Started(amount, line.drop(found.value.length), isApart = found.group(4) != "")
}

/** What someone wrote to put on a list. */
data class WrittenItem(val name: String, val amount: Double?, val unit: String?)

private fun unitFirst(text: String, amount: Double): WrittenItem? = firstWords.firstNotNullOfOrNull { shape ->
    val found = shape.find(text)
    val name = found?.group(2).orEmpty()
    val unit = found?.group(1)?.let(::findUnit)

    if (unit == null || (name.isEmpty() && unit.kind == UnitKind.COUNT)) {
        null
    } else {
        WrittenItem(name.replace(of, ""), amount, unit.id)
    }
}

fun readItem(text: String): WrittenItem {
    val line = oneLine(text)
    val only = WrittenItem(line, null, null)
    val (amount, rest, isApart) = readStart(line) ?: return only

    return unitFirst(rest, amount)
        ?: times.find(rest)?.group(1)?.let { WrittenItem(it, amount, null) }
        ?: if (isApart && startsName.containsMatchIn(rest)) WrittenItem(rest, amount, null) else only
}

fun readQuantity(text: String): Quantity? {
    val (amount, rest, isApart) = readStart(oneLine(text)) ?: return null
    if (rest.isEmpty()) return Quantity(amount, null)
    findUnit(rest)?.let { return Quantity(amount, it.id) }

    return if (isApart && startsUnit.containsMatchIn(rest) && rest.length <= LONGEST_UNIT) {
        Quantity(amount, rest)
    } else {
        null
    }
}
