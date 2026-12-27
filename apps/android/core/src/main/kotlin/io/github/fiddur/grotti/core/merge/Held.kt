package io.github.fiddur.grotti.core.merge

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Kept
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.Touch
import io.github.fiddur.grotti.core.isSamePersonAs
import java.time.OffsetDateTime

// The same as packages/shared/src/merge/held.ts. docs/MERGING.md tells the rules, and the files in merge-cases/ hold
// both to them.

/** Who made a change, when, and the last change that they had seen. */
data class Made(val seq: Long, val seen: Long, val by: Author, val at: String)

internal val Removal.made: Made
    get() = Made(seq, seen, by, at)

/** What was done to an item or a thing, as far as it matters for what is taken away. */
internal data class Held(
    val touches: List<Touch>,
    val removals: List<Removal>,
    val kept: Kept? = null,
    val removed: Removal? = null,
)

/** When fields were last written, and the last change to what has them. */
internal data class Fields(val seq: Long, val written: Map<String, String>)

internal fun compareTimes(one: String, other: String): Int = millisOf(one).compareTo(millisOf(other))

private fun millisOf(time: String): Long = OffsetDateTime.parse(time).toInstant().toEpochMilli()

private val lastRemoval =
    Comparator<Removal> { one, other -> compareTimes(one.at, other.at) }.thenComparing { it.by.id }

private val touchOrder = Comparator<Touch> { one, other -> compareTimes(one.at, other.at) }
    .thenComparing { it.by.id }
    .thenComparing { it.placeId.orEmpty() }
    .thenComparing { it.seq }

internal fun <One> List<One>.inOrder(at: (One) -> String, id: (One) -> String): List<One> =
    sortedWith(Comparator<One> { one, other -> compareTimes(at(one), at(other)) }.thenComparing { id(it) })

internal fun Made.knows(seq: Long, by: Author, at: String): Boolean =
    seq <= seen || (this.by.isSamePersonAs(by) && compareTimes(at, this.at) <= 0)

internal fun Made.knows(removal: Removal): Boolean = knows(removal.seq, removal.by, removal.at)

/** If this goes before what was written at [writtenAt], when the last change there was [seq]. */
internal fun Made.winsOver(seq: Long, writtenAt: String, value: Any?, current: Any?): Boolean {
    val later = compareTimes(at, writtenAt)

    return when {
        later != 0 -> later > 0
        seq <= seen -> true
        else -> jsonText(value) > jsonText(current)
    }
}

internal fun Fields.mayWrite(made: Made, field: String, value: Any?, current: Any?): Boolean {
    val at = written[field] ?: return true

    return made.winsOver(seq, at, value, current)
}

private val inPlace = setOf(Deed.COUNTED, Deed.PUT_AWAY, Deed.MOVED, Deed.KEPT_THERE)

private val Touch.isInPlace: Boolean
    get() = did in inPlace

private val Touch.scope: String
    get() = if (isInPlace) "in ${placeId.orEmpty()}" else ""

private fun Touch.isFollowedBy(other: Touch): Boolean =
    seq < other.seq && compareTimes(at, other.at) <= 0 && scope == other.scope && by.isSamePersonAs(other.by)

private val Removal.isWhole: Boolean
    get() = did != Deed.USED_UP

private fun Removal.covers(touch: Touch): Boolean = isWhole || (touch.isInPlace && placeId == touch.placeId)

private fun Removal.hasSameScope(other: Removal): Boolean = isWhole == other.isWhole && placeId == other.placeId

private fun Held.clashingWith(removal: Removal): List<Touch> = touches.filter { touch ->
    !removal.made.knows(touch.seq, touch.by, touch.at) &&
        removal.covers(touch) &&
        (removal.isWhole || compareTimes(touch.at, removal.at) <= 0)
}

private fun lastOfEach(touches: List<Touch>): List<Touch> = touches.filterIndexed { at, touch ->
    touches.drop(at + 1).none { it.scope == touch.scope && it.by.isSamePersonAs(touch.by) }
}

private fun lastOf(removals: List<Removal>): Removal? = removals.sortedWith(lastRemoval).lastOrNull()

private fun Held.isUnhindered(removal: Removal): Boolean = clashingWith(removal).isEmpty()

private fun Held.inForce(among: List<Removal>): Removal? = if (among.any(::isUnhindered)) lastOf(among) else null

private fun Held.isInForce(removal: Removal): Boolean = inForce(removals.filter(removal::hasSameScope)) != null

internal fun Held.usedUpIn(placeId: String?): Removal? =
    inForce(removals.filter { !it.isWhole && it.placeId == placeId })

internal fun removalOf(made: Made, did: Deed, placeId: String? = null) =
    Removal(made.seq, made.seen, made.by, made.at, did, placeId)

internal fun touchOf(
    made: Made,
    did: Deed,
    amount: Double? = null,
    unit: String? = null,
    text: String? = null,
    placeId: String? = null,
) = Touch(made.seq, made.by, made.at, did, amount, unit, text, placeId)

private fun Held.heldBack(): Removal? {
    val waiting = removals.filterNot(::isInForce)

    return lastOf(waiting.filter { it.isWhole }.ifEmpty { waiting })
}

private fun Held.marked(): Held {
    val removed = inForce(removals.filter { it.isWhole })
    val removal = if (removed == null) heldBack() else null

    return copy(removed = removed, kept = removal?.let { Kept(it, lastOfEach(clashingWith(it))) })
}

private fun Held.isSettledBy(made: Made, removal: Removal): Boolean = when {
    !made.knows(removal) -> false
    removal.seq > made.seen -> removal.isWhole
    else -> removals.any { it.hasSameScope(removal) && made.knows(it) && isUnhindered(it) }
}

internal fun Held.withTouch(made: Made, touch: Touch): Held {
    val others = touches.filter { it.isInPlace || !it.isFollowedBy(touch) }

    return copy(
        touches = (others + touch).sortedWith(touchOrder),
        removals = removals.filter { !it.covers(touch) || !isSettledBy(made, it) },
    ).marked()
}

private fun Held.isRegretted(removal: Removal): Boolean =
    removal.isWhole && touches.any { it.by.isSamePersonAs(removal.by) && compareTimes(it.at, removal.at) > 0 }

internal fun Held.withRemoval(removal: Removal): Held {
    if (isRegretted(removal)) return this

    val unknown = removals.filter { !it.hasSameScope(removal) || it.seq > removal.seen }

    return copy(removals = (unknown + removal).sortedWith(lastRemoval)).marked()
}

private fun Held.withoutKnown(made: Made, isMeant: (Removal) -> Boolean): Held =
    copy(removals = removals.filter { !isMeant(it) || !made.knows(it) }).marked()

internal fun Held.withKept(made: Made): Held =
    withTouch(made, touchOf(made, Deed.KEPT)).withoutKnown(made) { it.isWhole }

internal fun Held.withPlaceKept(made: Made, placeId: String?): Held =
    withTouch(made, touchOf(made, Deed.KEPT_THERE, placeId = placeId))
        .withoutKnown(made) { !it.isWhole && it.placeId == placeId }

internal fun Held.withCounts(countedAt: (placeId: String?) -> String?): Held {
    fun isBeforeCount(placeId: String?, at: String) = countedAt(placeId)?.let { compareTimes(at, it) < 0 } ?: false

    return copy(
        touches = touches.filter { touch ->
            !touch.isInPlace || !isBeforeCount(touch.placeId, touch.at) || touches.none(touch::isFollowedBy)
        },
        removals = removals.filter { it.isWhole || !isBeforeCount(it.placeId, it.at) },
    ).marked()
}

internal fun Held.withoutPlace(placeId: String): Held = copy(
    touches = touches.filter { it.placeId != placeId },
    removals = removals.filter { it.placeId != placeId },
).marked()

internal fun Held.withoutText(seq: Long): Held =
    copy(touches = touches.map { if (it.seq == seq) it.copy(text = null) else it }).marked()
