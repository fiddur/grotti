package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListPresence
import io.github.fiddur.grotti.api.models.ListSort
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.SeenAs
import java.text.Collator
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Locale

sealed interface WhoseLists {
    data object OfChosen : WhoseLists

    /** The list came before its household did. */
    data object OfUnknown : WhoseLists

    data object OnlyMine : WhoseLists

    data object SharedByMe : WhoseLists

    data object AsGuest : WhoseLists
}

data class ListGroup(val whose: WhoseLists, val lists: List<ListSummary>)

data class Overview(
    val household: Household?,
    val households: List<Household>,
    val groups: List<ListGroup>,
    val toLookAt: Map<String, Int>,
    val isComplete: Boolean,
    val personId: String?,
    val trips: Map<String, Trip> = emptyMap(),
)

/** By name, as they are shown. */
fun List<Household>.inOrder(): List<Household> = sortedWith(compareBy(byAlphabet) { it.name })

/** The first one until someone has chosen, and when the chosen one is gone. */
fun List<Household>.chosen(id: String?): Household? = find { it.id == id } ?: inOrder().firstOrNull()

/** The lists of the chosen household, then the person's own, and last what others have invited to. */
fun overview(lists: List<ListSummary>, households: List<Household>, chosen: Household?): List<ListGroup> {
    val all = lists.filter { it.deletedAt == null }
        .sortedWith(compareByDescending<ListSummary> { it.latest?.at }.thenBy(byAlphabet) { it.name })
    val ofHousehold = ListGroup(WhoseLists.OfChosen, all.filter { it.householdId != null && it.householdId == chosen?.id })
    val known = households.map { it.id }.toSet()
    val unknown = all.filter { it.householdId != null && it.householdId !in known }
    val (guests, mine) = all.filter { it.householdId == null }.partition { it.seenAs == SeenAs.GUEST }
    val (shared, alone) = mine.partition { it.guests.isNotEmpty() }
    val groups = listOf(
        ofHousehold,
        ListGroup(WhoseLists.OfUnknown, unknown),
        ListGroup(WhoseLists.OnlyMine, alone),
        ListGroup(WhoseLists.SharedByMe, shared),
        ListGroup(WhoseLists.AsGuest, guests),
    )

    return groups.filter { it.lists.isNotEmpty() }
}

/** The lists stay where they were on a page that is open, though the one that was changed last comes first. */
fun List<ListGroup>.inTheOrderOf(before: List<ListGroup>): List<ListGroup> {
    val places = before.flatMap { it.lists }.withIndex().associate { (at, list) -> list.id to at }

    return map { (whose, lists) -> ListGroup(whose, lists.sortedBy { places[it.id] ?: places.size }) }
}

/** As the server sorts, where å, ä and ö come last. */
internal val byAlphabet: Comparator<String> = Collator.getInstance(Locale.forLanguageTag("sv")).let { alphabet ->
    Comparator { one, other -> alphabet.compare(one, other) }
}

sealed interface AboutList {
    /** The person themself, and perhaps [other] too. */
    data class Shopping(val other: String?) : AboutList

    data class ShoppingNow(val name: String) : AboutList

    data class TickingNow(val name: String) : AboutList

    data class HereNow(val names: List<String>) : AboutList

    data class ToLookAt(val count: Int) : AboutList

    data object NobodyElse : AboutList

    /** People from outside the household, or everyone else for someone who is from outside. */
    data class Others(val names: List<String>) : AboutList

    data class Changed(val at: String) : AboutList

    data object Nothing : AboutList
}

/** Who is shopping. Without a connection it is who was, but not for longer than they would be without touching the list. */
fun ListSummary.othersShopping(personId: String?, present: ListPresence?, now: Instant): List<Person> {
    val isLately = shoppedAt?.let { Duration.between(instantOf(it), now) < UNTOUCHED } == true
    val all = present?.shopping ?: shopping.takeIf { isLately }

    return all.orEmpty().filter { it.id != personId }
}

fun ListSummary.aboutFor(
    personId: String?,
    present: ListPresence? = null,
    toLookAt: Int = 0,
    now: Instant = Instant.now(),
    isShopping: Boolean = false,
): AboutList {
    val shopper = othersShopping(personId, present, now).firstOrNull()?.name
    val ticking = present?.ticking?.takeIf { it.id != personId }
    val here = present?.here.orEmpty().filter { it.id != personId }
    val others = people.filter { it.id != personId }
    val named = if (seenAs == SeenAs.GUEST) others else guests.map { it.person }.filter { it.id != personId }

    return when {
        isShopping -> AboutList.Shopping(shopper)
        shopper != null -> AboutList.ShoppingNow(shopper)
        ticking != null -> AboutList.TickingNow(ticking.name)
        here.isNotEmpty() -> AboutList.HereNow(here.map { it.name })
        toLookAt > 0 -> AboutList.ToLookAt(toLookAt)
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
    val day = instantOf(at).atZone(zone).toLocalDate()

    return when (val days = ChronoUnit.DAYS.between(day, now.atZone(zone).toLocalDate())) {
        in Long.MIN_VALUE..0 -> LastChanged.Today
        1L -> LastChanged.Yesterday
        else -> LastChanged.On(day, isThisWeek = days < WEEK)
    }
}

data class SectionOfItems(val section: Section?, val items: List<Item>)

/** [later] is what has been left for next time while someone shops, and is out of the way for them. */
data class SortedItems(
    val landed: List<Item>,
    val kept: List<Item>,
    val left: List<SectionOfItems>,
    val enough: List<Item>,
    val later: List<Item>,
    val ticked: List<Item>,
    val hasSections: Boolean = false,
)

private val byName = compareBy<Item, String>(byAlphabet) { it.name }

private fun ShownList.bySection(items: List<Item>): List<SectionOfItems> {
    val known = sections.map { it.id }.toSet()

    return listOf(SectionOfItems(null, items.filter { it.sectionId !in known })) +
        sections.map { section -> SectionOfItems(section, items.filter { it.sectionId == section.id }) }
}

private fun ShownList.inOneCard(items: List<Item>): List<SectionOfItems> = listOf(
    SectionOfItems(null, if (list.sort == ListSort.ADDED) items else items.sortedWith(byName)),
)

/**
 * What someone has to choose about comes first, and then all by name or by age. For someone whose shopping [beganAt] a
 * time, it is in the order that the store is walked through, after what is in no section, so that nobody misses that at
 * the end of the store. What was ticked last comes first of the ticked. While someone adds things, those with [added] ids
 * stay together before all of that. The web has the same in lists/groups.ts.
 */
fun ShownList.sorted(added: List<String> = emptyList(), beganAt: String? = null): SortedItems {
    fun isAway(item: Item) = beganAt != null && item.isPutOff(beganAt)
    val landed = added.mapNotNull(::item).distinctBy { it.id }.filter { it.kept == null && !it.isTicked && !isAway(it) }
    val (kept, others) = (items - landed.toSet()).partition { it.kept != null }
    val (ticked, rest) = others.partition { it.isTicked }
    val (left, enough) = rest.partition { it.isLeft }
    val (later, wanted) = left.partition(::isAway)
    val inOrder = wanted.sortedBy { it.addedAt }
    val toFind = if (beganAt == null) inOneCard(inOrder) else bySection(inOrder)
    val known = sections.map { it.id }.toSet()

    return SortedItems(
        landed,
        kept.sortedWith(byName),
        toFind.filter { it.items.isNotEmpty() },
        enough.sortedWith(byName),
        later,
        ticked.sortedByDescending { item -> item.ticks.maxOf { it.at } },
        hasSections = beganAt != null && items.any { it.sectionId in known },
    )
}

sealed interface ListRow {
    val key: String
    val group: String

    /** Whether it is in a part of the store, where nothing more has been done with it. */
    val isInSection get() = group.startsWith(IN_SECTION)

    /** Without a name for what is in no section. */
    data class Heading(override val group: String, val name: String?) : ListRow {
        override val key = "heading $group"
    }

    /** Whether it is at an end of its group, which has rounded corners there. */
    data class OfItem(
        override val group: String,
        val item: Item,
        val isFirst: Boolean,
        val isLast: Boolean,
        val isGone: Boolean = false,
    ) : ListRow {
        override val key = item.id
    }
}

private const val IN_SECTION = "section "

const val JUST_ADDED = "landed"
const val NEEDS_A_LOOK = "kept"
const val ENOUGH_AT_HOME = "enough"
const val NEXT_TIME = "later"
const val TICKED_OFF = "ticked"

fun SortedItems.rows(): List<ListRow> {
    fun rowsOf(group: String, items: List<Item>, heading: ListRow.Heading?) =
        if (items.isEmpty()) emptyList() else listOfNotNull(heading) + items.mapIndexed { at, item ->
            ListRow.OfItem(group, item, isFirst = at == 0, isLast = at == items.lastIndex)
        }

    fun rowsOf(group: String, items: List<Item>) = rowsOf(group, items, ListRow.Heading(group, null))

    val toFind = left.flatMap { (section, items) ->
        val group = "$IN_SECTION${section?.id}"
        val hasHeading = section != null || hasSections
        rowsOf(group, items, if (hasHeading) ListRow.Heading(group, section?.name) else null)
    }

    return rowsOf(JUST_ADDED, landed) + rowsOf(NEEDS_A_LOOK, kept) + toFind + rowsOf(ENOUGH_AT_HOME, enough) +
        rowsOf(NEXT_TIME, later) + rowsOf(TICKED_OFF, ticked)
}

/** What was left for next time is one row, until someone wants to see it. */
fun List<ListRow>.folded(isUnfolded: Boolean): List<ListRow> =
    if (isUnfolded) this else filterNot { it is ListRow.OfItem && it.group == NEXT_TIME }

/** The items in a group, without those that somebody has just removed. */
fun List<ListRow>.itemsIn(group: String): List<Item> =
    filterIsInstance<ListRow.OfItem>().filter { it.group == group && !it.isGone }.map { it.item }

/** Where the first row after all parts of the store is. */
fun List<ListRow>.endOfSections(): Int = indexOfLast { it.isInSection } + 1

/** Whether all is taken care of, for someone who plans what to buy. */
val ShownList.isAllDone: Boolean
    get() = !sorted().rows().hasAnyLeft()

/** How many are still to get among those in a [group], for someone whose shopping [beganAt] a time. */
fun List<ListRow>.toGetIn(group: String, beganAt: String): Int =
    itemsIn(group).count { it.isLeft && !it.isPutOff(beganAt) }
