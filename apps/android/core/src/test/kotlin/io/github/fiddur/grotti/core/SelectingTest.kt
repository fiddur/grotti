package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Label
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.ShoppingList
import java.nio.file.Files
import java.time.Instant
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull

class SelectingTest {
    private val sql = TestSql(Files.createTempDirectory("selecting").resolve("grotti.db").toString())
    private val copy = LocalCopy(sql, "0.9.0")
    private var made = 0
    private var minute = 0L
    private val waiting = Waiting(sql, copy, "0.9.0", { Instant.parse(NOON).plusSeconds(60 * ++minute) }, { "c${++made}" })
    private val lists = Lists(copy, waiting)
    private val now = Label("now", "Needed now", "❗")
    private val found = Label("found", "If found", null)

    init {
        copy.belongsTo(me())
        copy.startReading()
        copy.take(listOf(list("week"), list("party").copy(householdId = "other")), listOf(household().copy(labels = listOf(now, found))))
        copy.take(ShoppingList(list("week"), emptyList(), listOf(item("milk"), item("butter"), item("eggs", also = listOf("egg"))), 5))
        copy.take(ShoppingList(list("party").copy(householdId = "other"), emptyList(), listOf(item("crisps", list = "party")), 5, listOf(now)))
        copy.haveReadAll()
    }

    @AfterTest
    fun close() = sql.close()

    private fun shown() = assertNotNull(lists.list("week"))

    private fun items(vararg ids: String): List<Item> = shown().items.selected(ids.toList())

    private fun labelled() = shown().run { items.associate { item -> item.id to labels.of(item).map { it.id } } }

    @Test
    fun `selects by any id that a thing has had, and forgets what is gone`() {
        val eggs = items("egg").single()

        assertEquals(listOf("milk", "eggs"), listOf("milk").turned(eggs))
        assertEquals(listOf("milk"), listOf("milk", "egg").turned(eggs))
        assertEquals(listOf("milk"), items("milk", "cream").map { it.id })
    }

    @Test
    fun `marks all with a label, and takes it off when all have it`() {
        lists.turnLabel(items("milk"), now)
        lists.turnLabel(items("milk", "eggs"), now)
        assertEquals(mapOf("milk" to listOf("now"), "butter" to emptyList(), "eggs" to listOf("now")), labelled())
        assertEquals(2, waiting.all().size)

        lists.turnLabel(items("eggs"), found)
        assertEquals(listOf("now", "found"), labelled()["eggs"])

        lists.turnLabel(items("milk", "eggs"), now)
        assertEquals(mapOf("milk" to emptyList(), "butter" to emptyList(), "eggs" to listOf("found")), labelled())
    }

    @Test
    fun `brings back what was removed, as it was`() {
        lists.turnLabel(items("milk"), now)
        val removed = items("milk", "eggs")
        lists.remove(removed)
        assertEquals(listOf("butter"), shown().items.map { it.id })

        lists.regretRemoving(removed.map { it.id })
        assertEquals(listOf("now"), labelled()["milk"])
        assertEquals(setOf("milk", "butter", "eggs"), shown().items.map { it.id }.toSet())
        assertEquals(emptyList(), shown().items.filter { it.kept != null })
    }

    @Test
    fun `cannot bring back what an app needs`() {
        val part = ItemPart("part", 1, ItemPartKind.NEED, elin, NOON, amount = null, unit = null, label = null, url = null)
        val removed = listOf(items("milk").single().copy(parts = listOf(part)), items("eggs").single()).removedAt(5)

        assertEquals(Removed("week", 2, "milk", listOf("eggs"), 5), removed)
    }

    @Test
    fun `only puts back what is ticked`() {
        lists.tick("week", "milk")
        lists.putBack(items("milk", "butter"))

        assertEquals(listOf("tick_item", "untick_item"), waiting.all().map { it.operation })
        assertEquals(emptyList(), shown().items.filter { it.isTicked })
    }

    @Test
    fun `knows the labels of a list also when the household is not there to see`() {
        assertEquals(listOf(now), lists.list("party")?.labels)
        assertEquals(listOf("Behövs nu", "Till festen"), labelsIn(Lang.SV, listOf(now, Label("party", "Till festen", null))).map { it.name })
    }
}
