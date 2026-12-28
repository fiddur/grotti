package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.ConnectedApp
import io.github.fiddur.grotti.api.models.CreateApiKeyInput
import io.github.fiddur.grotti.api.models.Right
import io.github.fiddur.grotti.api.models.UpdateConnectedAppInput
import kotlinx.serialization.Serializable

/** What an app or a key may do, and with which lists and households. */
@Serializable
data class Reach(
    val rights: List<Right>,
    val everyList: Boolean = false,
    val listIds: Set<String> = emptySet(),
    val everyHousehold: Boolean = false,
    val householdIds: Set<String> = emptySet(),
) {
    /** What someone picked may be of no use after another choice. */
    val cleaned: Reach
        get() {
            val allLists = rights.usesLists && everyList
            val allHouseholds = rights.usesHouseholds && everyHousehold

            return Reach(
                rights.everyRight(),
                allLists,
                if (allLists || !rights.usesLists) emptySet() else listIds,
                allHouseholds,
                if (allHouseholds || !rights.usesHouseholds) emptySet() else householdIds,
            )
        }
}

fun reachOf(app: ConnectedApp) = Reach(
    app.rights,
    app.everyList,
    app.lists.map { it.id }.toSet(),
    app.everyHousehold,
    app.households.map { it.id }.toSet(),
)

fun newKey(name: String, reach: Reach): CreateApiKeyInput = with(reach.cleaned) {
    CreateApiKeyInput(
        name.trim(),
        rights,
        everyList = true.takeIf { everyList },
        listIds = listIds.toList().takeUnless { everyList },
        everyHousehold = true.takeIf { everyHousehold },
        householdIds = householdIds.toList().takeUnless { everyHousehold },
    )
}

/** Only what is not as [before], so that what someone else changed meanwhile stays. */
fun changesIn(before: Reach, reach: Reach): UpdateConnectedAppInput = with(reach.cleaned) {
    val isSameLists = before.everyList == everyList && before.listIds == listIds
    val isSameHouseholds = before.everyHousehold == everyHousehold && before.householdIds == householdIds

    UpdateConnectedAppInput(
        rights,
        everyList = true.takeIf { everyList && !isSameLists },
        listIds = listIds.toList().takeUnless { everyList || isSameLists },
        everyHousehold = true.takeIf { everyHousehold && !isSameHouseholds },
        householdIds = householdIds.toList().takeUnless { everyHousehold || isSameHouseholds },
    )
}
