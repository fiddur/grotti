package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Place
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.isThere

/** A row of the pantry, as it is shown. */
sealed interface PantryRow {
    val key: String

    /** With an empty name it is the places without a room. */
    data class OfRoom(val room: String) : PantryRow {
        override val key = "room $room"
    }

    /** Null is what has no place. */
    data class OfPlace(val place: Place?, val count: Int, val isLast: Boolean) : PantryRow {
        override val key = "place ${place?.id}"
    }

    /** Where in a place, such as a box. What is in it is only listed when it [isOpen], and otherwise told by name. */
    data class OfSpot(
        val placeId: String,
        val spot: String,
        val names: List<String>,
        val isOpen: Boolean,
        val isLast: Boolean,
    ) : PantryRow {
        override val key = "spot $placeId ${nameKey(spot)}"
    }

    data class OfThing(
        val thing: Thing,
        val placeId: String?,
        val stock: Stock,
        val isLast: Boolean,
        val spot: String = "",
    ) : PantryRow {
        override val key = listOf("thing ${thing.id} $placeId", nameKey(spot)).filter { it.isNotEmpty() }.joinToString(" ")
    }

    /** What can be done with a spot that is open. */
    data class MoreInSpot(val placeId: String, val spot: String, val isLast: Boolean) : PantryRow {
        override val key = "more $placeId ${nameKey(spot)}"
    }
}

/** What is in a place, by where in it. First, with an empty name, is what is nowhere in particular there. */
fun <One> bySpot(all: List<One>, spots: List<String>, spotOf: (One) -> String): List<Pair<String, List<One>>> {
    val holding = all.map { it to spotsHolding(spotOf(it), spots) }
    val loose = holding.filter { (_, own) -> own.isEmpty() }.map { it.first }
    val spotted = spots.map { spot -> spot to holding.filter { (_, own) -> spot in own }.map { it.first } }

    return (listOf("" to loose) + spotted).filter { (_, held) -> held.isNotEmpty() }
}

/** The spots that someone has opened or folded, whatever they were from the beginning. */
fun spotKey(placeId: String, spot: String): String = "$placeId ${nameKey(spot)}"

private typealias RowInPlace = (isLast: Boolean) -> PantryRow

private class PlaceRows(private val pantry: ShownPantry, private val isOpen: (placeId: String, spot: String) -> Boolean) {
    private fun rowOf(thing: Thing, stock: Stock, spot: String = ""): RowInPlace =
        { isLast -> PantryRow.OfThing(thing, stock.placeId, stock, isLast, spot) }

    private fun rowsIn(placeId: String, spot: String, held: List<Pair<Thing, Stock>>): List<RowInPlace> {
        val opened = isOpen(placeId, spot)
        val head: RowInPlace = { PantryRow.OfSpot(placeId, spot, held.map { (thing) -> thing.name }, opened, it) }
        if (!opened) return listOf(head)

        return listOf(head) + held.map { (thing, stock) -> rowOf(thing, stock, spot) } +
            listOf { PantryRow.MoreInSpot(placeId, spot, it) }
    }

    /** With [only] some spots, nothing else in the place is told about. */
    fun of(place: Place?, there: List<Pair<Thing, Stock>>, only: List<String>?): List<PantryRow> {
        val spots = place?.let { pantry.spotsIn(it.id) }.orEmpty()
        val all = bySpot(there, spots) { (_, stock) -> stock.spot }
        val groups = only?.map { spot -> spot to all.toMap()[spot].orEmpty() } ?: all
        val rows = groups.flatMap { (spot, held) ->
            if (place == null || spot.isEmpty()) held.map { (thing, stock) -> rowOf(thing, stock) } else rowsIn(place.id, spot, held)
        }
        val count = groups.flatMap { it.second }.distinctBy { (thing) -> thing.id }.size

        return listOf(PantryRow.OfPlace(place, count, rows.isEmpty())) + rows.mapIndexed { at, row -> row(at == rows.lastIndex) }
    }
}

/**
 * A place that is there but empty is shown too, so that people know of it. What has no place comes last. Of the places in
 * [onlySpots] only those spots are shown, also the empty ones.
 */
fun ShownPantry.byPlace(
    onlySpots: Map<String, List<String>> = emptyMap(),
    isOpen: (placeId: String, spot: String) -> Boolean = { _, _ -> true },
    shown: (Place?) -> Boolean = { true },
): List<PantryRow> {
    val inPlace = things
        .flatMap { thing -> thing.stock.filter { it.isThere }.map { thing to it } }
        .groupBy { (_, stock) -> place(stock.placeId)?.id }
    val of = PlaceRows(this, isOpen)

    fun rowsOf(place: Place?) = of.of(place, inPlace[place?.id].orEmpty(), place?.let { onlySpots[it.id] })

    val rooms = places.filter(shown).groupBy { it.room }
    val hasRooms = places.any { it.room.isNotEmpty() }
    val placed = rooms.flatMap { (room, held) ->
        (if (hasRooms) listOf(PantryRow.OfRoom(room)) else emptyList()) + held.flatMap(::rowsOf)
    }

    return if (inPlace[null] == null || !shown(null)) placed else placed + rowsOf(null)
}

/** What is counted at a time when the place has spots, of the things with [ids]. */
fun ShownPantry.spotsToCount(placeId: String?, ids: List<String>): List<Pair<String, List<String>>> {
    val spots = spotsIn(placeId)

    return if (spots.isEmpty()) emptyList() else bySpot(ids, spots) { thing(it)?.spotIn(placeId).orEmpty() }
}

val ShownPantry.rooms: List<String>
    get() = places.map { it.room }.distinct()

fun ShownPantry.isInRoom(thing: Thing, room: String): Boolean = stockOf(thing).any { place(it.placeId)?.room == room }

/** In the order of the places, and within a place by where in it. Of a thing in several, the first place counts. */
fun ShownPantry.byWhere(things: List<Thing>, room: String?): List<Thing> {
    val order = places.filter { room == null || it.room == room }.mapIndexed { at, place -> place.id to at }.toMap()

    fun orderOf(stock: Stock): Int? = order[stock.placeId] ?: order.size.takeIf { room == null && stock.placeId == null }

    return things
        .map { thing ->
            val first = stockOf(thing).find { orderOf(it) != null }

            Triple(thing, first?.let(::orderOf) ?: (order.size + 1), first?.spot.orEmpty())
        }
        .sortedWith(compareBy<Triple<Thing, Int, String>> { it.second }.thenBy(bySpotName) { it.third })
        .map { it.first }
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
