package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.core.Contact

private const val ONLY_ME = ""

class NewList(
    val canMake: Boolean,
    val isCutOff: Boolean,
    val problem: String?,
    val make: (name: String, householdId: String?) -> Unit,
)

@Composable
fun newList(account: Account, onMade: (listId: String) -> Unit): NewList {
    val asking = asking(account, onDone = onMade)
    val contact by account.live.contact.collectAsStateWithLifecycle()

    return NewList(contact == Contact.GOOD && !asking.isBusy, contact != Contact.GOOD, asking.problem) { name, householdId ->
        asking.ask {
            val made = lists.createList(CreateListInput(name.trim(), householdId))
            account.sync.put { take(made) }
            made.list.id
        }
    }
}

@Composable
fun NewListScreen(account: Account, onMade: (listId: String) -> Unit, onBack: () -> Unit) {
    val found by account.here(first = account.overview) { readOverview() }
    val overview = found ?: return
    val making = newList(account, onMade)
    val focus = remember { FocusRequester() }
    var name by rememberSaveable { mutableStateOf("") }
    var whose by rememberSaveable { mutableStateOf(overview.household?.id ?: ONLY_ME) }
    val canMake = making.canMake && name.isNotBlank()
    val make = { if (canMake) making.make(name, whose.takeIf { it != ONLY_ME }) }
    val households = overview.households.map { it.id to stringResource(R.string.everyone_in, it.name) }

    LaunchedEffect(Unit) { focus.requestFocus() }
    FullPage {
        PageHeader(stringResource(R.string.new_list), "", onBack)
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Field(
                name,
                { name = it },
                Modifier.fillMaxWidth().focusRequester(focus),
                label = stringResource(R.string.list_name),
                placeholder = stringResource(R.string.weekly_shopping),
                onEnter = make,
            )
            if (households.isNotEmpty()) {
                Choice(
                    stringResource(R.string.who_sees_it),
                    households + (ONLY_ME to stringResource(R.string.only_me)),
                    whose,
                    onChoose = { whose = it },
                )
            }
            making.problem?.let { Problem(it) }
            MainButton(stringResource(R.string.make_list), make, Modifier.fillMaxWidth(), enabled = canMake)
            if (making.isCutOff) Text(stringResource(R.string.needs_connection), color = colors.textSoft)
        }
    }
}
