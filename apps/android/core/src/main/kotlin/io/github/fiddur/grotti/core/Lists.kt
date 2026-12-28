package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.AuthorKind
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Latest
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.core.merge.AddedItem
import io.github.fiddur.grotti.core.merge.ItemDeed
import io.github.fiddur.grotti.core.merge.Made
import io.github.fiddur.grotti.core.merge.NewPart
import io.github.fiddur.grotti.core.merge.NewValue
import io.github.fiddur.grotti.core.merge.addToItems
import io.github.fiddur.grotti.core.merge.compareTimes
import io.github.fiddur.grotti.core.merge.hasId
import io.github.fiddur.grotti.core.merge.inOrder
import io.github.fiddur.grotti.core.merge.mergeItem
import io.github.fiddur.grotti.core.merge.withTotals
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import java.util.UUID

/** [toLookAt] counts the things that someone removed and someone else changed, until one of them chooses. */
data class ListAtAGlance(val list: ListSummary, val toLookAt: Int)

/** The ids in [unsent] are of items with changes that wait on this phone. */
data class ShownList(
    val list: ListSummary,
    val sections: List<Section>,
    val items: List<Item>,
    val unsent: Set<String> = emptySet(),
    val boughtBefore: List<String> = emptyList(),
) {
    fun item(id: String): Item? = items.find { it.hasId(id) }
}

/** What the server would not have, and the names of what it was about, as far as they are known. */
data class RefusedChanges(val changes: List<WaitingChange>, val names: List<String>)

/** What someone writes about an item. Null leaves it as it is, and an empty section is none. */
data class NewDetails(val name: String?, val sectionId: String?)

class Lists(
    private val copy: LocalCopy,
    private val waiting: Waiting,
    private val newId: () -> String = { UUID.randomUUID().toString() },
) {
    fun all(): List<ListAtAGlance> = copy.together {
        val changes = waitingHere()

        copy.lists().map { list ->
            if (!copy.hasRead(list.id)) return@map ListAtAGlance(list, 0)
            val items = shown(list.id, changes).items

            ListAtAGlance(counted(list, items), items.count { it.removed == null && it.kept != null })
        }
    }

    fun list(id: String): ShownList? = copy.together {
        copy.list(id)?.let { list ->
            val (items, unsent) = shown(id, waitingHere())
            val (gone, there) = items.partition { it.removed != null }

            ShownList(counted(list, items), copy.sections(id), there, unsent, boughtIn(gone))
        }
    }

    /** Nothing is left to choose about something that is settled here already, though the server does not know it yet. */
    fun isOpen(notice: Notice): Boolean {
        val item = notice.itemId ?: return true

        return notice.listId?.let { isOpen(it, item) } ?: true
    }

    fun isOpen(kept: KeptItem): Boolean = isOpen(kept.listId, kept.itemId)

    private fun isOpen(listId: String, itemId: String): Boolean {
        val shown = list(listId) ?: return true

        return shown.item(itemId)?.kept != null
    }

    fun waitingCount(): Int = waiting.unsent().size

    fun refused(): RefusedChanges? = copy.together {
        val changes = waiting.all().filter { it.refused != null }
        val items = if (changes.isEmpty()) emptyList() else copy.lists().flatMap { copy.items(it.id) }
        val names = changes.flatMap { change ->
            val id = change.text("item_id")
            newItemsIn(change).map { it.name } + items.filter { id != null && it.hasId(id) }.map { it.name }
        }

        if (changes.isEmpty()) null else RefusedChanges(changes, names.distinct())
    }

    fun forget(refused: RefusedChanges) = waiting.drop(*refused.changes.toTypedArray())

    fun add(listId: String, item: WrittenItem, thingId: String? = null) = make("add_items") {
        put("list_id", listId)
        putJsonArray("items") {
            addJsonObject {
                put("id", newId())
                put("name", item.name)
                item.amount?.let { put("amount", it) }
                if (item.amount != null) item.unit?.let { put("unit", it) }
                thingId?.let { put("thing_id", it) }
            }
        }
    }

    fun tick(listId: String, itemId: String) = make("tick_item") { on(listId, itemId) }

    fun untick(listId: String, itemId: String) = make("untick_item") { on(listId, itemId) }

    fun remove(listId: String, itemId: String) = make("remove_item") { on(listId, itemId) }

    fun setAmount(listId: String, itemId: String, amount: Quantity?) = make("set_item_amount") {
        on(listId, itemId)
        put("amount", amount?.amount)
        put("unit", amount?.unit)
    }

    fun update(listId: String, itemId: String, details: NewDetails) = make("update_item") {
        on(listId, itemId)
        details.name?.let { put("name", it) }
        details.sectionId?.let { put("section_id", it) }
    }

    /** Only what was ticked when the person chose to clear, since others may tick more before this is sent. */
    fun clear(listId: String, itemIds: List<String>) = make("clear_ticked") {
        put("list_id", listId)
        putJsonArray("item_ids") { itemIds.forEach { add(it) } }
    }

    fun resolveKept(itemId: String, keep: Boolean) = make("resolve_kept") {
        put("item_id", itemId)
        put("keep", keep)
    }

    fun comment(listId: String, itemId: String, text: String) = make("add_comment") {
        on(listId, itemId)
        put("id", newId())
        put("text", text)
    }

    fun deleteComment(id: String) = make("delete_comment") { put("comment_id", id) }

    private fun make(operation: String, input: JsonObjectBuilder.() -> Unit): WaitingChange =
        waiting.add(operation, buildJsonObject(input))

    private fun JsonObjectBuilder.on(listId: String, itemId: String) {
        put("list_id", listId)
        put("item_id", itemId)
    }

    private data class Here(val change: WaitingChange, val made: Made)

    private fun waitingHere(): List<Here> {
        val person = copy.person ?: return emptyList()
        val seen = copy.seen

        return waiting.unsent().mapIndexed { at, change ->
            Here(change, Made(seen + 1 + at, change.stamp.seen, authorOf(person), change.stamp.madeAt))
        }
    }

    private data class Building(val items: List<Item>, val unsent: Set<String>)

    private fun shown(id: String, changes: List<Here>): Building {
        val held = Building(copy.items(id).inOrder({ it.addedAt }, { it.id }), emptySet())

        return changes.filter { it.change.isAbout(id) }.fold(held) { (items, unsent), (change, made) ->
            val after = withChange(items, id, change, made)
            val untouched = items.associateBy { it.id }
            Building(after, unsent + after.filter { it !== untouched[it.id] }.map { it.id })
        }
    }

    private fun boughtIn(gone: List<Item>): List<String> =
        gone.filter { it.removed?.did == Deed.CLEARED || it.removed?.did == Deed.PUT_AWAY }
            .map { it.name }
            .distinctBy(::nameKey)

    private fun counted(list: ListSummary, items: List<Item>): ListSummary {
        val there = items.filter { it.removed == null }

        return list.copy(
            left = there.count { it.isLeft },
            ticked = there.count { it.isTicked },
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

val Item.isTicked: Boolean
    get() = ticks.isNotEmpty()

val Item.isLeft: Boolean
    get() = !isTicked && !enough

fun authorOf(person: Person) = Author(person.id, person.name, AuthorKind.PERSON, person.id, null)

private fun WaitingChange.isAbout(listId: String): Boolean = text("list_id")?.let { it == listId } ?: true

private fun WaitingChange.text(field: String): String? = (input[field] as? JsonPrimitive)?.contentOrNull

private fun WaitingChange.amount(): Double? = input["amount"]?.jsonPrimitive?.doubleOrNull

private fun withChange(items: List<Item>, listId: String, change: WaitingChange, made: Made): List<Item> =
    when (change.operation) {
        "add_items" -> addedIn(change).fold(items) { all, deed ->
            val item = addToItems(all, made, listId, deed.withSectionFrom(all)).withTotals(null)
            all.filter { it.id != item.id } + item
        }

        "clear_ticked" -> {
            val meant = change.input["item_ids"]?.jsonArray?.map { it.jsonPrimitive.content }
            items.map { item ->
                val isMeant = meant?.any(item::hasId) ?: true
                if (isMeant && item.isTicked) mergeItem(item, made, ItemDeed.Clear) else item
            }
        }

        else -> deedIn(change)?.let { deed ->
            items.map { if (isMeant(it, change)) withDeed(it, made, deed) else it }
        } ?: items
    }

/** As the server does, so that the item does not move when it has been sent. */
private fun AddedItem.withSectionFrom(items: List<Item>): AddedItem =
    copy(sectionId = sectionId ?: items.find { it.sectionId != null && nameKey(it.name) == nameKey(name) }?.sectionId)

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
