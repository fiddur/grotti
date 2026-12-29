package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPartKind

/**
 * What others have added to a list that someone shops from since [beganAt]. [known] are the ids of all that has been on it
 * while they looked, [left] of what there was to get when they last looked, and [untold] of what they have not been told of
 * yet. The web does the same.
 */
data class AddedMeanwhile(val beganAt: String, val known: Set<String>, val left: Set<String>, val untold: List<String> = emptyList()) {
    /**
     * Nobody has to be told of what they have added, or of what there is nothing more to do with. What was in the cart and
     * is added again gets another id.
     */
    fun with(shown: ShownList, me: Author): AddedMeanwhile {
        fun isNew(item: Item) = item.ids.any { it !in known } && item.ids.none(left::contains) &&
            !item.lastAdderOn(shown).let { it.isSamePersonAs(me) && it.through == null }
        val toGet = shown.items.filter { it.isToGet(beganAt) }

        return copy(
            known = known + shown.items.flatMap { it.ids },
            left = toGet.flatMap { it.ids }.toSet(),
            untold = toGet.filter { item -> item.ids.any(untold::contains) || isNew(item) }.map { it.id },
        )
    }

    fun told(): AddedMeanwhile = copy(untold = emptyList())
}

private val Item.ids get() = alsoIds + id

private fun Item.isToGet(beganAt: String) = isLeft && kept == null && !isPutOff(beganAt)

/** Who it was that added it, the last time that someone did. */
fun Item.lastAdderOn(shown: ShownList): Author =
    parts.filter { it.kind != ItemPartKind.TOTAL }.maxByOrNull { it.at }?.addedByDoer ?: adderOn(shown.list)

/** Nothing of what is there when someone starts to look has to be told. */
fun ShownList.nothingAddedSince(beganAt: String) = AddedMeanwhile(
    beganAt,
    items.flatMap { it.ids }.toSet(),
    items.filter { it.isToGet(beganAt) }.flatMap { it.ids }.toSet(),
)
