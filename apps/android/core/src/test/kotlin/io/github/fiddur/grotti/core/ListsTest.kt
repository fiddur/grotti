package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.ShoppingList
import io.github.fiddur.grotti.api.models.Touch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import java.nio.file.Files
import java.time.Instant
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ListsTest {
    private val sql = TestSql(Files.createTempDirectory("lists").resolve("grotti.db").toString())
    private val copy = LocalCopy(sql, "0.3.0")
    private var made = 0
    private var minute = 0L
    private val waiting = Waiting(sql, copy, "0.3.0", { Instant.parse(NOON).plusSeconds(60 * ++minute) }, { "c${++made}" })
    private val lists = Lists(copy, waiting)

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
        assertEquals(listOf(1 to 0, 1 to 1), lists.all().map { it.left to it.ticked })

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
        fun latest() = lists.all().single { it.id == "week" }.latest?.let { "${it.did.value} ${it.name} ${it.at}" }
        val touch = Touch(6, elin, "2026-12-27T11:00:00.000Z", Deed.AMOUNT, null, null, null, null)
        copy.take(listOf(changed(item("milk", 6).copy(touches = listOf(touch)))))
        assertEquals("amount milk 2026-12-27T11:00:00.000Z", latest())

        lists.tick("week", "butter")
        assertEquals("ticked butter 2026-12-27T12:01:00.000Z", latest())
    }
}
