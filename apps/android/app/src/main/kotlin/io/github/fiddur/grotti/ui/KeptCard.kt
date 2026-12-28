package io.github.fiddur.grotti.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Kept
import io.github.fiddur.grotti.core.DoneTo
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.deeds
import io.github.fiddur.grotti.core.isUsedUp
import io.github.fiddur.grotti.core.showQuantities
import java.time.Instant

/** Something that one removed and another changed, with what each of them did. [onOpen] is null when it is open. */
@Composable
fun KeptOnList(
    item: Item,
    kept: Kept,
    me: Author?,
    showing: Showing,
    now: Instant,
    onOpen: (() -> Unit)?,
    onChoose: (keep: Boolean) -> Unit,
) = KeptCard(
    kept,
    now,
    whoSees = stringResource(R.string.kept_everyone),
    tell = { textOf(it, item.name, me, showing) },
    title = onOpen?.let { { KeptTitle(item, showing, it) } },
    onChoose = onChoose,
)

@Composable
private fun KeptTitle(item: Item, showing: Showing, onOpen: () -> Unit) =
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(role = Role.Button, onClick = onOpen),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(stringResource(R.string.is_kept, item.name), Modifier.weight(1f), style = Type.heading)
        Text(showQuantities(item.total, showing), style = Type.strong)
        Drawing(Icons.next)
    }

/** The same for a list and the pantry. Without a [title] it says why it is there. */
@Composable
fun KeptCard(
    kept: Kept,
    now: Instant,
    whoSees: String,
    tell: @Composable (DoneTo) -> String,
    title: (@Composable () -> Unit)? = null,
    onChoose: (keep: Boolean) -> Unit,
) = Surface(
    Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(14.dp),
    color = colors.highlight,
    contentColor = colors.text,
) {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (title == null) Text(stringResource(R.string.kept_because), style = Type.strong) else title()
        kept.deeds().forEach { done ->
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Avatar(done.by, 30.dp)
                Column(Modifier.weight(1f)) {
                    Text(momentText(done.at, now), style = Type.small, color = colors.textSoft)
                    Text(tell(done))
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MainButton(stringResource(R.string.keep_it), { onChoose(true) }, Modifier.weight(1f))
            PlainButton(stringResource(if (kept.isUsedUp) R.string.it_is_used_up else R.string.remove_it), { onChoose(false) }, Modifier.weight(1f).heightIn(min = 54.dp))
        }
        Text(whoSees, style = Type.small, color = colors.textSoft)
    }
}
