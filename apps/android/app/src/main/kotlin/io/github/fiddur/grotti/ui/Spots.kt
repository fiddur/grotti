package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.core.isSameSpot

private const val LONGEST_SPOT = 100
private const val SHORT_SPOT = 3

private val shape = RoundedCornerShape(10.dp)

/** Where in a place something is, as people have written it. */
@Composable
fun SpotMark(spot: String, modifier: Modifier = Modifier, isBig: Boolean = false) {
    val size = if (isBig) modifier.widthIn(min = 34.dp, max = 180.dp).heightIn(min = 34.dp) else modifier.widthIn(min = 24.dp)
    val isShort = spot.length <= SHORT_SPOT

    Box(
        size.background(colors.chip, RoundedCornerShape(if (isBig) 8.dp else 6.dp)).padding(horizontal = 6.dp, vertical = 1.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            spot,
            style = if (isBig && isShort) Type.heading else Type.group,
            color = colors.text,
            maxLines = if (isBig) 2 else 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
fun QuietButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, icon: ImageVector? = null) =
    TextButton(onClick, modifier.heightIn(min = 48.dp)) {
        icon?.let { Drawing(it, Modifier.padding(end = 8.dp), size = 20.dp) }
        Text(text, style = Type.strong, color = colors.link)
    }

@Composable
private fun OneSpot(spot: String, isChosen: Boolean, onChoose: () -> Unit) =
    Box(
        Modifier
            .widthIn(min = 60.dp)
            .clip(shape)
            .background(if (isChosen) colors.chip else colors.surface)
            .border(if (isChosen) CHOSEN else 1.dp, if (isChosen) colors.controlOn else colors.fieldBorder, shape)
            .selectable(isChosen, role = Role.RadioButton, onClick = onChoose)
            .heightIn(min = 48.dp)
            .padding(horizontal = 14.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(spot, style = Type.strong, textAlign = TextAlign.Center)
    }

/** What there is to choose between in one place. */
class SpotChoice(val place: String, val spots: List<String>, val spot: String, val onChoose: (String) -> Unit)

@Composable
private fun SpotSheet(choice: SpotChoice, text: String?, onClose: () -> Unit) = Sheet(onClose) {
    var other by rememberSaveable { mutableStateOf("") }
    val choose = { wanted: String ->
        if (wanted != choice.spot) choice.onChoose(wanted)
        onClose()
    }
    val chooseOther = {
        val written = other.trim()
        if (written.isNotEmpty()) choose(choice.spots.find { isSameSpot(it, written) } ?: written)
    }

    Column(
        Modifier.fillMaxWidth().imePadding().padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Column {
            Text(stringResource(R.string.where_in, choice.place), Modifier.semantics { heading() }, style = Type.heading)
            text?.let { Text(it, style = Type.small, color = colors.textSoft) }
        }
        if (choice.spots.isNotEmpty()) {
            FlowRow(
                Modifier.selectableGroup(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                choice.spots.forEach { spot -> OneSpot(spot, isSameSpot(spot, choice.spot)) { choose(spot) } }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Field(
                other,
                { other = it },
                Modifier.weight(1f),
                label = stringResource(R.string.somewhere_else_in, choice.place),
                placeholder = stringResource(R.string.write_where),
                longest = LONGEST_SPOT,
                onEnter = chooseOther,
            )
            PlainButton(stringResource(R.string.put_there), chooseOther, enabled = other.isNotBlank())
        }
        if (choice.spot.isNotEmpty()) QuietButton(stringResource(R.string.just_place, choice.place), { choose("") })
    }
}

/** Says where in a place [name] is, and leads to choosing it. As a [isMark] it is small, to stand beside the place. */
@Composable
fun SpotButton(name: String, choice: SpotChoice, modifier: Modifier = Modifier, text: String? = null, isMark: Boolean = false) {
    var isChoosing by rememberSaveable { mutableStateOf(false) }
    val spot = choice.spot
    val isKnown = spot.isNotEmpty()
    val asked = stringResource(R.string.where_in_it_is, choice.place, name)
    val line = colors.control
    val frame = when {
        isKnown && isMark -> Modifier
        isKnown -> Modifier.background(colors.surface).border(1.dp, colors.fieldBorder, shape)
        else -> Modifier.drawBehind { drawDashedFrame(line) }
    }

    Row(
        modifier
            .clip(shape)
            .then(frame)
            .clickable(role = Role.Button) { isChoosing = true }
            .semantics(mergeDescendants = true) { contentDescription = if (isKnown) "$asked: $spot" else asked }
            .heightIn(min = if (isMark) 48.dp else 56.dp)
            .padding(horizontal = if (isKnown && isMark) 4.dp else 14.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (isKnown && isMark) {
            SpotMark(spot, isBig = true)
        } else {
            Text(
                spot.ifEmpty { stringResource(R.string.where_exactly) },
                if (isMark) Modifier else Modifier.weight(1f),
                style = Type.strong,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Drawing(Icons.down, size = 20.dp)
    }
    if (isChoosing) SpotSheet(choice, text) { isChoosing = false }
}

private fun DrawScope.drawDashedFrame(color: Color) {
    val dash = 4.dp.toPx()

    drawRoundRect(
        color,
        cornerRadius = CornerRadius(10.dp.toPx()),
        style = Stroke(2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(dash, dash))),
    )
}

/** The same among other things to fill in, when others have said where in the place their things are. */
@Composable
fun SpotField(name: String, choice: SpotChoice) {
    if (choice.spots.isEmpty()) return

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(stringResource(R.string.where_in, choice.place), style = Type.small, color = colors.textSoft)
        SpotButton(name, choice, Modifier.fillMaxWidth())
    }
}
