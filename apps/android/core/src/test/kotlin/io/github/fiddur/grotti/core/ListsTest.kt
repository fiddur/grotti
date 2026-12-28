package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.ChangeKind
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Kept
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.api.models.NoticeKind
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.ShoppingList
import io.github.fiddur.grotti.api.models.Touch
import io.github.fiddur.grotti.api.models.Written
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import java.nio.file.Files
import java.time.Instant
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ListsTest {
    private val sql = TestSql(Files.createTempDirectory("lists").resolve("grotti.db").toString())
    private val copy = LocalCopy(sql, "0.3.0")
    private var made = 0
    private var minute = 0L
    private val waiting = Waiting(sql, copy, "0.3.0", { Instant.parse(NOON).plusSeconds(60 * ++minute) }, { "c${++made}" })
    private var added = 0
    private val lists = Lists(copy, waiting) { "new-${++added}" }

    init {
        copy.belongsTo(me())
        copy.startReading()
        copy.take(listOf(list("week"), list("party")), listOf(household("dairy")))
        copy.take(ShoppingList(list("week"), emptyList(), listOf(item("milk"), item("butter")), 5))
        copy.take(ShoppingList(list("party"), emptyList(), listOf(item("crisps", list = "party")), 5))
        copy.haveReadAll()
    }

    @AfterTest
    fun close() = sql.close()

    private fun wait(operation: String, input: String) =
        waiting.add(operation, Json.parseToJsonElement(input).jsonObject)

    private fun names() = lists.list("week")?.items?.map { it.name }

    private fun shown(name: String) = lists.list("week")?.items?.single { it.name == name }

    @Test
    fun `shows a tick before it is sent, by whoever uses the phone`() {
        lists.tick("week", "milk")

        assertEquals(listOf("elin"), shown("milk")?.ticks?.map { it.by.id })
        assertEquals(emptyList(), copy.items("week").flatMap { it.ticks })
        assertEquals(listOf(1 to 0, 1 to 1), lists.all().map { it.list.left to it.list.ticked })

        lists.untick("week", "milk")
        assertEquals(emptyList(), shown("milk")?.ticks)
    }

    @Test
    fun `a tick leaves the amounts as the server added them up`() {
        val gramsAndLitres = listOf(Quantity(160.0, "g"))
        copy.take(listOf(changed(item("milk", 6).copy(total = gramsAndLitres, toBuy = gramsAndLitres))))

        lists.tick("week", "milk")
        assertEquals(gramsAndLitres, shown("milk")?.toBuy)

        lists.untick("week", "milk")
        assertEquals(gramsAndLitres, shown("milk")?.total)
    }

    @Test
    fun `adds up what is added, and makes new items`() {
        wait("add_items", """{"list_id":"week","items":[{"name":"Milk","amount":1,"unit":"l"},{"name":"eggs"}]}""")
        wait("add_items", """{"list_id":"week","items":[{"name":"milk","amount":5,"unit":"dl","recipe_name":"Gröt"}]}""")

        assertEquals(listOf("butter", "milk", "eggs").sorted(), names()?.sorted())
        assertEquals(listOf(Quantity(1.5, "l")), shown("milk")?.toBuy)
    }

    @Test
    fun `changes, removes and clears`() {
        wait("update_item", """{"list_id":"week","item_id":"milk","name":"oat milk","section_id":"dairy"}""")
        wait("set_item_amount", """{"list_id":"week","item_id":"milk","amount":2,"unit":null}""")
        assertEquals("dairy" to listOf(Quantity(2.0, null)), shown("oat milk")?.let { it.sectionId to it.toBuy })

        wait("update_item", """{"list_id":"week","item_id":"milk","section_id":""}""")
        assertEquals("oat milk" to null, shown("oat milk")?.let { it.name to it.sectionId })

        lists.tick("week", "milk")
        wait("clear_ticked", """{"list_id":"week"}""")
        assertEquals(listOf("butter"), names())

        wait("remove_item", """{"list_id":"week","item_id":"butter"}""")
        assertEquals(emptyList(), names())
    }

    private fun ShownList.sectionOf(name: String) = items.single { it.name == name }.sectionId?.let(::section)?.name

    @Test
    fun `makes a new section that is there at once, also for other things and on other lists of the household`() {
        lists.update("week", "milk", requireNotNull(lists.list("week")).intoNewSection(" Te & kaffe "))

        val before = requireNotNull(lists.list("week"))
        assertEquals(listOf("dairy", "Te & kaffe"), before.sections.map { it.name })
        assertEquals("Te & kaffe", before.sectionOf("milk"))
        assertEquals(listOf("dairy", "Te & kaffe"), lists.list("party")?.sections?.map { it.name })

        val chosen = before.sections.last().id
        assertEquals(NewDetails(sectionName = "Te & kaffe"), before.intoSection(chosen))
        lists.update("week", "butter", before.intoSection(chosen))
        assertEquals("Te & kaffe", lists.list("week")?.sectionOf("butter"))
        assertEquals(2, lists.list("week")?.sections?.size)
    }

    @Test
    fun `shows a usual section in the language of whoever looks, and knows it by its name in any language`() {
        fun shownIn(lang: Lang, vararg names: String) = sectionsIn(lang, names.map { Section(it, it) }).map { it.name }

        assertEquals(listOf("Mejeri och ägg", "Fryst"), shownIn(Lang.SV, "Dairy and eggs", "Frozen"))
        assertEquals(listOf("Dairy and eggs"), shownIn(Lang.EN, "mejeri och ägg"))
        assertEquals(listOf("Från gården", "FROZEN"), shownIn(Lang.EN, "Från gården", "FROZEN"))
        assertEquals(
            listOf("Dairy and eggs", "Fryst", "Mejeri och ägg"),
            shownIn(Lang.SV, "Dairy and eggs", "Frozen", "Mejeri och ägg"),
        )

        val shown = requireNotNull(lists.list("week"))
        val (dairy, mejeri) = listOf(Section("d", "Dairy and eggs"), Section("m", "Mejeri och ägg"))
        assertEquals(NewDetails(sectionId = "d"), shown.copy(sections = listOf(dairy)).intoNewSection("mejeri och ägg"))
        assertEquals(NewDetails(sectionId = "m"), shown.copy(sections = listOf(dairy, mejeri)).intoNewSection("Mejeri och ägg"))

        lists.update("week", "milk", NewDetails(sectionName = "Mejeri och ägg"))
        val waiting = requireNotNull(lists.list("week")).sections.last().id
        assertEquals(NewDetails(sectionId = "d"), shown.copy(sections = listOf(dairy)).intoSection(waiting))
    }

    @Test
    fun `knows a new section as soon as the server has answered, also when it was chosen before that`() {
        lists.update("week", "milk", NewDetails(sectionName = "Te & kaffe"))
        val chosen = requireNotNull(lists.list("week")).sections.last().id
        val made = household("dairy").copy(sections = listOf(Section("dairy", "dairy"), Section("s1", "Te & kaffe")))
        waiting.sent(
            waiting.all().single(),
            Written(
                listOf(
                    changed(item("milk", 6).copy(sectionId = "s1")),
                    change(ChangeKind.HOUSEHOLD, "home", 7, household = made),
                ),
                7,
            ),
        )

        val after = requireNotNull(lists.list("week"))
        assertEquals("Te & kaffe", after.sectionOf("milk"))
        assertEquals(NewDetails(sectionId = "s1"), after.intoSection(chosen))
        assertEquals(NewDetails(sectionId = "s1"), after.intoNewSection("te & KAFFE"))
        assertEquals(NewDetails(sectionId = ""), after.intoSection(""))
    }

    @Test
    fun `finds what was added also when it was on the list already`() {
        lists.add("week", WrittenItem("Milk", 2.0, "l"), id = "first")
        lists.add("week", WrittenItem("eggs", null, null), id = "second")

        val shown = requireNotNull(lists.list("week"))
        assertEquals(listOf("eggs", "milk"), shown.sorted(listOf("second", "first", "not yet")).landed.map { it.name })
    }

    @Test
    fun `finds the item when only that or its comment is named`() {
        wait("add_comment", """{"id":"hello","item_id":"milk","text":"the blue one"}""")
        assertEquals(listOf("the blue one"), shown("milk")?.comments?.map { it.text })
        assertEquals(emptyList(), shown("butter")?.comments)

        wait("delete_comment", """{"comment_id":"hello"}""")
        assertEquals(emptyList(), shown("milk")?.comments)

        wait("resolve_kept", """{"item_id":"milk","keep":false}""")
        assertEquals(listOf("butter"), names())
    }

    @Test
    fun `does not show what the server refused`() {
        waiting.refused(lists.tick("week", "milk"), RefusalCode.NOT_ALLOWED)

        assertEquals(emptyList(), shown("milk")?.ticks)
        assertNull(lists.list("gone"))
    }

    @Test
    fun `knows when something was last done on a list, by others or on this phone`() {
        fun latest() = lists.all().map { it.list }.single { it.id == "week" }.latest?.let { "${it.did.value} ${it.name} ${it.at}" }
        val touch = Touch(6, elin, "2026-12-27T11:00:00.000Z", Deed.AMOUNT, null, null, null, null)
        copy.take(listOf(changed(item("milk", 6).copy(touches = listOf(touch)))))
        assertEquals("amount milk 2026-12-27T11:00:00.000Z", latest())

        lists.tick("week", "butter")
        assertEquals("ticked butter 2026-12-27T12:01:00.000Z", latest())
    }

    @Test
    fun `sends what each thing on the screen does as the server wants it`() {
        lists.add("week", WrittenItem("cream", 2.0, "dl"), thingId = "thing")
        lists.add("week", WrittenItem("dill", null, null))
        lists.setAmount("week", "milk", Quantity(2.0, null))
        lists.setAmount("week", "milk", null)
        lists.update("week", "milk", NewDetails(sectionId = ""))
        lists.clear("week", listOf("milk"))
        lists.remove("week", "milk")
        lists.resolveKept("milk", keep = false)
        lists.comment("week", "milk", "the blue one")
        lists.deleteComment("hello")

        val milk = """"list_id":"week","item_id":"milk""""
        assertEquals(
            listOf(
                """{"list_id":"week","items":[{"id":"new-1","name":"cream","amount":2.0,"unit":"dl","thing_id":"thing"}]}""",
                """{"list_id":"week","items":[{"id":"new-2","name":"dill"}]}""",
                """{$milk,"amount":2.0,"unit":null}""",
                """{$milk,"amount":null,"unit":null}""",
                """{$milk,"section_id":""}""",
                """{"list_id":"week","item_ids":["milk"]}""",
                """{$milk}""",
                """{"item_id":"milk","keep":false}""",
                """{$milk,"id":"new-3","text":"the blue one"}""",
                """{"comment_id":"hello"}""",
            ),
            waiting.all().map { it.input.toString() },
        )
    }

    @Test
    fun `tells which things have changes that wait, and whether something is not on the list any more`() {
        lists.tick("week", "milk")
        lists.tick("party", "crisps")
        assertEquals(setOf("milk"), lists.list("week")?.unsent)

        lists.add("week", WrittenItem("eggs", null, null))
        assertEquals(setOf("milk", "new-1"), lists.list("week")?.unsent)
        assertEquals(3, lists.waitingCount())
        assertTrue(lists.isWaiting(setOf("butter", "crisps")))
        assertFalse(lists.isWaiting(setOf("butter")))

        lists.remove("week", "milk")
        assertNull(lists.list("week")?.item("milk"))
        assertEquals("eggs", lists.list("week")?.item("new-1")?.name)
    }

    @Test
    fun `puts a thing where it was the last time, and remembers what was bought`() {
        val gone = Removal(6, 5, elin, NOON, Deed.CLEARED, null)
        val eggs = item("eggs", 6, "Ägg").copy(sectionId = "dairy", removed = gone, removals = listOf(gone))
        copy.take(listOf(changed(eggs), changed(item("dill", 7).copy(removed = gone.copy(did = Deed.REMOVED)))))
        assertEquals(listOf("Ägg"), lists.list("week")?.boughtBefore)

        lists.add("week", WrittenItem("ägg", null, null))
        assertEquals("dairy", lists.list("week")?.items?.single { nameKey(it.name) == "ägg" }?.sectionId)
    }

    @Test
    fun `counts what someone has to choose about, and shows it as settled at once`() {
        val removal = Removal(6, 1, elin, NOON, Deed.REMOVED, null)
        val touch = Touch(7, elin.copy(id = "gun", accountId = "gun"), NOON, Deed.TICKED, null, null, null, null)
        val kept = item("milk", 7)
            .copy(kept = Kept(removal, listOf(touch)), touches = listOf(touch), removals = listOf(removal))
        copy.take(listOf(changed(kept)))
        copy.haveSeen(7)
        fun toLookAt() = lists.all().map { "${it.list.id} ${it.toLookAt}" }
        assertEquals(listOf("party 0", "week 1"), toLookAt())
        val notice = Notice(
            "kept", NoticeKind.ITEM_KEPT, NOON, touch.by, "milk", "week", null, "milk", null, kept.kept,
        )
        assertEquals(true, lists.isOpen(notice))
        assertEquals(true, lists.isOpen(notice.copy(listId = "not here yet")))

        lists.resolveKept("milk", keep = true)
        assertEquals(listOf("party 0", "week 0"), toLookAt())
        assertEquals(false, lists.isOpen(notice))
        assertEquals(setOf("milk", "butter"), names()?.toSet())
    }

    @Test
    fun `tells what the server refused until the person has seen it`() {
        assertNull(lists.refused())
        val changes = listOf(
            lists.tick("week", "milk"),
            lists.add("week", WrittenItem("eggs", null, null)),
            lists.untick("week", "gone"),
            wait("tick_item", """{"list_id":{},"item_id":{}}"""),
        )
        changes.forEach { waiting.refused(it, RefusalCode.NOT_FOUND) }
        lists.tick("week", "butter")

        val refused = lists.refused()
        assertEquals(listOf("milk", "eggs"), refused?.names)
        refused?.let(lists::forget)

        assertNull(lists.refused())
        assertEquals(1, lists.waitingCount())
    }
}
