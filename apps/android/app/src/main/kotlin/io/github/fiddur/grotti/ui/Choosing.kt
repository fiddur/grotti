package io.github.fiddur.grotti.ui

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.core.Turns

private val round = RoundedCornerShape(10.dp)

/** How wide the edge is around what is chosen. */
val CHOSEN = 1.5.dp

/** A few beside each other, where one or none is chosen. [about] is what they are for, which is only read aloud. */
@Composable
fun <One> Segments(
    options: List<Pair<One, String>>,
    chosen: One?,
    modifier: Modifier = Modifier,
    about: String? = null,
    onChoose: (One) -> Unit,
) = Row(
    modifier.background(colors.sunken, round).padding(3.dp).selectableGroup(),
    horizontalArrangement = Arrangement.spacedBy(3.dp),
) {
    options.forEach { (one, name) ->
        val isChosen = one == chosen
        Box(
            Modifier
                .weight(1f)
                .clip(RoundedCornerShape(8.dp))
                .background(if (isChosen) colors.chip else Color.Transparent)
                .border(CHOSEN, if (isChosen) colors.controlOn else Color.Transparent, RoundedCornerShape(8.dp))
                .selectable(isChosen, role = Role.RadioButton, onClick = { onChoose(one) })
                .then(if (about == null) Modifier else Modifier.semantics { contentDescription = "$about: $name" })
                .heightIn(min = 48.dp)
                .padding(horizontal = 8.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(name, style = if (isChosen) Type.strong else Type.body, textAlign = TextAlign.Center)
        }
    }
}

/**
 * One of several to look at, which may be more than there is room for. Those in [done] have a check on the corner, which
 * takes no room and is read aloud so. The last one can be pulled in from [end].
 */
@Composable
fun <One> Chips(
    options: List<Pair<One, String>>,
    chosen: One,
    modifier: Modifier = Modifier,
    done: Map<One, String> = emptyMap(),
    end: Dp = 0.dp,
    onChoose: (One) -> Unit,
) {
    val isLate = isDrawn()

    Row(
        modifier.horizontalScroll(rememberScrollState()).padding(end = end).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.forEach { (one, name) ->
            key(one) {
                Box(Modifier.missedWhenPushed(isLate)) { Chip(name, one == chosen, done[one]) { onChoose(one) } }
            }
        }
    }
}

@Composable
private fun BoxScope.Chip(name: String, isChosen: Boolean, said: String?, onChoose: () -> Unit) {
    Box(
        Modifier
            .clip(CircleShape)
            .background(if (isChosen) colors.chip else colors.surface)
            .border(if (isChosen) CHOSEN else 1.dp, if (isChosen) colors.controlOn else colors.line, CircleShape)
            .selectable(isChosen, role = Role.RadioButton, onClick = onChoose)
            .then(if (said == null) Modifier else Modifier.semantics { contentDescription = said })
            .heightIn(min = 48.dp)
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(name, style = Type.strong)
    }
    if (said != null) {
        Box(Modifier.align(Alignment.TopEnd).background(colors.link, CircleShape).padding(2.dp)) {
            Drawing(Icons.check, size = 14.dp, tint = colors.surface)
        }
    }
}

/** One of several that are on or off by themselves, which somebody else can turn as well. */
@Composable
fun ChipToTurn(name: String, emoji: String?, isOn: Boolean, onTurn: () -> Unit) {
    val turns = remember { Turns(SystemClock::elapsedRealtime) }.apply { shows(isOn) }

    Box(
        Modifier
            .clip(CircleShape)
            .background(if (isOn) colors.chip else colors.surface)
            .border(if (isOn) CHOSEN else 1.dp, if (isOn) colors.controlOn else colors.line, CircleShape)
            .watchingTurns(turns)
            .toggleable(isOn, role = Role.Checkbox) { if (turns.mayTurn()) onTurn() }
            .heightIn(min = 48.dp)
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        WithEmoji(emoji) { Text(name, style = Type.strong) }
    }
}

/** One of many, in a menu that opens. */
@Composable
fun <One> Select(
    label: String,
    options: List<Pair<One, String>>,
    chosen: One,
    modifier: Modifier = Modifier,
    isLabelShown: Boolean = true,
    onChoose: (One) -> Unit,
) {
    var isOpen by remember { mutableStateOf(false) }
    val name = options.firstOrNull { it.first == chosen }?.second.orEmpty()

    Box(modifier) {
        Row(
            Modifier
                .clip(round)
                .background(colors.surface)
                .border(1.dp, colors.fieldBorder, round)
                .clickable(role = Role.DropdownList) { isOpen = true }
                .semantics(mergeDescendants = true) { contentDescription = "$label: $name" }
                .heightIn(min = 56.dp)
                .padding(start = 16.dp, end = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                if (isLabelShown) Text(label, style = Type.small, color = colors.textSoft)
                Text(name, style = Type.body, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Drawing(Icons.down)
        }
        DropdownMenu(isOpen, onDismissRequest = { isOpen = false }, containerColor = colors.surface) {
            options.forEach { (one, text) ->
                DropdownMenuItem(
                    text = { Text(text, style = if (one == chosen) Type.strong else Type.body, color = colors.text) },
                    onClick = {
                        isOpen = false
                        onChoose(one)
                    },
                    trailingIcon = if (one == chosen) ({ Drawing(Icons.check) }) else null,
                )
            }
        }
    }
}

/** A few things to fill in, on top of the page. */
@Composable
fun FillIn(
    title: String,
    action: String,
    onAction: () -> Unit,
    onClose: () -> Unit,
    text: String? = null,
    problem: String? = null,
    canDo: Boolean = true,
    content: @Composable ColumnScope.() -> Unit,
) = AlertDialog(
    onDismissRequest = onClose,
    title = { Text(title, style = Type.heading) },
    text = {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            text?.let { Text(it, style = Type.body) }
            content()
            problem?.let { Problem(it) }
        }
    },
    confirmButton = { MainButton(action, onAction, enabled = canDo) },
    dismissButton = { PlainButton(stringResource(R.string.cancel), onClose, Modifier.heightIn(min = 54.dp)) },
    shape = RoundedCornerShape(14.dp),
    containerColor = colors.surface,
    titleContentColor = colors.text,
    textContentColor = colors.text,
)
