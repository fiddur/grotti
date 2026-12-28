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
 * The server knows more about each thing, so what it says goes first. It also finds things by other names that they
 * have, so its answer is only narrowed down here while the next one is on its way.
 */
fun ShownList.matching(wanted: String, asked: Suggested?): List<Suggestion> {
    val key = nameKey(wanted)
    if (key.isEmpty()) return emptyList()
    val still = asked?.things.orEmpty().filter { asked?.wanted == key || isNamed(it.name, key) }
    val names = still.map { nameKey(it.name) }.toSet()

    return (still + known(wanted).filter { nameKey(it.name) !in names }).take(MOST_SUGGESTIONS)
}

fun ShownList.itemOf(known: Suggestion) = items.find {
    nameKey(it.name) == nameKey(known.name) || (known.thingId != null && it.thingId == known.thingId)
}

fun ShownList.oftenBought(fromServer: List<Suggestion>): List<Suggestion> =
    fromServer.filter { it.itemId == null && itemOf(it) == null }.take(MOST_SUGGESTIONS)

/** Those that were shown [before] stay in their places while someone adds one after another, until all are on the list. */
fun ShownList.stillOften(before: List<Suggestion>, fromServer: List<Suggestion>): List<Suggestion> =
    if (before.any { itemOf(it) == null }) before else oftenBought(fromServer)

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
