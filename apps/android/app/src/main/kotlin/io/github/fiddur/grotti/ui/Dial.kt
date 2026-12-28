package io.github.fiddur.grotti.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.R

private const val TOP = -90f
private const val ROUND = 360f
private const val PART_OF_A_STEP = 0.8f

/** With more steps than this the gaps would be all there is to see. */
private const val MOST_STEPS = 40

private fun DrawScope.arc(color: Color, from: Float, sweep: Float) {
    val width = size.minDimension * 9 / 64
    val inside = size.minDimension * 52 / 64
    val corner = Offset((size.width - inside) / 2, (size.height - inside) / 2)

    drawArc(color, TOP + from, sweep, useCenter = false, topLeft = corner, size = Size(inside, inside), style = Stroke(width))
}

/** One step for each thing on the list, with the ticked ones filled in, and how many are left in the middle. */
@Composable
fun Dial(left: Int, ticked: Int, modifier: Modifier = Modifier, rest: Color = colors.dial) {
    val all = left + ticked
    val about = stringResource(R.string.ticked_of, ticked, all)
    val done = colors.accent

    Box(
        modifier.size(56.dp).clearAndSetSemantics { contentDescription = about },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.fillMaxSize()) {
            if (all in 1..MOST_STEPS) {
                val step = ROUND / all
                repeat(all) { at -> arc(if (at < ticked) done else rest, step * at, step * PART_OF_A_STEP) }
            } else {
                arc(rest, 0f, ROUND)
                if (all > 0) arc(done, 0f, ROUND * ticked / all)
            }
        }
        Text("$left", style = Type.dial)
    }
}
