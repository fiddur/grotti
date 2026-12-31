package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Kept
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.Tick
import io.github.fiddur.grotti.api.models.Touch
import kotlin.test.Test
import kotlin.test.assertEquals

class AddedMeanwhileTest {
    private val olle = elin.copy(id = "olle", name = "Olle", accountId = "olle")
    private val later = "2026-12-27T13:00:00.000Z"
    private val milk = item("milk")

    private fun byOlle(id: String, also: List<String> = emptyList()) = item(id, also = also).copy(addedBy = olle)
    private fun Item.ticked() = copy(ticks = listOf(Tick(2, elin, later)))
    private fun shown(vararg items: Item) = ShownList(list("week"), emptyList(), items.toList(), seen = items.maxOfOrNull { it.seq } ?: 0)
    private fun AddedMeanwhile.with(vararg items: Item) = with(shown(*items), elin)

    private fun Item.touched(by: Author, did: Deed) =
        copy(seq = 3, touches = listOf(touch(3, by, did)))

    private fun touch(seq: Long, by: Author, did: Deed) = Touch(seq, by, later, did, null, null, null, null)

    private fun part(seq: Long, by: Author) =
        ItemPart("part-$seq", seq, ItemPartKind.ADDED, by, later, amount = null, unit = null, label = null, url = null)

    private fun AddedMeanwhile.ids() = untold.map { it.id }

    private val inCart = shown(milk.ticked()).lookedAtSince(NOON)
    private val opened = shown(milk, byOlle("bread")).lookedAtSince(NOON)

    @Test
    fun `tells of what others add after the list was opened, but not of what was there or what someone adds themself`() {
        val now = opened.with(milk, byOlle("bread"), byOlle("eggs"), item("rice"))
        assertEquals(listOf("eggs"), now.ids())
        assertEquals(listOf("eggs", "oats"), now.with(milk, byOlle("oats"), byOlle("eggs")).ids().sorted())
    }

    @Test
    fun `does not tell of the same thing twice`() {
        val now = opened.with(milk, byOlle("eggs"))
        assertEquals(now, now.with(milk, byOlle("eggs")))
        val told = now.told()
        assertEquals(emptyList(), told.with(milk, byOlle("eggs")).ids())
        assertEquals(emptyList(), told.with(milk).with(milk, byOlle("eggs")).ids())
    }

    @Test
    fun `stops telling of what there is nothing more to do with`() {
        val now = opened.with(milk, byOlle("eggs"))
        val eggs = byOlle("eggs")
        assertEquals(emptyList(), now.with(milk, eggs.ticked()).ids())
        assertEquals(emptyList(), now.with(milk).ids())
        assertEquals(emptyList(), now.with(milk, eggs.copy(nextTime = listOf(Tick(2, elin, later)))).ids())
        assertEquals(emptyList(), now.with(milk, eggs.ticked()).with(milk, eggs).ids())
    }

    @Test
    fun `does not tell of what is enough at home or has to be chosen about`() {
        val kept = Kept(Removal(3, 1, olle, NOON, Deed.REMOVED, null), emptyList())
        assertEquals(emptyList(), opened.with(milk, byOlle("eggs").copy(enough = true), byOlle("rice").copy(kept = kept)).ids())
    }

    @Test
    fun `knows what has been merged by all its ids`() {
        assertEquals(emptyList(), opened.with(byOlle("other", also = listOf("bread"))).ids())
        val now = opened.with(milk, byOlle("eggs"))
        assertEquals(listOf("other"), now.with(milk, byOlle("other", also = listOf("eggs"))).ids())
    }

    @Test
    fun `tells of what was in the cart and is needed again, unless someone says so themself`() {
        val again = item("milk", also = listOf("more"))
        assertEquals(listOf(Untold("milk", olle)), inCart.with(again.touched(olle, Deed.ADDED)).untold)
        assertEquals(emptyList(), inCart.with(again.touched(elin, Deed.ADDED)).untold)
        assertEquals(emptyList(), inCart.with(milk.touched(olle, Deed.UNTICKED)).untold)
        assertEquals(emptyList(), opened.with(again.touched(olle, Deed.ADDED), byOlle("bread")).untold)
    }

    @Test
    fun `keeps who it was when more is done to it`() {
        val again = item("milk", also = listOf("more"))
        val amount = again.touched(olle, Deed.AMOUNT).copy(parts = listOf(part(3, olle)))
        assertEquals(listOf(Untold("milk", olle)), inCart.with(again.touched(olle, Deed.ADDED)).with(amount).untold)
        assertEquals(listOf(Untold("milk", olle)), inCart.with(amount).untold)
        assertEquals(emptyList(), inCart.with(again.copy(addedBy = olle, parts = listOf(part(3, elin))).touched(elin, Deed.AMOUNT)).untold)
        val eggs = byOlle("eggs").copy(alsoIds = listOf("more")).touched(elin, Deed.ADDED)
        assertEquals(listOf(Untold("eggs", olle)), opened.with(milk, byOlle("eggs")).with(milk, eggs).untold)
    }

    @Test
    fun `tells of what came before an own change that was answered first`() {
        val again = item("milk", also = listOf("more")).copy(touches = listOf(touch(4, olle, Deed.ADDED)))
        val rice = item("rice")
        val before = shown(milk.ticked(), rice).copy(seen = 2)
        val answered = before.copy(items = listOf(milk.ticked(), rice.copy(seq = 5).ticked()))
        val read = answered.copy(items = listOf(again, rice.copy(seq = 5).ticked()), seen = 5)
        assertEquals(listOf(Untold("milk", olle)), before.lookedAtSince(NOON).with(answered, elin).with(read, elin).untold)
    }

    @Test
    fun `tells who brought it back, not who added it first`() {
        val back = item("milk").copy(touches = listOf(touch(1, elin, Deed.ADDED), touch(3, olle, Deed.ADDED)))
        assertEquals(listOf(Untold("milk", olle)), shown(item("rice")).lookedAtSince(NOON).with(back).untold)
        val commented = item("milk", also = listOf("more"))
            .copy(touches = listOf(touch(4, olle, Deed.COMMENTED)), parts = listOf(part(1, elin), part(3, olle)))
        assertEquals(listOf(Untold("milk", olle)), inCart.with(commented).untold)
    }

    @Test
    fun `tells of what somebody else brings back after it was removed, but not of what someone brings back themself`() {
        val before = shown(item("rice")).lookedAtSince(NOON)
        assertEquals(emptyList(), before.with(byOlle("milk").touched(elin, Deed.KEPT)).untold)
        assertEquals(listOf(Untold("milk", olle)), before.with(item("milk").touched(olle, Deed.KEPT)).untold)
        assertEquals(emptyList(), opened.with(milk.touched(olle, Deed.KEPT)).untold)
    }

    @Test
    fun `tells of what an app needs more of, when it was in the cart`() {
        val byApp = elin.copy(through = "Byggvir")
        assertEquals(listOf("Byggvir"), inCart.with(milk.touched(byApp, Deed.NEEDS)).untold.map { it.by.name })
        val before = milk.ticked().touched(byApp, Deed.NEEDS)
        assertEquals(emptyList(), shown(before).lookedAtSince(NOON).with(before.copy(ticks = emptyList())).untold)
    }

    @Test
    fun `tells of what comes through an app that someone has connected`() {
        assertEquals(listOf("eggs"), opened.with(milk, item("eggs").copy(addedBy = elin.copy(through = "ICA"))).ids())
    }
}
