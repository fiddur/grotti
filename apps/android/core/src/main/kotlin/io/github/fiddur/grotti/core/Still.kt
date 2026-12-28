package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item

const val STILL = 4000L

private const val ELSEWHERE = 1000L

/**
 * Keeps the rows of a list where they are while someone uses them. What is ticked or removed, by anyone, shows in its
 * place, and the rows only move when nobody has touched them for a while. The web has the same in lists/still.ts.
 */
class StillRows(private val now: () -> Long) {
    private var places: List<ListRow>? = null
    private var until = 0L
    private var freeUntil = 0L
    private var isDue = false

    private val isFree get() = isDue || now() < freeUntil

    fun show(next: List<ListRow>, items: List<Item>): List<ListRow> {
        val before = places
        if (before != null && hasLanded(before, next)) settle()
        if (before != null && left == 0L && !isFree && isMoved(before, next)) until = now() + STILL
        val rows = if (before != null && left > 0) before.inTheirPlaces(items) else next
        isDue = false
        places = rows

        return rows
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
