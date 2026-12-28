package io.github.fiddur.grotti.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleStartEffect
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Comment
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.core.Figures
import io.github.fiddur.grotti.core.InPantry
import io.github.fiddur.grotti.core.Lists
import io.github.fiddur.grotti.core.Naming
import io.github.fiddur.grotti.core.NewDetails
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.addedByDoer
import io.github.fiddur.grotti.core.adderOn
import io.github.fiddur.grotti.core.figures
import io.github.fiddur.grotti.core.naming
import io.github.fiddur.grotti.core.readQuantity
import io.github.fiddur.grotti.core.reasons
import io.github.fiddur.grotti.core.showQuantities
import java.time.Instant

@Composable
fun ItemScreen(
    account: Account,
    listId: String,
    itemId: String,
    onDetails: () -> Unit,
    onMerge: () -> Unit,
    onThing: (thingId: String) -> Unit,
    onBack: () -> Unit,
) {
    val found by account.here(listId) { open(listId) }
    val open = found ?: return
    val shown = open.shown
    val item = shown?.item(itemId)
    val make = making(account)
    var isRemoved by rememberSaveable { mutableStateOf(false) }
    val leaveWith = { change: Lists.() -> Unit ->
        isRemoved = true
        make(change)
        onBack()
    }

    if (shown == null || item == null) {
        FullPage {
            PageHeader(shown?.list?.name ?: stringResource(R.string.lists), "", onBack)
            if (!isRemoved) Said(stringResource(if (shown == null) R.string.list_gone else R.string.item_gone))
        }
        return
    }

    val showing = showing(open.household?.measures)
    val now = nowFor(item)
    val kept = item.kept

    FullPage(bottom = { NewComment { text -> make { comment(listId, item.id, text) } } }) {
        PageHeader(item.name, whereIs(shown, item, open.me), onBack) {
            IconAction(
                Icons.trash,
                stringResource(R.string.remove_item, item.name),
                { leaveWith { remove(listId, item.id) } },
            )
        }
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (kept != null) {
                KeptOnList(item, kept, open.me, showing, now, onOpen = null) { keep ->
                    if (keep) make { resolveKept(item.id, true) } else leaveWith { resolveKept(item.id, false) }
                }
            }
            Amount(item, showing, make)
            item.figures(open.things)?.let { WhatIsNeeded(it, item.reasons, showing, onThing) }
            PlainButton(stringResource(R.string.name_and_section), onDetails)
            PlainButton(stringResource(R.string.merge), onMerge)
            Parts(item, open.me, showing)
            Comments(item.comments, stringResource(R.string.no_comments), open.me, now) { make { deleteComment(it) } }
        }
    }
}

@Composable
private fun whereIs(shown: ShownList, item: Item, me: Author?): String {
    val section = shown.sections.find { it.id == item.sectionId }?.name ?: stringResource(R.string.without_section)

    val adder = item.adderOn(shown.list)

    return if (adder.isMe(me)) {
        stringResource(R.string.item_where_you, section)
    } else {
        stringResource(R.string.item_where, section, nameOf(adder))
    }
}

@Composable
private fun Amount(item: Item, showing: Showing, make: Make) {
    val held = holdingAmount(showQuantities(item.total, showing)) { amount ->
        // Something that has just been removed would come back by this.
        make { if (list(item.listId)?.item(item.id) != null) setAmount(item.listId, item.id, amount) }
    }

    AmountField(held, stringResource(R.string.amount))
}

@Composable
private fun WhatIsNeeded(figures: Figures, reasons: List<String>, showing: Showing, onThing: (thingId: String) -> Unit) =
    Column {
        val home = figures.home
        Text(textOf(figures, reasons, showing), color = colors.textSoft)
        if (home is InPantry.There && home.isNotCounted) {
            TextAction(stringResource(R.string.count_first), { onThing(home.thingId) })
        }
    }

@Composable
private fun Parts(item: Item, me: Author?, showing: Showing) {
    val parts = item.parts
    if (parts.size < 2 && parts.all { it.label == null }) return

    Column {
        GroupName(stringResource(R.string.added_from))
        Rows(parts.map { part -> { Part(part, me, showing) } })
    }
}

@Composable
private fun Part(part: ItemPart, me: Author?, showing: Showing) {
    val pages = pages()
    val url = part.url
    val by = part.addedByDoer
    val name = part.label ?: when {
        part.kind != ItemPartKind.TOTAL -> whoIs(by, me)
        by.isMe(me) -> stringResource(R.string.written_by_you)
        else -> stringResource(R.string.written_by, nameOf(by))
    }
    val amount = part.amount?.let { showQuantities(listOf(Quantity(it, part.unit)), showing) }

    Row(
        Modifier
            .fillMaxWidth()
            .then(if (url == null) Modifier else Modifier.clickable(role = Role.Button) { pages.open(url) })
            .heightIn(min = 48.dp)
            .padding(horizontal = 16.dp, vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        when {
            part.label == null -> Avatar(by, 28.dp)
            part.kind == ItemPartKind.NEED -> Drawing(Icons.link)
            else -> Drawing(Icons.recipes)
        }
        Column(Modifier.weight(1f)) {
            Text(name, color = if (url == null) colors.text else colors.link)
            if (pages.isMissing) Problem(stringResource(R.string.no_browser))
        }
        Text(
            amount ?: stringResource(R.string.without_amount),
            style = if (amount == null) Type.body else Type.strong,
            color = if (amount == null) colors.textSoft else colors.text,
            textAlign = TextAlign.End,
        )
    }
}

@Composable
fun DetailsScreen(account: Account, listId: String, itemId: String, onBack: () -> Unit) {
    val found by account.here(listId) { open(listId) }
    val open = found ?: return
    val shown = open.shown
    val item = shown?.item(itemId)
    val make = making(account)

    FullPage {
        PageHeader(stringResource(R.string.name_and_section), item?.name.orEmpty(), onBack)
        if (shown == null || item == null) {
            Said(stringResource(if (shown == null) R.string.list_gone else R.string.item_gone))
        } else {
            Details(shown, item, { name -> open.things?.naming(shown.list, item, name) }) { change, remembered ->
                make {
                    remembered?.let(pantry::remember)
                    change?.let { update(listId, item.id, it) }
                }
                onBack()
            }
        }
    }
}

private const val NO_SECTION = ""

/** Only what was changed here is sent, so that it does not undo what others change meanwhile. */
@Composable
private fun Details(
    shown: ShownList,
    item: Item,
    namingOf: (name: String) -> Naming?,
    onSave: (NewDetails?, remembered: Naming?) -> Unit,
) {
    val nameBefore = rememberSaveable { item.name }
    val sectionBefore = rememberSaveable { item.sectionId ?: NO_SECTION }
    var name by rememberSaveable { mutableStateOf(nameBefore) }
    var section by rememberSaveable { mutableStateOf(sectionBefore) }
    var remembers by rememberSaveable { mutableStateOf<Boolean?>(null) }
    val naming = namingOf(name)
    val isRemembered = remembers ?: naming?.isFirst ?: false
    val save = {
        val newName = name.trim().takeIf { it != nameBefore }
        val newSection = section.takeIf { it != sectionBefore }
        if (name.isNotBlank()) {
            onSave(
                if (newName == null && newSection == null) null else NewDetails(newName, newSection),
                naming.takeIf { isRemembered },
            )
        }
    }
    val sections = remember(shown.sections) { shown.sections.map { it.id to it.name } }

    Column(
        Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Field(name, { name = it }, Modifier.fillMaxWidth(), label = stringResource(R.string.name), onEnter = save)
        if (naming != null) {
            Rows(
                listOf {
                    Toggle(
                        stringResource(R.string.remember_name_in, languageName(naming.lang)),
                        stringResource(R.string.remember_name_in_text, naming.thing.name),
                        isRemembered,
                    ) { remembers = it }
                },
            )
        }
        Choice(
            stringResource(R.string.section),
            listOf(NO_SECTION to stringResource(R.string.no_section)) + sections,
            section,
            onChoose = { section = it },
        )
        MainButton(stringResource(R.string.save), save, Modifier.fillMaxWidth(), enabled = name.isNotBlank())
    }
}
