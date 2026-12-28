package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ShoppingList
import io.github.fiddur.grotti.api.models.Tick
import java.nio.file.Files
import java.time.Duration
import java.time.Instant
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class TripsTest {
    private val file = Files.createTempDirectory("trips").resolve("grotti.db").toString()
    private var sql = TestSql(file)
    private var clock = Instant.parse(NOON)
    private var made = 0
    private var copy = LocalCopy(sql, "0.7.0")
    private var waiting = waiting()
    private var lists = lists()

    private fun waiting() = Waiting(sql, copy, "0.7.0", { clock }, { "c${++made}" })

    private fun lists() = Lists(copy, waiting, { clock }) { "new-${++made}" }

    init {
        copy.belongsTo(me())
        copy.startReading()
        copy.take(listOf(list("week"), list("party")), listOf(household("dairy")))
        copy.take(ShoppingList(list("week"), emptyList(), listOf(item("milk"), item("butter")), 5))
        copy.take(ShoppingList(list("party"), emptyList(), emptyList(), 5))
        copy.haveReadAll()
    }

    @AfterTest
    fun close() = sql.close()

    private fun later(minutes: Long) {
        clock = clock.plus(Duration.ofMinutes(minutes))
    }

    private fun openAgain() {
        sql.close()
        sql = TestSql(file)
        copy = LocalCopy(sql, "0.7.0")
        waiting = waiting()
        lists = lists()
    }

    private val week get() = requireNotNull(lists.list("week"))

    private val beganAt get() = assertNotNull(lists.trips.on("week")).beganAt

    private fun milk() = week.items.single { it.id == "milk" }

    private fun putOffAt(at: String): Item = item("milk", 6).copy(nextTime = listOf(Tick(6, elin, at)))

    @Test
    fun `someone shops from one list until they are done, also when the app has been closed`() {
        lists.startShopping("week")
        assertEquals(NOON, beganAt)
        assertNull(lists.trips.on("party"))

        openAgain()
        assertEquals(NOON, beganAt)
        assertFalse(copy.knowsShopping)

        lists.stopShopping("week")
        assertNull(lists.trips.on("week"))
        assertTrue(copy.knowsShopping)
        assertEquals(listOf("start_shopping", "stop_shopping"), waiting.unsent().map { it.operation })
    }

    @Test
    fun `it is over when nobody has touched the list for three hours, but not while they do`() {
        lists.startShopping("week")
        later(minutes = 179)
        assertEquals(Duration.ofMinutes(1), lists.trips.left(requireNotNull(lists.trips.on("week"))))
        lists.trips.touch("week")
        later(minutes = 179)
        assertNotNull(lists.trips.on("week"))
        later(minutes = 1)
        assertNull(lists.trips.on("week"))
        lists.trips.touch("week")
        assertNull(lists.trips.on("week"))
    }

    @Test
    fun `nobody else on the phone goes on with it`() {
        lists.startShopping("week")
        copy.belongsTo(me("olle"))
        assertNull(lists.trips.on("week"))
    }

    @Test
    fun `is not told as changes that wait`() {
        lists.startShopping("week")
        assertEquals(0, lists.waitingCount())
        assertTrue(lists.hasUnsent)
        lists.putOff("week", "milk")
        assertEquals(1, lists.waitingCount())
    }

    @Test
    fun `what is put off is out of the way until someone starts to shop again`() {
        lists.startShopping("week")
        later(minutes = 5)
        lists.putOff("week", "milk")
        assertTrue(milk().isPutOff(beganAt))
        assertTrue(milk().isForNextTime(week.list))
        assertEquals(Counted(left = 1, ticked = 0), week.countedWhile(beganAt))
        assertEquals(LeftOnList(forNextTime = 1, others = 1), week.whatIsLeft { it.isForNextTime(week.list) })
        assertEquals(2, week.list.left)

        lists.stopShopping("week")
        assertTrue(milk().isForNextTime(week.list))

        later(minutes = 5)
        lists.startShopping("week")
        assertFalse(milk().isPutOff(beganAt))
        assertFalse(milk().isForNextTime(week.list))
        assertEquals("elin", milk().lastPutOff?.by?.id)
    }

    @Test
    fun `is there again when it is brought back, and gone from there when it is ticked`() {
        lists.startShopping("week")
        later(minutes = 1)
        lists.putOff("week", "milk")
        lists.bringBack("week", "milk")
        assertNull(milk().lastPutOff)

        lists.putOff("week", "milk")
        lists.tick("week", "milk")
        assertFalse(milk().isPutOff(beganAt))
        assertTrue(milk().isTicked)
    }

    @Test
    fun `starts after what was put off by a clock that is ahead`() {
        copy.take(listOf(changed(putOffAt("2026-12-27T12:20:00.000Z"))))
        lists.startShopping("week")

        assertEquals("2026-12-27T12:20:00.001Z", beganAt)
        assertFalse(milk().isPutOff(beganAt))
    }
}
