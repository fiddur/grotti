package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.core.merge.hasId

const val STILL = 4000L

private const val ELSEWHERE = 1000L

/**
 * The rows as they are to be shown now, whether something was just added, also when it was on the list already, and whether
 * the person has just started to shop or is done. The rows with keys in [leaving] only wait in their places, and go
 * elsewhere when nobody has touched the rows for a while.
 */
data class RowsNow(
    val rows: List<ListRow>,
    val hasLanded: Boolean,
    val hasTurned: Boolean = false,
    val leaving: Set<String> = emptySet(),
)

/**
 * Keeps the rows of a list where they are while someone uses them. What is ticked or removed, by anyone, shows in its
 * place, and the rows only move when nobody has touched them for a while. The web has the same in lists/still.ts.
 */
class StillRows(private val now: () -> Long) {
    private var places: List<ListRow>? = null
    private var landed = emptyList<String>()
    private var beganAt: String? = null
    private var until = 0L
    private var freeUntil = 0L
    private var isDue = false

    private val isFree get() = isDue || now() < freeUntil

    /** An id in [added] is there a moment before what was added is among the [items]. */
    fun show(
        next: List<ListRow>,
        items: List<Item>,
        added: List<String> = emptyList(),
        shoppingSince: String? = null,
    ): RowsNow {
        val before = places
        val there = added.filter { id -> id in landed || items.any { it.hasId(id) } }
        val hasLanded = before != null && !landed.containsAll(there)
        val hasTurned = before != null && shoppingSince != beganAt
        landed = there
        beganAt = shoppingSince
        if (hasLanded || hasTurned) settle()
        if (before != null && left == 0L && !isFree && isMoved(before, next)) until = now() + STILL
        val rows = if (before != null && left > 0) before.inTheirPlaces(items) else next
        isDue = false
        places = rows

        return RowsNow(rows, hasLanded, hasTurned, rows.leavingFor(next))
    }

    fun touch() {
        until = now() + STILL
        freeUntil = 0
    }

    fun scroll() {
        if (!isFree) until = now() + STILL
    }

    /** For how long the rows stay, if nobody touches them again. */
    val left: Long get() = maxOf(until - now(), 0)

    fun settle() {
        until = 0
        isDue = true
    }

    /** What someone does beside the rows shows at once. */
    fun leave() {
        until = 0
        freeUntil = now() + ELSEWHERE
    }
}
