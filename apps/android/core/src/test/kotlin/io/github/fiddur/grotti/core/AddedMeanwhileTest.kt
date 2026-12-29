package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Kept
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.Tick
import kotlin.test.Test
import kotlin.test.assertEquals

class AddedMeanwhileTest {
    private val olle = elin.copy(id = "olle", name = "Olle", accountId = "olle")
    private val later = "2026-12-27T13:00:00.000Z"
    private val milk = item("milk")

    private fun byOlle(id: String, also: List<String> = emptyList()) = item(id, also = also).copy(addedBy = olle)
    private fun Item.ticked() = copy(ticks = listOf(Tick(2, elin, later)))
    private fun shown(vararg items: Item) = ShownList(list("week"), emptyList(), items.toList())
    private fun AddedMeanwhile.with(vararg items: Item) = with(shown(*items), elin)

    private val opened = shown(milk, byOlle("bread")).nothingAddedSince(NOON)

    @Test
    fun `tells of what others add after the list was opened, but not of what was there or what someone adds themself`() {
        val now = opened.with(milk, byOlle("bread"), byOlle("eggs"), item("rice"))
        assertEquals(listOf("eggs"), now.untold)
        assertEquals(listOf("eggs", "oats"), now.with(milk, byOlle("oats"), byOlle("eggs")).untold.sorted())
    }

    @Test
    fun `does not tell of the same thing twice`() {
        val now = opened.with(milk, byOlle("eggs"))
        assertEquals(now, now.with(milk, byOlle("eggs")))
        val told = now.told()
        assertEquals(emptyList(), told.with(milk, byOlle("eggs")).untold)
        assertEquals(emptyList(), told.with(milk).with(milk, byOlle("eggs")).untold)
    }

    @Test
    fun `stops telling of what there is nothing more to do with`() {
        val now = opened.with(milk, byOlle("eggs"))
        val eggs = byOlle("eggs")
        assertEquals(emptyList(), now.with(milk, eggs.ticked()).untold)
        assertEquals(emptyList(), now.with(milk).untold)
        assertEquals(emptyList(), now.with(milk, eggs.copy(nextTime = listOf(Tick(2, elin, later)))).untold)
        assertEquals(emptyList(), now.with(milk, eggs.ticked()).with(milk, eggs).untold)
    }

    @Test
    fun `does not tell of what is enough at home or has to be chosen about`() {
        val kept = Kept(Removal(3, 1, olle, NOON, Deed.REMOVED, null), emptyList())
        assertEquals(emptyList(), opened.with(milk, byOlle("eggs").copy(enough = true), byOlle("rice").copy(kept = kept)).untold)
    }

    @Test
    fun `knows what has been merged by all its ids`() {
        assertEquals(emptyList(), opened.with(byOlle("other", also = listOf("bread"))).untold)
        val now = opened.with(milk, byOlle("eggs"))
        assertEquals(listOf("other"), now.with(milk, byOlle("other", also = listOf("eggs"))).untold)
    }

    @Test
    fun `tells of what was in the cart and is needed again, unless someone says so themself`() {
        fun again(by: Author) = item("milk", also = listOf("more")).copy(
            parts = listOf(
                ItemPart("one", 1, ItemPartKind.ADDED, olle, NOON, null, null, null, null),
                ItemPart("two", 2, ItemPartKind.ADDED, by, later, null, null, null, null),
            ),
        )
        val inCart = shown(milk.ticked()).nothingAddedSince(NOON)
        assertEquals(listOf("milk"), inCart.with(again(olle)).untold)
        assertEquals(emptyList(), inCart.with(again(elin)).untold)
        assertEquals(emptyList(), inCart.with(byOlle("milk")).untold)
        assertEquals(emptyList(), opened.with(again(olle), byOlle("bread")).untold)
    }

    @Test
    fun `tells of what comes through an app that someone has connected`() {
        assertEquals(listOf("eggs"), opened.with(milk, item("eggs").copy(addedBy = elin.copy(through = "ICA"))).untold)
    }
}
