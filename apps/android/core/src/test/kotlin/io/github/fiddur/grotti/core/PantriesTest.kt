package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.ChangeKind
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.FormerName
import io.github.fiddur.grotti.api.models.Kept
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangName
import io.github.fiddur.grotti.api.models.ListLang
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.api.models.NoticeKind
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.ShoppingList
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.api.models.Touch
import io.github.fiddur.grotti.core.merge.Count
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import java.time.Instant
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PantriesTest {
    private val sql = TestSql()
    private val copy = LocalCopy(sql, "0.3.0")
    private var made = 0
    private var minute = 0L
    private val waiting = Waiting(sql, copy, "0.3.0", { Instant.parse(NOON).plusSeconds(60 * ++minute) }, { "c${++made}" })
    private var added = 0
    private val lists = Lists(copy, waiting) { "new-${++added}" }
    private val pantry = lists.pantry
    private val home = household("dairy").copy(places = listOf(place("fridge", "Kitchen"), place("larder", "Kitchen")))
    private val rice = thing("rice", 2, "Rice", stock("larder", StockLevel.SOME, 300.0, "g"))
        .copy(otherNames = listOf("round rice", "pudding, rice"), sectionId = "grains")
    private val milk = thing("milk-thing", 3, "Milk", stock("fridge", StockLevel.SOME, 3.0, "dl"))
        .copy(sectionId = "dairy")
    private val salt = thing("salt", 4, "Salt").copy(alwaysAtHome = true)

    init {
        copy.belongsTo(me())
        copy.startReading()
        copy.take(listOf(list("week"), list("party")), listOf(home))
        copy.take(
            ShoppingList(list("week"), emptyList(), listOf(item("milk", name = "Milk").copy(thingId = "milk-thing")), 5),
        )
        copy.take(ShoppingList(list("party"), emptyList(), listOf(item("crisps", list = "party")), 5))
        copy.take(pantry(5, rice, milk, salt))
        copy.haveReadAll()
    }

    @AfterTest
    fun close() = sql.close()

    private fun shown(): ShownPantry = checkNotNull(pantry.of("home"))

    private fun thingNamed(name: String): Thing = checkNotNull(shown().known.named(name)) { "No $name" }

    @Test
    fun `knows what waits here about something in the pantry`() {
        pantry.useUp("salt", null)

        assertEquals(listOf(true, false), listOf("salt", "rice").map { lists.isWaiting(setOf(it)) })
    }

    private fun Thing.there(): Map<String?, List<Quantity>> = stock.filter { it.isAtHome }.associate { it.placeId to it.amounts }

    private fun onList(name: String) = checkNotNull(lists.list("week")?.items?.single { it.name == name })

    private fun sent() = waiting.all().map { "${it.operation} ${it.input}" }

    private fun wait(operation: String, input: String) = waiting.add(operation, Json.parseToJsonElement(input).jsonObject)

    private fun buy(name: String, sectionId: String? = null) {
        val section = sectionId?.let { ""","section_id":"$it"""" }.orEmpty()
        wait("add_items", """{"list_id":"week","items":[{"name":"$name"$section}]}""")
        lists.tick("week", onList(name).id)
    }

    @Test
    fun `where in a place it is changes without counting it, and goes along when it is moved or put away`() {
        pantry.putInSpot("rice", "larder", "B")
        val rice = thingNamed("Rice").stockAt("larder")

        assertEquals("B", rice?.spot)
        assertEquals(listOf(Quantity(300.0, "g")), rice?.amounts)
        assertEquals(setOf("thing_id", "place_id", "spot"), waiting.unsent().single().input.keys)

        pantry.move("rice", "larder", "fridge", null, "Top")
        pantry.count("milk-thing", "fridge", countOf(null), "Door")

        assertEquals("Top", thingNamed("Rice").stockAt("fridge")?.spot)
        assertEquals("Door", thingNamed("Milk").stockAt("fridge")?.spot)

        val milk = item("milk", name = "Milk").copy(thingId = "milk-thing")
        lists.tick("week", "milk")
        pantry.putAway("home", "week", listOf(ToPutAway(milk, Goes.In("fridge", "Bottom"), emptyList())))

        assertEquals("Bottom", thingNamed("Milk").stockAt("fridge")?.spot)

        pantry.add("home", "tea", "Tea", "larder", countOf(null), "C")

        assertEquals("C", thingNamed("Tea").stockAt("larder")?.spot)
    }

    @Test
    fun `what goes nowhere in particular is put away without a spot`() {
        val milk = item("milk", name = "Milk").copy(thingId = "milk-thing")
        pantry.putAway("home", "week", listOf(ToPutAway(milk, Goes.In(null, "B"), emptyList())))

        assertEquals("""[{"item_id":"milk"}]""", waiting.unsent().single().input["items"].toString())
    }

    @Test
    fun `shows what is there by name in Swedish, and tells what has not been read`() {
        copy.take(listOf(changed(thing("a", 6, "Ägg")), changed(thing("b", 6, "Ål")), changed(thing("c", 6, "banan"))))

        assertEquals(listOf("banan", "Milk", "Rice", "Salt", "Ål", "Ägg"), shown().things.map { it.name })
        assertNull(pantry.of("cottage"))
        assertEquals("rice", pantry.with("rice")?.thing("rice")?.id)
    }

    @Test
    fun `counts, moves and uses up before it is sent`() {
        pantry.count("rice", "larder", Count(StockLevel.SOME, 1.0, "kg"))
        pantry.move("rice", "larder", "fridge", Quantity(400.0, "g"))
        assertEquals(
            mapOf<String?, List<Quantity>>("larder" to listOf(Quantity(0.6, "kg")), "fridge" to listOf(Quantity(400.0, "g"))),
            thingNamed("rice").there(),
        )

        pantry.move("rice", "fridge", null, null)
        pantry.useUp("rice", "larder")
        assertEquals(mapOf<String?, List<Quantity>>(null to listOf(Quantity(400.0, "g"))), thingNamed("rice").there())
        assertEquals(setOf("rice"), shown().unsent)
        assertEquals(mapOf<String?, List<Quantity>>("larder" to listOf(Quantity(300.0, "g"))), rice.there())

        assertEquals(
            listOf(
                """set_stock {"thing_id":"rice","place_id":"larder","level":"some","amount":1.0,"unit":"kg"}""",
                """move_stock {"thing_id":"rice","from_place_id":"larder","to_place_id":"fridge","amount":400.0,"unit":"g"}""",
                """move_stock {"thing_id":"rice","from_place_id":"fridge","to_place_id":null}""",
                """use_up {"thing_id":"rice","place_id":"larder"}""",
            ),
            sent(),
        )
    }

    private fun inEnglish(vararg names: Pair<Lang, String>) {
        val named = milk.copy(seq = 6, langNames = names.map { (lang, name) -> LangName(lang, name) })
        copy.take(listOf(changed(named)))
        copy.take(list("week").copy(lang = ListLang.EN))
    }

    private fun onTheList() = lists.list("week")?.items?.map { it.name }

    @Test
    fun `a list shows the names in its language, also what waits`() {
        inEnglish(Lang.EN to "milk", Lang.SV to "Mjölk")
        copy.take(
            ShoppingList(
                list("week").copy(lang = ListLang.EN),
                emptyList(),
                listOf(item("milk", name = "Mjölk").copy(thingId = "milk-thing", nameHere = "milk"), item("jam", name = "Sylt")),
                6,
            ),
        )
        assertEquals(listOf("Sylt", "milk"), onTheList()?.sorted())

        pantry.update("milk-thing", NewThingDetails(langNames = listOf(LangName(Lang.EN, "whole milk"))))
        assertEquals(listOf("Sylt", "whole milk"), onTheList()?.sorted())
        assertEquals("milk-thing", shown().known.named("Whole milk")?.id)
        assertEquals(
            """update_thing {"thing_id":"milk-thing","lang_names":[{"lang":"en","name":"whole milk"}]}""",
            sent().last(),
        )

        lists.update("week", "milk", NewDetails("oat milk", null))
        assertEquals(listOf("Sylt", "oat milk"), onTheList()?.sorted())
    }

    @Test
    fun `a list follows a thing that gets another name, until someone writes the old one again`() {
        inEnglish(Lang.EN to "mlik")
        val removal = Removal(6, 5, elin, NOON, Deed.CLEARED, null)
        val gone = item("before", name = "Milk").copy(thingId = "milk-thing", nameHere = "mlik", removed = removal)
        copy.take(
            ShoppingList(
                list("week").copy(lang = ListLang.EN),
                emptyList(),
                listOf(item("milk", name = "mlik").copy(thingId = "milk-thing", nameHere = "mlik"), gone),
                6,
            ),
        )

        pantry.update("milk-thing", NewThingDetails(langNames = listOf(LangName(Lang.EN, "milk"))))
        assertEquals(listOf("milk"), onTheList())
        assertEquals(listOf(FormerName(lang = Lang.EN, name = "mlik")), thingNamed("Milk").formerNames)
        assertEquals("milk-thing", lists.list("week")?.item("milk")?.thingId)

        lists.update("week", "milk", NewDetails("mlik", null))
        assertEquals(listOf("mlik"), onTheList())
        assertNull(lists.list("week")?.item("milk")?.thingId)
    }

    @Test
    fun `what was bought before is called what the pantry calls it now`() {
        inEnglish(Lang.EN to "whole milk")
        val removal = Removal(6, 5, elin, NOON, Deed.CLEARED, null)
        val gone = item("before", name = "Milk").copy(thingId = "milk-thing", nameHere = "milk", removed = removal)
        copy.take(ShoppingList(list("week").copy(lang = ListLang.EN), emptyList(), listOf(gone), 6))

        assertEquals(listOf("whole milk"), lists.list("week")?.boughtBefore)
    }

    @Test
    fun `a new name on a list can be remembered in the language of the list`() {
        inEnglish(Lang.EN to "milk")
        val inEnglish = list("week").copy(lang = ListLang.EN)
        val inSwedish = list("week").copy(lang = ListLang.SV)
        val item = item("milk", name = "Milk").copy(thingId = "milk-thing")
        fun naming(list: ListSummary, name: String) = shown().known.naming(list, item, name)?.lang

        assertEquals(Lang.EN, naming(inEnglish, "whole milk"))
        assertEquals(Lang.SV, naming(inSwedish, "Standardmjölk"))
        assertNull(naming(inSwedish, "MILK"))
        assertNull(naming(inSwedish, " "))
        assertNull(naming(list("week"), "Standardmjölk"))
        assertNull(naming(list("week").copy(lang = ListLang.UNKNOWN_DEFAULT_OPEN_API), "Milch"))
        assertNull(shown().known.naming(inSwedish, item.copy(thingId = null), "Mjölk"))

        shown().known.naming(inSwedish, item, "Mjölk ")?.let(pantry::remember)
        assertEquals(
            listOf(LangName(Lang.EN, "milk"), LangName(Lang.SV, "Mjölk")),
            thingNamed("mjölk").langNames,
        )
    }

    @Test
    fun `asks for names in the languages of the lists of the household, and in Swedish for ICA`() {
        val elsewhere = list("other").copy(lang = ListLang.EN, householdId = "cottage")
        val withIca = list("week").copy(icaName = "Veckan")
        fun asked(thing: Thing, vararg lists: ListSummary) = thing.namesToAskFor(lists.toList()).map { it.lang.value to it.name }

        assertEquals(emptyList(), asked(milk, list("week"), elsewhere))
        assertEquals(listOf("en" to ""), asked(milk, list("week").copy(lang = ListLang.EN)))
        assertEquals(listOf("sv" to ""), asked(milk, withIca))
        assertEquals(
            listOf("sv" to "", "en" to "milk"),
            asked(milk.copy(langNames = listOf(LangName(Lang.EN, "milk"))), withIca),
        )
    }

    @Test
    fun `ICA's names are offered where ICA gets the name`() {
        val linked = list("week").copy(icaName = "Veckan", lang = ListLang.SV)
        assertTrue(linked.isNamedAsIca)
        assertTrue(linked.copy(lang = ListLang.AS_WRITTEN).isNamedAsIca)
        assertFalse(linked.copy(lang = ListLang.EN).isNamedAsIca)
        assertFalse(linked.copy(icaName = null).isNamedAsIca)

        assertTrue(milk.isIcaName(Lang.SV, listOf(linked.copy(lang = ListLang.EN))))
        assertFalse(milk.isIcaName(Lang.EN, listOf(linked)))
        assertFalse(milk.isIcaName(Lang.SV, listOf(linked.copy(householdId = "cottage"))))
        assertFalse(milk.isIcaName(Lang.SV, listOf(linked.copy(icaName = null))))
    }

    @Test
    fun `changes only what is written about a thing`() {
        copy.take(listOf(changed(rice.copy(seq = 6, note = "On top", gramsPerDl = 85.0))))
        pantry.update("rice", NewThingDetails(name = "Porridge rice", sectionId = "", gramsPerDl = 0.0))
        val changed = thingNamed("porridge rice")

        assertEquals("On top" to rice.otherNames, changed.note to changed.otherNames)
        assertEquals(null to null, changed.sectionId to changed.gramsPerDl)
        assertEquals(
            """update_thing {"thing_id":"rice","name":"Porridge rice","section_id":"","grams_per_dl":0.0}""",
            sent().single(),
        )
        pantry.update("rice", NewThingDetails(otherNames = emptyList(), alwaysAtHome = true))
        assertEquals(emptyList<String>() to true, thingNamed("porridge rice").let { it.otherNames to it.alwaysAtHome })
    }

    @Test
    fun `removes a thing and brings it back, with its comments`() {
        pantry.comment("rice", "For the porridge")
        pantry.remove("rice")
        assertNull(shown().thing("rice"))
        assertEquals("Rice", shown().gone("rice")?.name)

        pantry.bringBack("rice")
        assertEquals(listOf("For the porridge"), shown().thing("rice")?.comments?.map { it.text })
        lists.deleteComment("new-1")
        assertEquals(emptyList(), shown().thing("rice")?.comments)
    }

    @Test
    fun `adds a new thing with an id of its own, and counts one that is there`() {
        pantry.add("home", "lentils", "Lentils", "larder", Count(StockLevel.SOME, 500.0, "g"))
        pantry.count("lentils", "larder", Count(StockLevel.PLENTY))
        pantry.add("home", "again", "ROUND  rice", null, Count(StockLevel.SOME))

        assertEquals(StockLevel.PLENTY, shown().thing("lentils")?.stockAt("larder")?.level)
        assertEquals("rice", shown().thing("again")?.id)
        assertEquals(mapOf("larder" to listOf(Quantity(300.0, "g")), null to emptyList()), shown().thing("rice")?.there())
    }

    @Test
    fun `leaves out a section that the server has not made when new things are put away`() {
        buy("Flour")
        val flour = onList("Flour").id
        wait("update_item", """{"list_id":"week","item_id":"$flour","section_name":"Baking"}""")
        pantry.putAway("home", "week", listOf(ToPutAway(onList("Flour"), Goes.In("larder"), emptyList())))

        val added = sent().single { it.startsWith("add_things") }
        assertEquals("""add_things {"household_id":"home","things":[{"id":"${thingNamed("Flour").id}","name":"Flour"}]}""", added)
    }

    @Test
    fun `puts the shopping away, new things first`() {
        buy("Lentils", sectionId = "grains")
        buy("Soap")
        lists.tick("week", "milk")
        pantry.putAway(
            "home",
            "week",
            listOf(
                ToPutAway(onList("Lentils"), Goes.In("larder"), listOf(Quantity(500.0, "g"), Quantity(2.0, "burk"))),
                ToPutAway(onList("Soap"), Goes.NotKept, emptyList()),
                ToPutAway(onList("Milk"), Goes.In("fridge"), listOf(Quantity(1.0, "l"))),
            ),
        )

        assertEquals(emptyList(), lists.list("week")?.items)
        assertEquals(listOf("Lentils", "Milk", "Soap"), lists.list("week")?.boughtBefore?.sorted())
        val lentils = thingNamed("lentils")
        assertEquals("grains" to "larder", lentils.sectionId to lentils.usualPlaceId)
        assertEquals(listOf(Quantity(500.0, "g"), Quantity(2.0, "burk")), lentils.there()["larder"])
        assertEquals(listOf(Quantity(1.3, "l")), thingNamed("milk").there()["fridge"])
        assertEquals(true, thingNamed("soap").skipsPantry)
        val (soap, seen) = listOf(thingNamed("Soap").id, lentils.id)
        assertEquals(
            listOf(
                """add_things {"household_id":"home","things":[""" +
                    """{"id":"$seen","name":"Lentils","section_id":"grains"},{"id":"$soap","name":"Soap"}]}""",
                """put_away {"list_id":"week","items":[""" +
                    """{"item_id":"c1-0","place_id":"larder","amount":500.0,"unit":"g"},""" +
                    """{"item_id":"c1-0","place_id":"larder","amount":2.0,"unit":"burk"},""" +
                    """{"item_id":"c3-0","skip_pantry":true},""" +
                    """{"item_id":"milk","place_id":"fridge","amount":1.0,"unit":"l"}]}""",
            ),
            sent().takeLast(2),
        )
    }

    @Test
    fun `what somebody else has put away already is not counted twice`() {
        val gone = Removal(6, 5, elin.copy(id = "olle", accountId = "olle"), NOON, Deed.PUT_AWAY, null)
        wait("put_away", """{"list_id":"week","items":[{"item_id":"milk","place_id":"fridge","amount":1,"unit":"l"}]}""")
        assertEquals(listOf(Quantity(1.3, "l")), thingNamed("milk").there()["fridge"])

        copy.take(listOf(changed(item("milk", 6, "Milk").copy(thingId = "milk-thing", removals = listOf(gone), removed = gone))))
        assertEquals(listOf(Quantity(3.0, "dl")), thingNamed("milk").there()["fridge"])
    }

    @Test
    fun `an item is the thing with any of its names, also after it has another name`() {
        buy("round rice")
        assertEquals("rice", onList("round rice").thingId)
        assertEquals("grains", onList("round rice").sectionId)
        wait("add_items", """{"list_id":"week","items":[{"name":"rice","amount":1,"unit":"kg"}]}""")
        assertEquals(2, lists.list("week")?.items?.size)

        val id = onList("round rice").id
        lists.update("week", id, NewDetails("Milk powder"))
        assertNull(onList("Milk powder").thingId)
        lists.update("week", id, NewDetails("Salt"))
        assertEquals("salt", onList("Salt").thingId)
        assertEquals(listOf("week"), pantry.toBuy("home")["salt"]?.map { it.list.id })
        assertEquals(setOf("milk-thing", "salt"), pantry.toBuy("home").keys)
    }

    @Test
    fun `keeps its hands off a list whose pantry the person does not see`() {
        copy.take(ShoppingList(list("guests", household = null), emptyList(), listOf(item("rice-item", list = "guests")), 6))
        wait("add_items", """{"list_id":"guests","items":[{"name":"round rice"}]}""")

        assertNull(lists.list("guests")?.items?.single { it.name == "round rice" }?.thingId)
    }

    @Test
    fun `forgets the pantry of a household that the person has left`() {
        copy.take(listOf(change(ChangeKind.HOUSEHOLD_GONE, "home", 6)))

        assertNull(pantry.of("home"))
        assertNull(copy.things("home"))
        assertNull(pantry.with("rice"))
    }

    @Test
    fun `shows what someone has to choose about, and settles it at once`() {
        val olle = elin.copy(id = "olle", accountId = "olle")
        val usedUp = Removal(6, 1, elin, NOON, Deed.USED_UP, "larder")
        val put = Touch(7, olle, NOON, Deed.PUT_AWAY, null, null, null, "larder")
        val kept = rice.copy(seq = 7, touches = listOf(put), removals = listOf(usedUp), kept = Kept(usedUp, listOf(put)))
        copy.take(listOf(changed(kept)))
        copy.haveSeen(7)
        val notice = Notice("n", NoticeKind.THING_KEPT, NOON, olle, "Rice", null, "home", null, "rice", kept.kept)
        assertEquals(true, lists.isOpen(notice))
        assertEquals(true, lists.isOpen(KeptThing(name = "Rice", who = "Olle", thingId = "rice")))

        val choice = pantry.resolveKept("rice", keep = false)
        assertEquals(StockLevel.OUT, shown().thing("rice")?.stockAt("larder")?.level)
        assertEquals(false, lists.isOpen(notice))

        waiting.drop(choice)
        pantry.resolveKept("rice", keep = true)
        assertEquals(StockLevel.SOME, shown().thing("rice")?.stockAt("larder")?.level)
        assertEquals(false, lists.isOpen(notice))
    }

    @Test
    fun `names the things that the server would not change`() {
        val changes = listOf(
            pantry.useUp("rice", "larder"),
            pantry.add("home", "tea", "Tea", null, Count(StockLevel.SOME)),
            wait("put_away", """{"list_id":"week","items":[{"item_id":"milk"}]}"""),
        )
        changes.forEach { waiting.refused(it, RefusalCode.NOT_ALLOWED) }

        assertEquals(listOf("Rice", "Tea", "Milk"), lists.refused()?.names)
        assertEquals(emptySet(), shown().unsent)
    }
}
