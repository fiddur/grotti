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

    data object SharedByMe : WhoseLists

    data object AsGuest : WhoseLists
}

data class ListGroup(val whose: WhoseLists, val lists: List<ListSummary>)

data class Overview(val groups: List<ListGroup>, val isComplete: Boolean, val personId: String?)

/** The households by name, then the person's own lists, and last what others have invited to. */
fun overview(lists: List<ListSummary>, households: List<Household>): List<ListGroup> {
    val all = lists.filter { it.deletedAt == null }
        .sortedWith(compareByDescending<ListSummary> { it.latest?.at }.thenBy(byAlphabet) { it.name })
    val ofHouseholds = households.sortedWith(compareBy(byAlphabet) { it.name }).map { home ->
        ListGroup(WhoseLists.Of(home.name), all.filter { it.householdId == home.id })
    }
    val known = households.map { it.id }.toSet()
    val unknown = all.filter { it.householdId != null && it.householdId !in known }
    val (guests, mine) = all.filter { it.householdId == null }.partition { it.seenAs == SeenAs.GUEST }
    val (shared, alone) = mine.partition { it.guests.isNotEmpty() }
    val others = listOf(
        ListGroup(WhoseLists.Of(null), unknown),
        ListGroup(WhoseLists.OnlyMine, alone),
        ListGroup(WhoseLists.SharedByMe, shared),
        ListGroup(WhoseLists.AsGuest, guests),
    )

    return (ofHouseholds + others).filter { it.lists.isNotEmpty() }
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

sealed interface ListRow {
    val key: String
    val group: String

    /** Without a name for what is in no section. */
    data class Heading(override val group: String, val name: String?) : ListRow {
        override val key = "heading $group"
    }

    data class OfItem(override val group: String, val item: Item) : ListRow {
        override val key = item.id
    }
}

const val ENOUGH_AT_HOME = "enough"
const val TICKED_OFF = "ticked"

fun SortedItems.rows(): List<ListRow> {
    fun rowsOf(group: String, items: List<Item>, heading: ListRow.Heading?) =
        if (items.isEmpty()) emptyList() else listOfNotNull(heading) + items.map { ListRow.OfItem(group, it) }

    fun rowsOf(group: String, items: List<Item>) = rowsOf(group, items, ListRow.Heading(group, null))

    val toFind = left.flatMap { (section, items) ->
        val group = "section ${section?.id}"
        val hasHeading = section != null || left.size > 1
        rowsOf(group, items, if (hasHeading) ListRow.Heading(group, section?.name) else null)
    }

    return toFind + rowsOf(ENOUGH_AT_HOME, enough) + rowsOf(TICKED_OFF, ticked)
}

/**
 * The row to show at the top when the one that was there has gone to another group, so that the list does not follow
 * it. Null when it is still in its place, also when others have come or gone above it.
 */
fun rowInItsPlace(before: List<ListRow>, after: List<ListRow>, top: Int): Int? {
    val places = after.withIndex().associate { (at, row) -> row.key to row.group to at }
    val rest = before.drop(top)
    if (after.isEmpty() || rest.isEmpty() || rest.first().let { it.key to it.group } in places) return null

    return rest.firstNotNullOfOrNull { places[it.key to it.group] } ?: minOf(top, after.lastIndex)
}
