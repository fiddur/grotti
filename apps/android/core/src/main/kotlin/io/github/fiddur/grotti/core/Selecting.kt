package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Label
import io.github.fiddur.grotti.core.merge.hasId

/** What someone has selected at home, to do the same with all of it. The web has the same in lists/selecting.ts. */
fun List<Item>.selected(ids: List<String>): List<Item> = filter { item -> ids.any(item::hasId) }

/** The ids when [item] has been pressed, which selects it or no longer does. */
fun List<String>.turned(item: Item): List<String> = filterNot(item::hasId).let { if (it.size == size) it + item.id else it }

fun List<Item>.countWith(label: Label): Int = count { label.id in it.labelIds.orEmpty() }

/** The labels of an [item], in the order that the household has given them. */
fun List<Label>.of(item: Item): List<Label> = filter { it.id in item.labelIds.orEmpty() }

/** Marks all of them, or takes the label off when all have it already. */
fun Lists.turnLabel(items: List<Item>, label: Label) {
    val isOnAll = items.countWith(label) == items.size
    val details = if (isOnAll) NewDetails(removeLabel = label.id) else NewDetails(addLabel = label.id)

    items.filter { (label.id in it.labelIds.orEmpty()) == isOnAll }.forEach { update(it.listId, it.id, details) }
}

fun Lists.remove(items: List<Item>) = items.forEach { remove(it.listId, it.id) }

/** What was removed from a list [at] a time, of which [back] can be brought back. */
data class Removed(val listId: String, val count: Int, val name: String, val back: List<String>, val at: Long)

fun List<Item>.removedAt(at: Long) = Removed(first().listId, size, first().name, filterNot { it.isNeeded }.map { it.id }, at)

/** Brings back what has just been removed, as it was. */
fun Lists.regretRemoving(itemIds: List<String>) = itemIds.forEach { resolveKept(it, keep = true) }

fun Lists.putBack(items: List<Item>) = items.filter { it.isTicked }.forEach { untick(it.listId, it.id) }
