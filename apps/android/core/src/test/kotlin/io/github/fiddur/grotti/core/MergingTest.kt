package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Tick
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class MergingTest {
    private fun named(name: String, section: String? = null, vararg others: String) =
        ToMerge(name, name, others.toList(), section)

    private fun namesLike(one: ToMerge, vararg all: ToMerge, search: String = "") = alike(all.toList(), one, search).map { it.name }

    @Test
    fun `starts with the names that have most in common`() {
        val milk = named("Mjölk")
        val names = namesLike(milk, named("Bröd"), named("Mjöl"), named("Mellanmjölk"), milk, named("Ägg"))

        assertEquals(listOf("Mellanmjölk", "Mjöl", "Bröd", "Ägg"), names)
    }

    @Test
    fun `counts other names too`() {
        val names = namesLike(named("Sugar snaps"), named("Bröd"), named("Sockerärtor", null, "Sugarsnaps"))

        assertEquals(listOf("Sockerärtor", "Bröd"), names)
    }

    @Test
    fun `takes two letters in common for chance, and the same section goes before`() {
        val names = namesLike(named("Brysselkål", "greens"), named("Bröd", "bread"), named("Ris", "dry"), named("Broccoli", "greens"))

        assertEquals(listOf("Broccoli", "Bröd", "Ris"), names)
    }

    @Test
    fun `is found by any part of any name`() {
        val all = arrayOf(named("Vispgrädde"), named("Kokosmjölk", null, "Coconut milk"), named("Bröd"))

        assertEquals(listOf("Vispgrädde"), namesLike(named("Grädde"), *all, search = "GRÄD"))
        assertEquals(listOf("Kokosmjölk"), namesLike(named("Grädde"), *all, search = "nut"))
        assertEquals(emptyList(), namesLike(named("Grädde"), *all, search = "ost"))
    }

    @Test
    fun `merges what is ticked only with what is ticked`() {
        val ticked = item("bread").copy(ticks = listOf(Tick(1, elin, NOON)))
        val shown = ShownList(list("week"), emptyList(), listOf(item("milk"), ticked, item("eggs")))

        assertEquals(listOf("milk", "eggs"), shown.mergeable(item("milk")).map { it.id })
        assertEquals(listOf("bread"), shown.mergeable(ticked).map { it.id })
    }

    private fun part(id: String, kind: ItemPartKind, litres: Double) =
        ItemPart(id, seq = 1, kind, by = elin, at = NOON, amount = litres, unit = "l", label = null, url = null)

    private fun leftOf(kept: Item, gone: Item, pantry: Things?, remembers: Boolean) =
        leftOf(Both(kept, gone, remembers), pantry).joinToString { "${it.amount} ${it.unit}" }

    @Test
    fun `says what is left to buy, with what is at home of the one that stays or of both`() {
        val things = Things(
            listOf(
                thing("a", 1, "Mjölk", stock("larder", StockLevel.SOME, 1.0, "l")),
                thing("b", 1, "Milk", stock("larder", StockLevel.SOME, 2.0, "l")),
            ),
        )
        val written = item("mjolk").copy(thingId = "a", parts = listOf(part("total", ItemPartKind.TOTAL, 5.0)))
        val needed = item("milk").copy(thingId = "b", parts = listOf(part("need", ItemPartKind.NEED, 10.0)))

        assertEquals("14.0 l", leftOf(written, needed, things, remembers = false))
        assertEquals("13.0 l", leftOf(needed, written, things, remembers = false))
        assertEquals("12.0 l", leftOf(written, needed, things, remembers = true))
        assertEquals("12.0 l", leftOf(needed, written, things, remembers = true))
    }

    @Test
    fun `does not guess when an app needs one of them and nobody here sees the pantry`() {
        val written = item("mjolk").copy(parts = listOf(part("total", ItemPartKind.TOTAL, 5.0)))
        val added = item("milk").copy(parts = listOf(part("added", ItemPartKind.ADDED, 1.0)))
        val needed = item("milk").copy(parts = listOf(part("need", ItemPartKind.NEED, 10.0)))

        assertEquals("6.0 l", leftOf(written, added, null, remembers = false))
        assertEquals("", leftOf(written, needed, null, remembers = false))
    }

    @Test
    fun `adds up what is at home, by weight when one of them knows it`() {
        val flour = thing("flour", 1, "Mjöl", stock("larder", StockLevel.SOME, 1.0, "kg"))
        val other = thing("other", 1, "Vetemjöl", stock("shed", StockLevel.SOME, 10.0, "dl")).copy(gramsPerDl = 60.0)

        assertEquals(AtHome(StockLevel.SOME, listOf(Quantity(1.6, "kg"))), flour.inTotalWith(other))
        assertEquals(StockLevel.NOT_COUNTED, thing("salt").inTotalWith(thing("sea salt")).level)
    }

    @Test
    fun `can remember when they are not the same in the pantry already`() {
        val things = Things(listOf(thing("milk").copy(alsoIds = listOf("old milk")), thing("cream")))
        fun of(thingId: String?) = item("an item").copy(thingId = thingId)

        assertTrue(things.canRemember(of("milk"), of("cream")))
        assertTrue(things.canRemember(of(null), of("cream")))
        assertFalse(things.canRemember(of("milk"), of("old milk")))
        assertFalse(things.canRemember(of(null), of(null)))
    }
}
