package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.AddPlaceInput
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Place
import io.github.fiddur.grotti.api.models.UpdatePlaceInput
import io.github.fiddur.grotti.core.indexAmong

private fun List<Place>.sorted(): List<Sorted> = map { Sorted(it.id, it.name) }

private class Moving(val isBusy: Boolean, val problem: String?, val move: Reorder)

/** The place is found among those that the server has now, since others may have changed them meanwhile. */
@Composable
private fun moving(account: Account, householdId: String): Moving {
    val asking = asking<Unit>(account) {}

    return Moving(asking.isBusy, asking.problem) { order, moved ->
        asking.ask {
            val now = households.getHousehold(householdId).places.map { it.id }
            val placed = pantry.updatePlace(moved, UpdatePlaceInput(position = indexAmong(now, order, moved)))
            account.sync.put { take(placed) }
        }
    }
}

@Composable
fun PlacesScreen(account: Account, householdId: String, ways: Ways) {
    val household = household(account, householdId)
    val moving = moving(account, householdId)
    val places = household?.places.orEmpty()
    val isRun = household?.isRun == true
    val canChange = isRun && isOn(account)
    val rooms = places.groupBy { it.room }
    val open = { id: String? -> ways.open(SettingsPage.OnePlace(householdId, id)) }

    ScrolledPage(
        stringResource(R.string.places),
        ways.back,
        household?.name.orEmpty(),
        bottom = if (isRun) {
            {
                MainButton(
                    stringResource(R.string.add_place),
                    { open(null) },
                    Modifier.fillMaxWidth(),
                    enabled = canChange,
                    icon = Icons.plus,
                )
            }
        } else {
            null
        },
    ) {
        if (household != null && places.isEmpty()) {
            Intro(stringResource(if (isRun) R.string.no_places else R.string.no_places_member))
        }
        rooms.forEach { (room, held) ->
            Column {
                if (rooms.size > 1 || room.isNotEmpty()) GroupName(room.ifEmpty { stringResource(R.string.no_room) })
                Sortable(
                    held.sorted(),
                    moving.problem,
                    onOpen = if (isRun) open else null,
                    onOrder = moving.move.takeIf { canChange && !moving.isBusy },
                )
            }
        }
        moving.problem?.let { Problem(it) }
        if (isRun) NeedsConnection(account)
    }
}

@Composable
fun PlaceScreen(account: Account, householdId: String, placeId: String?, onBack: () -> Unit) {
    val household = household(account, householdId) ?: return
    val place = household.places.find { it.id == placeId }

    ScrolledPage(place?.name ?: stringResource(R.string.add_place), onBack, household.name) {
        when {
            placeId != null && place == null -> Intro(stringResource(R.string.ask_gone))
            else -> PlaceForm(account, household, place, onBack)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PlaceForm(account: Account, household: Household, place: Place?, onDone: () -> Unit) {
    val nameBefore = rememberSaveable { place?.name.orEmpty() }
    val roomBefore = rememberSaveable { place?.room.orEmpty() }
    var name by rememberSaveable { mutableStateOf(nameBefore) }
    var room by rememberSaveable { mutableStateOf(roomBefore) }
    var isRemoving by rememberSaveable { mutableStateOf(false) }
    val saving = asking<Unit>(account) { onDone() }
    val moving = moving(account, household.id)
    val canChange = household.isRun && isOn(account) && !saving.isBusy && !moving.isBusy
    val change = UpdatePlaceInput(
        name = name.trim().takeIf { it != nameBefore },
        room = room.trim().takeIf { it != roomBefore },
    )
    val save = {
        when {
            !canChange || name.isBlank() -> Unit

            place != null && change == UpdatePlaceInput() -> onDone()

            else -> saving.ask {
                val changed =
                    if (place == null) {
                        pantry.addPlace(household.id, AddPlaceInput(name.trim(), room.trim()))
                    } else {
                        pantry.updatePlace(place.id, change)
                    }
                account.sync.put { take(changed) }
            }
        }
    }
    val rooms = household.places.map { it.room }.distinct().filter { it.isNotEmpty() && it != room.trim() }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Field(
            name,
            { name = it },
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.place_name),
            enterKey = ImeAction.Next,
            onEnter = {},
        )
        Field(
            room,
            { room = it },
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.room),
            below = stringResource(R.string.room_text),
            onEnter = save,
        )
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            rooms.forEach { PlainButton(it, { room = it }) }
        }
        saving.problem?.let { Problem(it) }
        MainButton(
            stringResource(if (place == null) R.string.add else R.string.save),
            save,
            Modifier.fillMaxWidth(),
            enabled = canChange && name.isNotBlank(),
        )
        if (place != null) {
            MoveButtons(household.places.filter { it.room == place.room }.sorted(), place.id, canChange, moving.move)
            moving.problem?.let { Problem(it) }
            PlainButton(
                stringResource(R.string.remove_place),
                {
                    saving.forget()
                    isRemoving = true
                },
                Modifier.fillMaxWidth(),
                enabled = canChange,
            )
        }
        NeedsConnection(account)
    }
    if (isRemoving && place != null) {
        Ask(
            stringResource(R.string.remove_place),
            stringResource(R.string.remove_place_text),
            yes = stringResource(R.string.remove),
            no = stringResource(R.string.cancel),
            onYes = {
                saving.ask {
                    val left = pantry.removePlace(place.id)
                    account.sync.put { take(left) }
                }
            },
            onNo = { isRemoving = false },
            problem = saving.problem,
            isBusy = saving.isBusy,
        )
    }
}
