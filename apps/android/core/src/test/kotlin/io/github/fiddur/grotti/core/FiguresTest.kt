package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Bought
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.StockLevel
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class FiguresTest {
    private val rice = thing("rice", 1, "Rice", stock("larder", StockLevel.SOME, 2.0, "kg"), stock("shed", StockLevel.SOME, 500.0, "g"))
    private val oats = thing("oats", 1, "Oats")
    private val things = Things(listOf(rice, oats))

    private fun part(kind: ItemPartKind, amount: Double?, label: String? = null) =
        ItemPart("$kind $amount $label", 1, kind, elin, NOON, amount, "kg".takeIf { amount != null }, label, null)

    private fun itemOf(name: String, vararg parts: ItemPart): Item =
        item(name, name = name).copy(parts = parts.toList(), total = addUp(parts.mapNotNull { quantityOf(it.amount, it.unit) }, null))

    @Test
    fun `tells what is needed and all that is at home`() {
        val item = itemOf("Rice", part(ItemPartKind.NEED, 5.0, "Stew"), part(ItemPartKind.ADDED, 1.0), part(ItemPartKind.NEED, 3.0, "Stew"))

        val expected = Figures(
            listOf(Quantity(9.0, "kg")),
            InPantry.There("rice", AtHome(StockLevel.SOME, listOf(Quantity(2.5, "kg")))),
            null,
        )
        assertEquals(expected, item.figures(things))
        assertEquals(listOf("Stew"), item.reasons)
    }

    @Test
    fun `knows what has not been counted, what the pantry does not have, and who does not see the pantry`() {
        fun homeOf(name: String, seen: Things?) = itemOf(name, part(ItemPartKind.NEED, 1.0)).figures(seen)?.home

        assertTrue((homeOf("Oats", things) as InPantry.There).isNotCounted)
        assertFalse((homeOf("Rice", things) as InPantry.There).isNotCounted)
        assertEquals(InPantry.Missing, homeOf("Coffee", things))
        assertNull(homeOf("Rice", null))
    }

    @Test
    fun `adds up what was bought, also when nobody said how much`() {
        fun boughtOf(vararg amounts: Double?) = itemOf("Rice", part(ItemPartKind.NEED, 9.0))
            .copy(bought = amounts.map { Bought(elin, NOON, it, if (it == null) null else "kg") })
            .figures(things)?.bought

        assertNull(boughtOf())
        assertEquals(listOf(Quantity(5.0, "kg")), boughtOf(2.0, null, 3.0))
        assertEquals(emptyList(), boughtOf(null))
    }

    @Test
    fun `has nothing to tell when a person added it, or said how much`() {
        assertNull(itemOf("Rice", part(ItemPartKind.ADDED, 1.0)).figures(things))
        assertNull(itemOf("Rice", part(ItemPartKind.NEED, 1.0), part(ItemPartKind.TOTAL, 4.0)).figures(things))
    }
}
