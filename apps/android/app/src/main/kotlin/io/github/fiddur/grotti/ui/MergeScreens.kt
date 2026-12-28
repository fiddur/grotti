package io.github.fiddur.grotti.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.MergeItemsInput
import io.github.fiddur.grotti.api.models.MergeThingsInput
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.AtHome
import io.github.fiddur.grotti.core.MOST_WITHOUT_SEARCH
import io.github.fiddur.grotti.core.Merged
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ToMerge
import io.github.fiddur.grotti.core.alike
import io.github.fiddur.grotti.core.canRemember
import io.github.fiddur.grotti.core.inTotal
import io.github.fiddur.grotti.core.inTotalWith
import io.github.fiddur.grotti.core.leftWith
import io.github.fiddur.grotti.core.mergeable
import io.github.fiddur.grotti.core.nameKey
import io.github.fiddur.grotti.core.namesBeside
import io.github.fiddur.grotti.core.showQuantities
import io.github.fiddur.grotti.core.toMerge

/** What can be merged with [one], how it is told, and what they become. An id is always one of [all]. */
private class ToChoose<One>(
    val one: One,
    val all: List<One>,
    val toMerge: (One) -> ToMerge,
    val textOf: @Composable (One) -> String,
    val amountWith: @Composable (One) -> String,
    val canRemember: (One) -> Boolean = { false },
    val merge: suspend Grotti.(Merged) -> Unit,
)

@Composable
fun MergeItemScreen(account: Account, listId: String, itemId: String, onBack: () -> Unit) {
    val found by account.here(listId) { open(listId) }
    val open = found ?: return
    val shown = open.shown
    val item = shown?.item(itemId)
    val showing = showing(open.household?.measures)

    if (shown == null || item == null) {
        ScrolledPage(stringResource(R.string.merge), onBack) {
            Intro(stringResource(if (shown == null) R.string.list_gone else R.string.item_gone))
        }
        return
    }

    Merging(
        account,
        ToChoose(
            item,
            shown.mergeable(item),
            Item::toMerge,
            textOf = { other ->
                val section = shown.sections.find { it.id == other.sectionId }?.name.orEmpty()
                listOf(showQuantities(other.toBuy, showing), section).filter { it.isNotEmpty() }.joinToString()
            },
            amountWith = { showQuantities(item.leftWith(it), showing) },
            canRemember = { open.things?.canRemember(item, it) == true },
        ) { items.mergeItems(listId, it.keptId, MergeItemsInput(it.otherId, it.remembers)) },
        onBack,
    )
}

@Composable
private fun known(atHome: AtHome, showing: Showing): String =
    if (atHome.level == StockLevel.NOT_COUNTED) "" else textOf(atHome, showing)

@Composable
fun MergeThingScreen(account: Account, thingId: String, onBack: () -> Unit) {
    val found by account.here(thingId) { lists.pantry.with(thingId) }
    val shown = found ?: return
    val thing = shown.thing(thingId)
    val showing = showing(shown.household.measures)

    if (thing == null) {
        ScrolledPage(stringResource(R.string.merge), onBack) {
            Intro(stringResource(R.string.thing_gone, shown.gone(thingId)?.name.orEmpty()))
        }
        return
    }

    Merging(
        account,
        ToChoose(
            thing,
            shown.things,
            Thing::toMerge,
            textOf = { other ->
                listOf(known(other.inTotal(), showing), other.namesBeside.joinToString()).filter { it.isNotEmpty() }.joinToString()
            },
            amountWith = { known(thing.inTotalWith(it), showing) },
        ) { pantry.mergeThings(it.keptId, MergeThingsInput(it.otherId)) },
        onBack,
    )
}

/** First which other one, and then what they become. Going back leads to the first again. */
@Composable
private fun <One> Merging(account: Account, choose: ToChoose<One>, onBack: () -> Unit) {
    var chosenId by rememberSaveable { mutableStateOf<String?>(null) }
    val chosen = choose.all.find { choose.toMerge(it).id == chosenId }
    val chooseAnother = { chosenId = null }

    BackHandler(enabled = chosen != null, onBack = chooseAnother)
    if (chosen == null) {
        Candidates(choose, onBack) { chosenId = it }
    } else {
        Outcome(account, choose, chosen, chooseAnother, onDone = onBack)
    }
}

@Composable
private fun <One> Candidates(choose: ToChoose<One>, onBack: () -> Unit, onChosen: (id: String) -> Unit) = FullPage {
    var search by rememberSaveable { mutableStateOf("") }
    val focus = LocalFocusManager.current
    val one = choose.toMerge(choose.one)
    val byId = remember(choose.all) { choose.all.associateBy { choose.toMerge(it).id } }
    val found = remember(byId, one, search) { alike(byId.values.map(choose.toMerge), one, search) }

    PageHeader(stringResource(R.string.merge_title, one.name), stringResource(R.string.merge_which), onBack)
    LazyColumn {
        if (choose.all.size > MOST_WITHOUT_SEARCH + 1) {
            item(key = "search") {
                Field(
                    search,
                    { search = it },
                    wide.padding(bottom = 12.dp),
                    label = stringResource(R.string.merge_search),
                    enterKey = ImeAction.Search,
                    onEnter = { focus.clearFocus() },
                )
            }
        }
        if (found.isEmpty()) {
            item(key = "nothing") {
                Text(
                    stringResource(if (search.isBlank()) R.string.merge_alone else R.string.merge_none),
                    wide,
                    color = colors.textSoft,
                )
            }
        }
        itemsIndexed(found, key = { _, other -> "one ${other.id}" }) { at, other ->
            InCard(at == 0, at == found.lastIndex, wide) {
                Candidate(other.name, byId[other.id]?.let { choose.textOf(it) }.orEmpty()) { onChosen(other.id) }
            }
        }
        item(key = "end") { Column(Modifier.padding(bottom = 24.dp)) {} }
    }
}

@Composable
private fun Candidate(name: String, text: String, onChosen: () -> Unit) = Column(
    Modifier
        .fillMaxWidth()
        .clickable(role = Role.Button, onClick = onChosen)
        .heightIn(min = 56.dp)
        .padding(horizontal = 16.dp, vertical = 8.dp),
    verticalArrangement = Arrangement.Center,
) {
    Text(name, style = Type.strong)
    if (text.isNotEmpty()) Text(text, style = Type.small, color = colors.textSoft)
}

@Composable
private fun <One> Outcome(account: Account, choose: ToChoose<One>, chosen: One, onAnother: () -> Unit, onDone: () -> Unit) {
    val one = choose.toMerge(choose.one)
    val other = choose.toMerge(chosen)
    var keptId by rememberSaveable { mutableStateOf(one.id) }
    var remembers by rememberSaveable { mutableStateOf(true) }
    val merging = asking<Unit>(account, mapOf(RefusalCode.NOT_FOUND to R.string.merge_gone)) { onDone() }
    val (kept, gone) = if (keptId == other.id) other to one else one to other
    val canRemember = choose.canRemember(chosen)
    val amount = choose.amountWith(chosen)
    val text = mapOf(one.id to choose.textOf(choose.one), other.id to choose.textOf(chosen))

    ScrolledPage(stringResource(R.string.merge_title, one.name), onAnother) {
        if (nameKey(one.name) != nameKey(other.name)) {
            Choice(
                stringResource(R.string.merge_which_name),
                listOf(one, other).map { it.id to it.name },
                kept.id,
                below = text.filterValues { it.isNotEmpty() },
            ) { keptId = it }
        }
        if (canRemember) {
            Rows(
                listOf {
                    Toggle(
                        stringResource(R.string.merge_remember),
                        stringResource(R.string.merge_remember_text, gone.name),
                        remembers,
                    ) { remembers = it }
                },
            )
        }
        Column(Modifier.padding(horizontal = 4.dp)) {
            Text(
                if (amount.isEmpty()) {
                    stringResource(R.string.merge_becomes_plain, kept.name)
                } else {
                    stringResource(R.string.merge_becomes, kept.name, amount)
                },
                style = Type.strong,
            )
            Text(stringResource(R.string.merge_no_undo), color = colors.textSoft)
        }
        merging.problem?.let { Problem(it) }
        NeedsConnection(account)
        MainButton(
            stringResource(R.string.merge_do),
            { merging.ask { choose.merge(this, Merged(kept.id, gone.id, remembers && canRemember)) } },
            Modifier.fillMaxWidth(),
            enabled = isOn(account) && !merging.isBusy,
        )
        PlainButton(stringResource(R.string.merge_back), onAnother, Modifier.fillMaxWidth(), enabled = !merging.isBusy)
    }
}
