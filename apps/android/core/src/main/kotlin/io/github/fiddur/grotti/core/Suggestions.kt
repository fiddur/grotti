package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Suggestion
import kotlin.math.roundToInt

const val MOST_SUGGESTIONS = 6

private val notInWords = Regex("[^\\p{L}\\p{N}]+")

/** Whether [wanted] is how [name], or a word in it, starts. */
fun isNamed(name: String, wanted: String): Boolean {
    val lookedFor = nameKey(wanted).split(notInWords).joinToString(" ")
    val words = nameKey(name).split(notInWords)

    return words.indices.any { words.drop(it).joinToString(" ").startsWith(lookedFor) }
}

private fun justNamed(name: String, itemId: String?) = Suggestion(name, null, itemId, emptyList(), null, null, emptyList())

/** What this phone knows by itself: what is on the list, and what has been bought from it. */
fun ShownList.known(wanted: String): List<Suggestion> {
    if (nameKey(wanted).isEmpty()) return emptyList()
    val onList = items.map { justNamed(it.name, it.id) }
    val names = onList.map { nameKey(it.name) }.toSet()
    val before = boughtBefore.filter { nameKey(it) !in names }.map { justNamed(it, null) }

    return (onList + before).filter { isNamed(it.name, wanted) }.take(MOST_SUGGESTIONS)
}

/** What the server answered when it was asked for [wanted]. */
data class Suggested(val wanted: String, val things: List<Suggestion>)

/**
 * What fits [q], where [later] came when [first] was shown already. [same] came later too and is called just what was
 * written, so it is shown in the row of that.
 */
data class Matching(
    val q: String,
    val first: List<Suggestion>,
    val later: List<Suggestion> = emptyList(),
    val same: Suggestion? = null,
)

/**
 * The server knows more about each thing, so what it says goes first. It also finds things by other names that they
 * have, so its answer is only narrowed down here while the next one is on its way. When it answers after something was
 * shown for the same text, what is new goes last, so that nothing moves under a finger.
 */
fun ShownList.matching(wanted: String, asked: Suggested?, before: Matching? = null): Matching {
    val q = nameKey(wanted)
    if (q.isEmpty()) return Matching(q, emptyList())
    val still = asked?.things.orEmpty().filter { asked?.wanted == q || isNamed(it.name, q) }
    val names = still.map { nameKey(it.name) }.toSet()
    val known = still + known(wanted).filter { nameKey(it.name) !in names }
    if (before?.q != q) return Matching(q, known.take(MOST_SUGGESTIONS))

    val now = known.associateBy { nameKey(it.name) }
    fun List<Suggestion>.asKnownNow() = map { now[nameKey(it.name)] ?: it }
    val there = (before.first + before.later).map { nameKey(it.name) }.toSet() + q
    val more = known.filter { nameKey(it.name) !in there }

    return Matching(
        q,
        before.first.asKnownNow(),
        (before.later.asKnownNow() + more).take(MOST_SUGGESTIONS - before.first.size),
        now[q].takeIf { before.first.none { nameKey(it.name) == q } },
    )
}

fun ShownList.itemOf(known: Suggestion) = items.find {
    nameKey(it.name) == nameKey(known.name) || (known.thingId != null && it.thingId == known.thingId)
}

/** All of [before] stay until each of them is on the list, so that nobody adds the next one by mistake. */
fun ShownList.oftenBought(fromServer: List<Suggestion>, before: List<Suggestion> = emptyList()): List<Suggestion> =
    if (before.any { itemOf(it) == null }) {
        before
    } else {
        fromServer.filter { it.itemId == null && itemOf(it) == null }.take(MOST_SUGGESTIONS)
    }

sealed interface HowOften {
    data object EveryDay : HowOften

    data object EveryOtherDay : HowOften

    data class Days(val count: Int) : HowOften

    data object EveryWeek : HowOften

    data object EveryOtherWeek : HowOften

    data class Weeks(val count: Int) : HowOften
}

private const val DAYS_IN_WEEK = 7

fun howOften(days: Double): HowOften {
    val weeks = (days / DAYS_IN_WEEK).roundToInt()

    return when {
        days < 1.5 -> HowOften.EveryDay
        days < 2.5 -> HowOften.EveryOtherDay
        days < 5 -> HowOften.Days(days.roundToInt())
        weeks < 2 -> HowOften.EveryWeek
        weeks == 2 -> HowOften.EveryOtherWeek
        else -> HowOften.Weeks(weeks)
    }
}
