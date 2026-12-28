package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockAdded
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.Count
import io.github.fiddur.grotti.core.merge.emptyStock
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class AtHomeTest {
    private val olle = elin.copy(id = "olle", name = "Olle", accountId = "olle")
    private val some = Count(StockLevel.SOME)
    private val home = household("dairy").copy(places = listOf(place("larder"), place("fridge")))

    private fun shownWith(vararg things: Thing) = ShownPantry(home, Things(things.toList()))

    @Test
    fun `plenty somewhere is plenty in total, and out only when it was there`() {
        fun total(vararg stock: Stock) = thing("rice", 1, "Rice", *stock).inTotal()

        assertEquals(AtHome(StockLevel.NOT_COUNTED, emptyList()), total())
        assertEquals(AtHome(StockLevel.OUT, emptyList()), total(stock("fridge", StockLevel.OUT)))
        assertEquals(
            AtHome(StockLevel.PLENTY, emptyList()),
            total(stock("fridge", StockLevel.PLENTY), stock("larder", StockLevel.SOME, 1.0, "kg")),
        )
        assertEquals(
            AtHome(StockLevel.SOME, listOf(Quantity(1.5, "kg"))),
            total(stock("fridge", StockLevel.SOME, 500.0, "g"), stock("larder", StockLevel.SOME, 1.0, "kg")),
        )
    }

    @Test
    fun `what is known to be somewhere is there, also when nobody has counted it`() {
        val rice = thing("rice", 1, "Rice", emptyStock("larder").copy(spot = "Top"), emptyStock("fridge"))

        assertEquals(AtHome(StockLevel.NOT_COUNTED, emptyList()), rice.inTotal())
        assertEquals(listOf<String?>("larder"), shownWith(rice).stockOf(rice).map { it.placeId })
        assertEquals(listOf(1, 0), listOf("larder", "fridge").map { shownWith(rice).countIn(it) })
    }

    @Test
    fun `tells who did something in a place last, but not who took some to another place`() {
        val counted = stock("larder", StockLevel.SOME)
        fun added(at: String, amount: Double?) = counted.copy(added = listOf(StockAdded(at, olle, at, amount, "g")))
        val before = "2026-12-27T11:00:00.000Z"
        val after = "2026-12-27T13:00:00.000Z"

        assertEquals(LastDone(elin, NOON, HowLast.COUNTED), counted.lastDone())
        assertEquals(LastDone(olle, after, HowLast.PUT_AWAY), added(after, 500.0).lastDone())
        assertEquals(LastDone(olle, after, HowLast.PUT_AWAY), added(after, null).lastDone())
        assertEquals(HowLast.COUNTED, added(after, -500.0).lastDone()?.how)
        assertEquals(HowLast.COUNTED, added(before, 500.0).lastDone()?.how)
        val usedUp = counted.copy(usedUp = Removal(1, 1, olle, after, Deed.USED_UP, "larder"))
        assertEquals(LastDone(olle, after, HowLast.USED_UP), usedUp.lastDone())
        assertNull(emptyStock(null).lastDone())
        assertNull(counted.copy(countedLevel = StockLevel.NOT_COUNTED).lastDone())
    }

    @Test
    fun `counts nothing as out, and no amount as some`() {
        assertEquals(Count(StockLevel.OUT), countOf(Quantity(0.0, "g")))
        assertEquals(some, countOf(null))
        assertEquals(Count(StockLevel.SOME, 2.0), countOf(Quantity(2.0, null)))
    }

    @Test
    fun `a level that is chosen goes with the amount that someone just wrote, or took away`() {
        val held = thing("rice", 1, "Rice", stock("larder", StockLevel.SOME, 300.0, "g")).stock.single()
        val kilo = JustWritten(Quantity(1.0, "kg"))

        assertEquals(Count(StockLevel.SOME, 300.0, "g"), held.chosen(StockLevel.SOME, null))
        assertEquals(Count(StockLevel.SOME, 1.0, "kg"), held.chosen(StockLevel.SOME, kilo))
        assertEquals(some, held.chosen(StockLevel.SOME, JustWritten(null)))
        assertEquals(some, held.chosen(StockLevel.SOME, JustWritten(Quantity(0.0, "g"))))
        assertEquals(Count(StockLevel.PLENTY), held.chosen(StockLevel.PLENTY, kilo))
        assertNull(held.copy(amounts = listOf(Quantity(1.0, "kg"), Quantity(2.0, "burk"))).chosen(StockLevel.SOME, null))
    }

    @Test
    fun `reads one amount or several with plus between, and nothing else`() {
        assertEquals(listOf(Quantity(500.0, "g")), readQuantities("500 g"))
        assertEquals(listOf(Quantity(500.0, "g"), Quantity(2.0, "burk")), readQuantities("500 g + 2 burkar"))
        assertEquals(emptyList(), readQuantities(" "))
        assertNull(readQuantities("500 g +"))
        assertNull(readQuantities("lite"))
    }

    @Test
    fun `changes only the names that somebody took away or wrote, and keeps what others wrote meanwhile`() {
        val withComma = "tomater, krossade"

        assertEquals(
            listOf("kanel", "hel kanel", "kanelstång"),
            namesAfter(listOf("kanel", "hel kanel"), "kanel", "kanel, kanelstång"),
        )
        assertEquals(listOf("hel kanel"), namesAfter(listOf("kanel", "hel kanel"), "kanel", ""))
        assertEquals(listOf(withComma, "passata"), namesAfter(listOf(withComma), withComma, "$withComma, passata"))
        assertEquals(listOf("passata"), namesAfter(listOf(withComma, "passata"), "$withComma, passata", "passata"))
        assertEquals(listOf("tomater"), namesAfter(listOf(withComma), withComma, "tomater"))
        assertEquals(emptyList(), namesAfter(emptyList(), "kanel, kanelstång", "kanel"))
        assertEquals(listOf("passata"), namesAfter(listOf("passata"), "", "Passata"))
    }

    @Test
    fun `puts a thing where it was, a new one with others of its section, and the rest in the first place`() {
        val milk = thing("milk", 1, "Milk", stock("fridge", StockLevel.OUT)).copy(sectionId = "dairy", usualPlaceId = "fridge")
        val rice = thing("rice", 1, "Rice", stock(null, StockLevel.SOME), stock("larder", StockLevel.SOME))
        val soap = thing("soap", 1, "Soap").copy(skipsPantry = true)
        val moved = thing("tea", 1, "Tea", stock("fridge", StockLevel.SOME)).copy(usualPlaceId = "a shelf that is gone")
        val goes = WhereItGoes(shownWith(milk, rice, soap, moved))
        fun of(name: String, sectionId: String? = null) = goes.of(item(name).copy(sectionId = sectionId))

        assertEquals(Goes.In("fridge"), of("milk"))
        assertEquals(Goes.In("larder"), of("rice"))
        assertEquals(Goes.NotKept, of("soap"))
        assertEquals(Goes.In("fridge"), of("tea"))
        assertEquals(Goes.In("fridge"), of("cream", "dairy"))
        assertEquals(Goes.In("larder"), of("lentils"))
        assertEquals(Goes.In(null), WhereItGoes(ShownPantry(household(), Things(emptyList()))).of(item("milk")))
    }

    @Test
    fun `counts what is in a place first, and then what has been there`() {
        val pantry = shownWith(
            thing("a", 1, "Apples", stock("larder", StockLevel.OUT)),
            thing("b", 1, "Beans", stock("larder", StockLevel.PLENTY), stock("fridge", StockLevel.SOME)),
            thing("c", 1, "Cocoa", stock(null, StockLevel.SOME)),
        )

        assertEquals(listOf("b", "a"), pantry.toCount("larder"))
        assertEquals(listOf("c"), pantry.toCount(null))
        assertEquals(1, pantry.countIn("larder"))
        assertEquals(listOf("larder", "fridge"), pantry.stockOf(pantry.things[1]).map { it.placeId })
    }

    @Test
    fun `a thing is found by its own name before the other names of others, and the first id goes before`() {
        val things = Things(
            listOf(
                thing("a", 1, "Porridge rice").copy(otherNames = listOf("Rice")),
                thing("c", 1, "Rice"),
                thing("b", 1, "RICE").copy(alsoIds = listOf("d")),
                thing("e", 1, "Tea").copy(removed = Removal(1, 1, elin, NOON, Deed.REMOVED, null)),
            ),
        )

        assertEquals("b", things.named(" rice")?.id)
        assertEquals("a", things.named("porridge  rice")?.id)
        assertEquals("b", things.of("d", "Tea")?.id)
        assertNull(things.named("tea"))
        assertNull(things.withId("e"))
    }
}
