package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.Measures
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.StockLevel
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.ObjectInputStream
import java.io.ObjectOutputStream
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class PuttingAwayTest {
    @Test
    fun aRowKeepsItsKeyWhenItsIdChanges() {
        val keys = RowKeys()

        assertEquals(listOf("mine", "other"), keys.of(listOf(listOf("mine"), listOf("other"))))
        assertEquals(listOf("mine", "other"), keys.of(listOf(listOf("first", "mine"), listOf("other"))))
        assertEquals(listOf("mine", "other"), keys.of(listOf(listOf("first"), listOf("other"))))
    }

    @Test
    fun twoRowsNeverHaveTheSameKey() {
        val keys = RowKeys()

        keys.of(listOf(listOf("rice", "mine")))
        assertEquals(listOf("rice", "mine"), keys.of(listOf(listOf("rice"), listOf("mine"))))
        keys.of(listOf(listOf("mine", "rice")))
        assertEquals(2, keys.of(listOf(listOf("rice"), listOf("mine"))).toSet().size)
    }

    private val showing = Showing(Lang.EN, Measures.KITCHEN)
    private val rice = thing("rice", 1, "Rice", stock("larder", StockLevel.SOME, 500.0, "g"))
    private val home = household("dairy").copy(places = listOf(place("larder"), place("fridge")))
    private val pantry = ShownPantry(home, Things(listOf(rice)))
    private val bought = item("a", name = "Rice").copy(total = listOf(Quantity(1.0, "kg")))

    private fun row(chosen: ChosenRows, item: Item = bought) =
        pantry.toPutAway(listOf(item), chosen, showing).single()

    @Test
    fun `offers the place where the thing is, and what was to be bought`() {
        val row = row(ChosenRows())

        assertEquals("1 kg", row.text)
        assertEquals(Goes.In("larder"), row.goes)
        assertEquals(ToPutAway(bought, Goes.In("larder"), listOf(Quantity(1.0, "kg"))), row.ready())
    }

    @Test
    fun `puts away what someone wrote, and tells when it is no amount`() {
        val written = ChosenRows().with(bought, ChosenRow(text = "2 kg"))
        assertEquals(listOf(Quantity(2.0, "kg")), row(written).quantities)
        assertEquals(emptyList(), row(written.with(bought, ChosenRow(text = " "))).quantities)

        val wrong = written.with(bought, ChosenRow(text = "many"))
        assertEquals(true, row(wrong).isWrong)
        assertNull(row(wrong).quantities)
        assertEquals(false, row(wrong.with(bought, ChosenRow(goes = Goes.NotKept))).isWrong)
    }

    @Test
    fun `the latest choice counts when two rows have become one`() {
        val other = item("b", name = "rice")
        val chosen = ChosenRows()
            .with(other, ChosenRow(text = "3 kg", goes = Goes.In("fridge")))
            .with(bought, ChosenRow(text = "2 kg"))
        val row = row(chosen, bought.copy(alsoIds = listOf("b")))

        assertEquals("2 kg", row.text)
        assertEquals(Goes.In("fridge"), row.goes)
    }

    @Test
    fun `a chosen place that is gone is no place`() {
        val chosen = ChosenRows().with(bought, ChosenRow(goes = Goes.In("cellar")))

        assertEquals(Goes.In(null), row(chosen).goes)
    }

    @Test
    fun `what someone chose is kept when the phone is turned`() {
        val chosen = ChosenRows().with(bought, ChosenRow("2 kg", Goes.NotKept))
        val saved = ByteArrayOutputStream().also { ObjectOutputStream(it).writeObject(chosen) }.toByteArray()
        val back = ObjectInputStream(ByteArrayInputStream(saved)).readObject() as ChosenRows

        assertEquals(row(chosen), row(back))
        assertEquals(false, row(back).isKept)
    }
}
