package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Change
import io.github.fiddur.grotti.api.models.ChangeKind
import kotlinx.serialization.Serializable

/** Something that the person removed, which is kept since [who] changed it meanwhile. */
@Serializable
data class KeptItem(val itemId: String, val listId: String, val name: String, val who: String?)

/** What came of sending what had waited. */
@Serializable
data class Sent(
    val count: Int = 0,
    val kept: List<KeptItem> = emptyList(),
    val listsGone: List<String> = emptyList(),
) {
    val isNews: Boolean
        get() = kept.isNotEmpty() || listsGone.isNotEmpty()

    operator fun plus(other: Sent) =
        Sent(count + other.count, (kept + other.kept).distinctBy { it.itemId }, (listsGone + other.listsGone).distinct())

    /** What is left when [told] has been told. */
    operator fun minus(told: Sent) = Sent(maxOf(0, count - told.count), kept - told.kept.toSet(), listsGone - told.listsGone.toSet())
}

private val removing = setOf("remove_item", "clear_ticked")

internal fun sentWith(change: WaitingChange, answer: List<Change>, me: Author?, nameOf: (String) -> String?): Sent {
    val kept = if (me == null || change.operation !in removing) {
        emptyList()
    } else {
        answer.mapNotNull { it.item }.mapNotNull { item ->
            item.kept?.takeIf { it.removal.by.isSamePersonAs(me) }?.let { kept ->
                val who = kept.because.find { !it.by.isSamePersonAs(me) }?.by?.name
                KeptItem(item.id, item.listId, item.name, who)
            }
        }
    }

    return Sent(1, kept, answer.filter { it.kind == ChangeKind.LIST_GONE }.mapNotNull { nameOf(it.id) })
}
