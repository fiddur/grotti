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
import io.github.fiddur.grotti.core.Lists
import io.github.fiddur.grotti.core.NewDetails
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.isSamePersonAs
import io.github.fiddur.grotti.core.readQuantity
import io.github.fiddur.grotti.core.showQuantities
import java.time.Instant

private const val LONGEST_AMOUNT = 60
private const val LONGEST_COMMENT = 2000

private fun Author.isMe(me: Author?): Boolean = me != null && isSamePersonAs(me)

@Composable
fun ItemScreen(account: Account, listId: String, itemId: String, onDetails: () -> Unit, onBack: () -> Unit) {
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

    FullPage(bottom = { NewComment(item, make) }) {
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
                KeptCard(item, kept, open.me, showing, now, onOpen = null) { keep ->
                    if (keep) make { resolveKept(item.id, true) } else leaveWith { resolveKept(item.id, false) }
                }
            }
            Amount(item, showing, make)
            PlainButton(stringResource(R.string.name_and_section), onDetails)
            Parts(item, open.me, showing)
            Comments(item, open.me, now) { make { deleteComment(it) } }
        }
    }
}

@Composable
private fun whereIs(shown: ShownList, item: Item, me: Author?): String {
    val section = shown.sections.find { it.id == item.sectionId }?.name ?: stringResource(R.string.without_section)

    return if (item.addedBy.isMe(me)) {
        stringResource(R.string.item_where_you, section)
    } else {
        stringResource(R.string.item_where, section, item.addedBy.name)
    }
}

/** Follows what others change until someone writes here. What is written is saved when they are done with it. */
@Composable
private fun Amount(item: Item, showing: Showing, make: Make) {
    val now = showQuantities(item.total, showing)
    val focus = LocalFocusManager.current
    var text by rememberSaveable { mutableStateOf(now) }
    var settled by rememberSaveable { mutableStateOf(now) }
    var isSent by rememberSaveable { mutableStateOf(false) }
    var isWrong by rememberSaveable { mutableStateOf(false) }
    val followOthers = {
        text = now
        settled = now
        isSent = false
        isWrong = false
    }

    LaunchedEffect(now) { if (text == settled || text.trim() == now) followOthers() }

    val save by rememberUpdatedState {
        val wanted = text.trim()
        val amount = readQuantity(wanted)
        when {
            // What was sent from here may not be shown yet.
            text == settled && isSent -> isWrong = false

            text == settled || wanted == now -> followOthers()

            wanted.isNotEmpty() && amount == null -> isWrong = true

            else -> {
                isWrong = false
                settled = text
                isSent = true
                // Something that has just been removed would come back by this.
                make { if (list(item.listId)?.item(item.id) != null) setAmount(item.listId, item.id, amount) }
            }
        }
    }

    LifecycleStartEffect(Unit) { onStopOrDispose { save() } }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Field(
            text,
            { text = it },
            Modifier.fillMaxWidth().onFocusChanged { if (!it.isFocused) save() },
            label = stringResource(R.string.amount),
            longest = LONGEST_AMOUNT,
            isWrong = isWrong,
            onEnter = { focus.clearFocus() },
        )
        if (isWrong) Problem(stringResource(R.string.amount_wrong))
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
    val name = part.label ?: when {
        part.kind != ItemPartKind.TOTAL -> whoIs(part.by, me)
        part.by.isMe(me) -> stringResource(R.string.written_by_you)
        else -> stringResource(R.string.written_by, part.by.name)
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
        if (part.label == null) Avatar(part.by, 28.dp) else Drawing(Icons.recipes)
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
private fun Comments(item: Item, me: Author?, now: Instant, onDelete: (id: String) -> Unit) =
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(R.string.comments), Modifier.padding(top = 8.dp).semantics { heading() }, style = Type.group)
        if (item.comments.isEmpty()) Text(stringResource(R.string.no_comments), color = colors.textSoft)
        item.comments.forEach { comment -> OneComment(comment, comment.by.isMe(me), now) { onDelete(comment.id) } }
    }

@Composable
private fun OneComment(comment: Comment, isMine: Boolean, now: Instant, onDelete: () -> Unit) =
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Avatar(comment.by, 34.dp)
        Column(Modifier.weight(1f)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(comment.by.name, Modifier.weight(1f, fill = false), style = Type.strong)
                Text(momentText(comment.at, now), style = Type.small, color = colors.textSoft)
            }
            Text(comment.text)
        }
        if (isMine) IconAction(Icons.cross, stringResource(R.string.delete_comment), onDelete)
    }

@Composable
private fun NewComment(item: Item, make: Make) {
    var text by rememberSaveable { mutableStateOf("") }
    val send = {
        val written = text.trim()
        if (written.isNotEmpty()) {
            make { comment(item.listId, item.id, written) }
            text = ""
        }
    }

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        Field(
            text,
            { text = it },
            Modifier.weight(1f),
            placeholder = stringResource(R.string.write_comment),
            longest = LONGEST_COMMENT,
            enterKey = ImeAction.Send,
            onEnter = send,
        )
        PlainButton(stringResource(R.string.send), send, enabled = text.isNotBlank())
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
            Details(shown, item) { change ->
                if (change != null) make { update(listId, item.id, change) }
                onBack()
            }
        }
    }
}

private const val NO_SECTION = ""

/** Only what was changed here is sent, so that it does not undo what others change meanwhile. */
@Composable
private fun Details(shown: ShownList, item: Item, onSave: (NewDetails?) -> Unit) {
    val nameBefore = rememberSaveable { item.name }
    val sectionBefore = rememberSaveable { item.sectionId ?: NO_SECTION }
    var name by rememberSaveable { mutableStateOf(nameBefore) }
    var section by rememberSaveable { mutableStateOf(sectionBefore) }
    val save = {
        val newName = name.trim().takeIf { it != nameBefore }
        val newSection = section.takeIf { it != sectionBefore }
        if (name.isNotBlank()) onSave(if (newName == null && newSection == null) null else NewDetails(newName, newSection))
    }
    val sections = remember(shown.sections) { shown.sections.map { it.id to it.name } }

    Column(
        Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Field(name, { name = it }, Modifier.fillMaxWidth(), label = stringResource(R.string.name), onEnter = save)
        Choice(
            stringResource(R.string.section),
            listOf(NO_SECTION to stringResource(R.string.no_section)) + sections,
            section,
            onChoose = { section = it },
        )
        MainButton(stringResource(R.string.save), save, Modifier.fillMaxWidth(), enabled = name.isNotBlank())
    }
}
