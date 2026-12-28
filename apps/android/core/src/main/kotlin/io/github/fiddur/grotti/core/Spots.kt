package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Thing

private val pieces = Regex("[0-9]+|[^0-9]+")

private fun isNumber(piece: String): Boolean = piece.first() in '0'..'9'

private fun compareNumbers(one: String, other: String): Int {
    val (first, second) = listOf(one, other).map { it.trimStart('0').ifEmpty { "0" } }

    return compareValuesBy(first, second, { it.length }, { it })
}

private fun comparePieces(one: String, other: String): Int =
    if (isNumber(one) && isNumber(other)) compareNumbers(one, other) else byAlphabet.compare(one, other)

/** Spots within a place in the order they are looked for, where 2 comes before 10. */
val bySpotName: Comparator<String> = Comparator { one, other ->
    val (first, second) = listOf(one, other).map { nameKey(it) }
    val (firsts, seconds) = listOf(first, second).map { key -> pieces.findAll(key).map { it.value }.toList() }

    firsts.zip(seconds, ::comparePieces).find { it != 0 }
        ?: (firsts.size - seconds.size).takeIf { it != 0 }
        ?: first.compareTo(second)
}

private fun partsOf(spot: String): List<String> = spot.split(',').map { it.trim() }.filter { it.isNotEmpty() }

private fun isSeveral(spot: String, keys: Set<String>): Boolean {
    val parts = partsOf(spot)

    return parts.size > 1 && parts.all { nameKey(it) in keys }
}

private fun mostWritten(spellings: List<String>): String =
    spellings.groupingBy { it }.eachCount().entries
        .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key })
        .first().key

/** The spots that have been written, each once. "A, B" is none of its own when both A and B are. */
fun spotsOf(written: List<String>): List<String> {
    val spots = written.map { it.trim() }.filter { it.isNotEmpty() }
    val keys = spots.map(::nameKey).toSet()

    return spots.filterNot { isSeveral(it, keys) }.groupBy(::nameKey).values.map(::mostWritten).sortedWith(bySpotName)
}

/** Which of [spots] something is in, when someone has [written] where it is. */
fun spotsHolding(written: String, spots: List<String>): List<String> {
    val known = spots.associateBy(::nameKey)
    val own = known[nameKey(written)]

    return when {
        own != null -> listOf(own)
        isSeveral(written, known.keys) -> partsOf(written).mapNotNull { known[nameKey(it)] }.distinct()
        else -> emptyList()
    }
}

fun ShownPantry.spotsIn(placeId: String?): List<String> = spotsOf(things.mapNotNull { it.stockAt(placeId)?.spot })

fun Thing.spotIn(placeId: String?): String = stockAt(placeId)?.spot.orEmpty()

fun isSameSpot(one: String, other: String): Boolean = nameKey(one) == nameKey(other)

/** The spot to write when something was seen in [seenIn], or null when it is known to be there, perhaps among others. */
fun ShownPantry.spotToWrite(thing: Thing?, placeId: String?, seenIn: String): String? {
    val holding = spotsHolding(thing?.spotIn(placeId).orEmpty(), spotsIn(placeId))

    return seenIn.takeIf { it.isNotEmpty() && holding.none { one -> isSameSpot(one, it) } }
}

/** The spots that are called something like that, alone or after the name of their place. */
fun ShownPantry.spotsLike(wanted: String): Map<String, List<String>> =
    places.associate { place ->
        place.id to spotsIn(place.id).filter { isNamed(it, wanted) || isNamed("${place.name} $it", wanted) }
    }.filterValues { it.isNotEmpty() }
