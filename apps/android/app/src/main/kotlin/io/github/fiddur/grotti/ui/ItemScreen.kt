package io.github.fiddur.grotti.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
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
import io.github.fiddur.grotti.core.NameWritten
import io.github.fiddur.grotti.core.Naming
import io.github.fiddur.grotti.core.NewDetails
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.addedByDoer
import io.github.fiddur.grotti.core.adderOn
import io.github.fiddur.grotti.core.countWith
import io.github.fiddur.grotti.core.figures
import io.github.fiddur.grotti.core.intoNewSection
import io.github.fiddur.grotti.core.intoSection
import io.github.fiddur.grotti.core.isNamedAsIca
import io.github.fiddur.grotti.core.isPutOff
import io.github.fiddur.grotti.core.language
import io.github.fiddur.grotti.core.lastPutOff
import io.github.fiddur.grotti.core.naming
import io.github.fiddur.grotti.core.readQuantity
import io.github.fiddur.grotti.core.reasons
import io.github.fiddur.grotti.core.section
import io.github.fiddur.grotti.core.showQuantities
import io.github.fiddur.grotti.core.turnLabel
import java.time.Instant

@Composable
fun ItemScreen(
    account: Account,
    listId: String,
    itemId: String,
    onSection: () -> Unit,
    onMerge: () -> Unit,
    onThing: (thingId: String) -> Unit,
    onBack: () -> Unit,
) {
    val found by account.opened(listId)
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
            if (!isRemoved) Said(stringResource(if (shown == null) R.string.list_gone_or_hidden else R.string.item_gone))
        }
        return
    }

    val showing = showing(open.household?.measures)
    val now = nowFor(item)
    val kept = item.kept
    val beganAt = open.beganAt

    FullPage(Modifier.touchesShopping(account, listId, beganAt), bottom = { NewComment { text -> make { comment(listId, item.id, text) } } }) {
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
            val couldWait = remember(item.id) { booleanArrayOf(false) }
            if (item.canWait) couldWait[0] = true
            if (beganAt != null && couldWait[0]) {
                val isAway = item.isPutOff(beganAt)
                val by = item.ticks.firstOrNull()?.let { tickedBy(it, open.me, now) }
                    ?: item.lastPutOff?.let { putOffBy(it, open.me, now) }
                val leaveAfter = { change: Lists.() -> Unit ->
                    make(change)
                    onBack()
                }
                NextTimeOrNow(
                    by,
                    isAway,
                    item.canWait,
                    onNextTime = { leaveAfter { if (isAway) bringBack(listId, item.id) else putOff(listId, item.id) } },
                    onTick = { leaveAfter { tick(listId, item.id) } },
                )
            }
            Name(
                item,
                { name -> open.things?.naming(shown.list, item, name) },
                goods = { name, onPick -> if (shown.list.isNamedAsIca) Goods(account, name, onPick) },
                make,
            )
            Amount(item, showing, make)
            item.figures(open.things)?.let { WhatIsNeeded(it, item.reasons, showing, onThing) }
            ToSection(item, shown, isInStore = beganAt != null && shown.sections.isNotEmpty(), onSection)
            Labels(item, shown, make)
            PlainButton(stringResource(R.string.merge), onMerge)
            Parts(item, open.me, showing)
            Comments(item.comments, stringResource(R.string.no_comments), open.me, now) { make { deleteComment(it) } }
        }
    }
}

/** When somebody else gives it a section meanwhile, what is under it stays where it is. */
@Composable
private fun ToSection(item: Item, shown: ShownList, isInStore: Boolean, onSection: () -> Unit) {
    val hasNone = item.sectionId?.let(shown::section) == null
    val hadNone = remember(item.id) { hasNone }

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PlainButton(stringResource(if (isInStore && hasNone) R.string.set_section else R.string.section), onSection)
        if (isInStore && (hadNone || hasNone)) {
            Text(
                stringResource(R.string.set_section_text),
                if (hasNone) Modifier else Modifier.onlyRoom(),
                style = Type.small,
                color = colors.textSoft,
            )
        }
    }
}

@Composable
private fun Labels(item: Item, shown: ShownList, make: Make) {
    if (shown.labels.isEmpty()) return

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.labels), Modifier.semantics { heading() }, style = Type.group)
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            shownLabels(shown).forEach { label ->
                key(label.id) {
                    ChipToTurn(label.name, label.emoji, listOf(item).countWith(label) > 0) {
                        make { turnLabel(listOf(item), label) }
                    }
                }
            }
        }
    }
}

@Composable
private fun whereIs(shown: ShownList, item: Item, me: Author?): String {
    val section = shownSections(shown.sections, shown.list.language).find { it.id == item.sectionId }?.name ?: stringResource(R.string.without_section)

    val adder = item.adderOn(shown.list)

    return if (adder.isMe(me)) {
        stringResource(R.string.item_where_you, section)
    } else {
        stringResource(R.string.item_where, section, nameOf(adder))
    }
}

/**
 * What is written is saved when someone is done with it, also by leaving the page. On a list in a language, the pantry
 * can remember it as the name in that language.
 */
@Composable
private fun Name(
    item: Item,
    namingOf: (name: String) -> Naming?,
    goods: @Composable (written: String, onPick: (String) -> Unit) -> Unit,
    make: Make,
) {
    val focus = LocalFocusManager.current
    var written by rememberSaveable(stateSaver = nameInBundle) { mutableStateOf(NameWritten(item.name)) }
    var remembers by rememberSaveable { mutableStateOf(false) }
    val isNew = written.text.trim() != item.name
    val naming = if (isNew) namingOf(written.text) else null
    val wasWritten = remember { booleanArrayOf(false) }.also { it[0] = it[0] || isNew }
    val asked = remember { arrayOfNulls<Naming>(1) }.also { if (naming != null) it[0] = naming }[0]
    val save = {
        val (after, name) = written.done(item.name)
        written = after
        if (name != null) {
            val remembered = naming.takeIf { remembers }
            remembers = false
            make {
                // Something that has just been removed would come back by this.
                if (list(item.listId)?.item(item.id) != null) {
                    remembered?.let(pantry::remember)
                    update(item.listId, item.id, NewDetails(name))
                }
            }
        }
    }
    val latest by rememberUpdatedState(save)

    LaunchedEffect(item.name) { written = written.follow(item.name) }
    LifecycleStartEffect(Unit) { onStopOrDispose { latest() } }

    Column(
        Modifier.onFocusChanged { if (!it.hasFocus) latest() },
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Field(
            written.text,
            { written = written.write(it) },
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.name),
            onEnter = { focus.clearFocus() },
        )
        if (wasWritten[0]) goods(if (isNew) written.text else "") { written = written.write(it) }
        if (asked != null) {
            Box(if (naming == null) Modifier.onlyRoom() else Modifier) {
                Rows(
                    listOf {
                        Toggle(
                            stringResource(R.string.remember_name_in, languageName(asked.lang)),
                            stringResource(R.string.remember_name_in_text, asked.thing.name),
                            remembers,
                        ) { remembers = it }
                    },
                )
            }
        }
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
fun SectionScreen(account: Account, listId: String, itemId: String, onBack: () -> Unit) {
    val found by account.here(listId) { open(listId) }
    val open = found ?: return
    val shown = open.shown
    val item = shown?.item(itemId)
    val make = making(account)

    FullPage {
        PageHeader(stringResource(R.string.section), item?.name.orEmpty(), onBack)
        if (shown == null || item == null) {
            Said(stringResource(if (shown == null) R.string.list_gone_or_hidden else R.string.item_gone))
        } else {
            Sections(shown, item, mayMake = open.household?.isRun == true) { details ->
                if (details != null) make { update(listId, item.id, details) }
                onBack()
            }
        }
    }
}

private const val NO_SECTION = ""
private const val NEW_SECTION = "+"

private val nameInBundle = listSaver<NameWritten, Any>(
    save = { listOf(it.text, it.settled, it.isSent) },
    restore = { (text, settled, isSent) -> NameWritten(text as String, settled as String, isSent as Boolean) },
)

/** Nothing is sent if the section is the same as before, so that it does not undo what others change meanwhile. */
@Composable
private fun Sections(shown: ShownList, item: Item, mayMake: Boolean, onSave: (NewDetails?) -> Unit) {
    val before = rememberSaveable { item.sectionId ?: NO_SECTION }
    var chosen by rememberSaveable { mutableStateOf(before) }
    var name by rememberSaveable { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    val isNew = chosen == NEW_SECTION
    val sections = shownSections(shown.sections, shown.list.language).map { it.id to it.name }
    val new = if (mayMake) listOf(NEW_SECTION to stringResource(R.string.new_section)) else emptyList()
    val save = {
        val details = if (isNew) shown.intoNewSection(name) else shown.intoSection(chosen)
        onSave(details.takeIf { it != shown.intoSection(before) })
    }

    Column(
        Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Choice(
            stringResource(R.string.section),
            listOf(NO_SECTION to stringResource(R.string.no_section)) + sections + new,
            shown.section(chosen)?.id ?: chosen,
            onChoose = { chosen = it },
        )
        if (isNew) {
            LaunchedEffect(Unit) { focus.requestFocus() }
            Field(
                name,
                { name = it },
                Modifier.fillMaxWidth().focusRequester(focus),
                label = stringResource(R.string.section_name),
                onEnter = { if (name.isNotBlank()) save() },
            )
        }
        MainButton(stringResource(R.string.save), save, Modifier.fillMaxWidth(), enabled = !isNew || name.isNotBlank())
    }
}
