package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Bought
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.Measures
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.StockLevel
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

@Serializable
private data class UnitCase(
    val id: String,
    val kind: String,
    @SerialName("grams_or_ml") val gramsOrMl: Double,
    val one: Map<String, String>,
    val many: Map<String, String>,
    val also: List<String>,
)

@Serializable
private data class AddCase(
    val about: String,
    val quantities: List<Quantity>,
    @SerialName("grams_per_dl") val gramsPerDl: Double?,
    val sum: List<Quantity>,
)

@Serializable
private data class TakeAwayCase(
    val about: String,
    val needed: List<Quantity>,
    val there: List<Quantity>,
    @SerialName("grams_per_dl") val gramsPerDl: Double?,
    val left: List<Quantity>,
)

@Serializable
private data class Maybe(val amount: Double?, val unit: String?)

@Serializable
private data class PartCase(val kind: ItemPartKind, val amount: Double?, val unit: String?)

@Serializable
private data class StockCase(val level: StockLevel, val amounts: List<Quantity>)

@Serializable
private data class ToBuyCase(
    val about: String,
    val parts: List<PartCase>,
    val bought: List<Maybe>,
    val stock: List<StockCase>,
    @SerialName("grams_per_dl") val gramsPerDl: Double?,
    val total: List<Quantity>,
    @SerialName("to_buy") val toBuy: List<Quantity>,
    val enough: Boolean,
)

@Serializable
private data class ReadItemCase(val name: String, val amount: Double?, val unit: String?)

@Serializable
private data class ReadCase(val text: String, val item: ReadItemCase)

@Serializable
private data class ReadQuantityCase(val text: String, val quantity: Quantity?)

@Serializable
private data class ShowCase(val quantity: Quantity, val kitchen: Map<String, String>, val metric: Map<String, String>)

class AmountsTest {
    private val someone: Author = ellen

    @Test
    fun `the units are the ones in the cases`() {
        val own = units.map { unit ->
            fun texts(of: Map<Lang, String>) = of.mapKeys { it.key.value }
            UnitCase(unit.id, unit.kind.name.lowercase(), unit.gramsOrMl, texts(unit.one), texts(unit.many), unit.also)
        }

        assertEquals(casesIn<List<UnitCase>>("amount-cases/units.json"), own)
    }

    @Test
    fun `adds up in any order`() {
        for (case in casesIn<List<AddCase>>("amount-cases/add.json")) {
            assertEquals(case.sum, addUp(case.quantities, case.gramsPerDl), case.about)
            assertEquals(case.sum, addUp(case.quantities.reversed(), case.gramsPerDl), case.about)
        }

        val random = Random(7)
        val all = units.flatMapIndexed { at, unit ->
            listOf(Quantity(at / 7.0, unit.id), Quantity(at / 3.0, unit.id), Quantity(at / 9.0, null))
        }
        for (density in listOf(null, 60.0, 103.0)) {
            repeat(50) { assertEquals(addUp(all, density), addUp(all.shuffled(random), density)) }
        }
    }

    @Test
    fun `takes away`() {
        for (case in casesIn<List<TakeAwayCase>>("amount-cases/take-away.json")) {
            assertEquals(case.left, takeAway(case.needed, case.there, case.gramsPerDl), case.about)
        }
    }

    @Test
    fun `knows what is left to buy`() {
        for (case in casesIn<List<ToBuyCase>>("amount-cases/to-buy.json")) {
            val item = OnTheList(
                parts = case.parts.map { ItemPart("p", 1, it.kind, someone, NOON, it.amount, it.unit, null, null) },
                bought = case.bought.map { Bought(someone, NOON, it.amount, it.unit) },
                stock = case.stock.map { AtHome(it.level, it.amounts) },
                gramsPerDl = case.gramsPerDl,
            )

            assertEquals(ToBuy(case.total, case.toBuy, case.enough), whatToBuy(item), case.about)
        }
    }

    @Test
    fun `reads what someone wrote`() {
        for ((text, item) in casesIn<List<ReadCase>>("amount-cases/read.json")) {
            assertEquals(WrittenItem(item.name, item.amount, item.unit), readItem(text), text)
        }
        for ((text, quantity) in casesIn<List<ReadQuantityCase>>("amount-cases/read-quantity.json")) {
            assertEquals(quantity, readQuantity(text), text)
        }
        for (text in listOf("", " ", "två", "1/0")) assertNull(readNumber(text), text)
    }

    @Test
    fun `shows amounts in both languages and both ways of measuring`() {
        for (case in casesIn<List<ShowCase>>("amount-cases/show.json")) {
            for ((measures, texts) in listOf(Measures.KITCHEN to case.kitchen, Measures.METRIC to case.metric)) {
                for (lang in listOf(Lang.SV, Lang.EN)) {
                    val shown = showQuantity(case.quantity, Showing(lang, measures))
                    assertEquals(texts[lang.value], shown, "${case.quantity} $measures")
                }
            }
        }
        val both = listOf(Quantity(500.0, "g"), Quantity(2.0, "pkt"))
        assertEquals("500 g + 2 pkt", showQuantities(both, Showing(Lang.SV, Measures.KITCHEN)))
    }

    @Test
    fun `the same name has the same key`() {
        assertTrue(setOf("Mjölk", " mjölk ", "MJO\u0308LK", "mjölk\u00a0").map(::nameKey).toSet() == setOf("mjölk"))
        assertEquals("röd lök", nameKey("Röd   Lök"))
    }
}
