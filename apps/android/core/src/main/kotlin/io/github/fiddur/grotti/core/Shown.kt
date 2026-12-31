package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.AddThingsInput
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.AuthorKind
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangName
import io.github.fiddur.grotti.api.models.MoveStockInput
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.NewStock
import io.github.fiddur.grotti.api.models.NewThing
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.PutAway
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.SetStockInput
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.api.models.UpdateThingInput
import io.github.fiddur.grotti.core.merge.AddedItem
import io.github.fiddur.grotti.core.merge.AtHomeForItem
import io.github.fiddur.grotti.core.merge.ItemDeed
import io.github.fiddur.grotti.core.merge.Made
import io.github.fiddur.grotti.core.merge.NamedThings
import io.github.fiddur.grotti.core.merge.NewPart
import io.github.fiddur.grotti.core.merge.NewValue
import io.github.fiddur.grotti.core.merge.ThingDeed
import io.github.fiddur.grotti.core.merge.ThingDetails
import io.github.fiddur.grotti.core.merge.addToItems
import io.github.fiddur.grotti.core.merge.countedAs
import io.github.fiddur.grotti.core.merge.hasId
import io.github.fiddur.grotti.core.merge.inOrder
import io.github.fiddur.grotti.core.merge.isPutAwayAlready
import io.github.fiddur.grotti.core.merge.mergeItem
import io.github.fiddur.grotti.core.merge.mergeThing
import io.github.fiddur.grotti.core.merge.newThing
import io.github.fiddur.grotti.core.merge.thingIdAfter
import io.github.fiddur.grotti.core.merge.thingToAddTo
import io.github.fiddur.grotti.core.merge.thingToPutIn
import io.github.fiddur.grotti.core.merge.withTotals
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive

private data class Doing(val change: WaitingChange, val made: Made)

/** The ids in [unsent] are of items with changes that wait on this phone. */
internal data class ItemsHere(
    val listId: String,
    val householdId: String?,
    val all: List<Item>,
    val unsent: Set<String>,
    val language: Lang? = null,
)

internal data class PantryHere(val householdId: String, val things: Things, val unsent: Set<String>) {
    fun with(thing: Thing): PantryHere {
        val at = things.all.indexOfFirst { it.id == thing.id }
        val all = if (at == -1) things.all + thing else things.all.toMutableList().also { it[at] = thing }

        return copy(things = Things(all), unsent = unsent + thing.id)
    }

    fun with(made: Made, thing: Thing?, deeds: List<ThingDeed>): PantryHere =
        if (thing == null || deeds.isEmpty()) this else with(deeds.fold(thing) { one, deed -> mergeThing(one, made, deed) })
}

/** What there is on some lists and in some pantries, with what waits on top. */
internal class Shown(val lists: Map<String, ItemsHere>, val pantries: Map<String, PantryHere>)

/**
 * The copy with the waiting changes on top. What is put away goes from a list to a pantry, and what a pantry has says
 * how much is left to buy, so the lists and the pantries that belong together are worked out together.
 */
internal class OnTop(private val copy: LocalCopy, private val waiting: Waiting) {
    fun list(id: String): ItemsHere {
        val doings = doings()
        val household = copy.list(id)?.householdId.takeIf { doings.isNotEmpty() }

        return shown(listOf(id), setOfNotNull(household), doings).lists.getValue(id)
    }

    fun pantry(householdId: String): PantryHere? =
        shown(emptyList(), setOf(householdId), doings()).pantries[householdId]

    fun lists(ids: List<String>): Map<String, ItemsHere> {
        val doings = doings()
        val households = if (doings.isEmpty()) emptyList() else ids.mapNotNull { copy.list(it)?.householdId }

        return shown(ids, households.toSet(), doings).lists
    }

    fun household(id: String, listIds: List<String>): Pair<Map<String, ItemsHere>, PantryHere?> =
        shown(listIds, setOf(id), doings()).let { it.lists to it.pantries[id] }

    fun sections(listId: String): List<Section> {
        val household = copy.list(listId)?.householdId
        val listIds = if (household == null) emptyList() else copy.lists().filter { it.householdId == household }.map { it.id }
        val names = waiting.unsent().filter { it.text("list_id") in listIds + listId }.mapNotNull { it.newSection }

        return copy.sections(listId).with(names)
    }

    private fun shown(listIds: List<String>, householdIds: Set<String>, doings: List<Doing>): Shown {
        val from = doings.filter { it.change.operation == "put_away" }.mapNotNull { it.change.text("list_id") }
            .filter { copy.list(it)?.householdId in householdIds }
        val lists = (listIds + from).distinct().associateWith { id ->
            val list = copy.list(id)
            val items = copy.items(id).inOrder({ it.addedAt }, { it.id })

            ItemsHere(id, list?.householdId, items, emptySet(), list?.language)
        }
        val pantries = householdIds.mapNotNull { id -> copy.things(id)?.let { PantryHere(id, it, emptySet()) } }
        val done = doings.fold(Shown(lists, pantries.associateBy { it.householdId }), ::doneIn)

        val home = done.lists.mapValues { (_, list) ->
            withHome(list, done.pantries[list.householdId]).run { copy(all = all.map { it.asShown }) }
        }

        return Shown(home, done.pantries)
    }

    private fun doings(): List<Doing> {
        val person = copy.person ?: return emptyList()
        val seen = copy.seen

        return waiting.unsent().mapIndexed { at, change ->
            Doing(withSectionFound(change), Made(seen + 1 + at, change.stamp.seen ?: (seen + at), authorOf(person), change.stamp.madeAt))
        }
    }

    private fun withSectionFound(change: WaitingChange): WaitingChange {
        val name = change.newSection ?: return change
        val section = change.text("list_id")?.let(copy::sections).orEmpty().named(name)

        return change.copy(input = JsonObject(change.input - "section_name" + ("section_id" to JsonPrimitive(section.id))))
    }
}

fun authorOf(person: Person) = Author(person.id, person.name, AuthorKind.PERSON, person.id, null)

/** What can be cleared or put away. Something with a mark is not, before someone has chosen. */
val ShownList.clearable: List<Item>
    get() = items.filter { it.isTicked && it.kept == null }

val Item.isTicked: Boolean
    get() = ticks.isNotEmpty()

val Item.isLeft: Boolean
    get() = !isTicked && !enough

private fun doneIn(shown: Shown, doing: Doing) = Shown(
    lists = shown.lists.mapValues { (_, list) ->
        if (doing.change.isAbout(list.listId)) withChange(list, shown.pantries[list.householdId]?.things, doing) else list
    },
    pantries = shown.pantries.mapValues { (_, pantry) -> withChange(pantry, shown.lists, doing) },
)

/** The phone knows what is at home as well as the server does, except for a guest. */
private fun withHome(list: ItemsHere, pantry: PantryHere?): ItemsHere {
    if (pantry == null) return list
    val isPantryChanged = pantry.unsent.isNotEmpty()

    return list.copy(
        all = list.all.map { item ->
            if (isPantryChanged || item.id in list.unsent) {
                val thing = pantry.things.of(item)
                item.withTotals(AtHomeForItem(thing?.stock.orEmpty().map { it.atHome }, thing?.gramsPerDl))
                    .copy(nameHere = list.language?.let { thing?.nameIn(it, item.name) })
            } else {
                item
            }
        },
    )
}

private val WaitingChange.newSection: String?
    get() = if (operation == "update_item") text("section_name") else null

private fun WaitingChange.isAbout(listId: String): Boolean = text("list_id")?.let { it == listId } ?: true

internal fun WaitingChange.text(field: String): String? = (input[field] as? JsonPrimitive)?.contentOrNull

private fun WaitingChange.texts(field: String): List<String> =
    (input[field] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.contentOrNull }

private fun WaitingChange.amount(): Double? = input["amount"]?.jsonPrimitive?.doubleOrNull

private fun WaitingChange.keeps(): Boolean = input["keep"]?.jsonPrimitive?.booleanOrNull ?: true

private inline fun <reified Read> readOrNull(read: () -> Read): Read? = try {
    read()
} catch (_: Exception) {
    null
}

internal fun newItemsIn(change: WaitingChange): List<NewItem> =
    if (change.operation == "add_items") listIn<NewItem>(change, "items") else emptyList()

internal fun newThingsIn(change: WaitingChange): List<NewThing> =
    if (change.operation == "add_things") listIn<NewThing>(change, "things") else emptyList()

internal fun putAwayIn(change: WaitingChange): List<PutAway> =
    if (change.operation == "put_away") listIn<PutAway>(change, "items") else emptyList()

private inline fun <reified One> listIn(change: WaitingChange, field: String): List<One> =
    readOrNull { apiJson.decodeFromJsonElement<List<One>>(change.input[field] ?: JsonArray(emptyList())) }.orEmpty()

private inline fun <reified Input> WaitingChange.read(): Input? =
    readOrNull { apiJson.decodeFromJsonElement<Input>(input) }

private fun withChange(list: ItemsHere, things: Things?, doing: Doing): ItemsHere {
    val after = itemsAfter(list.all, list.listId, things, doing)
    val untouched = list.all.associateBy { it.id }

    return list.copy(all = after, unsent = list.unsent + after.filter { it !== untouched[it.id] }.map { it.id })
}

private fun itemsAfter(items: List<Item>, listId: String, things: Things?, doing: Doing): List<Item> {
    val (change, made) = doing

    return when (change.operation) {
        "add_items" -> addedIn(change).fold(items) { all, added -> withAdded(all, listId, things, made, added) }

        "clear_ticked" -> {
            val meant = change.input["item_ids"]?.jsonArray?.map { it.jsonPrimitive.content }
            items.map { item ->
                val isMeant = meant?.any(item::hasId) ?: true
                if (isMeant && item.isTicked) mergeItem(item, made, ItemDeed.Clear) else item
            }
        }

        "put_away" -> {
            val ids = putAwayIn(change).map { it.itemId }
            items.map { if (ids.any(it::hasId)) mergeItem(it, made, ItemDeed.PutAway) else it }
        }

        else -> itemDeedIn(change)?.let { deed ->
            items.map { if (isMeant(it, change)) withDeed(it, things, made, deed) else it }
        } ?: items
    }
}

/** An item that is not tied to a thing yet, but has a name of one, is the same as others that are that thing. */
private fun withAdded(items: List<Item>, listId: String, things: Things?, made: Made, added: AddedItem): List<Item> {
    val thing = things?.of(added.thingId, added.name)
    val known = items.map { item ->
        if (things == null || item.thingId != null) item else things.named(item.name)?.let { item.copy(thingId = it.id) } ?: item
    }
    val sectionId = added.sectionId ?: thing?.sectionId ?: sectionBefore(items, added.name)
    val item = addToItems(known, made, listId, added.copy(thingId = thing?.id ?: added.thingId, sectionId = sectionId))
        .withTotals(null)

    return items.filter { it.id != item.id } + item
}

/** As the server does, so that the item does not move when it has been sent. */
private fun sectionBefore(items: List<Item>, name: String): String? =
    items.find { it.sectionId != null && nameKey(it.name) == nameKey(name) }?.sectionId

private val changingNoAmounts = setOf(ItemDeed.Tick, ItemDeed.Untick, ItemDeed.PutOff, ItemDeed.BringBack)

/** A tick changes no amounts, and the phone cannot always add them up as the server does. */
private fun withDeed(item: Item, things: Things?, made: Made, deed: ItemDeed): Item {
    val merged = mergeItem(item, made, deed)

    return if (deed in changingNoAmounts) {
        merged
    } else {
        linkedAgain(item, merged, things, made, deed).withTotals(null)
    }
}

private fun linkedAgain(before: Item, after: Item, things: Things?, made: Made, deed: ItemDeed): Item {
    if (things == null) return after
    val about = NamedThings(known = after.thingId?.let(things::withId), named = things.named(after.name))

    return after.copy(thingId = thingIdAfter(before, after, made, deed, about))
}

private fun isMeant(item: Item, change: WaitingChange): Boolean {
    val comment = change.text("comment_id")

    return change.text("item_id")?.let(item::hasId) ?: item.comments.any { it.id == comment }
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

private fun itemDeedIn(change: WaitingChange): ItemDeed? = when (change.operation) {
    "update_item" -> ItemDeed.WriteDetails(
        name = change.text("name")?.let(::NewValue),
        sectionId = change.text("section_id")?.let { id -> NewValue(id.ifEmpty { null }) },
        addLabels = change.texts("add_labels"),
        removeLabels = change.texts("remove_labels"),
    )

    "set_item_amount" -> ItemDeed.WriteAmount(change.stamp.id, change.amount(), change.text("unit"))

    "tick_item" -> ItemDeed.Tick

    "untick_item" -> ItemDeed.Untick

    "put_off_item" -> ItemDeed.PutOff

    "bring_back_item" -> ItemDeed.BringBack

    "remove_item" -> ItemDeed.Remove

    "resolve_kept" -> if (change.keeps()) ItemDeed.Keep else ItemDeed.Remove

    "add_comment" -> ItemDeed.AddComment(change.text("id") ?: change.stamp.id, change.text("text").orEmpty())

    "delete_comment" -> change.text("comment_id")?.let { ItemDeed.DeleteComment(it) }

    else -> null
}

private fun withChange(pantry: PantryHere, lists: Map<String, ItemsHere>, doing: Doing): PantryHere {
    val (change, made) = doing

    return when (change.operation) {
        "add_things" ->
            if (change.text("household_id") == pantry.householdId) {
                newThingsIn(change).fold(pantry) { all, new -> withAdded(all, change.stamp.id, made, new) }
            } else {
                pantry
            }

        "put_away" -> withPutAway(pantry, lists[change.text("list_id")], doing)

        "delete_comment" -> {
            val id = change.text("comment_id") ?: return pantry
            val thing = pantry.things.all.find { thing -> thing.comments.any { it.id == id } }
            pantry.with(made, thing, listOf(ThingDeed.DeleteComment(id)))
        }

        else -> {
            val thing = change.text("thing_id")?.let(pantry.things.all::thingWithId) ?: return pantry
            pantry.with(made, thing, thingDeedsIn(change, thing))
        }
    }
}

private fun withAdded(pantry: PantryHere, changeId: String, made: Made, new: NewThing): PantryHere {
    val id = new.id ?: changeId
    val details = ThingDetails(
        otherNames = new.otherNames?.let(::NewValue),
        note = new.note?.let(::NewValue),
        sectionId = new.sectionId?.let(::NewValue),
        skipsPantry = new.skipsPantry?.let(::NewValue),
        alwaysAtHome = new.alwaysAtHome?.let(::NewValue),
        gramsPerDl = new.gramsPerDl?.let(::NewValue),
        langNames = new.langNames?.map { LangName(it.lang, it.name) },
    )
    val added = thingToAddTo(pantry.things.all, made, id, new.name, details)
        ?.let { mergeThing(it, made, ThingDeed.AddAgain(id, new.name, details)) }
        ?: newThing(pantry.householdId, made, id, new.name, details)

    return pantry.with(new.stock.orEmpty().map(::countIn).fold(added) { thing, deed -> mergeThing(thing, made, deed) })
}

private fun countIn(new: NewStock): ThingDeed =
    ThingDeed.CountIt(new.placeId, countedAs(new.level ?: StockLevel.SOME, new.amount, new.unit), new.spot)

/** Null leaves it as it is, and an empty section or no weight is none. */
private fun detailsIn(input: UpdateThingInput) = ThingDetails(
    name = input.name?.let(::NewValue),
    otherNames = input.otherNames?.let(::NewValue),
    note = input.note?.let(::NewValue),
    sectionId = input.sectionId?.let { id -> NewValue(id.ifEmpty { null }) },
    skipsPantry = input.skipsPantry?.let(::NewValue),
    alwaysAtHome = input.alwaysAtHome?.let(::NewValue),
    gramsPerDl = input.gramsPerDl?.let { grams -> NewValue(grams.takeIf { it > 0 }) },
    langNames = input.langNames?.map { LangName(it.lang, it.name) },
)

private fun thingDeedsIn(change: WaitingChange, thing: Thing): List<ThingDeed> = when (change.operation) {
    "update_thing" -> listOfNotNull(
        change.read<UpdateThingInput>()?.let(::detailsIn)?.takeIf { it != ThingDetails() }?.let { ThingDeed.WriteDetails(it) },
    )

    "set_stock" -> listOfNotNull(
        change.read<SetStockInput>()?.let { input ->
            val spot = input.spot

            input.level?.let { ThingDeed.CountIt(input.placeId, countedAs(it, input.amount, input.unit), spot) }
                ?: spot?.let { ThingDeed.WriteSpot(input.placeId, it) }
        },
    )

    "move_stock" -> listOfNotNull(
        change.read<MoveStockInput>()?.let {
            val unit = it.unit.takeIf { _ -> it.amount != null }

            ThingDeed.Move(it.fromPlaceId, it.toPlaceId, change.stamp.id, it.amount, unit, it.spot)
        },
    )

    "use_up" -> listOf(ThingDeed.UseUp(change.text("place_id")))

    "remove_thing" -> listOf(ThingDeed.Remove)

    "restore_thing" -> listOf(ThingDeed.Restore)

    "resolve_kept" -> listOfNotNull(thing.kept?.removal?.let { settledBy(change.keeps(), it.did, it.placeId) })

    "add_comment" -> listOf(ThingDeed.AddComment(change.text("id") ?: change.stamp.id, change.text("text").orEmpty()))

    else -> emptyList()
}

private fun settledBy(keeps: Boolean, did: Deed, placeId: String?): ThingDeed = when {
    did == Deed.USED_UP -> if (keeps) ThingDeed.KeepThere(placeId) else ThingDeed.UseUp(placeId)
    else -> if (keeps) ThingDeed.Keep else ThingDeed.Remove
}

private fun withPutAway(pantry: PantryHere, from: ItemsHere?, doing: Doing): PantryHere {
    if (from == null || from.householdId != pantry.householdId) return pantry
    val wanted = putAwayIn(doing.change)

    return from.all.fold(pantry) { all, item ->
        val own = wanted.filter { item.hasId(it.itemId) }
        if (own.isEmpty() || item.isPutAwayAlready(doing.made)) all else withPutIn(all, doing, item, own)
    }
}

private fun withPutIn(pantry: PantryHere, doing: Doing, item: Item, wanted: List<PutAway>): PantryHere {
    val (change, made) = doing
    val id = "${change.stamp.id}-${item.id}"
    val known = thingToPutIn(pantry.things.all, made, item)
    val thing = known
        ?: newThing(pantry.householdId, made, id, item.name, ThingDetails(sectionId = NewValue(item.sectionId)))
    val kept = wanted.filter { it.skipPantry != true }
    val skips = kept.isEmpty()
    val remembered = ThingDeed.WriteDetails(ThingDetails(skipsPantry = NewValue(skips))).takeIf { skips != thing.skipsPantry }
    val putIn = kept.mapIndexed { at, one ->
        ThingDeed.PutIn(one.placeId, "$id-$at", one.amount, one.unit.takeIf { one.amount != null }, one.spot)
    }

    return (if (known == null) pantry.with(thing) else pantry).with(made, thing, listOfNotNull(remembered) + putIn)
}
