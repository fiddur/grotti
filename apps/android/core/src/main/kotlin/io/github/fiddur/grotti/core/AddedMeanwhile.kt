package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Item

/**
 * What others have added to a list that someone shops from since [beganAt]. [known] are the ids of all that has been on it
 * while they looked, and [untold] of what they have not been told of yet. The web does the same.
 */
data class AddedMeanwhile(val beganAt: String, val known: Set<String>, val untold: List<String> = emptyList()) {
    /** Nobody has to be told of what they have added, or of what there is nothing more to do with. */
    fun with(shown: ShownList, me: Author): AddedMeanwhile {
        fun Item.isIn(ids: Collection<String>) = id in ids || alsoIds.any(ids::contains)
        fun isNew(item: Item) = !item.isIn(known) && !item.adderOn(shown.list).isSamePersonAs(me)
        val toTell = shown.items.filter { it.isIn(untold) || isNew(it) }
            .filter { it.isLeft && it.kept == null && !it.isPutOff(beganAt) }

        return copy(known = known + shown.items.map { it.id }, untold = toTell.map { it.id })
    }

    fun told(): AddedMeanwhile = copy(untold = emptyList())
}

/** Nothing of what is there when someone starts to look has to be told. */
fun ShownList.nothingAddedSince(beganAt: String) = AddedMeanwhile(beganAt, items.map { it.id }.toSet())
