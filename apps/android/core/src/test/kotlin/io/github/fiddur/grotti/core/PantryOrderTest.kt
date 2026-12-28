package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import kotlin.test.Test
import kotlin.test.assertEquals

class PantryOrderTest {
    private val home = household().copy(places = listOf(place("fridge"), place("larder")))
    private val order = PantryOrder()

    private fun inPlace(name: String, placeId: String, spot: String = "") =
        thing(name, 1, name, stock(placeId, StockLevel.SOME).copy(spot = spot))

    private fun read(sortedAs: String, vararg things: Thing): Pair<List<Thing>, List<PantryRow>> {
        val shown = ShownPantry(home, Things(things.sortedBy { it.name }))

        return order.of(shown, shown.things, shown.byPlace(), sortedAs)
    }

    private fun things(vararg things: Thing) = read("", *things).first.map { it.id }

    private fun rows(vararg things: Thing) = read("", *things).second.map { row ->
        when (row) {
            is PantryRow.OfThing -> if (row.isLast) "${row.thing.id}." else row.thing.id
            is PantryRow.OfPlace -> row.place?.id
            is PantryRow.OfSpot -> row.spot
            is PantryRow.MoreInSpot -> "more"
            is PantryRow.OfRoom -> "room"
        }
    }

    private val milk = inPlace("milk", "fridge")
    private val eggs = inPlace("eggs", "fridge")
    private val rice = inPlace("rice", "larder", "A")
    private val flour = inPlace("flour", "larder", "A")

    @Test
    fun `what somebody else puts there goes last where it is`() {
        assertEquals(listOf("fridge", "milk.", "larder", "A", "rice", "more"), rows(milk, rice))
        assertEquals(
            listOf("fridge", "milk", "eggs.", "larder", "A", "rice", "flour", "more"),
            rows(milk, rice, eggs, flour),
        )
        assertEquals(listOf("fridge", "eggs.", "larder", "A", "rice", "flour", "more"), rows(rice, eggs, flour))
    }

    @Test
    fun `also when all things are after each other`() {
        assertEquals(listOf("milk", "rice"), things(milk, rice))
        assertEquals(listOf("milk", "rice", "eggs"), things(milk, rice, eggs))
        assertEquals(listOf("eggs", "milk", "rice"), read("by place", milk, rice, eggs).first.map { it.id })
    }

    @Test
    fun `what someone puts there themself is sorted in when it has come, and only then`() {
        things(milk, rice)
        order.puts("eggs", "fridge")
        assertEquals(listOf("milk", "rice", "flour"), things(milk, rice, flour))
        assertEquals(listOf("eggs", "flour", "milk", "rice"), things(milk, rice, flour, eggs))
        assertEquals(
            listOf("eggs", "flour", "milk", "rice", "butter"),
            things(milk, rice, flour, eggs, inPlace("butter", "fridge")),
        )
    }

    @Test
    fun `a thing that turns out to be the same as another one keeps its place`() {
        things(eggs, milk, rice)
        assertEquals(listOf("oats", "milk", "rice"), things(milk, rice, inPlace("oats", "fridge").copy(alsoIds = listOf("eggs"))))
    }
}
