package io.github.fiddur.grotti.ui

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.api.models.Label
import kotlin.math.ceil

private val BESIDE_NAME = 5.dp
private val BESIDE_AMOUNT = 10.dp
private val BESIDE_REST = 8.dp
private val OVER_CHIPS = 4.dp
private val BETWEEN_CHIPS = 6.dp
private val UNDER_CHIPS = 4.dp

/** What is seen is the emojis, and what is heard is the labels. */
@Composable
private fun EmojisOf(labels: List<Label>) {
    val said = labels.joinToString { it.name }

    Text(
        labels.joinToString(" ") { it.emoji.orEmpty() },
        Modifier.clearAndSetSemantics { contentDescription = said },
        style = Type.body,
        maxLines = 1,
        softWrap = false,
    )
}

/** Where something stands among the [chips], from their top. */
private class Placed(val placeable: Placeable, val x: Int, val y: Int)

private class Chips(val placed: List<Placed>, val height: Int, val room: Placed?)

/** Puts what it is for on as many lines as it takes, and [emojis] after the first line that has room for them. */
private fun MeasureScope.chipsOf(chips: List<Measurable>, emojis: Placeable?, width: Int): Chips {
    val (beside, under) = BETWEEN_CHIPS.roundToPx() to UNDER_CHIPS.roundToPx()
    val rows = mutableListOf<List<Placeable>>()
    chips.forEach {
        val chip = it.measure(Constraints.fixedWidth(minOf(it.maxIntrinsicWidth(Constraints.Infinity), width)))
        val last = rows.lastOrNull()
        if (last != null && last.sumOf { it.width + beside } + chip.width <= width) {
            rows[rows.lastIndex] = last + chip
        } else {
            rows += listOf(chip)
        }
    }

    val emojisAt = emojis?.let { rows.indexOfFirst { row -> row.sumOf { it.width + beside } + emojis.width <= width } }
    if (emojis != null && emojisAt == -1) rows += emptyList<Placeable>()
    var y = 0
    var room: Placed? = null
    val placed = rows.flatMapIndexed { at, row ->
        val hasEmojis = emojis != null && (at == emojisAt || (emojisAt == -1 && at == rows.lastIndex))
        val height = row.maxOfOrNull { it.height } ?: emojis?.height ?: 0
        var x = 0
        val here = row.map { chip -> Placed(chip, x, y + (height - chip.height) / 2).also { x += chip.width + beside } }
        if (emojis != null && hasEmojis) room = Placed(emojis, x, y + (height - emojis.height) / 2)
        y += height + under

        here
    }

    return Chips(placed, (y - under).coerceAtLeast(0), room)
}

/**
 * The name of a thing and the [amount], a line under them, which has its room also when [below] is empty, and then [chips] on as
 * many lines as they take. The emojis of the labels follow the last word of the name. When they have no room there, they stand
 * first on the line below, where what else it says gets no more lines than without them, or after the chips when there is no such
 * line. So a row only gets higher when all of its lines are full.
 */
@Composable
fun NameLines(
    modifier: Modifier,
    name: String,
    isSoft: Boolean,
    isCrossedOut: Boolean,
    labels: List<Label>,
    amount: @Composable () -> Unit,
    below: @Composable () -> Unit,
    chips: @Composable () -> Unit = {},
) {
    val measurer = rememberTextMeasurer()

    Layout(
        contents = listOf(
            {
                Text(
                    name,
                    color = if (isSoft) colors.textSoft else colors.text,
                    style = if (isCrossedOut) Type.strong.copy(textDecoration = TextDecoration.LineThrough) else Type.strong,
                )
            },
            { if (labels.isNotEmpty()) EmojisOf(labels) },
            amount,
            below,
            chips,
        ),
        modifier = modifier,
    ) { (names, emojiTexts, amounts, lines, allChips), constraints ->
        val width = constraints.maxWidth
        val amountText = amounts.firstOrNull()?.let { it.measure(Constraints.fixedWidth(it.maxIntrinsicWidth(Constraints.Infinity))) }
        val nameWidth = (width - (amountText?.let { it.width + BESIDE_AMOUNT.roundToPx() } ?: 0)).coerceAtLeast(0)
        val nameText = names.single().measure(Constraints.fixedWidth(nameWidth))
        val nameHeight = maxOf(nameText.height, amountText?.height ?: 0)

        val emojis = emojiTexts.firstOrNull()?.let { it.measure(Constraints.fixedWidth(it.maxIntrinsicWidth(Constraints.Infinity))) }
        val nameEnd = if (emojis == null) {
            0
        } else {
            val written = measurer.measure(name, Type.strong, constraints = Constraints(maxWidth = nameWidth))
            ceil(written.getLineRight(written.lineCount - 1)).toInt() + BESIDE_NAME.roundToPx()
        }
        val isBeside = emojis == null || nameEnd + emojis.width <= nameWidth
        val hasLine = lines.isNotEmpty() || allChips.isEmpty()

        val start = if (emojis == null || isBeside) 0 else emojis.width + BESIDE_REST.roundToPx()
        val highest = lines.firstOrNull()?.minIntrinsicHeight(width) ?: 0
        val line = lines.firstOrNull()?.measure(Constraints(maxWidth = (width - start).coerceAtLeast(0), maxHeight = highest))
        val room = Type.small.lineHeight.roundToPx()
        val lineHeight = if (hasLine) maxOf(highest, room) else 0
        val top = if (line == null && allChips.isEmpty() && isBeside) room / 2 else 0

        val rest = chipsOf(allChips, emojis.takeIf { !isBeside && !hasLine }, width)
        val chipsTop = nameHeight + lineHeight + if (allChips.isEmpty()) 0 else OVER_CHIPS.roundToPx()

        layout(width, chipsTop + rest.height) {
            val nameTop = top + (nameHeight - nameText.height) / 2
            nameText.place(0, nameTop)
            amountText?.place(width - amountText.width, top + (nameHeight - amountText.height) / 2)
            when {
                emojis == null -> Unit
                isBeside -> emojis.place(nameEnd, nameTop + nameText.height - emojis.height)
                hasLine -> emojis.place(0, nameHeight + (room - emojis.height) / 2)
                else -> rest.room?.let { it.placeable.place(it.x, chipsTop + it.y) }
            }
            line?.place(start, nameHeight)
            rest.placed.forEach { it.placeable.place(it.x, chipsTop + it.y) }
        }
    }
}
