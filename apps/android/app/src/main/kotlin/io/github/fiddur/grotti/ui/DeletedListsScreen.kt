package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.core.SameOrder

private const val KEPT_DAYS = 30L

/** Only the server has these, so they are read each time. */
@Composable
fun DeletedListsScreen(account: Account, onRestored: (listId: String) -> Unit, onBack: () -> Unit) {
    val deleted = reading(account) { lists.listLists(deleted = true).lists.sortedByDescending { it.deletedAt } }
    val restoring = asking(account, onDone = onRestored)
    val canRestore = isOn(account) && !restoring.isBusy
    val order = remember { SameOrder<ListSummary> { id == it.id } }

    ScrolledPage(stringResource(R.string.deleted_lists), onBack) {
        Text(stringResource(R.string.deleted_lists_text), color = colors.textSoft)
        restoring.problem?.let { Problem(it) }
        Loaded(account, deleted) { gone ->
            if (gone.isEmpty()) {
                Text(stringResource(R.string.no_deleted_lists))
            } else {
                val inOrder = order.of(gone)
                Box(Modifier.missedWhenPushed()) {
                    Rows(
                        inOrder.map { list ->
                            {
                                Gone(list, canRestore) {
                                    restoring.ask {
                                        val back = lists.restoreList(list.id)
                                        account.sync.put { take(back) }
                                        list.id
                                    }
                                }
                            }
                        },
                        keys = inOrder.map { it.id },
                    )
                }
            }
        }
    }
}

@Composable
private fun Gone(list: ListSummary, canRestore: Boolean, onRestore: () -> Unit) =
    Row(
        Modifier.missedWhenPushed().fillMaxWidth().padding(16.dp),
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
