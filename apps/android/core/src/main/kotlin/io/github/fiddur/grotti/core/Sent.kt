package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Change
import io.github.fiddur.grotti.api.models.ChangeKind
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Kept
import kotlinx.serialization.Serializable

/**
 * Something on a list or in the pantry that the person removed, which is kept since [who] changed it meanwhile. With
 * [isUsedUp] they only said that it was used up in one place.
 */
@Serializable
data class KeptThing(
    val itemId: String? = null,
    val listId: String? = null,
    val name: String,
    val who: String?,
    val thingId: String? = null,
    val isUsedUp: Boolean = false,
)

/** What came of sending what had waited. */
@Serializable
data class Sent(
    val count: Int = 0,
    val kept: List<KeptThing> = emptyList(),
    val listsGone: List<String> = emptyList(),
) {
    val isNews: Boolean
        get() = kept.isNotEmpty() || listsGone.isNotEmpty()

    operator fun plus(other: Sent) =
        Sent(count + other.count, (kept + other.kept).distinctBy { it.itemId ?: it.thingId }, (listsGone + other.listsGone).distinct())

    /** What is left when [told] has been told. */
    operator fun minus(told: Sent) = Sent(maxOf(0, count - told.count), kept - told.kept.toSet(), listsGone - told.listsGone.toSet())
}

private val removing = setOf("remove_item", "clear_ticked", "put_away", "remove_thing", "use_up")

internal fun sentWith(change: WaitingChange, answer: List<Change>, me: Author?, nameOf: (String) -> String?): Sent {
    fun keptIn(kept: Kept?, found: (who: String?) -> KeptThing): KeptThing? =
        kept?.takeIf { me != null && it.removal.doneBy.isSamePersonAs(me) }?.let { mine ->
            found(mine.because.map { it.doneBy }.find { !it.isSamePersonAs(mine.removal.doneBy) }?.name)
        }

    val kept = if (change.operation !in removing) {
        emptyList()
    } else {
        answer.mapNotNull { it.item }.mapNotNull { item ->
            keptIn(item.kept) { who -> KeptThing(item.id, item.listId, item.asShown.name, who) }
        } +
            answer.mapNotNull { it.thing }.mapNotNull { thing ->
                keptIn(thing.kept) { who ->
                    val isUsedUp = thing.kept?.removal?.did == Deed.USED_UP
                    KeptThing(name = thing.name, who = who, thingId = thing.id, isUsedUp = isUsedUp)
                }
            }
    }

    return Sent(1, kept, answer.filter { it.kind == ChangeKind.LIST_GONE }.mapNotNull { nameOf(it.id) })
}
