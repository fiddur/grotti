package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Kept
import io.github.fiddur.grotti.api.models.Quantity

/** One thing that was done to a kept item or thing. */
data class DoneTo(
    val by: Author,
    val at: String,
    val did: Deed,
    val amount: Quantity?,
    val text: String?,
    val placeId: String? = null,
    val isRemoval: Boolean = false,
)

/** Whoever removed it, and someone who changed it meanwhile. */
data class KeptBetween(val remover: Between, val changer: Between)

sealed interface Between {
    data object Me : Between

    /** Without a name when it is not known. */
    data class Other(val name: String?, val through: String? = null) : Between
}

/** Somebody said that there is no more of it, rather than removing it. */
val Kept.isUsedUp: Boolean
    get() = removal.did == Deed.USED_UP

/** In the order that it happened. */
fun Kept.deeds(): List<DoneTo> {
    val removed = DoneTo(removal.doneBy, removal.at, removal.did, null, null, removal.placeId, isRemoval = true)
    val done = because.map { touch ->
        DoneTo(touch.doneBy, touch.at, touch.did, touch.amount?.let { Quantity(it, touch.unit) }, touch.text, touch.placeId)
    }

    return (listOf(removed) + done).sortedBy { instantOf(it.at) }
}

/** The person who looks is named before others, so that they see that it is about them. */
fun Kept.between(me: Author?): KeptBetween {
    fun Author.isMe() = me != null && isSamePersonAs(me)
    val remover = removal.doneBy
    val others = because.map { it.doneBy }.filterNot { it.isSamePersonAs(remover) }
    val changer = others.find { it.isMe() } ?: others.firstOrNull()

    return KeptBetween(
        if (remover.isMe()) Between.Me else Between.Other(remover.name, remover.actingThrough),
        if (changer?.isMe() == true) Between.Me else Between.Other(changer?.name, changer?.actingThrough),
    )
}
