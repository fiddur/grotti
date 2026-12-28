package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Tick
import io.github.fiddur.grotti.api.models.Touch
import kotlinx.serialization.Serializable
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@Serializable
private data class SpotCase(
    val about: String,
    val written: List<String>,
    val spots: List<String>,
    val holding: Map<String, List<String>>,
)

class SpotsTest {
    private val home = household("dairy").copy(
        places = listOf(place("boxes", "Cellar"), place("shelf", "Cellar"), place("fridge", "Kitchen")),
    )

    private fun held(name: String, placeId: String?, spot: String = "", level: StockLevel = StockLevel.SOME) =
        thing(name, 1, name, stock(placeId, level).copy(spot = spot))

    private val shown = ShownPantry(
        home,
        Things(
            listOf(
                held("Barley", "boxes", "J10"),
                held("Buckwheat", "boxes", "B"),
                held("Lentils", "boxes", "a"),
                held("Milk", "fridge"),
                held("Oats", "boxes", "J2"),
                held("Onions", "shelf"),
                held("Rice", "boxes", "A, B"),
                held("Salt", "boxes"),
                held("Tea", "boxes", "K", StockLevel.OUT),
                held("Yeast", null),
            ),
        ),
    )

    @Test
    fun `spots come out as in the cases`() {
        for ((about, written, spots, holding) in casesIn<List<SpotCase>>("amount-cases/spots.json")) {
            assertEquals(spots, spotsOf(written), about)
            for ((one, within) in holding) assertEquals(within, spotsHolding(one, spots), "$about, $one")
        }
    }

    private fun told(rows: List<PantryRow>): List<String> = rows.map { row ->
        when (row) {
            is PantryRow.OfRoom -> "# ${row.room}"
            is PantryRow.OfPlace -> "${row.place?.id}: ${row.count}"
            is PantryRow.OfSpot -> "${row.spot}: ${row.names.joinToString(" · ")}${if (row.isLast) "." else ""}"
            is PantryRow.OfThing -> "- ${row.thing.name}${if (row.isLast) "." else ""}"
            is PantryRow.MoreInSpot -> "+ ${row.spot}${if (row.isLast) "." else ""}"
        }
    }

    @Test
    fun `folded spots tell what is in them, after what is nowhere in particular`() {
        val rows = shown.byPlace(isOpen = { _, spot -> spot == "J2" }) { it?.id == "boxes" }

        assertEquals(
            listOf(
                "# Cellar", "boxes: 6", "- Salt", "a: Lentils · Rice", "B: Buckwheat · Rice",
                "J2: Oats", "- Oats", "+ J2", "J10: Barley.",
            ),
            told(rows),
        )
        assertEquals(rows.size, rows.map { it.key }.distinct().size)
    }

    @Test
    fun `a thing in two open spots has a row in each, with a key of its own`() {
        val rows = shown.byPlace()

        assertEquals(2, rows.count { it is PantryRow.OfThing && it.thing.name == "Rice" })
        assertEquals(rows.size, rows.map { it.key }.distinct().size)
        assertEquals(listOf("null: 1", "- Yeast."), told(rows).takeLast(2))
    }

    @Test
    fun `a spot is found alone or after the name of its place, and shown without the rest of the place`() {
        assertEquals(mapOf("boxes" to listOf("J10")), shown.spotsLike("j10"))
        assertEquals(mapOf("boxes" to listOf("B")), shown.spotsLike("boxes b"))
        assertEquals(emptyMap(), shown.spotsLike("fridge b"))

        val spots = shown.spotsLike("boxes b")

        assertEquals(
            listOf("# Cellar", "boxes: 2", "B: Buckwheat · Rice", "- Buckwheat", "- Rice", "+ B."),
            told(shown.byPlace(spots) { it?.id in spots }),
        )
    }

    @Test
    fun `an empty spot that is looked for is told about too`() {
        val spots = shown.spotsLike("boxes k")

        assertEquals(listOf("# Cellar", "boxes: 0", "K: ", "+ K."), told(shown.byPlace(spots) { it?.id in spots }))
        assertEquals(
            listOf("# Cellar", "boxes: 0", "K: ."),
            told(shown.byPlace(spots, { _, _ -> false }) { it?.id in spots }),
        )
        assertFalse(shown.byPlace(spots) { it?.id in spots }.any { it is PantryRow.OfPlace && it.isLast })
    }

    @Test
    fun `a spot is only written when counting if the thing was not known to be there`() {
        fun written(name: String, seenIn: String) =
            shown.spotToWrite(shown.things.single { it.name == name }, "boxes", seenIn)

        assertNull(written("Rice", "a"))
        assertNull(written("Rice", "B"))
        assertEquals("J2", written("Rice", "J2"))
        assertEquals("a", written("Salt", "a"))
        assertNull(written("Barley", ""))
        assertEquals("B", shown.spotToWrite(null, "boxes", "B"))
    }

    @Test
    fun `sorts by place and then by spot, within the room that is chosen`() {
        val there = shown.things.filterNot { it.name == "Tea" }
        val inCellar = there.filter { shown.isInRoom(it, "Cellar") }

        assertEquals(listOf("Cellar", "Kitchen"), shown.rooms)
        assertEquals(
            listOf("Salt", "Lentils", "Rice", "Buckwheat", "Oats", "Barley", "Onions", "Milk", "Yeast"),
            shown.byWhere(there, null).map { it.name },
        )
        assertEquals("Onions", shown.byWhere(inCellar, "Cellar").last().name)
        assertFalse(inCellar.any { it.name == "Milk" })
    }

    @Test
    fun `counts the spots of a place one after another`() {
        assertEquals(
            listOf("" to 1, "a" to 2, "B" to 2, "J2" to 1, "J10" to 1, "K" to 1),
            shown.spotsToCount("boxes", shown.toCount("boxes")).map { (spot, ids) -> spot to ids.size },
        )
        assertEquals(emptyList(), shown.spotsToCount("fridge", shown.toCount("fridge")))
    }

    @Test
    fun `the list to add to is the first until one is chosen, and again when that one is gone`() {
        val lists = listOf(
            list("week").copy(name = "Week"),
            list("chemist").copy(name = "Chemist"),
            list("own").copy(name = "Own", householdId = null),
        ).ofHousehold("home")

        assertEquals(listOf("Chemist", "Week"), lists.map { it.name })
        assertEquals("chemist", lists.listFor(null)?.id)
        assertEquals("week", lists.listFor("week")?.id)
        assertEquals("chemist", lists.listFor("own")?.id)
        assertNull(emptyList<Nothing>().listFor("week"))
    }

    @Test
    fun `what was just added can be taken back while nothing more has been done with it`() {
        val part = ItemPart("part", 1, ItemPartKind.ADDED, elin, NOON, null, null, null, null)
        val adding = Touch(1, elin, NOON, Deed.ADDED, null, null, null, null)
        val added = item("milk", name = "Milk").copy(parts = listOf(part), touches = listOf(adding))

        assertTrue(added.isJustAdded(listOf("milk")))
        assertFalse(added.isJustAdded(emptyList()))
        assertFalse(added.copy(ticks = listOf(Tick(2, elin, NOON))).isJustAdded(listOf("milk")))
        assertFalse(added.copy(parts = listOf(part, part)).isJustAdded(listOf("milk")))
        for (did in listOf(Deed.AMOUNT, Deed.DETAILS)) {
            val touched = added.copy(touches = listOf(adding, adding.copy(seq = 2, by = elin.copy(id = "olle", accountId = "olle"), did = did)))
            assertFalse(touched.isJustAdded(listOf("milk")), "$did")
        }
    }
}
