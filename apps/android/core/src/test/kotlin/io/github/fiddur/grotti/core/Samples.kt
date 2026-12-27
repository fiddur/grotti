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
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.SeenAs
import io.github.fiddur.grotti.api.models.ShoppingList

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
    emptyList(), null, null, null, null,
)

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
) = Change(seq, NOON, elin, kind, id, list?.id ?: item?.listId, null, item, null, list, household, null)

fun changed(item: Item) = change(ChangeKind.ITEM, item.id, item.seq, item = item)
