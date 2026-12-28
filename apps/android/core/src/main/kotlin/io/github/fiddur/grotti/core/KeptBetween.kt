package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Kept
import io.github.fiddur.grotti.api.models.Quantity

/** One thing that was done to a kept item. */
data class DoneTo(val by: Author, val at: String, val did: Deed, val amount: Quantity?, val text: String?)

/** Whoever removed it, and someone who changed it meanwhile. */
data class KeptBetween(val remover: Between, val changer: Between)

sealed interface Between {
    data object Me : Between

    /** Without a name when it is not known. */
    data class Other(val name: String?) : Between
}

/** In the order that it happened. */
fun Kept.deeds(): List<DoneTo> {
    val removed = DoneTo(removal.by, removal.at, removal.did, null, null)
    val done = because.map { touch ->
        DoneTo(touch.by, touch.at, touch.did, touch.amount?.let { Quantity(it, touch.unit) }, touch.text)
    }

    return (listOf(removed) + done).sortedBy { instantOf(it.at) }
}

/** The person who looks is named before others, so that they see that it is about them. */
fun Kept.between(me: Author?): KeptBetween {
    fun Author.isMe() = me != null && isSamePersonAs(me)
    val others = because.map { it.by }.filterNot { it.isSamePersonAs(removal.by) }
    val changer = others.find { it.isMe() } ?: others.firstOrNull()

    return KeptBetween(
        if (removal.by.isMe()) Between.Me else Between.Other(removal.by.name),
        if (changer?.isMe() == true) Between.Me else Between.Other(changer?.name),
    )
}
