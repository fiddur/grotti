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

/** The rows that belong to another group in [next], or are gone from there. */
fun List<ListRow>.leavingFor(next: List<ListRow>): Set<String> {
    if (this === next) return emptySet()
    val stays = next.places().toSet()

    return places().filterNot(stays::contains).map { (_, key) -> key }.toSet()
}

fun hasSamePlaces(one: List<ListRow>, other: List<ListRow>): Boolean = one.places() == other.places()

private val outOfTheWay = setOf(ENOUGH_AT_HOME, NEXT_TIME, TICKED_OFF)

/** Whether anything is left to buy or to choose about, as far as the rows show it. */
fun List<ListRow>.hasAnyLeft(): Boolean = any { it is ListRow.OfItem && it.group !in outOfTheWay }

/**
 * Keeps the order that things had when a page opened, or when someone last sorted them. What comes later goes last.
 * [idsOf] is every id that a thing has had.
 */
class SameOrder<One>(private val idsOf: (One) -> List<String>) {
    private var places = emptyMap<String, Int>()
    private var sorted: Any? = null

    /** With another [sortedAs] than the last time, [all] is shown as it is. */
    fun of(all: List<One>, sortedAs: Any? = null): List<One> {
        val before = if (sortedAs == sorted) places else emptyMap()
        val now = all.sortedBy { one -> idsOf(one).mapNotNull(before::get).minOrNull() ?: before.size }
        places = now.flatMapIndexed { at, one -> idsOf(one).map { it to at } }.toMap()
        sorted = sortedAs

        return now
    }
}

/** Where something is on the screen, from the top of the list. */
data class Spot(val key: String, val top: Int, val height: Int)

/** Without those that lie under a heading that ends at [end], which stays at the top of the list. */
fun List<Spot>.below(end: Int): List<Spot> = filter { it.top + it.height > end }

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

    /** The same things in the same order, that may have been scrolled. What is under one that grew or shrank has moved. */
    fun lookAtHeights(before: List<Spot>, after: List<Spot>, far: Int) {
        val were = before.associate { it.key to it.height }
        var pushed = 0
        after.forEach { spot ->
            if (abs(pushed) > far) moved[spot.key] = now()
            pushed += spot.height - (were[spot.key] ?: spot.height)
        }
    }

    operator fun contains(key: String): Boolean = moved[key]?.let { it > now() - JUST_NOW } ?: false
}

data class Area(val left: Float, val top: Float, val right: Float, val bottom: Float) {
    fun has(x: Float, y: Float): Boolean = x >= left && x < right && y >= top && y < bottom
}

/** Where messages lie over the end of a page, and where they lay before one of them went away. */
class Lying(private val now: () -> Long) {
    private var area: Area? = null
    private var before: Area? = null
    private var leftAt = 0L

    /** They stand on the same line at the end, so what there are less of starts further down. */
    fun at(next: Area, far: Float) {
        area?.takeIf { it.bottom > it.top && next.top > it.top + far }?.let {
            before = it
            leftAt = now()
        }
        area = next
    }

    fun justLeft(x: Float, y: Float): Boolean =
        now() - leftAt < JUST_NOW && before?.has(x, y) == true && area?.has(x, y) != true
}
