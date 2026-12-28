package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Household
import java.io.Serializable

/** Who someone picked for a new list: a household, or null for only themselves. [shown] is the household on the screen then. */
data class PickedWhoSees(val householdId: String?, val shown: String?) : Serializable

/** Only for the person stays so whatever household is shown. A picked household counts where it was picked. */
fun whoSees(picked: PickedWhoSees?, shown: String?, households: List<Household>): String? = when {
    picked == null -> shown
    picked.householdId == null -> null
    picked.shown == shown && households.any { it.id == picked.householdId } -> picked.householdId
    else -> shown
}
