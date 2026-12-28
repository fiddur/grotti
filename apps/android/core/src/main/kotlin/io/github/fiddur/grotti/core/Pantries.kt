package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.LangName
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Place
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.Count
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import java.io.Serializable
import java.text.Collator
import java.util.Locale

/** The ids in [unsent] are of things with changes that wait on this phone. */
data class ShownPantry(val household: Household, val known: Things, val unsent: Set<String> = emptySet()) {
    val places: List<Place>
        get() = household.places

    /** What has not been removed, by name. */
    val things: List<Thing> = byName(known.all.filter { it.removed == null })

    fun thing(id: String): Thing? = known.withId(id)

    /** What was removed, and can be brought back. */
    fun gone(id: String): Thing? = known.all.thingWithId(id)?.takeIf { it.removed != null }

    fun place(id: String?): Place? = places.find { it.id == id }
}

private fun byName(things: List<Thing>): List<Thing> {
    val alphabet = Collator.getInstance(Locale.forLanguageTag("sv"))

    return things.map { alphabet.getCollationKey(nameKey(it.name)) to it }
        .sortedWith(compareBy({ it.first }, { it.second.id }))
        .map { it.second }
}

/** A list where a thing is to be bought. */
data class OnList(val list: ListSummary, val item: Item)

/** What someone writes about a thing. Null leaves it as it is. An empty section is none, and so is a weight of 0. */
data class NewThingDetails(
    val name: String? = null,
    val otherNames: List<String>? = null,
    val note: String? = null,
    val sectionId: String? = null,
    val gramsPerDl: Double? = null,
    val alwaysAtHome: Boolean? = null,
    val langNames: List<LangName>? = null,
)

/** Where something is put when it is unpacked. */
sealed interface Goes : Serializable {
    /** A place in the pantry, or none in particular. Without a [spot] it stays where in the place it is. */
    data class In(val placeId: String?, val spot: String? = null) : Goes

    /** Off the list, and not into the pantry. */
    data object NotKept : Goes {
        private fun readResolve(): Any = NotKept
    }
}

data class ToPutAway(val item: Item, val goes: Goes, val quantities: List<Quantity>)

class Pantries internal constructor(
    private val copy: LocalCopy,
    private val waiting: Waiting,
    private val newId: () -> String,
) {
    private val onTop = OnTop(copy, waiting)

    /** Null until it has been read. */
    fun of(householdId: String): ShownPantry? = copy.together {
        val household = copy.household(householdId)
        val pantry = onTop.pantry(householdId)

        if (household == null || pantry == null) null else ShownPantry(household, pantry.things, pantry.unsent)
    }

    /** The household that has the thing, or had it. */
    fun with(thingId: String): ShownPantry? = copy.together {
        copy.households().firstNotNullOfOrNull { household ->
            of(household.id)?.takeIf { it.known.all.thingWithId(thingId) != null }
        }
    }

    /** What is left to buy of each thing, by its id. */
    fun toBuy(householdId: String): Map<String, List<OnList>> = copy.together {
        val lists = copy.lists().filter { it.householdId == householdId && copy.hasRead(it.id) }
        val (items, pantry) = onTop.household(householdId, lists.map { it.id })
        val things = pantry?.things ?: return@together emptyMap()

        lists.sortedBy { nameKey(it.name) }
            .flatMap { list ->
                items.getValue(list.id).all.filter { it.removed == null && !it.isTicked }.map { OnList(list, it) }
            }
            .mapNotNull { one -> things.of(one.item)?.let { it.id to one } }
            .groupBy({ it.first }, { it.second })
    }

    /** Whether someone still has to choose about it, as far as this phone knows. */
    internal fun isOpen(thingId: String): Boolean = copy.together {
        val households = copy.households().map { it.id }

        households.any { copy.things(it) == null } || with(thingId)?.thing(thingId)?.kept != null
    }

    /** With an [id] of its own, so that it can be changed at once, also before the server knows of it. */
    fun add(
        householdId: String,
        id: String,
        name: String,
        placeId: String?,
        count: Count,
        spot: String? = null,
    ) = make("add_things") {
        put("household_id", householdId)
        putJsonArray("things") {
            addJsonObject {
                put("id", id)
                put("name", name)
                putJsonArray("stock") {
                    addJsonObject {
                        placeId?.let { put("place_id", it) }
                        spot?.let { put("spot", it) }
                        put(count)
                    }
                }
            }
        }
    }

    /** Something that is always at home, whether the pantry has it already or not. */
    fun addAlwaysAtHome(householdId: String, name: String) = copy.write {
        val known = of(householdId)?.known?.named(name)
        if (known != null) {
            update(known.id, NewThingDetails(alwaysAtHome = true))
        } else {
            make("add_things") {
                put("household_id", householdId)
                putJsonArray("things") {
                    addJsonObject {
                        put("id", newId())
                        put("name", name.trim())
                        put("always_at_home", true)
                    }
                }
            }
        }
    }

    fun count(thingId: String, placeId: String?, count: Count, spot: String? = null) = make("set_stock") {
        put("thing_id", thingId)
        put("place_id", placeId)
        spot?.let { put("spot", it) }
        put(count)
    }

    /**
     * Where in the place it is, whatever the amount is. An empty [spot] is nowhere in particular there. Something that has
     * just been removed would come back, so it has to be there.
     */
    fun putInSpot(thingId: String, placeId: String?, spot: String) {
        if (with(thingId)?.thing(thingId) == null) return
        make("set_stock") {
            put("thing_id", thingId)
            put("place_id", placeId)
            put("spot", spot)
        }
    }

    /** Everything that is there when no amount is given. */
    fun move(thingId: String, fromPlaceId: String?, toPlaceId: String?, amount: Quantity?, spot: String? = null) =
        make("move_stock") {
            put("thing_id", thingId)
            put("from_place_id", fromPlaceId)
            put("to_place_id", toPlaceId)
            spot?.let { put("spot", it) }
            amount?.let { put(it) }
        }

    fun useUp(thingId: String, placeId: String?) = make("use_up") {
        put("thing_id", thingId)
        put("place_id", placeId)
    }

    fun update(thingId: String, details: NewThingDetails) = make("update_thing") {
        put("thing_id", thingId)
        details.name?.let { put("name", it) }
        details.otherNames?.let { names -> putJsonArray("other_names") { names.forEach { add(it) } } }
        details.langNames?.let { names ->
            putJsonArray("lang_names") {
                names.forEach {
                    addJsonObject {
                        put("lang", it.lang.value)
                        put("name", it.name)
                    }
                }
            }
        }
        details.note?.let { put("note", it) }
        details.sectionId?.let { put("section_id", it) }
        details.gramsPerDl?.let { put("grams_per_dl", it) }
        details.alwaysAtHome?.let { put("always_at_home", it) }
    }

    fun remember(naming: Naming) =
        update(naming.thing.id, NewThingDetails(langNames = listOf(LangName(naming.lang, naming.name))))

    fun remove(thingId: String) = make("remove_thing") { put("thing_id", thingId) }

    fun bringBack(thingId: String) = make("restore_thing") { put("thing_id", thingId) }

    fun resolveKept(thingId: String, keep: Boolean) = make("resolve_kept") {
        put("thing_id", thingId)
        put("keep", keep)
    }

    fun comment(thingId: String, text: String) = make("add_comment") {
        put("thing_id", thingId)
        put("id", newId())
        put("text", text)
    }

    /** What the pantry does not know is added first, with an id of its own, so that it can be changed at once. */
    fun putAway(householdId: String, listId: String, rows: List<ToPutAway>) = copy.write {
        val known = of(householdId)?.known
        val unknown = rows.map { it.item }.filter { known?.of(it) == null }
        if (unknown.isNotEmpty()) {
            make("add_things") {
                put("household_id", householdId)
                putJsonArray("things") {
                    unknown.forEach { item ->
                        addJsonObject {
                            put("id", newId())
                            put("name", item.name)
                            item.sectionId?.takeIf(::isMade)?.let { put("section_id", it) }
                        }
                    }
                }
            }
        }
        make("put_away") {
            put("list_id", listId)
            putJsonArray("items") {
                rows.forEach { row ->
                    when (val goes = row.goes) {
                        Goes.NotKept -> addJsonObject {
                            put("item_id", row.item.id)
                            put("skip_pantry", true)
                        }

                        is Goes.In -> row.quantities.ifEmpty { listOf(null) }.forEach { quantity ->
                            addJsonObject {
                                put("item_id", row.item.id)
                                goes.placeId?.let { placeId ->
                                    put("place_id", placeId)
                                    goes.spot?.let { put("spot", it) }
                                }
                                quantity?.let { put(it) }
                            }
                        }
                    }
                }
            }
        }
    }

    private fun make(operation: String, input: JsonObjectBuilder.() -> Unit): WaitingChange =
        waiting.add(operation, buildJsonObject(input))
}

private fun JsonObjectBuilder.put(quantity: Quantity) {
    put("amount", quantity.amount)
    quantity.unit?.let { put("unit", it) }
}

private fun JsonObjectBuilder.put(count: Count) {
    put("level", count.level.value)
    count.amount?.let { put(Quantity(it, count.unit)) }
}
