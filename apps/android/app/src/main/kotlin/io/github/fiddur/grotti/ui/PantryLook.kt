package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Place
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.PantryRow
import io.github.fiddur.grotti.core.ShownPantry
import io.github.fiddur.grotti.core.byPlace
import io.github.fiddur.grotti.core.byWhere
import io.github.fiddur.grotti.core.isInRoom
import io.github.fiddur.grotti.core.isKnownAtHome
import io.github.fiddur.grotti.core.placesLike
import io.github.fiddur.grotti.core.spotKey
import io.github.fiddur.grotti.core.spotsLike
import io.github.fiddur.grotti.core.thingsLike

enum class Sorting { NAME, WHERE }

/** How someone looks at the pantry, which stays when the phone is turned. */
class PantryLook(room: MutableState<String?>, sorting: MutableState<Sorting?>, turned: MutableState<List<String>>) {
    var room by room
    private var sorted by sorting
    private var turned by turned

    /** By where it is in a room, and otherwise by name, until someone says how. */
    var sorting: Sorting
        get() = sorted ?: if (room == null) Sorting.NAME else Sorting.WHERE
        set(value) {
            sorted = value
        }

    /** Spots are folded until someone opens them, but one that was searched for is open until someone folds it. */
    fun isOpen(placeId: String, spot: String, isFound: Boolean): Boolean = (keyOf(placeId, spot, isFound) in turned) != isFound

    fun fold(placeId: String, spot: String, isFound: Boolean) {
        val key = keyOf(placeId, spot, isFound)
        turned = if (key in turned) turned - key else turned + key
    }

    private fun keyOf(placeId: String, spot: String, isFound: Boolean) = "$isFound ${spotKey(placeId, spot)}"
}

@Composable
fun pantryLook(householdId: String): PantryLook {
    val room = rememberSaveable(householdId) { mutableStateOf<String?>(null) }
    val sorting = rememberSaveable(householdId) { mutableStateOf<Sorting?>(null) }
    val turned = rememberSaveable(householdId) { mutableStateOf(emptyList<String>()) }

    return remember(householdId) { PantryLook(room, sorting, turned) }
}

/** The rows by place and the things after each other. [spotsFound] are the places where only some spots are shown. */
data class PantrySeen(val rows: List<PantryRow>, val things: List<Thing>, val spotsFound: Set<String> = emptySet())

fun found(shown: ShownPantry, wanted: String, look: PantryLook): PantrySeen {
    val places = shown.placesLike(wanted).map { it.id }.toSet()
    val spots = shown.spotsLike(wanted) - places
    val isShown = { place: Place? -> place != null && (place.id in places || place.id in spots) }
    val rows = shown.byPlace(spots, { placeId, spot -> look.isOpen(placeId, spot, placeId in spots) }, isShown)

    return PantrySeen(if (places.isEmpty() && spots.isEmpty()) emptyList() else rows, shown.thingsLike(wanted), spots.keys)
}

fun allOf(shown: ShownPantry, isByThing: Boolean, look: PantryLook, room: String?): PantrySeen {
    if (!isByThing) {
        val isOpen = { placeId: String, spot: String -> look.isOpen(placeId, spot, false) }

        return PantrySeen(shown.byPlace(isOpen = isOpen) { room == null || it?.room == room }, emptyList())
    }
    val things = shown.things.filter { it.isKnownAtHome && (room == null || shown.isInRoom(it, room)) }

    return PantrySeen(emptyList(), if (look.sorting == Sorting.WHERE) shown.byWhere(things, room) else things)
}

/** How the things are sorted, unless they were searched for, and which list they are added to. */
@Composable
fun PantryTools(adding: AddingTo, look: PantryLook?) =
    Row(
        wide.padding(bottom = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        look?.let {
            Select(
                stringResource(R.string.sorting),
                listOf(Sorting.NAME to stringResource(R.string.by_name), Sorting.WHERE to stringResource(R.string.by_place)),
                it.sorting,
                Modifier.weight(1f),
            ) { chosen -> it.sorting = chosen }
        }
        ChooseList(adding, Modifier.weight(1f))
    }
