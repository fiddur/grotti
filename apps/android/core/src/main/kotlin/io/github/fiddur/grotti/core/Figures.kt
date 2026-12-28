package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.StockLevel

/** What it is for. */
val Item.reasons: List<String>
    get() = parts.mapNotNull { it.label }.distinct()

/** Another app needs it, and nobody has said another amount. */
val Item.isNeeded: Boolean
    get() = parts.any { it.kind == ItemPartKind.NEED } && parts.none { it.kind == ItemPartKind.TOTAL }

sealed interface InPantry {
    data object Missing : InPantry

    data class There(val thingId: String, val atHome: AtHome) : InPantry {
        val isNotCounted: Boolean
            get() = atHome.level == StockLevel.NOT_COUNTED
    }
}

/**
 * [home] is null for someone who does not see the pantry, and [bought] when nothing has been bought. No amounts in
 * [bought] means that nobody said how much.
 */
data class Figures(val needed: List<Quantity>, val home: InPantry?, val bought: List<Quantity>?)

fun Item.figures(things: Things?): Figures? {
    if (!isNeeded) return null
    val thing = things?.of(this)
    val home = when {
        things == null -> null
        thing == null -> InPantry.Missing
        else -> InPantry.There(thing.id, thing.inTotal())
    }
    val known = bought.mapNotNull { quantityOf(it.amount, it.unit) }

    return Figures(total, home, if (bought.isEmpty()) null else addUp(known, null))
}
