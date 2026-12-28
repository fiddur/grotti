package io.github.fiddur.grotti.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.OutlinedIconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.OnList
import io.github.fiddur.grotti.core.WrittenItem
import io.github.fiddur.grotti.core.isJustAdded
import io.github.fiddur.grotti.core.listFor
import java.util.UUID
import kotlinx.coroutines.launch

/** The list that things in the pantry are put on with one tap, chosen once for all of them. */
class AddingTo(
    val lists: List<ListSummary>,
    val chosen: ListSummary?,
    private val added: List<String>,
    val choose: (listId: String) -> Unit,
    val add: (Thing) -> Unit,
    val undo: (Item) -> Unit,
) {
    fun canUndo(item: Item): Boolean = item.isJustAdded(added)
}

@Composable
fun addingTo(account: Account, householdId: String, lists: List<ListSummary>, chosenId: String?, make: Make): AddingTo {
    val scope = rememberCoroutineScope()
    var added by rememberSaveable(householdId) { mutableStateOf(emptyList<String>()) }
    val chosen = lists.listFor(chosenId)

    return AddingTo(
        lists,
        chosen,
        added,
        choose = { listId -> scope.launch { account.save { account.copy.chooseListToAddTo(householdId, listId) } } },
        add = { thing ->
            val id = UUID.randomUUID().toString()
            if (chosen != null) {
                added = added + id
                make { add(chosen.id, WrittenItem(thing.name, null, null), thing.id, id) }
            }
        },
        undo = { item -> make { remove(item.listId, item.id) } },
    )
}

@Composable
fun ChooseList(to: AddingTo, modifier: Modifier = Modifier) {
    val label = stringResource(R.string.add_to_which)
    val chosen = to.chosen ?: return

    if (to.lists.size == 1) {
        Row(modifier, verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.padding(end = 4.dp), color = colors.textSoft)
            Text(chosen.name, style = Type.strong)
        }
    } else {
        Select(label, to.lists.map { it.id to it.name }, chosen.id, modifier.fillMaxWidth(), onChoose = to.choose)
    }
}

/**
 * A tap adds without an amount. What was on the list before has no button that takes it off. All of them take as much
 * room as the widest, so that no row moves when one becomes another.
 */
@Composable
fun AddOrUndo(to: AddingTo, thing: Thing, onLists: List<OnList>) {
    val chosen = to.chosen ?: return
    val own = onLists.filter { it.list.id == chosen.id }.map { it.item }
    val added = own.find(to::canUndo)
    var isPressed by remember(own.map { it.id }, chosen.id) { mutableStateOf(false) }
    val once = { work: () -> Unit ->
        if (!isPressed) {
            isPressed = true
            work()
        }
    }
    val adding = stringResource(R.string.add_thing_to, thing.name, chosen.name)
    val undoing = stringResource(R.string.undo_adding, thing.name, chosen.name)

    Box(Modifier.padding(end = 4.dp), contentAlignment = Alignment.Center) {
        if (added == null) {
            Box(Modifier.alpha(0f).clearAndSetSemantics {}) { QuietButton(stringResource(R.string.undo_add), {}) }
        }
        when {
            added != null -> QuietButton(
                stringResource(R.string.undo_add),
                { once { to.undo(added) } },
                Modifier.semantics { contentDescription = undoing },
            )

            own.isNotEmpty() -> Drawing(Icons.check)

            else -> OutlinedIconButton(
                onClick = { once { to.add(thing) } },
                modifier = Modifier.size(48.dp),
                shape = CircleShape,
                colors = IconButtonDefaults.outlinedIconButtonColors(contentColor = colors.link),
                border = BorderStroke(1.dp, colors.fieldBorder),
            ) {
                Drawing(Icons.plus, label = adding)
            }
        }
    }
}
