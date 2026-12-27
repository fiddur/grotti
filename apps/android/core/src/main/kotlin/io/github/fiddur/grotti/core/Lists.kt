package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.AuthorKind
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Me
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.core.merge.AddedItem
import io.github.fiddur.grotti.core.merge.ItemDeed
import io.github.fiddur.grotti.core.merge.Made
import io.github.fiddur.grotti.core.merge.NewPart
import io.github.fiddur.grotti.core.merge.NewValue
import io.github.fiddur.grotti.core.merge.addToItems
import io.github.fiddur.grotti.core.merge.hasId
import io.github.fiddur.grotti.core.merge.mergeItem
import io.github.fiddur.grotti.core.merge.withTotals
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.put

data class ShownList(val list: ListSummary, val sections: List<Section>, val items: List<Item>)

/** The lists as this phone shows them: what the server last said, with the changes that wait on top. */
class Lists(private val copy: LocalCopy, private val waiting: Waiting) {
    fun all(): List<ListSummary> = copy.together {
        val changes = waitingHere()

        copy.lists().map { list ->
            val own = changes.filter { it.change.isAbout(list.id) }
            if (own.isEmpty()) list else counted(list, shown(list.id, own))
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
        val me = copy.me ?: return emptyList()
        val seen = copy.seen

        return waiting.all().filter { it.refused == null }.mapIndexed { at, change ->
            Here(change, Made(seen + 1 + at, change.stamp.seen, authorOf(me), change.stamp.madeAt))
        }
    }

    private fun shown(id: String, changes: List<Here>): List<Item> =
        changes.fold(copy.items(id)) { items, (change, made) -> withChange(items, id, change, made) }

    private fun counted(list: ListSummary, items: List<Item>): ListSummary {
        val there = items.filter { it.removed == null }

        return list.copy(
            left = there.count { it.isLeft },
            ticked = there.count { it.ticks.isNotEmpty() },
        )
    }
}

val Item.isLeft: Boolean
    get() = ticks.isEmpty() && !enough

private fun authorOf(me: Me) = Author(me.id, me.name, AuthorKind.PERSON, me.id, null)

/** Some changes only name an item or a comment, so every list has to look for it. */
private fun WaitingChange.isAbout(listId: String): Boolean = text("list_id")?.let { it == listId } ?: true

private fun WaitingChange.text(field: String): String? = (input[field] as? JsonPrimitive)?.contentOrNull

private fun WaitingChange.amount(): Double? = (input["amount"] as? JsonPrimitive)?.doubleOrNull

private fun withChange(items: List<Item>, listId: String, change: WaitingChange, made: Made): List<Item> =
    when (change.operation) {
        "add_items" -> addedIn(change).fold(items) { all, deed ->
            val item = addToItems(all, made, listId, deed).withTotals(null)
            all.filter { it.id != item.id } + item
        }

        "clear_ticked" -> {
            val meant = (change.input["item_ids"] as? JsonArray)?.map { (it as JsonPrimitive).content }
            items.map { item ->
                val isMeant = meant?.any(item::hasId) ?: true
                if (isMeant && item.ticks.isNotEmpty()) mergeItem(item, made, ItemDeed.Clear) else item
            }
        }

        else -> deedIn(change)?.let { deed ->
            items.map { if (isMeant(it, change)) mergeItem(it, made, deed).withTotals(null) else it }
        } ?: items
    }

private fun isMeant(item: Item, change: WaitingChange): Boolean {
    val comment = change.text("comment_id")

    return change.text("item_id")?.let(item::hasId) ?: item.comments.any { it.id == comment }
}

private fun addedIn(change: WaitingChange): List<AddedItem> =
    apiJson.decodeFromJsonElement<List<NewItem>>(change.input["items"] ?: JsonArray(emptyList()))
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
        val keep = (change.input["keep"] as? JsonPrimitive)?.booleanOrNull ?: true
        if (keep) ItemDeed.Keep else ItemDeed.Remove
    }

    "add_comment" -> ItemDeed.AddComment(change.text("id") ?: change.stamp.id, change.text("text").orEmpty())

    "delete_comment" -> change.text("comment_id")?.let { ItemDeed.DeleteComment(it) }

    else -> null
}
