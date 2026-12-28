package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.ChangeKind
import io.github.fiddur.grotti.api.models.LangFrom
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
        copy.take(listed("week", seen = 10, item("milk", 3), item("butter", 4)))
        copy.take(listed("tools", seen = 12, item("nails", 5, list = "tools")))
        copy.haveReadAll()
    }

    private fun names(list: String = "week") = copy.items(list).map { it.name }.toSet()

    @Test
    fun `holds every list and what is on it`() {
        read()

        assertEquals(listOf("tools", "week"), copy.lists().map { it.id })
        assertEquals(setOf("milk", "butter"), names())
        assertEquals(setOf("nails"), names("tools"))
        assertEquals(emptyList(), copy.unreadLists)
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

        copy.take(listOf(changed(item("milk", 13, "oat milk")), changed(item("butter", 2, "margarine"))))
        copy.haveSeen(13)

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
        )

        assertEquals(listOf("party", "tools"), copy.lists().map { it.id })
        assertEquals(listOf("party"), copy.unreadLists)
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
    fun `shows what an older version saved, from before a field was there`() {
        read()
        listOf("ica_name", "ica_state", "ica_through").forEach {
            sql.run("update held set body = json_remove(body, ?) where kind = 'LIST'", "$.$it")
        }

        val updated = LocalCopy(sql, "0.4.0")

        assertEquals(listOf("tools", "week"), updated.lists().map { it.id })
        assertNull(updated.list("week")?.icaState)
    }

    @Test
    fun `has seen what is shown until everything has been read again`() {
        read()
        val updated = LocalCopy(sql, "0.4.0")

        updated.startReading(from = 90)
        updated.take(listOf(list("week"), list("tools")), listOf(household("fruit")))
        updated.take(listed("week", seen = 95, item("milk", 80)))
        assertEquals(10, updated.seen)
        assertEquals(listOf("tools"), updated.unreadLists)

        updated.take(listed("tools", seen = 96))
        updated.haveReadAll()
        assertEquals(90, updated.seen)
    }

    @Test
    fun `reads the lists that came while it was reading, and not the others again`() {
        copy.startReading()
        copy.take(listOf(list("week")), emptyList())
        copy.take(listed("week", seen = 5))
        copy.take(listOf(list("week"), list("party")), listOf(household("fruit")))

        assertEquals(listOf("party"), copy.unreadLists)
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
    fun `knows what language the person wants, for as long as they are signed in`() {
        copy.clear()
        assertEquals(asPhone, copy.language)

        copy.belongsTo(me())
        assertEquals(asPhone, copy.language)

        copy.belongsTo(me().copy(langFrom = LangFrom.PERSON))
        assertEquals(Language("sv", isTheirOwn = true), copy.language)

        copy.belongsTo(me().copy(langFrom = LangFrom.SERVER))
        assertEquals(Language("sv", isTheirOwn = false), copy.language)

        sql.run("delete from fact where name = 'language'")
        assertNull(copy.language)

        copy.belongsTo(me().copy(langFrom = LangFrom.PERSON))
        copy.clear()
        assertEquals(asPhone, copy.language)
    }

    @Test
    fun `has nothing read again when the same person is told of again`() {
        copy.belongsTo(me())
        val before = copy.changed.value
        copy.belongsTo(me())
        assertEquals(before, copy.changed.value)

        copy.belongsTo(me().copy(name = "Elin Ek"))
        assertEquals("Elin Ek", copy.person?.name)
        assertEquals(before + 1, copy.changed.value)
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
                copy.listGone("week")
                error("The battery is out")
            }
        }

        assertEquals(setOf("milk", "butter"), names())
    }

    @Test
    fun `reads again what was read before the server was restored`() {
        copy.startReading()
        copy.take(listOf(list("week"), list("tools")), emptyList())
        copy.take(listed("tools", seen = 50, item("nails", 48, list = "tools")))
        copy.take(listed("week", seen = 30, item("milk", 3)))

        assertEquals(emptyList(), copy.unreadLists)
        copy.take(listOf(list("week"), list("tools")), emptyList())
        assertEquals(listOf("tools"), copy.unreadLists)

        copy.take(listed("tools", seen = 30, item("nails", 7, list = "tools")))
        copy.haveReadAll()
        assertEquals(listOf(7L), copy.items("tools").map { it.seq })
        assertEquals(30, copy.seen)
    }

    @Test
    fun `what waits has seen nothing of a server that was restored`() {
        read()
        val waiting = Waiting(sql, copy, "0.3.0", { Instant.parse(NOON) }, { "change-1" })
        waiting.add("tick_item", JsonObject(emptyMap()))

        copy.startReading(from = 40)
        assertEquals(listOf(10L), waiting.all().map { it.stamp.seen })

        copy.startReading(from = 4)
        assertEquals(listOf(0L), waiting.all().map { it.stamp.seen })
    }

    @Test
    fun `another version of the app does not go on with a reading that was cut off`() {
        copy.startReading()

        assertTrue(copy.isBeingRead)
        assertFalse(LocalCopy(sql, "0.4.0").isBeingRead)
    }

    @Test
    fun `finds out that the server was restored also when a new version of the app reads everything`() {
        read()
        val waiting = Waiting(sql, copy, "0.3.0", { Instant.parse(NOON) }, { "change-1" })
        waiting.add("tick_item", JsonObject(emptyMap()))

        val updated = LocalCopy(sql, "0.4.0")
        updated.startReading()
        updated.take(listOf(list("week")), emptyList())
        updated.take(listed("week", seen = 4, item("milk", 3)))
        updated.haveReadAll()

        assertEquals(4, updated.seen)
        assertEquals(listOf(0L), waiting.all().map { it.stamp.seen })
    }
}
