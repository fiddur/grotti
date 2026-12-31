package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPartKind
import kotlinx.serialization.Serializable

/** Something that someone has not been told of yet, and who it was that added it. */
@Serializable
data class Untold(val id: String, val by: Author)

/**
 * What others have added to a list that someone shops from since [beganAt]. [known] are the ids of all that has been on it
 * while they looked, [left] of what there was to get when they last looked, and [seen] the last change that had been read
 * then, which the answer to what they do themself does not alter. The web does the same.
 */
@Serializable
data class AddedMeanwhile(
    val beganAt: String,
    val seen: Long,
    val known: Set<String>,
    val left: Set<String>,
    val untold: List<Untold> = emptyList(),
) {
    /**
     * Nobody has to be told of what they have added, or of what there is nothing more to do with. Who it was is found out
     * once, since what they did is replaced by what they do next.
     */
    fun with(shown: ShownList, me: Author): AddedMeanwhile {
        val now = shown.lookedAtSince(beganAt)

        return now.copy(
            known = known + now.known,
            untold = shown.items.filter { it.isToGet(beganAt) }.mapNotNull { item ->
                val by = untold.find { it.id in item.ids }?.by
                    ?: whoAdded(item, shown).takeUnless { it == null || (it.isSamePersonAs(me) && it.through == null) }
                by?.let { Untold(item.id, it) }
            },
        )
    }

    fun told(): AddedMeanwhile = copy(untold = emptyList())

    /** What was in the cart and is added again gets another id, but not what an app needs more of. */
    private fun whoAdded(item: Item, shown: ShownList): Author? {
        val since = item.touches.filter { it.seq > seen }.sortedByDescending { it.seq }
        val isKnown = item.ids.all(known::contains) && since.none { it.did == Deed.NEEDS }
        if (isKnown || item.ids.any(left::contains)) return null
        val last = since.find { it.did in ADDING }
        val part = item.parts.filter { it.seq > seen && it.kind != ItemPartKind.NEED }.maxByOrNull { it.seq }

        return (last?.doneBy ?: part?.by ?: item.addedBy).adding(shown.list)
    }
}

/** What has been removed is added again by the one who brings it back. */
private val ADDING = setOf(Deed.ADDED, Deed.NEEDS, Deed.KEPT)

private val Item.ids get() = alsoIds + id

private fun Item.isToGet(beganAt: String) = isLeft && kept == null && !isPutOff(beganAt)

/** Nothing of what is there when someone starts to look has to be told. */
fun ShownList.lookedAtSince(beganAt: String) = AddedMeanwhile(
    beganAt,
    seen,
    items.flatMap { it.ids }.toSet(),
    items.filter { it.isToGet(beganAt) }.flatMap { it.ids }.toSet(),
)
