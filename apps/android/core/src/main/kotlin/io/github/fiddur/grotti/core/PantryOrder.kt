package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.isThere

fun Thing.ids(): List<String> = listOf(id) + alsoIds

/**
 * Keeps the things of the pantry in the order they had when it was opened, searched or sorted. What somebody else puts
 * there goes last among what it stands with, and what someone puts there themself is sorted in when it has come.
 */
class PantryOrder {
    private val waiting = mutableListOf<Pair<String, String?>>()
    private var timesSorted = 0
    private val all = SameOrder(Thing::ids)
    private val within = mutableMapOf<String, SameOrder<PantryRow.OfThing>>()

    fun puts(thingId: String, placeId: String?) {
        waiting += thingId to placeId
    }

    /** Whether something has come that someone has put there themself since the last time. */
    private fun hasCome(shown: ShownPantry): Boolean =
        waiting.removeAll { (id, placeId) -> shown.thing(id)?.stockAt(placeId)?.isThere == true }

    fun of(shown: ShownPantry, things: List<Thing>, rows: List<PantryRow>, sortedAs: Any?): Pair<List<Thing>, List<PantryRow>> {
        if (hasCome(shown)) timesSorted += 1
        val sorted = sortedAs to timesSorted

        return all.of(things, sorted) to inOrder(rows, sorted)
    }

    private fun inOrder(rows: List<PantryRow>, sorted: Any): List<PantryRow> {
        val heads = rows.runningFold("") { head, row -> if (row is PantryRow.OfThing) head else row.key }.drop(1)
        val held = rows.zip(heads)
            .mapNotNull { (row, head) -> (row as? PantryRow.OfThing)?.let { head to it } }
            .groupBy({ it.first }, { it.second })
        within.keys.retainAll(held.keys)
        val next = held.mapValues { (head, things) ->
            within.getOrPut(head) { SameOrder { it.thing.ids() } }.of(things, sorted)
                .mapIndexed { at, row -> row.copy(isLast = things[at].isLast) }
                .iterator()
        }

        return rows.zip(heads).map { (row, head) -> if (row is PantryRow.OfThing) next.getValue(head).next() else row }
    }
}
