package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListSort
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.SeenAs
import java.text.Collator
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Locale

sealed interface WhoseLists {
    /** Without a name when the list came before its household did. */
    data class Of(val household: String?) : WhoseLists

    data object OnlyMine : WhoseLists

    data object AsGuest : WhoseLists
}

data class ListGroup(val whose: WhoseLists, val lists: List<ListSummary>)

/** The households by name, then what only the person sees, and last what others have invited to. */
fun overview(lists: List<ListSummary>, households: List<Household>): List<ListGroup> {
    val all = lists.filter { it.deletedAt == null }
        .sortedWith(compareByDescending<ListSummary> { it.latest?.at }.thenBy(byAlphabet) { it.name })
    val ofHouseholds = households.sortedWith(compareBy(byAlphabet) { it.name }).map { home ->
        ListGroup(WhoseLists.Of(home.name), all.filter { it.householdId == home.id })
    }
    val known = households.map { it.id }.toSet()
    val unknown = all.filter { it.householdId != null && it.householdId !in known }
    val (guests, mine) = all.filter { it.householdId == null }.partition { it.seenAs == SeenAs.GUEST }

    return (ofHouseholds + ListGroup(WhoseLists.Of(null), unknown) + ListGroup(WhoseLists.OnlyMine, mine) + ListGroup(WhoseLists.AsGuest, guests))
        .filter { it.lists.isNotEmpty() }
}

/** As the server sorts, where å, ä and ö come last. */
private val byAlphabet: Comparator<String> = Collator.getInstance(Locale.forLanguageTag("sv")).let { alphabet ->
    Comparator { one, other -> alphabet.compare(one, other) }
}

sealed interface AboutList {
    data object NobodyElse : AboutList

    /** People from outside the household, or everyone else for someone who is from outside. */
    data class Others(val names: List<String>) : AboutList

    data class Changed(val at: String) : AboutList

    data object Nothing : AboutList
}

fun ListSummary.aboutFor(personId: String?): AboutList {
    val others = people.filter { it.id != personId }
    val named = if (seenAs == SeenAs.GUEST) others else guests.map { it.person }.filter { it.id != personId }

    return when {
        others.isEmpty() -> AboutList.NobodyElse
        named.isNotEmpty() -> AboutList.Others(named.map { it.name })
        else -> latest?.let { AboutList.Changed(it.at) } ?: AboutList.Nothing
    }
}

sealed interface LastChanged {
    data object Today : LastChanged

    data object Yesterday : LastChanged

    data class On(val day: LocalDate, val isThisWeek: Boolean) : LastChanged
}

private const val WEEK = 7

fun lastChanged(at: String, now: Instant, zone: ZoneId): LastChanged {
    val day = OffsetDateTime.parse(at).atZoneSameInstant(zone).toLocalDate()

    return when (val days = ChronoUnit.DAYS.between(day, now.atZone(zone).toLocalDate())) {
        in Long.MIN_VALUE..0 -> LastChanged.Today
        1L -> LastChanged.Yesterday
        else -> LastChanged.On(day, isThisWeek = days < WEEK)
    }
}

data class SectionOfItems(val section: Section?, val items: List<Item>)

data class SortedItems(val left: List<SectionOfItems>, val enough: List<Item>, val ticked: List<Item>)

private val byName = compareBy<Item, String>(byAlphabet) { it.name }

/** In the order that the list is walked through, or by name or age. What was ticked last comes first of the ticked. */
fun ShownList.sorted(): SortedItems {
    val (ticked, rest) = items.partition { it.ticks.isNotEmpty() }
    val (left, enough) = rest.partition { it.isLeft }
    val ordered = when (list.sort) {
        ListSort.ADDED -> left.sortedBy { it.addedAt }
        else -> left.sortedWith(byName)
    }
    val known = sections.map { it.id }.toSet()
    val bySection =
        if (list.sort == ListSort.STORE) {
            sections.map { section -> SectionOfItems(section, ordered.filter { it.sectionId == section.id }) } +
                SectionOfItems(null, ordered.filter { it.sectionId !in known })
        } else {
            listOf(SectionOfItems(null, ordered))
        }

    return SortedItems(
        bySection.filter { it.items.isNotEmpty() },
        enough.sortedWith(byName),
        ticked.sortedByDescending { item -> item.ticks.maxOf { it.at } },
    )
}
