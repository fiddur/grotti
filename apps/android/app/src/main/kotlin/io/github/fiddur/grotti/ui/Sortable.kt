package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.core.moved
import kotlin.math.abs
import kotlin.math.roundToInt

data class Sorted(val id: String, val name: String, val emoji: String? = null)

/** The new order, by the ids, and what was moved. */
typealias Reorder = (order: List<String>, moved: String) -> Unit

private class Dragged {
    var id by mutableStateOf<String?>(null)
    var by by mutableFloatStateOf(0f)
}

/** The ways that work without dragging: by the names for a screen reader, or with [MoveButtons]. */
private fun List<Sorted>.withMoved(from: Int, to: Int): List<Sorted>? = if (to in indices) moved(from, to) else null

/** Things that someone puts in order by dragging. [failure] puts them back as they were. */
@Composable
fun Sortable(items: List<Sorted>, failure: String?, onOpen: ((id: String) -> Unit)?, onOrder: Reorder?) {
    var order by remember(items) { mutableStateOf(items) }
    val dragged = remember { Dragged() }
    val heights = remember { mutableStateMapOf<String, Int>() }
    val canMove = onOrder != null && items.size > 1
    val save by rememberUpdatedState { what: List<Sorted>, moved: String ->
        order = what
        if (what != items) onOrder?.invoke(what.map { it.id }, moved)
    }
    LaunchedEffect(failure) { if (failure != null) order = items }
    LaunchedEffect(canMove) {
        if (!canMove && dragged.id != null) {
            dragged.id = null
            order = items
        }
    }

    val drag = { id: String, distance: Float ->
        dragged.by += distance
        val at = order.indexOfFirst { it.id == id }
        val to = if (dragged.by > 0) at + 1 else at - 1
        val height = order.getOrNull(to)?.let { heights[it.id] } ?: 0
        if (at >= 0 && to in order.indices && abs(dragged.by) > height / 2f) {
            order = order.moved(at, to)
            dragged.by += if (to > at) -height else height
        }
    }

    Surface(Modifier.fillMaxWidth(), RoundedCornerShape(14.dp), color = colors.surface, contentColor = colors.text) {
        Column {
            order.forEachIndexed { at, one ->
                key(one.id) {
                    val isDragged = dragged.id == one.id
                    Column(
                        Modifier
                            .zIndex(if (isDragged) 1f else 0f)
                            .offset { IntOffset(0, if (dragged.id == one.id) dragged.by.roundToInt() else 0) }
                            .background(if (isDragged) colors.highlight else colors.surface)
                            .onSizeChanged { heights[one.id] = it.height },
                    ) {
                        if (at > 0) HorizontalDivider(color = colors.line)
                        SortableRow(one, onOpen) {
                            if (canMove) {
                                Grip(
                                    one,
                                    onUp = order.withMoved(at, at - 1)?.let { { save(it, one.id) } },
                                    onDown = order.withMoved(at, at + 1)?.let { { save(it, one.id) } },
                                    onStart = {
                                        dragged.by = 0f
                                        dragged.id = one.id
                                    },
                                    onDrag = { drag(one.id, it) },
                                    onEnd = {
                                        dragged.id = null
                                        save(order, one.id)
                                    },
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SortableRow(one: Sorted, onOpen: ((String) -> Unit)?, grip: @Composable () -> Unit) =
    Row(verticalAlignment = Alignment.CenterVertically) {
        WithEmoji(
            one.emoji,
            Modifier
                .weight(1f)
                .then(if (onOpen == null) Modifier else Modifier.clickable(role = Role.Button) { onOpen(one.id) })
                .heightIn(min = 56.dp)
                .padding(horizontal = 20.dp, vertical = 17.dp),
        ) { Text(one.name, style = Type.strong) }
        grip()
    }

@Composable
private fun Grip(
    one: Sorted,
    onUp: (() -> Unit)?,
    onDown: (() -> Unit)?,
    onStart: () -> Unit,
    onDrag: (Float) -> Unit,
    onEnd: () -> Unit,
) {
    val label = stringResource(R.string.move_thing, one.name)
    val (up, down) = stringResource(R.string.move_up) to stringResource(R.string.move_down)
    val start by rememberUpdatedState(onStart)
    val move by rememberUpdatedState(onDrag)
    val end by rememberUpdatedState(onEnd)

    Box(
        Modifier
            .size(56.dp)
            .semantics {
                contentDescription = label
                customActions = listOf(up to onUp, down to onDown).mapNotNull { (name, act) ->
                    act?.let {
                        CustomAccessibilityAction(name) {
                            it()
                            true
                        }
                    }
                }
            }
            .pointerInput(one.id) {
                detectVerticalDragGestures(
                    onDragStart = { start() },
                    onDragEnd = { end() },
                    onDragCancel = { end() },
                ) { change, distance ->
                    change.consume()
                    move(distance)
                }
            },
        contentAlignment = Alignment.Center,
    ) { Drawing(Icons.grip) }
}

@Composable
fun MoveButtons(items: List<Sorted>, id: String, enabled: Boolean, onOrder: Reorder) {
    val at = items.indexOfFirst { it.id == id }
    if (at < 0 || items.size < 2) return
    val moveTo: (Int) -> Unit = { to ->
        items.withMoved(at, to)?.let { order -> onOrder(order.map { it.id }, id) }
    }

    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PlainButton(
            stringResource(R.string.move_up),
            { moveTo(at - 1) },
            Modifier.weight(1f),
            enabled = enabled && at > 0,
            icon = Icons.up,
        )
        PlainButton(
            stringResource(R.string.move_down),
            { moveTo(at + 1) },
            Modifier.weight(1f),
            enabled = enabled && at < items.lastIndex,
            icon = Icons.down,
        )
    }
}
