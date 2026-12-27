package io.github.fiddur.grotti.ui

import android.database.SQLException
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.Measures
import io.github.fiddur.grotti.core.AboutList
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.aboutFor
import io.github.fiddur.grotti.core.showQuantities
import io.github.fiddur.grotti.core.sorted
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class OpenList(
    val shown: ShownList?,
    val about: AboutList,
    val hasRead: Boolean,
    val measures: Measures,
)

private fun Account.open(id: String): OpenList {
    val shown = lists.list(id)
    val home = copy.households().find { it.id == shown?.list?.householdId }

    val about = shown?.list?.aboutFor(copy.person?.id) ?: AboutList.Nothing

    return OpenList(shown, about, copy.hasRead(id), home?.measures ?: Measures.KITCHEN)
}

@Composable
fun ListScreen(account: Account, listId: String, onBack: () -> Unit) {
    val found by account.here(listId) { open(listId) }
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val (shown, about, hasRead, measures) = found ?: return
    val scope = rememberCoroutineScope()
    var isFull by remember { mutableStateOf(false) }
    val showing = Showing(if (stringResource(R.string.news_language) == "sv") Lang.SV else Lang.EN, measures)
    val tick = { item: Item, isTicked: Boolean ->
        scope.launch {
            isFull = !withContext(Dispatchers.IO) { account.tick(listId, item.id, isTicked) }
            account.live.knock()
        }
        Unit
    }

    Column(Modifier.fillMaxSize().safeDrawingPadding(), horizontalAlignment = Alignment.CenterHorizontally) {
        Column(Modifier.widthIn(max = 720.dp).fillMaxSize()) {
            PageHeader(
                shown?.list?.name ?: stringResource(R.string.lists),
                textOf(about).orEmpty(),
                onBack,
            )
            if (isFull) Box(Modifier.padding(horizontal = 20.dp)) { Problem(stringResource(R.string.not_saved)) }
            when {
                shown == null -> Said(stringResource(R.string.list_gone))
                !hasRead -> Said(readingText(contact))
                shown.items.isEmpty() -> Said(stringResource(R.string.list_empty))
                else -> Items(shown, showing, tick)
            }
        }
    }
}

private fun Account.tick(listId: String, itemId: String, isTicked: Boolean): Boolean = try {
    if (isTicked) lists.tick(listId, itemId) else lists.untick(listId, itemId)
    true
} catch (_: SQLException) {
    false
}

@Composable
private fun Said(text: String) = Text(text, Modifier.padding(horizontal = 20.dp, vertical = 12.dp), color = colors.textSoft)

@Composable
private fun Items(shown: ShownList, showing: Showing, onTick: (Item, Boolean) -> Unit) {
    val sorted = remember(shown) { shown.sorted() }
    val others = stringResource(R.string.other_things)
    val enough = stringResource(R.string.enough_at_home)
    val done = stringResource(R.string.ticked)

    val place = rememberLazyListState()
    var last by remember { mutableStateOf(sorted) }
    if (last != sorted) {
        SideEffect {
            last = sorted
            place.requestScrollToItem(place.firstVisibleItemIndex, place.firstVisibleItemScrollOffset)
        }
    }

    LazyColumn(state = place, contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)) {
        sorted.left.forEach { (section, items) ->
            group(section?.name ?: others.takeIf { sorted.left.size > 1 }, items, showing, onTick)
        }
        group(enough, sorted.enough, showing, onTick)
        group(done, sorted.ticked, showing, onTick)
    }
}

private fun LazyListScope.group(name: String?, all: List<Item>, showing: Showing, onTick: (Item, Boolean) -> Unit) {
    if (all.isEmpty()) return
    if (name != null) {
        item {
            Text(
                name,
                Modifier.padding(start = 4.dp, top = 16.dp, bottom = 6.dp).semantics { heading() },
                style = Type.group,
                color = colors.textSoft,
            )
        }
    }
    items(all, key = { it.id }) { ItemRow(it, showing, onTick) }
}

@Composable
private fun ItemRow(item: Item, showing: Showing, onTick: (Item, Boolean) -> Unit) {
    val isTicked = item.ticks.isNotEmpty()
    val amount = showQuantities(if (isTicked || item.enough) item.total else item.toBuy, showing)
    val color = if (isTicked) colors.textSoft else colors.text

    Column {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .toggleable(isTicked, role = Role.Checkbox, onValueChange = { onTick(item, it) })
                .padding(horizontal = 4.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Tick(isTicked)
            Text(
                item.name,
                Modifier.weight(1f),
                color = color,
                style = if (isTicked) Type.body.copy(textDecoration = TextDecoration.LineThrough) else Type.strong,
            )
            if (amount.isNotEmpty()) Text(amount, color = colors.textSoft)
        }
        HorizontalDivider(color = colors.line)
    }
}

@Composable
private fun Tick(isTicked: Boolean) {
    val round = Modifier.size(28.dp)

    if (isTicked) {
        Box(round.background(colors.controlOn, CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.check, contentDescription = null, Modifier.size(18.dp), tint = colors.onPerson)
        }
    } else {
        Box(round.border(2.dp, colors.control, CircleShape))
    }
}
