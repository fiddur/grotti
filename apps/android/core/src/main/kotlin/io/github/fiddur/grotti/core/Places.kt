package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.core.merge.hasId
import kotlin.math.abs

/** What someone removes stays in its row until the rows are let go, but there is nothing to do with it. */
fun List<ListRow>.inTheirPlaces(items: List<Item>): List<ListRow> {
    val all = filterIsInstance<ListRow.OfItem>()
    val now = items.associateBy { item -> all.find { it.item.id == item.id } ?: all.find { item.hasId(it.item.id) } }

    return map { row ->
        when (row) {
            is ListRow.Heading -> row
            is ListRow.OfItem -> now[row]?.let { row.copy(item = it, isGone = false) } ?: row.copy(isGone = true)
        }
    }
}

private fun List<ListRow>.places(): List<Pair<String, String>> =
    filterIsInstance<ListRow.OfItem>().map { it.group to it.key }

/** Whether a row that was there has another place among the others, or none. */
fun isMoved(before: List<ListRow>, after: List<ListRow>): Boolean {
    val were = before.places()

    return after.places().filter(were.toSet()::contains) != were
}

fun hasSamePlaces(one: List<ListRow>, other: List<ListRow>): Boolean = one.places() == other.places()

private fun List<ListRow>.landed(): List<String> =
    filterIsInstance<ListRow.OfItem>().filter { it.group == JUST_ADDED }.map { it.key }

/** Whether something was just added, also when it was on the list already. It is then at the top. */
fun hasLanded(before: List<ListRow>, after: List<ListRow>): Boolean {
    val were = before.landed()
    val now = after.landed()
    val last = now.firstOrNull() ?: return false

    return last !in were || (last != were.first() && were.first() in now)
}

/** Whether anything is left to buy or to choose about, as far as the rows show it. */
fun List<ListRow>.hasAnyLeft(): Boolean = any { it is ListRow.OfItem && it.group != ENOUGH_AT_HOME && it.group != TICKED_OFF }

/** Keeps the order that things had when a page opened. What comes later goes last. */
class SameOrder {
    private var before = emptyList<Item>()

    fun of(items: List<Item>): List<Item> {
        val places = before.withIndex()
        before = items.sortedBy { item -> places.find { (_, one) -> item.hasId(one.id) }?.index ?: before.size }

        return before
    }
}

/** Where something is on the screen, from the top of the list. */
data class Spot(val key: String, val top: Int, val height: Int)

/** Which row to put how far down. */
data class KeptRow(val at: Int, val top: Int)

/**
 * What stays where it is on the screen when the rows move: the row nearest to where someone touched last, or else the
 * first one in sight, that is still in its group.
 */
fun rowToKeep(seen: List<Spot>, before: List<ListRow>, after: List<ListRow>, touchedAt: Int?): KeptRow? {
    val groups = before.associate { it.key to it.group }
    val places = after.withIndex().associate { (at, row) -> row.key to row.group to at }
    val rows = seen.filter { it.key in groups }
    val nearest = if (touchedAt == null) rows else rows.sortedBy { abs(it.top - touchedAt) }

    return nearest.firstNotNullOfOrNull { spot ->
        places[spot.key to groups[spot.key]]?.let { KeptRow(it, spot.top) }
    } ?: rows.firstOrNull()?.takeIf { after.isNotEmpty() }?.let { first ->
        KeptRow(minOf(before.indexOfFirst { it.key == first.key }, after.lastIndex), first.top)
    }
}

const val JUST_NOW = 500L

/** What has just come to another place, where a finger may be on its way to what was there before. */
class JustMoved(private val now: () -> Long) {
    private val moved = mutableMapOf<String, Long>()

    fun look(before: List<Spot>, after: List<Spot>, far: Int) {
        val were = before.associate { it.key to it.top }
        moved.values.removeAll { it <= now() - JUST_NOW }
        after.filter { spot -> were[spot.key]?.let { abs(it - spot.top) > far } ?: true }.forEach { moved[it.key] = now() }
    }

    operator fun contains(key: String): Boolean = moved[key]?.let { it > now() - JUST_NOW } ?: false
}
