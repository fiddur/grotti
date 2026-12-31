package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Label
import io.github.fiddur.grotti.api.models.Latest
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.core.merge.compareTimes
import io.github.fiddur.grotti.core.merge.hasId
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import java.time.Instant
import java.util.UUID

/** [toLookAt] counts the things that someone removed and someone else changed, until one of them chooses. */
data class ListAtAGlance(val list: ListSummary, val toLookAt: Int)

/**
 * The ids in [unsent] are of items with changes that wait on this phone. [hasRead] is false for a list that is known, but
 * where what is on it has not come yet. It is read together with [items], or it could tell of what came just after them.
 */
data class ShownList(
    val list: ListSummary,
    val sections: List<Section>,
    val items: List<Item>,
    val unsent: Set<String> = emptySet(),
    val boughtBefore: List<String> = emptyList(),
    val hasRead: Boolean = true,
    val seen: Long = 0,
    val labels: List<Label> = emptyList(),
) {
    fun item(id: String): Item? = items.find { it.hasId(id) }
}

/** What the server would not have, and the names of what it was about, as far as they are known. */
data class RefusedChanges(val changes: List<WaitingChange>, val names: List<String>)

/**
 * What someone writes about an item. Null leaves it as it is, and an empty section is none. The server makes the section
 * [sectionName] if there is none with that name. A label has its id.
 */
data class NewDetails(
    val name: String? = null,
    val sectionId: String? = null,
    val sectionName: String? = null,
    val addLabel: String? = null,
    val removeLabel: String? = null,
)

class Lists(
    private val copy: LocalCopy,
    private val waiting: Waiting,
    now: () -> Instant = Instant::now,
    private val newId: () -> String = { UUID.randomUUID().toString() },
) {
    val trips = Trips(copy, now)

    val pantry = Pantries(copy, waiting, newId)

    private val onTop = OnTop(copy, waiting)

    fun all(): List<ListAtAGlance> = copy.together {
        val lists = copy.lists()
        val shown = onTop.lists(lists.map { it.id }.filter(copy::hasRead))

        lists.map { list ->
            val items = shown[list.id]?.all ?: return@map ListAtAGlance(list, 0)

            ListAtAGlance(counted(list, items), items.count { it.removed == null && it.kept != null })
        }
    }

    fun list(id: String): ShownList? = copy.together {
        copy.list(id)?.let { list ->
            val (_, _, items, unsent) = onTop.list(id)
            val (gone, there) = items.partition { it.removed != null }

            ShownList(
                counted(list, items),
                onTop.sections(id),
                there,
                unsent,
                boughtIn(list, gone),
                copy.hasRead(id),
                copy.seen,
                copy.labels(id),
            )
        }
    }

    /** Nothing is left to choose about something that is settled here already, though the server does not know it yet. */
    fun isOpen(notice: Notice): Boolean = isOpen(notice.listId, notice.itemId, notice.thingId)

    fun isOpen(kept: KeptThing): Boolean = isOpen(kept.listId, kept.itemId, kept.thingId)

    private fun isOpen(listId: String?, itemId: String?, thingId: String?): Boolean {
        if (thingId != null) return pantry.isOpen(thingId)
        if (listId == null || itemId == null) return true
        val shown = list(listId) ?: return true

        return shown.item(itemId)?.kept != null
    }

    fun waitingCount(): Int = waiting.unsent().count { it.changesSomething }

    val hasUnsent: Boolean
        get() = waiting.unsent().isNotEmpty()

    /** Whether something about any of them waits on this phone. */
    fun isWaiting(ids: Set<String>): Boolean = copy.together {
        val items = onTop.lists(copy.lists().map { it.id }.filter(copy::hasRead)).values.map { it.unsent }
        val things = copy.households().mapNotNull { onTop.pantry(it.id)?.unsent }

        (items + things).any { unsent -> unsent.any { it in ids } }
    }

    fun refused(): RefusedChanges? = copy.together {
        val changes = waiting.all().filter { it.refused != null }
        if (changes.isEmpty()) return@together null
        val items = copy.lists().flatMap { copy.items(it.id) }.map { it.asShown }
        val things = copy.households().flatMap { copy.things(it.id)?.all.orEmpty() }
        val names = changes.flatMap { change ->
            val itemIds = listOfNotNull(change.text("item_id")) + putAwayIn(change).map { it.itemId }
            val thingId = change.text("thing_id")

            newItemsIn(change).map { it.name } + newThingsIn(change).map { it.name } +
                items.filter { itemIds.any(it::hasId) }.map { it.name } +
                things.filter { thingId != null && it.hasId(thingId) }.map { it.name }
        }

        RefusedChanges(changes, names.distinct())
    }

    fun forget(refused: RefusedChanges) = waiting.drop(*refused.changes.toTypedArray())

    /** By [id] the item is found, also when it was on the list already. */
    fun add(listId: String, item: WrittenItem, thingId: String? = null, id: String = newId()) = make("add_items") {
        put("list_id", listId)
        putJsonArray("items") {
            addJsonObject {
                put("id", id)
                put("name", item.name)
                item.amount?.let { put("amount", it) }
                if (item.amount != null) item.unit?.let { put("unit", it) }
                thingId?.let { put("thing_id", it) }
            }
        }
    }

    fun tick(listId: String, itemId: String) = make("tick_item") { on(listId, itemId) }

    fun untick(listId: String, itemId: String) = make("untick_item") { on(listId, itemId) }

    fun putOff(listId: String, itemId: String) = make("put_off_item") { on(listId, itemId) }

    fun bringBack(listId: String, itemId: String) = make("bring_back_item") { on(listId, itemId) }

    /** What was left for next time is on the list again, and others see who is shopping. */
    fun startShopping(listId: String) = copy.write {
        trips.begin(listId, list(listId)?.items.orEmpty())
        make("start_shopping") { put("list_id", listId) }
    }

    fun stopShopping(listId: String) = copy.write {
        trips.end(listId)
        copy.haveShownShopping()
        make("stop_shopping") { put("list_id", listId) }
    }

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
        details.sectionName?.let { put("section_name", it) }
        details.addLabel?.let { putJsonArray("add_labels") { add(it) } }
        details.removeLabel?.let { putJsonArray("remove_labels") { add(it) } }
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

    /** A thing may have got another name since it was bought, which the server does not tell of each item. */
    private fun boughtIn(list: ListSummary, gone: List<Item>): List<String> {
        val things = list.householdId?.let(copy::things)

        return gone.filter { it.removed?.did == Deed.CLEARED || it.removed?.did == Deed.PUT_AWAY }
            .map { item -> list.language?.let { things?.of(item)?.nameIn(it, item.name) } ?: item.name }
            .distinctBy(::nameKey)
    }

    private fun counted(list: ListSummary, items: List<Item>): ListSummary {
        val there = items.filter { it.removed == null }

        return list.copy(
            left = there.count { it.isLeft },
            ticked = there.count { it.isTicked },
            latest = latestIn(list, items),
            shoppedAt = shoppedAt(list),
        )
    }

    private fun shoppedAt(list: ListSummary): String? {
        val starts = waiting.unsent().filter { it.operation == "start_shopping" && it.text("list_id") == list.id }

        return (listOfNotNull(list.shoppedAt) + starts.map { it.stamp.madeAt }).maxWithOrNull(::compareTimes)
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
