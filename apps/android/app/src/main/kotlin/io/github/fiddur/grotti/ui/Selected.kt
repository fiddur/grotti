package io.github.fiddur.grotti.ui

import android.os.SystemClock
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.triStateToggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Label
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.countWith
import io.github.fiddur.grotti.core.isNeeded
import io.github.fiddur.grotti.core.isTicked
import io.github.fiddur.grotti.core.putBack
import io.github.fiddur.grotti.core.regretRemoving
import io.github.fiddur.grotti.core.remove
import io.github.fiddur.grotti.core.selected
import io.github.fiddur.grotti.core.turnLabel
import io.github.fiddur.grotti.core.turned
import kotlinx.coroutines.delay
import java.io.Serializable
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds

private val UNDO_FOR = 10.seconds

/** What was removed [at] a time, of which [back] can be brought back. It is kept when the phone is turned or another page opened. */
private data class Removed(val count: Int, val name: String, val back: List<String>, val at: Long) : Serializable

/**
 * What someone has selected on a list at home, and what they can do with it. [bar] takes the place of what is at the bottom
 * of the page, and [told] says what was removed. [acts] counts what they have done, which shows at once among the rows, and
 * [closed] how many times the bar has gone when it was pressed, or when somebody else took away all that was selected. The web
 * has the same in lists/selected.tsx.
 */
class Selection(val rows: Selecting, val bar: (@Composable () -> Unit)?, val told: Message?, val acts: Int, val closed: Int)

/** Whether the person can change what labels there are. A server that is older than the app has none. */
private val OpenList.mayChangeLabels get() = household?.isRun == true && household.labels != null

@Composable
fun selecting(open: OpenList, make: Make, onPutAway: (itemIds: List<String>) -> Unit, onLabels: (householdId: String) -> Unit): Selection {
    var ids by rememberSaveable(open.beganAt) { mutableStateOf(emptyList<String>()) }
    var isLabelling by rememberSaveable(open.beganAt) { mutableStateOf(false) }
    var removed by rememberSaveable { mutableStateOf<Removed?>(null) }
    var acts by remember { mutableIntStateOf(0) }
    var closed by remember { mutableIntStateOf(0) }
    val shown = open.shown?.takeIf { open.beganAt == null }
    val items = shown?.items.orEmpty().selected(ids)
    val selectNone: () -> Unit = {
        ids = emptyList()
        closed++
    }
    val rows = Selecting(isSelected = { it in items }, onSelect = { ids = ids.turned(it) })

    BackHandler(items.isNotEmpty(), selectNone)
    LaunchedEffect(removed) {
        removed?.let { delay(UNDO_FOR - (SystemClock.elapsedRealtime() - it.at).milliseconds) }
        removed = null
    }

    val told = removed?.let { gone ->
        val undo: () -> Unit = {
            make { regretRemoving(gone.back) }
            removed = null
            acts++
        }
        Message("removed", isLate = true) {
            ToldInPassing(
                Icons.trash,
                if (gone.count == 1) stringResource(R.string.thing_removed, gone.name)
                else pluralStringResource(R.plurals.things_removed, gone.count, gone.count),
                stringResource(R.string.undo_remove).takeIf { gone.back.isNotEmpty() },
                undo,
                onClose = { removed = null },
                about = stringResource(R.string.removed_for_good).takeIf { gone.back.size < gone.count },
            )
        }
    }
    if (shown == null || items.isEmpty()) {
        if (isLabelling) SideEffect { isLabelling = false }
        if (shown?.hasRead == true && ids.isNotEmpty()) SideEffect(selectNone)
        return Selection(rows, null, told, acts, closed)
    }

    if (isLabelling) {
        val household = open.household
        val change = if (household != null && open.mayChangeLabels) ({
            isLabelling = false
            onLabels(household.id)
        }) else null

        Sheet({ isLabelling = false }) {
            ChooseLabel(shown, items, change) { label ->
                make { turnLabel(items, label) }
                isLabelling = false
                selectNone()
            }
        }
    }

    val label = Act(Icons.label, stringResource(R.string.label_it)) { isLabelling = true }
    val pantry = Act(Icons.pantry, stringResource(R.string.pantry), stringResource(R.string.put_away)) { onPutAway(items.map { it.id }) }
    val back = Act(Icons.undo, stringResource(R.string.put_back)) {
        make { putBack(items) }
        selectNone()
        acts++
    }
    val remove = Act(Icons.trash, stringResource(R.string.remove)) {
        make { remove(items) }
        removed = Removed(items.size, items.first().name, items.filterNot { it.isNeeded }.map { it.id }, SystemClock.elapsedRealtime())
        selectNone()
        acts++
    }
    val offered = listOfNotNull(
        label.takeIf { shown.labels.isNotEmpty() || open.mayChangeLabels },
        pantry.takeIf { open.hasPantry },
        back.takeIf { items.any { it.isTicked } },
        remove,
    )

    return Selection(rows, { Acts(items.size, offered, selectNone) }, told, acts, closed)
}

private class Act(val icon: ImageVector, val text: String, val said: String? = null, val onClick: () -> Unit)

/**
 * As high as what is at the bottom of the page otherwise, so that the list keeps its place. What can be done depends on what
 * others do to the selected things, so a finger that comes down just when that has changed does nothing.
 */
@Composable
private fun Acts(count: Int, acts: List<Act>, onNone: () -> Unit) {
    val title = stringResource(R.string.selected_actions)
    val counted = pluralStringResource(R.plurals.selected_count, count, count)

    Row(
        Modifier
            .missedWhenNew(acts.map { it.text })
            .fillMaxWidth()
            .heightIn(min = 54.dp)
            .semantics { paneTitle = title },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconAction(Icons.cross, stringResource(R.string.select_none), onNone)
        Text(
            "$count",
            Modifier.widthIn(min = 26.dp).semantics {
                contentDescription = counted
                liveRegion = LiveRegionMode.Polite
            },
            style = Type.strong.copy(fontSize = 19.sp),
        )
        acts.forEach { act ->
            key(act.icon.name) {
                Column(
                    Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .clickable(role = Role.Button, onClick = act.onClick)
                        .then(act.said?.let { said -> Modifier.semantics { contentDescription = said } } ?: Modifier)
                        .heightIn(min = 54.dp)
                        .padding(2.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Drawing(act.icon, size = 20.dp)
                    Text(
                        act.text,
                        style = Type.tab.copy(fontWeight = FontWeight.SemiBold, lineHeight = 13.sp),
                        textAlign = TextAlign.Center,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Composable
private fun ChooseLabel(shown: ShownList, items: List<Item>, onChange: (() -> Unit)?, onChoose: (Label) -> Unit) =
    Column {
        Title(
            pluralStringResource(R.plurals.label_things, items.size, items.size),
            Modifier.padding(start = 20.dp, end = 20.dp, bottom = 10.dp),
        )
        if (shown.labels.isEmpty()) {
            Text(
                stringResource(R.string.no_labels_yet),
                Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
                color = colors.textSoft,
            )
        }
        shownLabels(shown).forEach { label ->
            key(label.id) {
                OneLabel(label, items.countWith(label), items.size) { onChoose(label) }
                HorizontalDivider(color = colors.line)
            }
        }
        if (onChange != null) GoTo(Icons.label, stringResource(R.string.change_labels), null, onChange)
    }

@Composable
private fun OneLabel(label: Label, count: Int, all: Int, onChoose: () -> Unit) {
    val state = when (count) {
        0 -> ToggleableState.Off
        all -> ToggleableState.On
        else -> ToggleableState.Indeterminate
    }
    val about = when (state) {
        ToggleableState.Off -> null
        ToggleableState.On -> stringResource(R.string.label_comes_off)
        ToggleableState.Indeterminate -> stringResource(R.string.label_on_some, count, all)
    }

    Row(
        Modifier
            .missedWhenPushed()
            .fillMaxWidth()
            .triStateToggleable(state, role = Role.Checkbox, onClick = onChoose)
            .heightIn(min = 60.dp)
            .padding(horizontal = 20.dp, vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Chosen(state)
        Column(Modifier.weight(1f)) {
            Text(label.name, style = Type.strong)
            if (about != null) Text(about, style = Type.small, color = colors.textSoft)
        }
    }
}
