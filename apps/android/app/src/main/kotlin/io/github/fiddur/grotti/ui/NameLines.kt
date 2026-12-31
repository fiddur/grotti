package io.github.fiddur.grotti.ui

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.api.models.Label

private val BESIDE_NAME = 5.dp
private val BESIDE_AMOUNT = 10.dp
private val BESIDE_REST = 8.dp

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

/**
 * The name of a thing and the [amount], and a line under them, which has its room also when [below] is empty. The emojis of the
 * labels follow the last word of the name. When they have no room there, they stand first on the line below, so that they never
 * make a row higher.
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
        ),
        modifier = modifier,
    ) { (names, emojis, amounts, lines), constraints ->
        val width = constraints.maxWidth
        val amountWidth = amounts.firstOrNull()?.maxIntrinsicWidth(Constraints.Infinity) ?: 0
        val nameWidth = (width - if (amountWidth == 0) 0 else amountWidth + BESIDE_AMOUNT.roundToPx()).coerceAtLeast(0)
        val nameText = names.single().measure(Constraints.fixedWidth(nameWidth))
        val amountText = amounts.firstOrNull()?.measure(Constraints.fixedWidth(amountWidth))
        val emojisWidth = emojis.firstOrNull()?.maxIntrinsicWidth(Constraints.Infinity) ?: 0
        val emojisText = emojis.firstOrNull()?.measure(Constraints.fixedWidth(emojisWidth))

        val written = if (emojisText == null) null else measurer.measure(name, Type.strong, constraints = Constraints(maxWidth = nameWidth))
        val nameEnd = written?.run { getLineRight(lineCount - 1).toInt() + BESIDE_NAME.roundToPx() } ?: 0
        val isBeside = nameEnd + emojisWidth <= nameWidth

        val start = if (isBeside) 0 else emojisWidth + BESIDE_REST.roundToPx()
        val line = lines.firstOrNull()?.measure(Constraints(maxWidth = (width - start).coerceAtLeast(0)))
        val room = Type.small.lineHeight.roundToPx()
        val top = if (line == null && isBeside) room / 2 else 0
        val nameHeight = maxOf(nameText.height, amountText?.height ?: 0)
        val lineHeight = maxOf(line?.height ?: 0, room)

        layout(width, nameHeight + lineHeight) {
            val nameTop = top + (nameHeight - nameText.height) / 2
            nameText.place(0, nameTop)
            amountText?.place(width - amountWidth, top + (nameHeight - amountText.height) / 2)
            if (isBeside) {
                emojisText?.place(nameEnd, nameTop + nameText.height - emojisText.height)
            } else {
                emojisText?.place(0, nameHeight + (room - emojisText.height) / 2)
            }
            line?.place(start, nameHeight)
        }
    }
}
