package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.ChangeStamp
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.ShoppingList
import io.github.fiddur.grotti.api.models.Tick
import io.github.fiddur.grotti.api.models.Touch
import io.github.fiddur.grotti.api.models.Written
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.nio.file.Files
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class WaitingTest {
    private val file = Files.createTempDirectory("waiting").resolve("grotti.db").toString()
    private var made = 0

    private fun inApp(version: String, steps: List<InputStep> = emptyList(), work: (LocalCopy, Waiting) -> Unit) =
        TestSql(file).use { sql ->
            val copy = LocalCopy(sql, version)
            work(copy, Waiting(sql, copy, version, { Instant.parse(NOON) }, { "change-${++made}" }, steps))
        }

    private fun ticking(item: String) =
        JsonObject(mapOf("list_id" to JsonPrimitive("week"), "item_id" to JsonPrimitive(item)))

    @Test
    fun `waits in the order it was made, also after the app has been closed`() {
        inApp("0.3.0") { copy, waiting ->
            copy.haveSeen(7)
            waiting.add("tick_item", ticking("milk"))
            waiting.add("tick_item", ticking("butter"))
        }

        inApp("0.3.0") { _, waiting ->
            assertEquals(listOf(ticking("milk"), ticking("butter")), waiting.all().map { it.input })
            assertEquals(ChangeStamp("change-1", NOON, 7), waiting.unsent().firstOrNull()?.stamp)
        }
    }

    @Test
    fun `stops waiting when the server has it, and the copy has the answer`() = inApp("0.3.0") { copy, waiting ->
        copy.take(listOf(list("week")), emptyList())
        val change = waiting.add("tick_item", ticking("milk"))

        waiting.sent(change, Written(listOf(changed(item("milk", 9))), 9))

        assertNull(waiting.unsent().firstOrNull())
        assertEquals(listOf("milk"), copy.items("week").map { it.id })
    }

    @Test
    fun `what the server refused is kept to be told, but not sent again`() = inApp("0.3.0") { _, waiting ->
        val change = waiting.add("tick_item", ticking("milk"))
        waiting.add("tick_item", ticking("butter"))

        waiting.refused(change, RefusalCode.NOT_FOUND)

        assertEquals(ticking("butter"), waiting.unsent().firstOrNull()?.input)
        assertEquals(listOf(RefusalCode.NOT_FOUND, null), waiting.all().map { it.refused })
    }

    @Test
    fun `nobody is told when the server would not hear who is shopping`() = inApp("0.7.0") { copy, waiting ->
        copy.take(listOf(list("week")), emptyList())
        val list = JsonObject(mapOf("list_id" to JsonPrimitive("week")))
        val (start, stop) = listOf("start_shopping", "stop_shopping").map { waiting.add(it, list) }

        waiting.refused(start, RefusalCode.NOT_FOUND)
        waiting.sent(stop, Written(emptyList(), 9))

        assertEquals(emptyList(), waiting.all())
        assertEquals(0, copy.untold.count)
    }

    @Test
    fun `is written anew by the steps that came after the app that made it`() {
        inApp("0.4.0") { _, waiting -> waiting.add("tick_item", ticking("milk")) }
        fun step(version: String, operation: String = "tick_item") = InputStep(version, operation) { input ->
            JsonObject(input + ("steps" to JsonPrimitive((input["steps"] as? JsonPrimitive)?.content.orEmpty() + version)))
        }

        inApp("0.6.0", listOf(step("0.6.0"), step("0.5.0"), step("0.4.0"), step("0.5.0", "add_items"))) { _, waiting ->
            assertEquals(JsonObject(ticking("milk") + ("steps" to JsonPrimitive("0.5.00.6.0"))), waiting.unsent().firstOrNull()?.input)
        }
    }

    @Test
    fun `has a new minor version for each step, since the last number of a build of develop counts builds`() {
        assertEquals(emptyList(), inputSteps.filterNot { it.version.endsWith(".0") })
    }

    @Test
    fun `counts as done after what the person saw, also when another clock is a little ahead`() {
        fun madeAt(seen: ShoppingList) = TestSql(":memory:").use { sql ->
            val copy = LocalCopy(sql, "0.3.0")
            copy.take(seen)
            val waiting = Waiting(sql, copy, "0.3.0", { Instant.parse(NOON) }, { "change-${++made}" })

            List(2) { waiting.add("tick_item", ticking("milk")).stamp.madeAt }
        }

        fun touched(at: String) = item("milk").copy(touches = listOf(Touch(2, elin, at, Deed.TICKED, null, null, null, null)))
        fun week(vararg items: Item) = ShoppingList(list("week"), emptyList(), items.toList(), 2)
        val ahead = "2026-12-27T12:00:04.000Z"
        val after = listOf("2026-12-27T12:00:04.001Z", "2026-12-27T12:00:04.002Z")

        assertEquals(after, madeAt(week(touched(ahead))))
        assertEquals(after, madeAt(week(item("milk").copy(nextTime = listOf(Tick(2, elin, ahead))))))
        assertEquals(after, madeAt(week(item("milk")).run { copy(list = list.copy(shoppedAt = ahead)) }))
        assertEquals(listOf(NOON, NOON), madeAt(week(touched("2026-12-27T12:00:30.000Z"))))
    }
}
