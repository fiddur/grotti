package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.ChangeKind
import kotlinx.serialization.json.JsonObject
import java.time.Instant
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class LocalCopyTest {
    private val sql = TestSql()
    private val copy = LocalCopy(sql, "0.3.0")

    @AfterTest
    fun close() = sql.close()

    private fun read() {
        copy.belongsTo(me())
        copy.startReading()
        copy.take(listOf(list("week"), list("tools")), listOf(household("fruit", "dairy")))
        copy.take(listed("week", seen = 12, item("milk", 3), item("butter", 4)))
        copy.take(listed("tools", seen = 10, item("nails", 5, list = "tools")))
        copy.haveReadAll()
    }

    private fun names(list: String = "week") = copy.items(list).map { it.name }.toSet()

    @Test
    fun `holds every list and what is on it`() {
        read()

        assertEquals(listOf("tools", "week"), copy.lists().map { it.id })
        assertEquals(setOf("milk", "butter"), names())
        assertEquals(setOf("nails"), names("tools"))
        assertEquals(emptyList(), copy.unread)
        assertTrue(copy.isComplete)
    }

    @Test
    fun `has seen no more than the list that was read first`() {
        read()

        assertEquals(10, copy.seen)
    }

    @Test
    fun `takes a newer item, and leaves an older one`() {
        read()

        copy.take(listOf(changed(item("milk", 13, "oat milk")), changed(item("butter", 2, "margarine"))), upTo = 13)

        assertEquals(setOf("oat milk", "butter"), names())
        assertEquals(13, copy.seen)
    }

    @Test
    fun `does not say that it has seen what it only got as an answer to a change`() {
        read()

        copy.take(listOf(changed(item("milk", 20))))

        assertEquals(10, copy.seen)
    }

    @Test
    fun `drops what is no longer on a list that is read again, but not what came later`() {
        read()
        copy.take(listOf(changed(item("eggs", 30))))

        copy.take(listed("week", seen = 25, item("milk", 3)))

        assertEquals(setOf("milk", "eggs"), names())
    }

    @Test
    fun `an item takes over from the one it was joined with`() {
        read()

        copy.take(listOf(changed(item("butter", 14, also = listOf("milk")))))

        assertEquals(setOf("butter"), names())
    }

    @Test
    fun `reads a list it gets, and forgets one it loses`() {
        read()

        copy.take(
            listOf(
                change(ChangeKind.LIST_ADDED, "party", 14, list = list("party")),
                change(ChangeKind.LIST_GONE, "week", 15),
                changed(item("late", 16)),
            ),
            upTo = 16,
        )

        assertEquals(listOf("party", "tools"), copy.lists().map { it.id })
        assertEquals(listOf("party"), copy.unread)
        assertEquals(emptySet(), names())
    }

    @Test
    fun `the sections are in the order of the household, and a guest has those of the list`() {
        copy.startReading()
        copy.take(listOf(list("week"), list("theirs", household = null)), listOf(household("fruit", "dairy")))
        copy.take(listed("week", seen = 1))
        copy.take(listed("theirs", seen = 1).copy(list = list("theirs", household = null)))

        assertEquals(listOf("fruit", "dairy"), copy.sections("week").map { it.id })
        assertEquals(listOf("dairy"), copy.sections("theirs").map { it.id })
    }

    @Test
    fun `another version of the app still shows the copy, but reads it again`() {
        read()

        val updated = LocalCopy(sql, "0.4.0")

        assertEquals(2, updated.items("week").size)
        assertFalse(updated.isComplete)
        assertFalse(updated.isBeingRead)
    }

    @Test
    fun `has seen what is shown until everything has been read again`() {
        read()
        val updated = LocalCopy(sql, "0.4.0")

        updated.startReading(from = 90)
        updated.take(listOf(list("week"), list("tools")), listOf(household("fruit")))
        updated.take(listed("week", seen = 95, item("milk", 80)))
        assertEquals(10, updated.seen)
        assertEquals(listOf("tools"), updated.unread)

        updated.take(listed("tools", seen = 92))
        updated.haveReadAll()
        assertEquals(90, updated.seen)
    }

    @Test
    fun `reads the lists that came while it was reading, and not the others again`() {
        copy.startReading()
        copy.take(listOf(list("week")), emptyList())
        copy.take(listed("week", seen = 5))
        copy.take(listOf(list("week"), list("party")), listOf(household("fruit")))

        assertEquals(listOf("party"), copy.unread)
        assertEquals(listOf("home"), copy.households().map { it.id })
    }

    @Test
    fun `takes an older state from a server that was restored`() {
        read()

        copy.startReading(from = 4)
        assertEquals(0, copy.seen)
        copy.take(listOf(list("week")), emptyList())
        copy.take(listed("week", seen = 4, item("milk", 2, "old milk")).copy(list = list("week", name = "Before")))
        copy.haveReadAll()

        assertEquals(listOf("Before"), copy.lists().map { it.name })
        assertEquals(setOf("old milk"), names())
        assertEquals(4, copy.seen)
    }

    @Test
    fun `follows the household, and forgets it when the person has left`() {
        read()

        copy.take(listOf(change(ChangeKind.HOUSEHOLD, "home", 14, household = household("bread"))))
        assertEquals(listOf("bread"), copy.sections("week").map { it.id })

        copy.take(listOf(change(ChangeKind.HOUSEHOLD_GONE, "home", 15)))
        assertEquals(emptyList(), copy.households())
    }

    @Test
    fun `is thrown away when someone else signs in, with what was waiting`() {
        read()
        val waiting = Waiting(sql, copy, "0.3.0", { Instant.parse(NOON) }, { "change-1" })
        waiting.add("tick_item", JsonObject(emptyMap()))

        copy.belongsTo(me("elin"))
        assertEquals(1, waiting.all().size)

        copy.belongsTo(me("olle"))
        assertEquals("olle", copy.person?.id)
        assertEquals(0, waiting.all().size)
        assertEquals(emptyList(), copy.lists())
        assertFalse(copy.isComplete)
    }

    @Test
    fun `leaves out what it cannot read`() {
        read()
        sql.run("update held set body = '{}' where id = 'milk'")

        assertEquals(setOf("butter"), names())
        assertNull(LocalCopy(TestSql(), "0.3.0").person)
    }

    @Test
    fun `saves nothing of a change that fails halfway`() {
        read()

        runCatching {
            copy.write {
                copy.gone("week")
                error("The battery is out")
            }
        }

        assertEquals(setOf("milk", "butter"), names())
    }
}
