package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Guest
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Kept
import io.github.fiddur.grotti.api.models.Latest
import io.github.fiddur.grotti.api.models.ListPresence
import io.github.fiddur.grotti.api.models.ListSort
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.SeenAs
import io.github.fiddur.grotti.api.models.Tick
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class OverviewTest {
    private fun changedAt(id: String, at: String, household: String? = "home") =
        list(id, household = household).copy(latest = Latest(elin, at, Deed.ADDED, null))

    @Test
    fun `groups the lists by who sees them, with what changed last first, in the household that is chosen`() {
        val lists = listOf(
            changedAt("week", "2026-12-20T12:00:00.000Z"),
            changedAt("party", "2026-12-27T12:00:00.000Z"),
            list("presents", household = null).copy(seenAs = SeenAs.MAKER),
            list("boat", household = null).copy(seenAs = SeenAs.GUEST),
            list("feast", household = null).copy(seenAs = SeenAs.MAKER, guests = listOf(Guest(Person("nils", "Nils"), NOON))),
            changedAt("cabin", NOON, household = "cabin"),
            list("gone").copy(deletedAt = NOON),
        )
        val homes = listOf(household().copy(id = "cabin", name = "Sommarstugan"), household())
        fun shown(id: String?) = overview(lists, homes, homes.chosen(id)).map { group -> group.whose to group.lists.map { it.id } }
        val others = listOf(
            WhoseLists.OnlyMine to listOf("presents"),
            WhoseLists.SharedByMe to listOf("feast"),
            WhoseLists.AsGuest to listOf("boat"),
        )

        assertEquals(listOf(WhoseLists.OfChosen to listOf("party", "week")) + others, shown("home"))
        assertEquals(listOf(WhoseLists.OfChosen to listOf("cabin")) + others, shown("cabin"))
        assertEquals(shown("home"), shown(null))
        assertEquals(shown("home"), shown("gone"))
        assertEquals(emptyList(), overview(emptyList(), homes, homes.first()))
        assertNull(emptyList<Household>().chosen("home"))
    }

    @Test
    fun `a list that came before its household is not only the person's`() {
        val (group) = overview(listOf(list("cabin", household = "cabin")), listOf(household()), household())
        val (alone) = overview(listOf(list("cabin", household = "cabin")), emptyList(), null)

        assertEquals(listOf(WhoseLists.OfUnknown, WhoseLists.OfUnknown), listOf(group.whose, alone.whose))
    }

    @Test
    fun `tells who else sees the list, to those in the household and to a guest`() {
        val nils = Person("nils", "Nils")
        val ida = Person("ida", "Ida")
        val home = listOf(Person("elin", "Elin"), Person("olle", "Olle"))
        val alone = list("week").copy(people = home.take(1))
        val shared = changedAt("week", NOON).copy(people = home)
        val open = shared.copy(people = home + nils + ida, guests = listOf(nils, ida).map { Guest(it, NOON) })

        assertEquals(AboutList.NobodyElse, alone.aboutFor("elin"))
        assertEquals(AboutList.Changed(NOON), shared.aboutFor("elin"))
        assertEquals(AboutList.Nothing, shared.copy(latest = null).aboutFor("elin"))
        assertEquals(AboutList.Others(listOf("Nils", "Ida")), open.aboutFor("elin"))
        assertEquals(
            AboutList.Others(listOf("Elin", "Olle", "Ida")),
            open.copy(seenAs = SeenAs.GUEST, householdId = null).aboutFor("nils"),
        )
    }

    @Test
    fun `tells first who is there now, and then what has to be looked at`() {
        val olle = Person("olle", "Olle")
        val shared = changedAt("week", NOON).copy(people = listOf(Person("elin", "Elin"), olle))
        fun about(here: List<Person>, ticking: Person?, toLookAt: Int = 0) =
            shared.aboutFor("elin", ListPresence("week", here, ticking), toLookAt)

        assertEquals(AboutList.TickingNow("Olle"), about(listOf(olle), olle, toLookAt = 1))
        assertEquals(AboutList.HereNow(listOf("Olle")), about(shared.people, shared.people.first(), toLookAt = 1))
        assertEquals(AboutList.ToLookAt(1), about(shared.people.take(1), null, toLookAt = 1))
        assertEquals(AboutList.Changed(NOON), about(emptyList(), null))
    }

    private val inStore = list("week").copy(sort = ListSort.STORE)
    private val sections = listOf("fruit", "dairy").map { Section(it, it) }
    private val apples = item("apples").copy(sectionId = "fruit")
    private val milk = item("milk").copy(sectionId = "dairy")
    private val yoghurt = item("yoghurt").copy(sectionId = "dairy")

    private fun rows(vararg items: Item) = ShownList(inStore, sections, items.toList()).sorted(beganAt = NOON).rows()

    private fun Item.ticked() = copy(ticks = listOf(Tick(1, elin, NOON)))

    private fun List<ListRow>.keys() = map { it.key }

    @Test
    fun `has a heading above each group that is not empty, and first what is in no section`() {
        val loose = item("batteries")

        assertEquals(
            listOf("heading section null", "batteries", "heading section dairy", "milk", "heading ticked", "apples"),
            rows(milk, loose, apples.ticked()).keys(),
        )
        assertEquals(listOf("batteries"), rows(loose).keys())
        assertEquals(listOf("heading section null", "batteries", "heading ticked", "milk"), rows(loose, milk.ticked()).keys())
    }

    @Test
    fun `has what someone has to choose about first, also when it is ticked`() {
        val removal = Removal(3, 1, elin, NOON, Deed.REMOVED, null)
        val kept = milk.copy(kept = Kept(removal, emptyList())).ticked()

        assertEquals(
            listOf("heading kept", "milk", "heading section fruit", "apples"),
            rows(apples, kept).keys(),
        )
    }

    @Test
    fun `has what was just added first, the last one at the top, until it is ticked`() {
        val shown = ShownList(inStore, sections, listOf(apples, milk, yoghurt.copy(enough = true)))

        assertEquals(
            listOf("heading landed", "yoghurt", "milk", "heading section fruit", "apples"),
            shown.sorted(listOf("yoghurt", "milk", "yoghurt"), NOON).rows().keys(),
        )
        assertEquals(
            listOf("heading section fruit", "apples", "heading ticked", "milk"),
            ShownList(inStore, sections, listOf(apples, milk.ticked())).sorted(listOf("milk"), NOON).rows().keys(),
        )
    }

    @Test
    fun `has what is left for next time in one row before the cart, only for those who had started to shop`() {
        val later = "2026-12-27T13:00:00.000Z"
        val putOff = apples.copy(nextTime = listOf(Tick(2, elin, later)))
        val shown = ShownList(inStore, sections, listOf(putOff, milk, yoghurt.ticked()))
        fun keys(beganAt: String?, isUnfolded: Boolean) = shown.sorted(listOf("apples"), beganAt).rows().folded(isUnfolded).keys()
        val first = listOf("heading section dairy", "milk", "heading later")

        assertEquals(first + listOf("heading ticked", "yoghurt"), keys(NOON, isUnfolded = false))
        assertEquals(first + listOf("apples", "heading ticked", "yoghurt"), keys(NOON, isUnfolded = true))
        assertEquals(
            listOf("heading landed", "apples", "heading section dairy", "milk", "heading ticked", "yoghurt"),
            keys("2026-12-27T13:00:00.001Z", isUnfolded = false),
        )
        assertEquals(listOf(putOff), shown.sorted(beganAt = NOON).rows().itemsIn(NEXT_TIME))
        assertFalse(ShownList(inStore, sections, listOf(putOff)).sorted(beganAt = NOON).rows().hasAnyLeft())
    }

    @Test
    fun `counts what is still to get in each part of the store, and knows where those parts end`() {
        val later = "2026-12-27T13:00:00.000Z"
        val butter = item("butter").copy(sectionId = "dairy")
        val before = ShownList(inStore, sections, listOf(apples, milk, yoghurt, butter, item("rice").copy(enough = true)))
        val rows = before.sorted(beganAt = NOON).rows()
        fun counts(all: List<ListRow>) = listOf("section fruit", "section dairy").map { all.toGetIn(it, NOON) }

        assertEquals(listOf(1, 3), counts(rows))
        assertEquals(listOf(true, false), listOf("section dairy", ENOUGH_AT_HOME).map { group -> rows.first { it.group == group }.isInSection })
        assertEquals("heading enough", rows[rows.endOfSections()].key)
        val putOff = yoghurt.copy(nextTime = listOf(Tick(2, elin, later)))
        assertEquals(listOf(0, 1), counts(rows.inTheirPlaces(listOf(milk.ticked(), putOff, butter))))
    }

    @Test
    fun `is all done when nothing is left to get or to choose about`() {
        fun isAllDone(vararg items: Item) = ShownList(inStore, sections, items.toList()).isAllDone

        assertTrue(isAllDone(milk.ticked(), yoghurt.copy(enough = true)))
        assertFalse(isAllDone(milk.ticked(), apples))
        assertFalse(isAllDone(milk.copy(kept = Kept(Removal(3, 1, elin, NOON, Deed.REMOVED, null), emptyList()))))
    }

    @Test
    fun `says first who is shopping, also when they do not have the list open`() {
        val (me, olle) = listOf("elin", "olle").map { Person(it, it) }
        val now = Instant.parse("2026-12-27T14:00:00.000Z")
        fun about(list: ListSummary, present: ListPresence? = null, isShopping: Boolean = false) =
            list.aboutFor("elin", present, now = now, isShopping = isShopping)
        val shopped = list("week").copy(people = listOf(me, olle), shopping = listOf(me, olle), shoppedAt = NOON)
        fun present(vararg shopping: Person) = ListPresence("week", listOf(me, olle), olle, shopping.toList())

        assertEquals(AboutList.ShoppingNow("olle"), about(shopped))
        assertEquals(AboutList.ShoppingNow("olle"), about(shopped, present(olle)))
        assertEquals(AboutList.TickingNow("olle"), about(shopped, present(me)))
        assertEquals(AboutList.Shopping("olle"), about(shopped, isShopping = true))
        assertEquals(AboutList.Shopping(null), about(shopped, present(me), isShopping = true))
        assertEquals(AboutList.Nothing, about(shopped.copy(shoppedAt = "2026-12-27T11:00:00.000Z")))
    }

    @Test
    fun `keeps the lists where they were while the page is open`() {
        val food = changedAt("food", NOON)
        val tools = changedAt("tools", "2026-12-26T12:00:00.000Z")
        val latest = tools.copy(latest = food.latest?.copy(at = "2026-12-27T13:00:00.000Z"))
        val home = household()
        fun lists(vararg all: ListSummary) = overview(all.toList(), listOf(home), home)
        fun List<ListGroup>.ids() = flatMap { it.lists }.map { it.id }
        val before = lists(food, tools)
        val after = lists(food, latest, changedAt("new", "2026-12-27T14:00:00.000Z"))

        assertEquals(listOf("food", "tools"), before.ids())
        assertEquals(listOf("new", "tools", "food"), after.ids())
        assertEquals(listOf("food", "tools", "new"), after.inTheOrderOf(before).ids())
    }

    @Test
    fun `a day is a day where the phone is`() {
        val zone = ZoneId.of("Europe/Stockholm")
        val now = Instant.parse("2026-12-27T12:00:00Z")
        fun changed(at: String) = lastChanged(at, now, zone)

        assertEquals(LastChanged.Today, changed("2026-12-26T23:30:00.000Z"))
        assertEquals(LastChanged.Yesterday, changed("2026-12-26T22:30:00.000Z"))
        assertEquals(LastChanged.On(LocalDate.parse("2026-12-21"), isThisWeek = true), changed("2026-12-21T12:00:00.000Z"))
        assertEquals(LastChanged.On(LocalDate.parse("2026-12-20"), isThisWeek = false), changed("2026-12-20T12:00:00.000Z"))
        assertEquals(LastChanged.Today, changed("2026-12-29T12:00:00.000Z"))
    }

    @Test
    fun `sorts by the Swedish alphabet`() {
        val items = listOf("Öl", "Ägg", "zucchini", "Åkerbär", "Apelsin", "ananas").map { item(it) }
        val shown = ShownList(list("week").copy(sort = ListSort.NAME), emptyList(), items)

        assertEquals(
            listOf("ananas", "Apelsin", "zucchini", "Åkerbär", "Ägg", "Öl"),
            shown.sorted().left.single().items.map { it.name },
        )
    }

    @Test
    fun `sorts by name or by when it was added, and by the store while someone shops, with what is done last`() {
        fun ticked(id: String, at: String) = item(id).copy(ticks = listOf(Tick(1, elin, at)))
        val items = listOf(
            item("milk").copy(sectionId = "dairy", addedAt = "2026-12-27T10:00:00.000Z"),
            item("butter").copy(sectionId = "dairy", addedAt = "2026-12-27T11:00:00.000Z"),
            item("apples").copy(sectionId = "fruit"),
            item("candles").copy(sectionId = "elsewhere", addedAt = "2026-12-27T09:00:00.000Z"),
            item("rice").copy(enough = true),
            ticked("coffee", "2026-12-27T10:00:00.000Z"),
            ticked("bananas", "2026-12-27T11:00:00.000Z"),
        )
        fun sorted(sort: ListSort, beganAt: String? = null) =
            ShownList(list("week").copy(sort = sort), listOf("fruit", "dairy", "frozen").map { Section(it, it) }, items)
                .sorted(beganAt = beganAt)
        fun left(sort: ListSort, beganAt: String? = null) =
            sorted(sort, beganAt).left.map { group -> group.section?.id to group.items.map { it.id } }

        for (sort in listOf(ListSort.STORE, ListSort.NAME, ListSort.ADDED)) {
            assertEquals(
                listOf(null to listOf("candles"), "fruit" to listOf("apples"), "dairy" to listOf("milk", "butter")),
                left(sort, NOON),
            )
        }
        assertEquals(listOf(null to listOf("apples", "butter", "candles", "milk")), left(ListSort.STORE))
        assertEquals(listOf(null to listOf("apples", "butter", "candles", "milk")), left(ListSort.NAME))
        assertEquals(listOf(null to listOf("candles", "milk", "butter", "apples")), left(ListSort.ADDED))
        assertEquals(listOf("rice"), sorted(ListSort.STORE).enough.map { it.id })
        assertEquals(listOf("bananas", "coffee"), sorted(ListSort.STORE).ticked.map { it.id })
    }
}
