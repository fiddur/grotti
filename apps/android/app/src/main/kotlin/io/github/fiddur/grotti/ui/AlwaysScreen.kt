package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.NewThingDetails
import io.github.fiddur.grotti.core.SameOrder
import io.github.fiddur.grotti.core.ids

/** What recipes never put on a list. */
@Composable
fun AlwaysScreen(account: Account, householdId: String, onThing: (thingId: String) -> Unit, onBack: () -> Unit) {
    val found by account.here(householdId) { lists.pantry.of(householdId) }
    val shown = found ?: return
    val make = making(account)
    val order = remember { SameOrder(Thing::ids) }
    val always = remember(shown) { order.of(shown.things.filter { it.alwaysAtHome }) }
    val canChange = shown.household.isRun
    var isAdding by rememberSaveable { mutableStateOf(false) }

    ScrolledPage(
        stringResource(R.string.always_at_home),
        onBack,
        shown.household.name,
        bottom = if (canChange) {
            { MainButton(stringResource(R.string.add), { isAdding = true }, Modifier.fillMaxWidth(), icon = Icons.plus) }
        } else {
            null
        },
    ) {
        Intro(stringResource(R.string.always_at_home_all_text))
        if (always.isEmpty()) Intro(stringResource(R.string.always_none))
        if (always.isNotEmpty()) ChangingRows(always, { it.id }) { thing ->
            Line(
                Icons.check,
                thing.name,
                beside = if (canChange) {
                    {
                        IconAction(
                            Icons.cross,
                            stringResource(R.string.always_remove, thing.name),
                            { make { pantry.update(thing.id, NewThingDetails(alwaysAtHome = false)) } },
                        )
                    }
                } else {
                    null
                },
            ) { onThing(thing.id) }
        }
    }
    if (isAdding) {
        AddAlways(
            onAdd = { name -> make { pantry.addAlwaysAtHome(householdId, name) } },
            onClose = { isAdding = false },
        )
    }
}

@Composable
private fun AddAlways(onAdd: (String) -> Unit, onClose: () -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    val save = {
        if (name.isNotBlank()) {
            onAdd(name)
            onClose()
        }
    }

    LaunchedEffect(Unit) { focus.requestFocus() }
    FillIn(stringResource(R.string.always_at_home), stringResource(R.string.add), save, onClose, canDo = name.isNotBlank()) {
        Field(
            name,
            { name = it },
            Modifier.fillMaxWidth().focusRequester(focus),
            label = stringResource(R.string.always_add),
            onEnter = save,
        )
    }
}
