package io.github.fiddur.grotti.core.merge

import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.core.AtHome
import io.github.fiddur.grotti.core.NOON
import io.github.fiddur.grotti.core.casesIn
import io.github.fiddur.grotti.core.elin
import io.github.fiddur.grotti.core.item
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.math.BigDecimal
import kotlin.test.Test
import kotlin.test.assertEquals

@Serializable
private data class PartCase(val id: String, val kind: ItemPartKind, val amount: Double?, val unit: String?)

@Serializable
private data class JoinedCase(
    val about: String,
    val one: List<PartCase>,
    val other: List<PartCase>,
    @SerialName("at_home") val atHome: List<Quantity>,
    val parts: List<String>,
    @SerialName("to_buy") val toBuy: List<Quantity>,
)

class JoinedTest {
    private fun partOf(case: PartCase) =
        ItemPart(case.id, seq = 1, case.kind, by = elin, at = NOON, case.amount, case.unit, label = null, url = null)

    private fun row(id: String, parts: List<PartCase>, home: AtHomeForItem) =
        item(id).copy(parts = parts.map(::partOf)).withTotals(home)

    private val ItemPart.text: String
        get() = listOfNotNull(id, kind.value, amount?.let { BigDecimal(it.toString()).stripTrailingZeros().toPlainString() }, unit)
            .joinToString(" ")

    @Test
    fun `makes one row of two as the server does`() {
        for (case in casesIn<List<JoinedCase>>("merge-cases/joined.json")) {
            val home = AtHomeForItem(
                listOf(AtHome(if (case.atHome.isEmpty()) StockLevel.OUT else StockLevel.SOME, case.atHome)),
                null,
            )
            val one = row("one", case.one, home)
            val other = row("other", case.other, home)

            assertEquals(case.parts, one.partsWith(other).map { it.text }, case.about)
            assertEquals(case.toBuy, one.toBuyWith(other, home), case.about)
        }
    }
}
