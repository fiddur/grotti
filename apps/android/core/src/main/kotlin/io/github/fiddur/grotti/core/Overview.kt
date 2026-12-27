package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListSort
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.SeenAs
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit

sealed interface WhoseLists {
    data class Of(val household: String) : WhoseLists

    data object OnlyMine : WhoseLists

    data object AsGuest : WhoseLists
}

data class ListGroup(val whose: WhoseLists, val lists: List<ListSummary>)

/** The households by name, then what only the person sees, and last what others have invited to. */
fun overview(lists: List<ListSummary>, households: List<Household>): List<ListGroup> {
    val all = lists.filter { it.deletedAt == null }.sortedWith(compareByDescending<ListSummary> { it.latest?.at }.thenBy { it.name })
    val ofHouseholds = households.sortedBy { it.name }.map { home ->
        ListGroup(WhoseLists.Of(home.name), all.filter { it.householdId == home.id })
    }
    val known = households.map { it.id }.toSet()
    val (guests, mine) = all.filter { it.householdId !in known }.partition { it.seenAs == SeenAs.GUEST }

    return (ofHouseholds + ListGroup(WhoseLists.OnlyMine, mine) + ListGroup(WhoseLists.AsGuest, guests))
        .filter { it.lists.isNotEmpty() }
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

/** In the order that the list is walked through, or by name or age. What was ticked last comes first of the ticked. */
fun ShownList.sorted(): SortedItems {
    val (ticked, rest) = items.partition { it.ticks.isNotEmpty() }
    val (left, enough) = rest.partition { it.isLeft }
    val ordered = when (list.sort) {
        ListSort.ADDED -> left.sortedBy { it.addedAt }
        else -> left.sortedBy { nameKey(it.name) }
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
        enough.sortedBy { nameKey(it.name) },
        ticked.sortedByDescending { item -> item.ticks.maxOf { it.at } },
    )
}
