package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.AuthorKind
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Latest
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.core.merge.AddedItem
import io.github.fiddur.grotti.core.merge.ItemDeed
import io.github.fiddur.grotti.core.merge.Made
import io.github.fiddur.grotti.core.merge.NewPart
import io.github.fiddur.grotti.core.merge.NewValue
import io.github.fiddur.grotti.core.merge.addToItems
import io.github.fiddur.grotti.core.merge.compareTimes
import io.github.fiddur.grotti.core.merge.hasId
import io.github.fiddur.grotti.core.merge.mergeItem
import io.github.fiddur.grotti.core.merge.withTotals
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

data class ShownList(val list: ListSummary, val sections: List<Section>, val items: List<Item>)

class Lists(private val copy: LocalCopy, private val waiting: Waiting) {
    fun all(): List<ListSummary> = copy.together {
        val changes = waitingHere()

        copy.lists().map { list ->
            val own = changes.filter { it.change.isAbout(list.id) }
            if (copy.hasRead(list.id)) counted(list, shown(list.id, own)) else list
        }
    }

    fun list(id: String): ShownList? = copy.together {
        copy.list(id)?.let { list ->
            val items = shown(id, waitingHere().filter { it.change.isAbout(id) })
            ShownList(counted(list, items), copy.sections(id), items.filter { it.removed == null })
        }
    }

    fun tick(listId: String, itemId: String) = waiting.add("tick_item", about(listId, itemId))

    fun untick(listId: String, itemId: String) = waiting.add("untick_item", about(listId, itemId))

    private fun about(listId: String, itemId: String) = buildJsonObject {
        put("list_id", listId)
        put("item_id", itemId)
    }

    private data class Here(val change: WaitingChange, val made: Made)

    private fun waitingHere(): List<Here> {
        val person = copy.person ?: return emptyList()
        val seen = copy.seen

        return waiting.all().filter { it.refused == null }.mapIndexed { at, change ->
            Here(change, Made(seen + 1 + at, change.stamp.seen, authorOf(person), change.stamp.madeAt))
        }
    }

    private fun shown(id: String, changes: List<Here>): List<Item> =
        changes.fold(copy.items(id)) { items, (change, made) -> withChange(items, id, change, made) }

    private fun counted(list: ListSummary, items: List<Item>): ListSummary {
        val there = items.filter { it.removed == null }

        return list.copy(
            left = there.count { it.isLeft },
            ticked = there.count { it.ticks.isNotEmpty() },
            latest = latestIn(list, items),
        )
    }

    /** The server sends what was done to an item without the list that it is on. */
    private fun latestIn(list: ListSummary, items: List<Item>): Latest? {
        val done = items.flatMap { item ->
            item.touches.map { Latest(it.by, it.at, it.did, item.name) } +
                item.removals.map { Latest(it.by, it.at, it.did, item.name) }
        }

        return (listOfNotNull(list.latest) + done).maxWithOrNull { one, other -> compareTimes(one.at, other.at) }
    }
}

val Item.isLeft: Boolean
    get() = ticks.isEmpty() && !enough

private fun authorOf(person: Person) = Author(person.id, person.name, AuthorKind.PERSON, person.id, null)

private fun WaitingChange.isAbout(listId: String): Boolean = text("list_id")?.let { it == listId } ?: true

private fun WaitingChange.text(field: String): String? = input[field]?.jsonPrimitive?.contentOrNull

private fun WaitingChange.amount(): Double? = input["amount"]?.jsonPrimitive?.doubleOrNull

private fun withChange(items: List<Item>, listId: String, change: WaitingChange, made: Made): List<Item> =
    when (change.operation) {
        "add_items" -> addedIn(change).fold(items) { all, deed ->
            val item = addToItems(all, made, listId, deed).withTotals(null)
            all.filter { it.id != item.id } + item
        }

        "clear_ticked" -> {
            val meant = change.input["item_ids"]?.jsonArray?.map { it.jsonPrimitive.content }
            items.map { item ->
                val isMeant = meant?.any(item::hasId) ?: true
                if (isMeant && item.ticks.isNotEmpty()) mergeItem(item, made, ItemDeed.Clear) else item
            }
        }

        else -> deedIn(change)?.let { deed ->
            items.map { if (isMeant(it, change)) withDeed(it, made, deed) else it }
        } ?: items
    }

/** A tick changes no amounts, and the phone cannot always add them up as the server does. */
private fun withDeed(item: Item, made: Made, deed: ItemDeed): Item {
    val merged = mergeItem(item, made, deed)

    return if (deed is ItemDeed.Tick || deed is ItemDeed.Untick) merged else merged.withTotals(null)
}

private fun isMeant(item: Item, change: WaitingChange): Boolean {
    val comment = change.text("comment_id")

    return change.text("item_id")?.let(item::hasId) ?: item.comments.any { it.id == comment }
}

private fun newItemsIn(change: WaitingChange): List<NewItem> = try {
    apiJson.decodeFromJsonElement<List<NewItem>>(change.input["items"] ?: JsonArray(emptyList()))
} catch (_: Exception) {
    emptyList()
}

private fun addedIn(change: WaitingChange): List<AddedItem> =
    newItemsIn(change)
        .mapIndexed { at, new ->
            val id = "${change.stamp.id}-$at"
            val kind = if (new.recipeName == null) ItemPartKind.ADDED else ItemPartKind.RECIPE

            AddedItem(
                id = new.id ?: id,
                name = new.name,
                thingId = new.thingId,
                sectionId = new.sectionId,
                part = NewPart(id, kind, new.amount, new.unit, new.recipeName, new.recipeUrl?.toString()),
            )
        }

private fun deedIn(change: WaitingChange): ItemDeed? = when (change.operation) {
    "update_item" -> ItemDeed.WriteDetails(
        name = change.text("name")?.let(::NewValue),
        sectionId = change.text("section_id")?.let { id -> NewValue(id.ifEmpty { null }) },
    )

    "set_item_amount" -> ItemDeed.WriteAmount(change.stamp.id, change.amount(), change.text("unit"))

    "tick_item" -> ItemDeed.Tick

    "untick_item" -> ItemDeed.Untick

    "remove_item" -> ItemDeed.Remove

    "resolve_kept" -> {
        val keep = change.input["keep"]?.jsonPrimitive?.booleanOrNull ?: true
        if (keep) ItemDeed.Keep else ItemDeed.Remove
    }

    "add_comment" -> ItemDeed.AddComment(change.text("id") ?: change.stamp.id, change.text("text").orEmpty())

    "delete_comment" -> change.text("comment_id")?.let { ItemDeed.DeleteComment(it) }

    else -> null
}
