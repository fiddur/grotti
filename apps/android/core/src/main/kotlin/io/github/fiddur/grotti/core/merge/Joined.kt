package io.github.fiddur.grotti.core.merge

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Quantity

private val ItemPart.isNeed: Boolean
    get() = kind == ItemPartKind.NEED

private val ItemPart.besideOthers: ItemPart
    get() = if (isTotal) copy(kind = ItemPartKind.ADDED) else this

private val Item.hasTotal: Boolean
    get() = parts.any { it.isTotal }

private fun Item.asLeftNow(): List<ItemPart> {
    val needs = parts.filter { it.isNeed }
    val last = needs.lastOrNull()
    val left = toBuy.mapIndexedNotNull { at, (amount, unit) ->
        last?.copy(id = "$id-left-$at", kind = ItemPartKind.ADDED, amount = amount, unit = unit)
    }

    return needs + parts.filter { it.kind == ItemPartKind.RECIPE }.map { it.copy(amount = null, unit = null) } + left
}

/** What two rows have when they become one. An amount that was written for all of one row counts beside the other. */
fun Item.partsWith(other: Item): List<ItemPart> {
    val all = parts + other.parts
    if (hasTotal && other.hasTotal) return parts + other.parts.map { it.besideOthers }
    if (!hasTotal && !other.hasTotal) return all

    val (written, open) = if (hasTotal) this to other else other to this

    return when {
        open.parts.none { it.isNeed } -> all
        written.parts.any { it.isNeed } -> written.parts + open.asLeftNow()
        else -> all.map { it.besideOthers }
    }
}

/** What is left to buy when two rows become one, with what is [home] of both. */
fun Item.toBuyWith(other: Item, home: AtHomeForItem): List<Quantity> =
    copy(parts = partsWith(other), bought = bought + other.bought).withTotals(home).toBuy
