package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListSort
import io.github.fiddur.grotti.api.models.Tick
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class StillTest {
    private var clock = 100_000L
    private val still = StillRows { clock }
    private val byAge = list("week").copy(sort = ListSort.ADDED)
    private val milk = item("milk")
    private val bread = item("bread")
    private val eggs = item("eggs")

    private fun Item.ticked() = copy(ticks = listOf(Tick(2, elin, NOON)))

    private fun sorted(vararg items: Item) = ShownList(byAge, emptyList(), items.toList()).sorted().rows()

    private fun rows(vararg items: Item) = still.show(sorted(*items), items.toList()).rows

    private fun show(vararg items: Item) = rows(*items).joinToString(" ") { row ->
        when (row) {
            is ListRow.Heading -> "${row.group}:"
            is ListRow.OfItem -> row.key + (if (row.item.isTicked) "*" else "") + (if (row.isGone) "-" else "")
        }
    }

    @Test
    fun `keeps a ticked row in its place until nobody has touched the rows for a while`() {
        show(milk, bread, eggs)
        still.touch()
        assertEquals("milk* bread eggs", show(milk.ticked(), bread, eggs))
        clock += STILL - 1
        still.touch()
        clock += STILL - 1
        assertEquals("milk* bread* eggs", show(milk.ticked(), bread.ticked(), eggs))
        clock += 1
        still.settle()
        assertEquals("eggs ticked: milk* bread*", show(milk.ticked(), bread.ticked(), eggs))
    }

    @Test
    fun `moves all rows at once when someone starts to shop or is done`() {
        fun turned(since: String?, vararg items: Item) =
            still.show(sorted(*items), items.toList(), shoppingSince = since).run { hasTurned to rows.map { it.key } }
        assertFalse(turned(null, milk, bread).first)
        still.touch()
        assertEquals(true to listOf("bread", "heading ticked", "milk"), turned(NOON, milk.ticked(), bread))
        assertEquals(false to listOf("bread", "heading ticked", "milk"), turned(NOON, milk.ticked(), bread))
        assertTrue(turned(null, milk.ticked(), bread).first)
    }

    @Test
    fun `lets a tick that was wrong be taken back where it was made`() {
        show(milk, bread)
        still.touch()
        show(milk.ticked(), bread)
        assertEquals("milk bread", show(milk, bread))
    }

    @Test
    fun `shows what somebody else ticks in its place first, also when nobody has touched anything`() {
        show(milk, bread)
        assertEquals("milk* bread", show(milk.ticked(), bread))
        clock += STILL - 1
        assertEquals("milk* bread*", show(milk.ticked(), bread.ticked()))
        assertEquals(1, still.left)
    }

    @Test
    fun `tells which rows only wait in their places`() {
        fun leaving(vararg items: Item) = still.show(sorted(*items), items.toList()).leaving

        assertEquals(emptySet(), leaving(milk, bread, eggs))
        assertEquals(setOf("milk"), leaving(milk.ticked(), bread, eggs))
        assertEquals(setOf("milk", "eggs"), leaving(milk.ticked(), bread))
        assertEquals(setOf("eggs"), leaving(milk, bread))
        clock += STILL
        still.settle()
        assertEquals(emptySet(), leaving(milk.ticked(), bread))
    }

    @Test
    fun `keeps the place of what somebody else removes`() {
        show(milk, bread)
        assertEquals("milk- bread", show(bread))
        clock += STILL
        still.settle()
        assertEquals("bread", show(bread))
    }

    @Test
    fun `waits with what others add while the rows are used, and shows it at once otherwise`() {
        show(milk)
        still.touch()
        assertEquals("milk", show(milk, bread))
        still.leave()
        assertEquals("milk bread", show(milk, bread))
        assertEquals("milk bread eggs", show(milk, bread, eggs))
    }

    private fun showNow(added: List<String>, vararg items: Item) =
        still.show(ShownList(byAge, emptyList(), items.toList()).sorted(added).rows(), items.toList(), added)

    private fun showAdded(added: List<String>, vararg items: Item) =
        showNow(added, *items).rows.filterIsInstance<ListRow.OfItem>().map { it.key }

    @Test
    fun `shows what is added at once, also when it was there and the rows are used`() {
        showAdded(emptyList(), milk, bread)
        still.touch()
        assertEquals(listOf("eggs", "milk", "bread"), showAdded(listOf("eggs"), milk, bread, eggs))
        still.touch()
        val rye = bread.copy(alsoIds = listOf("rye"))
        assertEquals(listOf("bread", "eggs", "milk"), showAdded(listOf("rye", "eggs"), milk, rye, eggs))
        still.touch()
        val omelette = eggs.copy(alsoIds = listOf("omelette"))
        val all = listOf("omelette", "rye", "eggs")
        assertEquals(listOf("eggs", "bread", "milk"), showAdded(all, milk, rye, omelette))
    }

    @Test
    fun `keeps what was just added in its place when it is ticked`() {
        val added = listOf("eggs", "milk")
        showAdded(added, milk, bread, eggs)
        still.touch()
        assertEquals(listOf("eggs", "milk", "bread"), showAdded(added, milk, bread, eggs.ticked()))
        clock += STILL
        still.settle()
        assertEquals(listOf("milk", "bread", "eggs"), showAdded(added, milk, bread, eggs.ticked()))
    }

    @Test
    fun `waits when something that was just added comes back from the cart`() {
        val added = listOf("eggs")
        showAdded(emptyList(), milk, bread)
        showAdded(added, milk, bread, eggs)
        showAdded(added, milk, bread, eggs.ticked())
        still.settle()
        assertEquals(listOf("milk", "bread", "eggs"), showAdded(added, milk, bread, eggs.ticked()))
        clock += STILL
        still.touch()
        val now = showNow(added, milk, bread, eggs)
        assertEquals(listOf("milk", "bread", "eggs"), now.rows.filterIsInstance<ListRow.OfItem>().map { it.key })
        assertFalse(now.hasLanded)
        still.settle()
        assertEquals(listOf("eggs", "milk", "bread"), showAdded(added, milk, bread, eggs))
    }

    @Test
    fun `knows what is added when it is there, also when it is there already`() {
        val again = eggs.copy(alsoIds = listOf("more eggs"))
        val added = listOf("more eggs", "eggs")
        assertFalse(showNow(listOf("eggs"), milk, eggs).hasLanded)
        assertFalse(showNow(added, milk, eggs).hasLanded)
        assertTrue(showNow(added, milk, again).hasLanded)
        assertFalse(showNow(added, milk, again).hasLanded)
    }

    @Test
    fun `shows at once what somebody does beside the rows`() {
        show(milk, bread)
        still.touch()
        still.leave()
        assertEquals("bread", show(bread))
    }

    @Test
    fun `follows a row that was merged into another one`() {
        show(milk, bread)
        still.touch()
        assertEquals("milk- bread", show(bread.copy(alsoIds = listOf("milk"))))
    }

    @Test
    fun `does not say that all is done before the last row has moved`() {
        show(milk)
        still.touch()
        assertTrue(rows(milk.ticked()).hasAnyLeft())
        still.settle()
        assertFalse(rows(milk.ticked()).hasAnyLeft())
    }

    @Test
    fun `keeps the order of a page that is open, also when two things turn out to be the same`() {
        val order = SameOrder<Item> { listOf(it.id) + it.alsoIds }
        fun of(vararg items: Item) = order.of(items.toList()).map { it.id }

        assertEquals(listOf("milk", "bread"), of(milk, bread))
        assertEquals(listOf("milk", "bread", "eggs"), of(eggs, bread, milk))
        assertEquals(listOf("rye", "eggs"), of(eggs, item("rye", also = listOf("bread"))))
    }

    @Test
    fun `sorts again only when someone asks for another order`() {
        val order = SameOrder<Item> { listOf(it.id) }
        fun of(sortedAs: String, vararg items: Item) = order.of(items.toList(), sortedAs).map { it.id }

        assertEquals(listOf("milk", "eggs"), of("by name", milk, eggs))
        assertEquals(listOf("milk", "eggs", "bread"), of("by name", bread, milk, eggs))
        assertEquals(listOf("bread", "milk", "eggs"), of("by place", bread, milk, eggs))
    }

    private val seen = listOf(Spot("milk", 0, 64), Spot("bread", 64, 64), Spot("eggs", 128, 64))

    @Test
    fun `keeps the row that was touched last where it is on the screen, or the nearest one`() {
        val before = sorted(milk, bread, eggs)
        fun kept(touchedAt: Int?, vararg after: Item) = rowToKeep(seen, before, sorted(*after), touchedAt)

        assertEquals(KeptRow(1, 128), kept(140, milk.ticked(), bread, eggs))
        assertEquals(KeptRow(1, 128), kept(96, milk, bread.ticked(), eggs))
        assertEquals(KeptRow(0, 64), kept(null, milk.ticked(), bread, eggs))
        assertEquals(KeptRow(0, 0), kept(70, item("rice")))
        assertEquals(null, kept(70))
    }

    @Test
    fun `knows for half a second what has just moved or come`() {
        val moved = JustMoved { clock }
        moved.look(seen, listOf(Spot("milk", 0, 64), Spot("eggs", 64, 64), Spot("rice", 128, 64)), far = 8)
        fun just() = listOf("milk", "eggs", "rice").filter { it in moved }

        assertEquals(listOf("eggs", "rice"), just())
        clock += 500
        assertEquals(emptyList(), just())
    }

    @Test
    fun `knows what a row that gets higher has pushed, but not what was only scrolled`() {
        val moved = JustMoved { clock }
        val before = listOf(Spot("milk", 0, 64), Spot("eggs", 64, 64), Spot("rice", 128, 64))
        fun just() = listOf("milk", "eggs", "rice", "oats").filter { it in moved }

        moved.lookAtHeights(before, listOf(Spot("eggs", 14, 64), Spot("rice", 78, 64), Spot("oats", 142, 64)), far = 8)
        assertEquals(emptyList(), just())
        moved.lookAtHeights(before, listOf(Spot("milk", 0, 64), Spot("eggs", 64, 81), Spot("rice", 145, 64)), far = 8)
        assertEquals(listOf("rice"), just())
    }

    @Test
    fun `does not go by what lies under a heading that stays at the top`() {
        assertEquals(listOf("bread", "eggs"), seen.below(64).map { it.key })
        assertEquals(seen, seen.below(28))
        assertEquals(seen, seen.below(Int.MIN_VALUE))
    }

    @Test
    fun `knows for half a second where a message lay`() {
        val lying = Lying { clock }
        lying.at(Area(0f, 500f, 300f, 700f), far = 8f)
        assertFalse(lying.justLeft(100f, 550f))
        lying.at(Area(0f, 600f, 300f, 700f), far = 8f)
        assertEquals(listOf(true, false), listOf(550f, 650f).map { lying.justLeft(100f, it) })
        clock += 500
        assertFalse(lying.justLeft(100f, 550f))
        lying.at(Area(0f, 700f, 300f, 700f), far = 8f)
        assertEquals(listOf(false, true), listOf(550f, 650f).map { lying.justLeft(100f, it) })
    }
}
