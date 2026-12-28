package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.AuthorKind
import io.github.fiddur.grotti.api.models.Change
import io.github.fiddur.grotti.api.models.ChangeKind
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.HouseholdRole
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.ListSort
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Me
import io.github.fiddur.grotti.api.models.Measures
import io.github.fiddur.grotti.api.models.Pantry
import io.github.fiddur.grotti.api.models.Place
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.SeenAs
import io.github.fiddur.grotti.api.models.ShoppingList
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.emptyStock
import io.github.fiddur.grotti.core.merge.withAmounts

const val NOON = "2026-12-27T12:00:00.000Z"

val elin = Author("elin", "Elin", AuthorKind.PERSON, "elin", null)

fun me(id: String = "elin") = Me(id, id, null, Lang.SV, null, null, emptyList())

fun household(vararg sections: String) = Household(
    "home",
    "Ekbacken",
    HouseholdRole.MEMBER,
    Measures.KITCHEN,
    emptyList(),
    emptyList(),
    sections.map { Section(it, it) },
)

fun list(id: String, seq: Long = 1, name: String = id, household: String? = "home") = ListSummary(
    id, seq, name, ListSort.STORE, household, SeenAs.MEMBER, false, null, 0, 0, emptyList(), emptyList(), emptyList(),
    emptyList(), null, null, null, null, null, null,
)

fun stock(placeId: String?, level: StockLevel, amount: Double? = null, unit: String? = null) =
    emptyStock(placeId).copy(countedLevel = level, countedAmount = amount, countedUnit = unit, countedBy = elin, countedAt = NOON)

fun thing(id: String, seq: Long = 1, name: String = id, vararg stock: Stock) = Thing(
    id, "home", seq, name, emptyList(), "", null, null, false, false, null, stock.map { it.withAmounts(null) }, emptyList(),
    null, null, emptyList(), emptyList(), emptyList(), emptyMap(),
)

fun place(id: String, room: String = "") = Place(id, "home", id, room, 0)

fun pantry(seen: Long, vararg things: Thing) = Pantry("home", emptyList(), emptyList(), things.toList(), seen)

fun item(id: String, seq: Long = 1, name: String = id, list: String = "week", also: List<String> = emptyList()) = Item(
    id, list, seq, name, null, null, elin, NOON, emptyList(), emptyList(), emptyList(), emptyList(), false,
    emptyList(), emptyList(), null, null, also, emptyList(), emptyList(), emptyMap(),
)

fun listed(id: String, seen: Long, vararg items: Item) =
    ShoppingList(list(id), listOf(Section("dairy", "Mejeri")), items.toList(), seen)

fun change(
    kind: ChangeKind,
    id: String,
    seq: Long,
    item: Item? = null,
    list: ListSummary? = null,
    household: Household? = null,
    thing: Thing? = null,
) = Change(seq, NOON, elin, kind, id, list?.id ?: item?.listId, thing?.householdId, item, thing, list, household, null)

fun changed(item: Item) = change(ChangeKind.ITEM, item.id, item.seq, item = item)

fun changed(thing: Thing) = change(ChangeKind.THING, thing.id, thing.seq, thing = thing)
