package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.core.ChosenRow
import io.github.fiddur.grotti.core.ChosenRows
import io.github.fiddur.grotti.core.Goes
import io.github.fiddur.grotti.core.RowKeys
import io.github.fiddur.grotti.core.RowToPut
import io.github.fiddur.grotti.core.SameOrder
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.ShownPantry
import io.github.fiddur.grotti.core.atHome
import io.github.fiddur.grotti.core.clearable
import io.github.fiddur.grotti.core.isAtHome
import io.github.fiddur.grotti.core.merge.isThere
import io.github.fiddur.grotti.core.selected
import io.github.fiddur.grotti.core.showQuantities
import io.github.fiddur.grotti.core.spotIn
import io.github.fiddur.grotti.core.stockAt
import io.github.fiddur.grotti.core.toPutAway
import kotlinx.coroutines.launch

private data class Shopping(val list: ShownList?, val pantry: ShownPantry?)

/** Puts away what is ticked off, or only what was selected when there are [itemIds]. */
@Composable
fun PutAwayScreen(account: Account, listId: String, itemIds: List<String>, onBack: () -> Unit) {
    val found by account.here(listId) {
        val list = lists.list(listId)

        Shopping(list, list?.list?.householdId?.let { lists.pantry.of(it) })
    }
    val (list, pantry) = found ?: return
    val hasSelected = itemIds.isNotEmpty()
    val items = remember(list) { if (hasSelected) list?.items.orEmpty().selected(itemIds) else list?.clearable.orEmpty() }

    when {
        list == null -> Nothing(stringResource(R.string.list_gone_or_hidden), onBack)

        pantry == null || !list.hasRead ->
            Nothing(if (list.list.householdId == null) stringResource(R.string.put_away_not_here) else readingText(account), onBack)

        items.isEmpty() ->
            Nothing(stringResource(if (hasSelected) R.string.put_away_gone else R.string.put_away_nothing, list.list.name), onBack)

        else -> Putting(list, items, pantry, making(account), canClear = !hasSelected, onBack)
    }
}

@Composable
private fun Nothing(text: String, onBack: () -> Unit) =
    ScrolledPage(stringResource(R.string.put_away), onBack) {
        Intro(text)
        PlainButton(stringResource(R.string.back_to_list), onBack, Modifier.fillMaxWidth())
    }

@Composable
private fun Putting(
    shown: ShownList,
    all: List<Item>,
    pantry: ShownPantry,
    make: Make,
    canClear: Boolean,
    onDone: () -> Unit,
) {
    val listId = shown.list.id
    val showing = showing(pantry.household.measures)
    val order = remember { SameOrder<Item> { listOf(it.id) + it.alsoIds } }
    val items = remember(all) { order.of(all) }
    val scroll = rememberLazyListState()
    val scope = rememberCoroutineScope()
    var chosen by rememberSaveable { mutableStateOf(ChosenRows()) }
    var isChecked by rememberSaveable { mutableStateOf(false) }
    val rows = remember(items, pantry, chosen, showing) { pantry.toPutAway(items, chosen, showing) }
    val kept = rows.count { it.isKept }
    val known = remember { RowKeys() }
    val keys = remember(items) { known.of(items.map { listOf(it.id) + it.alsoIds }) }
    val putAll: () -> Unit = {
        val wrong = rows.indexOfFirst { it.isWrong }
        isChecked = true
        if (wrong == -1) {
            make { this.pantry.putAway(pantry.household.id, listId, rows.map { it.ready() }) }
            onDone()
        } else {
            scope.launch { scroll.animateScrollToItem(wrong + 1) }
        }
    }

    FullPage(
        bottom = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                MainButton(
                    if (kept == 0) stringResource(R.string.take_off_list) else pluralStringResource(R.plurals.put_in, kept, kept),
                    putAll,
                    Modifier.fillMaxWidth(),
                )
                if (canClear) {
                    PlainButton(
                        stringResource(R.string.just_clear),
                        {
                            make { clear(listId, items.map { it.id }) }
                            onDone()
                        },
                        Modifier.fillMaxWidth(),
                    )
                }
            }
        },
    ) {
        PageHeader(stringResource(R.string.put_away), shown.list.name, onDone)
        LazyColumn(
            Modifier.missingWhatJustMoved(scroll, keys),
            state = scroll,
            contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 24.dp),
        ) {
            item(key = "about") {
                Text(
                    pluralStringResource(R.plurals.put_away_text, rows.size, rows.size, shown.list.name),
                    Modifier.padding(start = 4.dp, end = 4.dp, bottom = 12.dp),
                    color = colors.textSoft,
                )
            }
            itemsIndexed(rows, key = { at, _ -> keys[at] }) { at, row ->
                InCard(at == 0, at == rows.lastIndex) {
                    ToPut(row, pantry, showing, isChecked && row.isWrong) { chosen = chosen.with(row.item, it) }
                }
            }
        }
    }
}

@Composable
private fun about(row: RowToPut, pantry: ShownPantry, showing: Showing): String {
    val goes = row.goes
    val there = if (goes is Goes.In) row.thing?.stockAt(goes.placeId)?.takeIf { it.isThere } else null
    val needed = showQuantities(row.item.total, showing)
    val isTold = needed.isNotEmpty() && (row.isForSomething || needed != row.text.trim())

    return listOfNotNull(
        if (isTold) stringResource(R.string.needed, needed) else null,
        there?.let {
            val howMuch = textOf(it.atHome, showing)
            if (it.isAtHome) stringResource(R.string.there_already, howMuch) else howMuch
        },
        if (row.thing == null && row.isKept) stringResource(R.string.new_in_pantry) else null,
    ).joinToString(". ")
}

@Composable
private fun ToPut(row: RowToPut, pantry: ShownPantry, showing: Showing, isWrong: Boolean, onChoose: (ChosenRow) -> Unit) =
    Column(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        val focus = LocalFocusManager.current
        val name = row.item.name
        val about = about(row, pantry, showing)
        val amountOf = stringResource(R.string.amount_of, name)
        val places = placesToChoose(pantry).map { (id, place) -> Goes.In(id) to place }
        val goes = row.goes
        val placeId = (goes as? Goes.In)?.placeId
        val spot = (goes as? Goes.In)?.spot ?: row.thing?.spotIn(placeId).orEmpty()
        val choice = spotChoice(pantry, placeId, spot) { onChoose(ChosenRow(goes = Goes.In(placeId, it))) }
        val options: List<Pair<Goes, String>> = places + (Goes.NotKept to stringResource(R.string.not_in_pantry))

        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).heightIn(min = 48.dp), verticalArrangement = Arrangement.Center) {
                Text(name, style = Type.strong)
                if (about.isNotEmpty()) Text(about, style = Type.small, color = colors.textSoft)
            }
            if (row.isKept) {
                Field(
                    row.text,
                    { onChoose(ChosenRow(text = it)) },
                    Modifier.width(128.dp).semantics { contentDescription = amountOf },
                    placeholder = stringResource(R.string.amount),
                    longest = LONGEST_AMOUNTS,
                    isWrong = isWrong,
                    onEnter = { focus.clearFocus() },
                )
            }
        }
        if (isWrong) Problem(stringResource(R.string.amount_wrong))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Select(
                stringResource(R.string.where_to_put, name),
                options,
                if (goes is Goes.In) Goes.In(placeId) else goes,
                Modifier.weight(1f),
                isLabelShown = false,
            ) { onChoose(ChosenRow(goes = it)) }
            if (choice.spots.isNotEmpty()) SpotButton(name, choice, Modifier.width(128.dp))
        }
    }

private const val LONGEST_AMOUNTS = 80
