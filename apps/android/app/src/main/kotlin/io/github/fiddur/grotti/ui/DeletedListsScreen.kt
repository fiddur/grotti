package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.instantOf
import java.time.LocalDate
import java.time.ZoneId

private const val KEPT_DAYS = 30L

private fun dayOf(at: String): LocalDate = instantOf(at).atZone(ZoneId.systemDefault()).toLocalDate()

/** Only the server has these, so they are read each time. */
@Composable
fun DeletedListsScreen(account: Account, onRestored: (listId: String) -> Unit, onBack: () -> Unit) {
    val contact by account.live.contact.collectAsStateWithLifecycle()
    var found by remember { mutableStateOf<List<ListSummary>?>(null) }
    val reading = asking<List<ListSummary>>(account) { lists -> found = lists.sortedByDescending { it.deletedAt } }
    val restoring = asking(account, onRestored)
    val gone = found

    LaunchedEffect(contact) {
        if (contact == Contact.GOOD && found == null) reading.ask { lists.listLists(deleted = true).lists }
    }

    FullPage {
        PageHeader(stringResource(R.string.deleted_lists), "", onBack)
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(stringResource(R.string.deleted_lists_text), color = colors.textSoft)
            (restoring.problem ?: reading.problem)?.let { Problem(it) }
            when {
                gone == null -> if (reading.problem == null) Text(readingText(account), color = colors.textSoft)

                gone.isEmpty() -> Text(stringResource(R.string.no_deleted_lists))

                else -> Rows(
                    gone.map { list ->
                        {
                            Gone(list, canRestore = contact == Contact.GOOD && !restoring.isBusy) {
                                restoring.ask {
                                    val back = lists.restoreList(list.id)
                                    account.sync.put { take(back) }
                                    list.id
                                }
                            }
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun Gone(list: ListSummary, canRestore: Boolean, onRestore: () -> Unit) =
    Row(
        Modifier.fillMaxWidth().padding(16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(list.name, style = Type.strong)
            list.deletedAt?.let(::dayOf)?.let {
                Text(
                    stringResource(R.string.deleted_on, dayText(it), dayText(it.plusDays(KEPT_DAYS))),
                    style = Type.small,
                    color = colors.textSoft,
                )
            }
        }
        PlainButton(stringResource(R.string.bring_back), onRestore, enabled = canRestore)
    }
