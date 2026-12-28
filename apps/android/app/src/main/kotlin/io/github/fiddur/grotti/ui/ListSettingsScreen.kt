package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.UpdateListInput
import io.github.fiddur.grotti.core.Contact

@Composable
fun ListSettingsScreen(account: Account, listId: String, onBack: () -> Unit) {
    val found by account.here(listId) { open(listId) }
    val open = found ?: return
    val list = open.shown?.list

    FullPage {
        PageHeader(stringResource(R.string.name_and_sorting), list?.name.orEmpty(), onBack)
        if (list == null) Said(stringResource(R.string.list_gone_or_hidden)) else Settings(account, list, onBack)
    }
}

@Composable
private fun Settings(account: Account, list: ListSummary, onDone: () -> Unit) {
    val asking = asking<Unit>(account) { onDone() }
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val nameBefore = rememberSaveable { list.name }
    val sortBefore = rememberSaveable { list.sort }
    var name by rememberSaveable { mutableStateOf(nameBefore) }
    var sort by rememberSaveable { mutableStateOf(sortBefore) }
    val canSave = contact == Contact.GOOD && !asking.isBusy && name.isNotBlank()
    val save = {
        val change = UpdateListInput(name.trim().takeIf { it != nameBefore }, sort.takeIf { it != sortBefore })
        when {
            !canSave -> Unit

            change == UpdateListInput() -> onDone()

            else -> asking.ask {
                val changed = lists.updateList(list.id, change)
                account.sync.put { take(changed) }
            }
        }
    }

    Column(
        Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Field(name, { name = it }, Modifier.fillMaxWidth(), label = stringResource(R.string.list_name), onEnter = save)
        Choice(
            stringResource(R.string.sorting),
            sorts.map { (one, text) -> one to stringResource(text) },
            sort,
            onChoose = { sort = it },
        )
        asking.problem?.let { Problem(it) }
        MainButton(stringResource(R.string.save), save, Modifier.fillMaxWidth(), enabled = canSave)
        if (contact != Contact.GOOD) Text(stringResource(R.string.needs_connection), color = colors.textSoft)
    }
}
