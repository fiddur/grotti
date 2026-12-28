package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListSummary

/** The lists that things are added to from the pantry of a household. */
fun List<ListSummary>.ofHousehold(householdId: String): List<ListSummary> =
    filter { it.householdId == householdId && it.deletedAt == null }.sortedWith(compareBy(byAlphabet) { it.name })

/** The first until someone has chosen one, and when the chosen one is gone. */
fun List<ListSummary>.listFor(chosenId: String?): ListSummary? = find { it.id == chosenId } ?: firstOrNull()

/** It can be taken back while nobody has done anything more with it. */
fun Item.isJustAdded(added: Collection<String>): Boolean =
    id in added && parts.size == 1 && comments.isEmpty() && ticks.isEmpty() &&
        touches.all { it.did == Deed.ADDED }
