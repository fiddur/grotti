package io.github.fiddur.grotti.core.merge

import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.FormerName
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangName
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Tick
import io.github.fiddur.grotti.core.casesIn
import io.github.fiddur.grotti.core.elin
import io.github.fiddur.grotti.core.item
import io.github.fiddur.grotti.core.nameIn
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.encodeToJsonElement
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

@Serializable
private data class ChangeCase(
    val seq: Long,
    val seen: Long,
    val by: String,
    val at: String,
    @SerialName("item_id") val itemId: String? = null,
    val deed: JsonObject,
)

@Serializable
private data class ItemCase(
    val about: String,
    @SerialName("sees_pantry") val seesPantry: Boolean = true,
    val changes: List<ChangeCase>,
    val items: Map<String, JsonObject>,
)

@Serializable
private data class ItemCases(val people: Map<String, Author>, val cases: List<ItemCase>)

@Serializable
private data class ThingCase(val about: String, val changes: List<ChangeCase>, val thing: JsonObject)

@Serializable
private data class ThingCases(val people: Map<String, Author>, val cases: List<ThingCase>)

@Serializable
private data class RemovedCase(val seq: Long, val seen: Long, val by: String, val at: String)

@Serializable
private data class ThereCase(
    val name: String,
    @SerialName("other_names") val otherNames: List<String> = emptyList(),
    @SerialName("lang_names") val langNames: List<LangName> = emptyList(),
    @SerialName("also_ids") val alsoIds: List<String> = emptyList(),
    val removed: RemovedCase? = null,
)

@Serializable
private data class AddedNames(
    val id: String,
    val name: String,
    @SerialName("other_names") val otherNames: List<String>,
    @SerialName("lang_names") val langNames: List<LangName> = emptyList(),
)

@Serializable
private data class NameCase(
    val about: String,
    val lang: Lang,
    val name: String,
    @SerialName("lang_names") val langNames: List<LangName>,
    val written: String,
    val shown: String,
    @SerialName("other_names") val otherNames: List<String> = emptyList(),
    @SerialName("former_names") val formerNames: List<FormerName> = emptyList(),
)

@Serializable
private data class ItemNames(val id: String, @SerialName("thing_id") val thingId: String?, val name: String)

@Serializable
private data class SameThingCase(
    val about: String,
    val things: Map<String, ThereCase>,
    val seq: Long,
    val seen: Long,
    val by: String,
    val at: String,
    val added: AddedNames? = null,
    val item: ItemNames? = null,
    val same: String?,
)

@Serializable
private data class SameThingCases(
    val people: Map<String, Author>,
    val adding: List<SameThingCase>,
    @SerialName("putting_away") val puttingAway: List<SameThingCase>,
)

@Serializable
private data class TakenAway(val did: Deed, val at: String, val seq: Long)

@Serializable
private data class PutAwayCase(
    val about: String,
    val removals: List<TakenAway>,
    val ticks: List<String>,
    val at: String,
    val seen: Long,
    @SerialName("off_the_list") val offTheList: Boolean,
    val already: Boolean,
)

private fun ChangeCase.made(people: Map<String, Author>) = Made(seq, seen, people.getValue(by), at)

private inline fun <reified Value> JsonObject.read(field: String): Value =
    apiJson.decodeFromJsonElement(getValue(field))

private inline fun <reified Value> JsonObject.new(field: String): NewValue<Value>? =
    if (field in this) NewValue(read(field)) else null

private fun JsonObject.text(field: String): String = read(field)

private fun JsonObject.maybe(field: String): String? = read(field)

private fun JsonObject.amount(): Double? = read("amount")

private fun addedIn(deed: JsonObject): AddedItem {
    val part = deed.read<JsonObject>("part")
    val kind = part.read<ItemPartKind>("kind")

    return AddedItem(
        deed.text("id"),
        deed.text("name"),
        deed.maybe("thing_id"),
        deed.maybe("section_id"),
        NewPart(part.text("id"), kind, part.amount(), part.maybe("unit"), part.maybe("label"), part.maybe("url")),
    )
}

private fun itemDeedIn(deed: JsonObject): ItemDeed = when (val did = deed.text("did")) {
    "amount" -> ItemDeed.WriteAmount(deed.text("part_id"), deed.amount(), deed.maybe("unit"))
    "details" -> ItemDeed.WriteDetails(
        deed.new("name"),
        deed.new("section_id"),
        deed.new<List<String>>("add_labels")?.value.orEmpty(),
        deed.new<List<String>>("remove_labels")?.value.orEmpty(),
    )
    "ticked" -> ItemDeed.Tick
    "unticked" -> ItemDeed.Untick
    "put_off" -> ItemDeed.PutOff
    "brought_back" -> ItemDeed.BringBack
    "kept" -> ItemDeed.Keep
    "removed" -> ItemDeed.Remove
    "cleared" -> ItemDeed.Clear
    "put_away" -> ItemDeed.PutAway
    "commented" -> ItemDeed.AddComment(deed.text("comment_id"), deed.text("text"))
    "comment_deleted" -> ItemDeed.DeleteComment(deed.text("comment_id"))
    "needs" -> ItemDeed.ChangeNeeds(deed.read<List<ItemPart>>("parts"), deed.read("drops"), deed.read("needs_more"))
    "not_needed" -> ItemDeed.NeedNoMore
    else -> error("There is no $did")
}

private fun detailsIn(details: JsonObject) = ThingDetails(
    name = details.new("name"),
    otherNames = details.new("other_names"),
    note = details.new("note"),
    sectionId = details.new("section_id"),
    usualPlaceId = details.new("usual_place_id"),
    skipsPantry = details.new("skips_pantry"),
    alwaysAtHome = details.new("always_at_home"),
    gramsPerDl = details.new("grams_per_dl"),
    langNames = details.new<List<LangName>>("lang_names")?.value,
)

private fun thingDeedIn(deed: JsonObject): ThingDeed {
    fun place() = deed.maybe("place_id")
    fun spot() = deed.new<String>("spot")?.value
    fun unit() = deed.maybe("unit")

    return when (val did = deed.text("did")) {
        "added" -> ThingDeed.AddAgain(deed.text("id"), deed.text("name"), detailsIn(deed.read("details")))

        "details" -> ThingDeed.WriteDetails(detailsIn(deed.read("details")))

        "counted" ->
            ThingDeed.CountIt(place(), Count(deed.read<StockLevel>("level"), deed.amount(), unit()), spot())

        "put_away" -> ThingDeed.PutIn(place(), deed.text("added_id"), deed.amount(), unit(), spot())

        "moved" -> ThingDeed.Move(
            deed.maybe("from_place_id"),
            deed.maybe("to_place_id"),
            deed.text("added_id"),
            deed.amount(),
            unit(),
            spot(),
        )

        "spot" -> ThingDeed.WriteSpot(place(), deed.text("spot"))

        "used_up" -> ThingDeed.UseUp(place())

        "kept_there" -> ThingDeed.KeepThere(place())

        "commented" -> ThingDeed.AddComment(deed.text("comment_id"), deed.text("text"))

        "comment_deleted" -> ThingDeed.DeleteComment(deed.text("comment_id"))

        "kept" -> ThingDeed.Keep

        "removed" -> ThingDeed.Remove

        "restored" -> ThingDeed.Restore

        "place_removed" -> ThingDeed.RemovePlace(deed.text("place_id"), deed.text("added_id"))

        else -> error("There is no $did")
    }
}

private fun difference(expected: JsonElement, found: JsonElement?, where: String = ""): String? = when {
    expected is JsonObject && found is JsonObject ->
        expected.firstNotNullOfOrNull { (field, value) -> difference(value, found[field], "$where.$field") }

    expected is JsonArray && found is JsonArray && expected.size == found.size ->
        expected.indices.firstNotNullOfOrNull { difference(expected[it], found[it], "$where[$it]") }

    expected is JsonPrimitive && found is JsonPrimitive && expected.isString == found.isString &&
        expected.doubleOrNull != null && expected.doubleOrNull == found.doubleOrNull -> null

    else -> if (expected == found) null else "$where should be $expected but is $found"
}

class MergeTest {
    private val nothingAtHome = AtHomeForItem(emptyList(), null)

    @Test
    fun `items come out as in the cases`() {
        val (people, cases) = casesIn<ItemCases>("merge-cases/items.json")
        for (case in cases) {
            val items = case.changes.fold(emptyList<Item>()) { items, change ->
                val made = change.made(people)
                val before = items.find { change.itemId != null && it.hasId(change.itemId) }
                val merged = when {
                    change.itemId == null -> addToItems(items, made, "list", addedIn(change.deed))
                    before == null -> return@fold items
                    else -> mergeItem(before, made, itemDeedIn(change.deed))
                }

                items.filter { it.id != merged.id } +
                    merged.withTotals(if (case.seesPantry) nothingAtHome else null)
            }

            assertEquals(case.items.keys, items.map { it.id }.toSet(), case.about)
            for (item in items) {
                assertNull(difference(case.items.getValue(item.id), apiJson.encodeToJsonElement(item)), case.about)
            }
        }
    }

    @Test
    fun `things come out as in the cases`() {
        val (people, cases) = casesIn<ThingCases>("merge-cases/things.json")
        val created = Made(1, 0, people.getValue("anna"), "2026-12-27T12:00:00.000Z")
        for (case in cases) {
            val thing = case.changes.fold(newThing("household", created, "rice", "Grötris")) { thing, change ->
                mergeThing(thing, change.made(people), thingDeedIn(change.deed))
            }

            assertNull(difference(case.thing, apiJson.encodeToJsonElement(thing)), case.about)
        }
    }

    @Test
    fun `finds the same thing as in the cases`() {
        val (people, adding, puttingAway) = casesIn<SameThingCases>("merge-cases/same-thing.json")
        val created = Made(1, 0, people.getValue("anna"), "2026-12-27T12:00:00.000Z")
        fun thingsIn(case: SameThingCase) = case.things.map { (id, there) ->
            val removed = there.removed?.let { Removal(it.seq, it.seen, people.getValue(it.by), it.at, Deed.REMOVED, null) }
            val names = ThingDetails(otherNames = NewValue(there.otherNames), langNames = there.langNames)
            newThing("household", created, id, there.name, names).copy(alsoIds = there.alsoIds, removed = removed)
        }
        for (case in adding + puttingAway) {
            val made = Made(case.seq, case.seen, people.getValue(case.by), case.at)
            val things = thingsIn(case)
            val same = case.added?.let {
                val names = ThingDetails(otherNames = NewValue(it.otherNames), langNames = it.langNames)
                thingToAddTo(things, made, it.id, it.name, names)
            } ?: case.item?.let { thingToPutIn(things, made, item(it.id, name = it.name).copy(thingId = it.thingId)) }

            assertEquals(case.same, same?.id, case.about)
        }
    }

    @Test
    fun `shows the name in a language as in the cases`() {
        val created = Made(1, 0, elin, "2026-12-27T12:00:00.000Z")
        for (case in casesIn<List<NameCase>>("merge-cases/names.json")) {
            val names = ThingDetails(otherNames = NewValue(case.otherNames), langNames = case.langNames)
            val thing = newThing("household", created, "milk", case.name, names).copy(formerNames = case.formerNames)

            assertEquals(case.shown, thing.nameIn(case.lang, case.written), case.about)
        }
    }

    @Test
    fun `forgets what an item is called in the language of its list when it gets another name`() {
        val item = item("milk", name = "Mjölk").copy(nameHere = "Milk")
        val made = Made(2, 1, elin, "2026-12-27T12:10:00.000Z")

        assertEquals("Milk", mergeItem(item, made, ItemDeed.Tick).nameHere)
        assertNull(mergeItem(item, made, ItemDeed.WriteDetails(name = NewValue("Oat milk"))).nameHere)
    }

    @Test
    fun `a row stays with the thing when a name is written by someone who does not know that it was replaced`() {
        fun inEnglish(name: String) = ThingDetails(langNames = listOf(LangName(Lang.EN, name)))
        val thing = mergeThing(
            newThing("household", Made(1, 0, elin, "2026-12-27T12:00:00.000Z"), "milk-thing", "Mjölk", inEnglish("Milk")),
            Made(8, 5, elin.copy(id = "maja", name = "Maja", accountId = "maja"), "2026-12-27T12:05:00.000Z"),
            ThingDeed.WriteDetails(inEnglish("Whole milk")),
        )
        val before = item("milk", name = "Mjölk").copy(thingId = "milk-thing")
        val deed = ItemDeed.WriteDetails(name = NewValue("Milk"))
        fun thingIdSeen(seen: Long): String? {
            val made = Made(9, seen, elin, "2026-12-27T12:10:00.000Z")

            return thingIdAfter(before, mergeItem(before, made, deed), made, deed, NamedThings(thing, null))
        }

        assertEquals("milk-thing", thingIdSeen(5))
        assertNull(thingIdSeen(8))
    }

    @Test
    fun `knows what is put away already as in the cases`() {
        for (case in casesIn<List<PutAwayCase>>("merge-cases/put-away.json")) {
            val removals = case.removals.map { Removal(it.seq, 1, elin, it.at, it.did, null) }
            val item = item("milk").copy(
                removals = removals,
                removed = removals.lastOrNull().takeIf { case.offTheList },
                ticks = case.ticks.map { Tick(2, elin, it) },
            )

            assertEquals(case.already, item.isPutAwayAlready(Made(9, case.seen, elin, case.at)), case.about)
        }
    }

    @Test
    fun `values are compared as the text that JSON makes of them`() {
        val texts = mapOf<Any?, String>(
            null to "null",
            1.0 to "1",
            0.25 to "0.25",
            1200.0 to "1200",
            0.0 to "0",
            0.000001 to "0.000001",
            0.00000012 to "1.2e-7",
            0.00000002 to "2e-8",
            true to "true",
            "R1 \"å\"\n" to "\"R1 \\\"å\\\"\\n\"",
            listOf(1.5, "dl", null) to "[1.5,\"dl\",null]",
        )

        for ((value, text) in texts) assertEquals(text, jsonText(value))
    }
}
