package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.core.SUGGESTED_EMOJIS
import io.github.fiddur.grotti.core.emojiWritten

private const val LONGEST_WRITTEN = 80

private val shape = RoundedCornerShape(10.dp)

/** A name with its emoji before it, which is only seen. */
@Composable
fun WithEmoji(emoji: String?, modifier: Modifier = Modifier, name: @Composable () -> Unit) =
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        if (emoji != null) Text(emoji, Modifier.clearAndSetSemantics {}, style = Type.body, maxLines = 1)
        name()
    }

@Composable
fun EmojiChoice(emoji: String?, onChoose: (String?) -> Unit) {
    val other = emoji?.takeIf { it !in SUGGESTED_EMOJIS }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.emoji), style = Type.strong)
        FlowRow(
            Modifier.selectableGroup(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            (listOf(null) + SUGGESTED_EMOJIS).forEach { one ->
                val isChosen = one == emoji
                Box(
                    Modifier
                        .clip(shape)
                        .background(if (isChosen) colors.chip else colors.surface)
                        .border(if (isChosen) CHOSEN else 1.dp, if (isChosen) colors.controlOn else colors.line, shape)
                        .selectable(isChosen, role = Role.RadioButton) { onChoose(one) }
                        .sizeIn(minWidth = 50.dp, minHeight = 50.dp)
                        .padding(horizontal = if (one == null) 14.dp else 4.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    if (one == null) {
                        Text(stringResource(R.string.no_emoji), style = Type.strong)
                    } else {
                        Text(one, style = Type.title.copy(fontSize = 21.sp), maxLines = 1)
                    }
                }
            }
        }
        Field(
            other.orEmpty(),
            { text -> emojiWritten(text, other).let { if (it != other) onChoose(it) } },
            Modifier.widthIn(max = 200.dp),
            label = stringResource(R.string.other_emoji),
            longest = LONGEST_WRITTEN,
            onEnter = {},
        )
        Hint(stringResource(R.string.emoji_text))
    }
}
