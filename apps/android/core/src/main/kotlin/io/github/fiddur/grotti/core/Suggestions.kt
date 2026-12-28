package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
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
    val onList = items.map { justNamed(it.name, it.id) }.distinctBy { nameKey(it.name) }
    val names = onList.map { nameKey(it.name) }.toSet()
    val before = boughtBefore.filter { nameKey(it) !in names }.map { justNamed(it, null) }

    return (onList + before).filter { isNamed(it.name, wanted) }.take(MOST_SUGGESTIONS)
}

/** What the server answered when it was asked for [wanted]. */
data class Suggested(val wanted: String, val things: List<Suggestion>)

/** What fits [q]. What is called just that is [same], and stands first, in the row of what was written. */
data class Matching(val q: String, val same: Suggestion?, val others: List<Suggestion>)

/**
 * The server knows more about each thing, so what it says goes first. It also finds things by other names that they
 * have, so its answer is only narrowed down here while the next one is on its way. When it answers after something was
 * shown for the same text, what is new goes last, so that nothing moves under a finger.
 */
fun ShownList.matching(wanted: String, asked: Suggested?, before: Matching? = null): Matching {
    val q = nameKey(wanted)
    if (q.isEmpty()) return Matching(q, null, emptyList())
    val still = asked?.things.orEmpty().filter { asked?.wanted == q || isNamed(it.name, q) }
    val names = still.map { nameKey(it.name) }.toSet()
    val now = still + known(wanted).filter { nameKey(it.name) !in names }
    val there = before?.takeIf { it.q == q }
    val named = now.filter { nameKey(it.name) == q }
    val same = named.find { there?.same?.isSameAs(it) == true } ?: named.firstOrNull()

    return Matching(q, same, there?.others.orEmpty().withNewest(now.filter { it !== same }).take(MOST_SUGGESTIONS))
}

private fun Suggestion.isSameAs(other: Suggestion): Boolean =
    if (thingId != null && other.thingId != null) thingId == other.thingId else nameKey(name) == nameKey(other.name)

private fun List<Suggestion>.withNewest(known: List<Suggestion>): List<Suggestion> {
    val left = known.toMutableList()
    val newest = map { one -> left.find(one::isSameAs)?.also(left::remove) ?: one }

    return newest + left
}

/** Two things can be called the same in one language, so the thing goes before the name. */
fun ShownList.itemOf(known: Suggestion): Item? =
    items.find { known.thingId != null && it.thingId == known.thingId }
        ?: items.find { (known.thingId == null || it.thingId == null) && nameKey(it.name) == nameKey(known.name) }

/** What the pantry calls it, when another one is called the same on the list. */
fun List<Suggestion>.toldApart(known: Suggestion): String? =
    known.thingName?.takeIf { count { nameKey(it.name) == nameKey(known.name) } > 1 }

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
