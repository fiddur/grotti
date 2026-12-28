package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Place
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.Thing

/** A row of the pantry, as it is shown. */
sealed interface PantryRow {
    val key: String

    /** With an empty name it is the places without a room. */
    data class OfRoom(val room: String) : PantryRow {
        override val key = "room $room"
    }

    /** Null is what has no place. */
    data class OfPlace(val place: Place?, val count: Int) : PantryRow {
        override val key = "place ${place?.id}"
    }

    data class OfThing(val thing: Thing, val placeId: String?, val stock: Stock, val isLast: Boolean) : PantryRow {
        override val key = "thing ${thing.id} $placeId"
    }
}

/** A place that is there but empty is shown too, so that people know of it. What has no place comes last. */
fun ShownPantry.byPlace(shown: (Place?) -> Boolean = { true }): List<PantryRow> {
    val inPlace = things
        .flatMap { thing -> thing.stock.filter { it.isAtHome }.map { thing to it } }
        .groupBy { (_, stock) -> place(stock.placeId)?.id }

    fun rowsOf(place: Place?): List<PantryRow> {
        val there = inPlace[place?.id].orEmpty()
        val rows = there.mapIndexed { at, (thing, stock) ->
            PantryRow.OfThing(thing, stock.placeId, stock, isLast = at == there.lastIndex)
        }

        return listOf(PantryRow.OfPlace(place, there.size)) + rows
    }

    val rooms = places.filter(shown).groupBy { it.room }
    val hasRooms = places.any { it.room.isNotEmpty() }
    val placed = rooms.flatMap { (room, held) ->
        (if (hasRooms) listOf(PantryRow.OfRoom(room)) else emptyList()) + held.flatMap(::rowsOf)
    }

    return if (inPlace[null] == null || !shown(null)) placed else placed + rowsOf(null)
}

/** What is called something like that, or is told about in its note. */
fun ShownPantry.thingsLike(wanted: String): List<Thing> = things.filter { thing ->
    (thing.namesBeside + thing.name + thing.note).any { isNamed(it, wanted) }
}

fun ShownPantry.placesLike(wanted: String): List<Place> =
    places.filter { isNamed(it.name, wanted) || isNamed(it.room, wanted) }

/**
 * A row keeps its key when what it is about turns out to have another id, since someone else had added the same. What is
 * being written there then stays.
 */
class RowKeys {
    private val first = mutableMapOf<String, String>()

    /** For all rows at once, each with its id first. Two things that were taken for the same get a key each. */
    fun of(rows: List<List<String>>): List<String> {
        val taken = mutableSetOf<String>()

        return rows.map { ids ->
            val spare = generateSequence(ids.first()) { "$it'" }
            val key = (ids.mapNotNull(first::get).asSequence() + spare).first(taken::add)
            ids.forEach { first[it] = key }
            key
        }
    }
}
