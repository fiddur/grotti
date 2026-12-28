package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.AtHomeForItem
import io.github.fiddur.grotti.core.merge.toBuyWith

/** A row on a list or in the pantry, by what tells whether another one is the same thing. */
data class ToMerge(val id: String, val name: String, val otherNames: List<String> = emptyList(), val sectionId: String? = null)

fun Item.toMerge() = ToMerge(id, name, sectionId = sectionId)

fun Thing.toMerge() = ToMerge(id, name, namesBeside, sectionId)

const val MOST_WITHOUT_SEARCH = 6
private const val LEAST_ALIKE = 3

private val ToMerge.keys: List<String>
    get() = (listOf(name) + otherNames).map(::nameKey)

private fun longestInBoth(one: String, other: String): Int = one.indices.fold(0) { longest, from ->
    (longest + 1..one.length - from).takeWhile { one.substring(from, from + it) in other }.lastOrNull() ?: longest
}

private fun likeness(one: ToMerge, other: ToMerge): Int =
    one.keys.maxOf { name -> other.keys.maxOf { longestInBoth(name, it) } }.takeIf { it >= LEAST_ALIKE } ?: 0

/** What has any name with [search] in it, with the names that have most in common with [one] first. */
fun alike(all: List<ToMerge>, one: ToMerge, search: String): List<ToMerge> {
    val wanted = nameKey(search)

    return all
        .filter { other -> other.id != one.id && other.keys.any { wanted in it } }
        .sortedWith(
            compareByDescending<ToMerge> { likeness(one, it) }
                .thenBy { it.sectionId != one.sectionId }
                .thenBy(byAlphabet) { it.name },
        )
}

/** Something that is ticked is not merged with something that is left to buy. */
fun ShownList.mergeable(item: Item): List<Item> = items.filter { it.isTicked == item.isTicked }

/** Two rows that become one, and whether they become the same thing in the pantry too. */
data class Both<One>(val kept: One, val gone: One, val remembers: Boolean)

/** What is left to buy of both. Nobody who sees no pantry can tell when an app needs one of them. */
fun leftOf(both: Both<Item>, pantry: Things?): List<Quantity> {
    val (kept, gone, remembers) = both
    if (pantry == null && (kept.parts + gone.parts).any { it.kind == ItemPartKind.NEED }) return emptyList()
    val things = listOf(kept, gone).mapNotNull { item -> item.thingId?.let { pantry?.withId(it) } }.distinctBy { it.id }
    val home = if (remembers) things else things.take(1)

    return kept.toBuyWith(
        gone,
        AtHomeForItem(home.flatMap { it.stock }.map { it.atHome }, home.firstNotNullOfOrNull { it.gramsPerDl }),
    )
}

/** What there is at home of both. */
fun Thing.inTotalWith(other: Thing): AtHome =
    copy(stock = stock + other.stock, gramsPerDl = gramsPerDl ?: other.gramsPerDl).inTotal()

/** At least one of them is in the pantry, and they are not the same thing there. */
fun Things.canRemember(one: Item, other: Item): Boolean {
    fun inPantry(item: Item): String? = item.thingId?.let(::withId)?.id

    return inPantry(one) != inPantry(other)
}
