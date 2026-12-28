package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.ToOpen
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.ENOUGH_AT_HOME
import io.github.fiddur.grotti.core.ListRow
import io.github.fiddur.grotti.core.Lists
import io.github.fiddur.grotti.core.NEEDS_A_LOOK
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.clearable
import io.github.fiddur.grotti.core.TICKED_OFF
import io.github.fiddur.grotti.core.aboutFor
import io.github.fiddur.grotti.core.isLeft
import io.github.fiddur.grotti.core.isSamePersonAs
import io.github.fiddur.grotti.core.isTicked
import io.github.fiddur.grotti.core.rowInItsPlace
import io.github.fiddur.grotti.core.rows
import io.github.fiddur.grotti.core.showQuantities
import io.github.fiddur.grotti.core.sorted
import java.time.Instant

data class OpenList(
    val shown: ShownList?,
    val household: Household?,
    val hasRead: Boolean,
    val hasPantry: Boolean,
    val readAt: Instant?,
    val me: Author?,
)

fun Account.open(listId: String): OpenList {
    val shown = lists.list(listId)
    val household = copy.households().find { it.id == shown?.list?.householdId }

    val hasPantry = household != null && copy.things(household.id) != null

    return OpenList(shown, household, copy.hasRead(listId), hasPantry, copy.readAt, me)
}

enum class InMenu { MENU, CLEAR, DELETE, LEAVE }

@Composable
fun ListScreen(
    phone: Phone,
    account: Account,
    listId: String,
    onAdd: () -> Unit,
    onItem: (ToOpen) -> Unit,
    onSettings: () -> Unit,
    onShare: () -> Unit,
    onPutAway: () -> Unit,
    onRecipes: () -> Unit,
    onDeleted: () -> Unit,
    onBack: () -> Unit,
) {
    val found by account.here(listId) { open(listId) }
    val open = found ?: return
    val shown = open.shown
    val make = making(account)
    var inMenu by rememberSaveable { mutableStateOf<InMenu?>(null) }

    LaunchedEffect(open.household?.id) {
        open.household?.let { account.chooseHousehold(it.id) }
    }

    FullPage(bottom = if (shown == null || !open.hasRead) null else ({ AddButton(onAdd) })) {
        if (shown == null) {
            PageHeader(stringResource(R.string.lists), "", onBack)
            Said(stringResource(R.string.list_gone))
            return@FullPage
        }
        Header(account, open, shown, onMenu = { inMenu = InMenu.MENU }, onBack)
        AboveTheList { Connection(phone, account, listId, onItem, onDeleted, Modifier.padding(bottom = 12.dp)) }
        if (open.hasRead) {
            Items(account, open, shown, make, onClear = { inMenu = InMenu.CLEAR }, onPutAway, onItem)
        } else {
            Said(readingText(account))
        }
    }
    if (shown != null) {
        ListMenu(account, open, shown, inMenu, onChoose = { inMenu = it }, make, ListLeads(onSettings, onShare, onPutAway, onRecipes), onLeft = onBack)
    }
}

/** No more than a part of the screen, so that the list is always there. */
@Composable
private fun ColumnScope.AboveTheList(content: @Composable () -> Unit) {
    val most = with(LocalDensity.current) { (LocalWindowInfo.current.containerSize.height * 0.45f).toDp() }

    Column(
        Modifier
            .align(Alignment.CenterHorizontally)
            .fillMaxWidth()
            .heightIn(max = most)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 12.dp),
    ) { content() }
}

@Composable
private fun Header(account: Account, open: OpenList, shown: ShownList, onMenu: () -> Unit, onBack: () -> Unit) {
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val here by account.live.here.collectAsStateWithLifecycle()
    val now = nowFor(open)
    val (list, _, items) = shown
    val personId = open.me?.id
    val present = here.find { it.listId == list.id }
    val others = present?.here.orEmpty().filter { it.id != personId }
    val readAt = open.readAt
    val about = if (contact.isCutOff && readAt != null) {
        stringResource(R.string.last_updated, momentText(readAt, now))
    } else {
        textOf(list.aboutFor(personId, present, items.count { it.kept != null }), now).orEmpty()
    }

    PageHeader(
        list.name,
        onBack,
        beside = {
            Dial(list.left, list.ticked)
            IconAction(Icons.more, stringResource(R.string.list_menu), onMenu)
        },
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            if (others.isNotEmpty()) Avatars(others)
            Text(about, style = Type.small, color = colors.textSoft)
        }
    }
}

@Composable
private fun AddButton(onAdd: () -> Unit) =
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .border(1.dp, colors.fieldBorder, RoundedCornerShape(10.dp))
            .clickable(role = Role.Button, onClick = onAdd)
            .heightIn(min = 52.dp)
            .padding(horizontal = 14.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Drawing(Icons.plus)
        Text(stringResource(R.string.add), color = colors.placeholder)
    }

@Composable
fun Said(text: String) = Text(text, Modifier.padding(horizontal = 20.dp, vertical = 12.dp), color = colors.textSoft)

@Composable
private fun Items(
    account: Account,
    open: OpenList,
    shown: ShownList,
    make: Make,
    onClear: () -> Unit,
    onPutAway: () -> Unit,
    onItem: (ToOpen) -> Unit,
) {
    val rows = remember(shown) { shown.sorted().rows() }
    val showing = showing(open.household?.measures)
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val isWaiting = contact != null && contact != Contact.GOOD
    val now = nowFor(shown)
    val place = rememberLazyListState()
    var before by remember { mutableStateOf(rows) }
    if (before != rows) {
        SideEffect {
            rowInItsPlace(before, rows, place.firstVisibleItemIndex)
                ?.let { place.requestScrollToItem(it, place.firstVisibleItemScrollOffset) }
            before = rows
        }
    }

    LazyColumn(state = place, contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 24.dp)) {
        items(rows, key = { it.key }, contentType = { it::class }) { row ->
            when (row) {
                is ListRow.Heading -> Heading(row, onClear, onPutAway.takeIf { open.hasPantry })

                is ListRow.OfItem -> {
                    val item = row.item
                    val kept = item.kept
                    val onOpen = { onItem(ToOpen.OnList(item.listId, item.id)) }
                    if (kept == null) {
                        ItemRow(row, open.me, showing, now, isUnsent = isWaiting && item.id in shown.unsent, onOpen, make)
                    } else {
                        Box(Modifier.padding(bottom = 10.dp)) {
                            KeptOnList(item, kept, open.me, showing, now, onOpen) { make { resolveKept(item.id, it) } }
                        }
                    }
                }
            }
        }
        if (shown.items.none { it.kept != null || it.isLeft }) item(key = "nothing left") {
            NothingLeft(account, open, shown, make, onPutAway.takeIf { open.hasPantry && shown.clearable.isNotEmpty() })
        }
    }
}

/** What people do most with an empty list is to start the next one. */
@Composable
private fun NothingLeft(account: Account, open: OpenList, shown: ShownList, make: Make, onPutAway: (() -> Unit)?) =
    Column(Modifier.padding(top = 12.dp)) {
        val isNew = shown.items.isEmpty() && shown.list.latest == null
        Surface(Modifier.fillMaxWidth(), RoundedCornerShape(14.dp), color = colors.chip, contentColor = colors.text) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    stringResource(if (isNew) R.string.list_empty else R.string.all_done),
                    Modifier.semantics { heading() },
                    style = Type.heading,
                )
                Text(stringResource(if (isNew) R.string.list_empty_text else R.string.all_done_text))
                if (onPutAway != null) {
                    MainButton(
                        stringResource(R.string.put_away),
                        onPutAway,
                        Modifier.fillMaxWidth().padding(top = 10.dp),
                        icon = Icons.pantry,
                    )
                }
            }
        }
        OftenBought(account, open, shown) { item, thingId -> make { add(shown.list.id, item, thingId) } }
    }

@Composable
private fun Heading(row: ListRow.Heading, onClear: () -> Unit, onPutAway: (() -> Unit)?) =
    Row(verticalAlignment = Alignment.CenterVertically) {
        GroupName(
            when (row.group) {
                NEEDS_A_LOOK -> stringResource(R.string.needs_a_look)
                ENOUGH_AT_HOME -> stringResource(R.string.enough_at_home)
                TICKED_OFF -> stringResource(R.string.in_the_cart)
                else -> row.name ?: stringResource(R.string.other_things)
            },
            Modifier.weight(1f),
        )
        if (row.group == TICKED_OFF) {
            if (onPutAway != null) Box(Modifier.padding(top = 8.dp)) { TextAction(stringResource(R.string.put_away), onPutAway) }
            Box(Modifier.padding(top = 8.dp)) { TextAction(stringResource(R.string.clear), onClear) }
        }
    }

@Composable
private fun ItemRow(
    row: ListRow.OfItem,
    me: Author?,
    showing: Showing,
    now: Instant,
    isUnsent: Boolean,
    onOpen: () -> Unit,
    make: (Lists.() -> Unit) -> Unit,
) {
    val item = row.item
    val isTicked = item.isTicked
    val amount = showQuantities(if (isTicked || item.enough) item.total else item.toBuy, showing)
    val tickOff = stringResource(R.string.tick_off, item.name)
    val top = if (row.isFirst) 14.dp else 0.dp
    val bottom = if (row.isLast) 14.dp else 0.dp

    Surface(shape = RoundedCornerShape(top, top, bottom, bottom), color = colors.surface, contentColor = colors.text) {
        Column {
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).heightIn(min = 60.dp)) {
                Box(
                    Modifier
                        .width(58.dp)
                        .fillMaxHeight()
                        .toggleable(isTicked, role = Role.Checkbox) { wanted ->
                            make { if (wanted) tick(item.listId, item.id) else untick(item.listId, item.id) }
                        }
                        .semantics { contentDescription = tickOff },
                    contentAlignment = Alignment.Center,
                ) {
                    Tick(isTicked)
                }
                Row(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clickable(role = Role.Button, onClick = onOpen)
                        .padding(top = 9.dp, end = 10.dp, bottom = 9.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    FlowRow(
                        Modifier.weight(1f),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                        itemVerticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.padding(end = 12.dp)) {
                            Text(
                                item.name,
                                color = if (isTicked) colors.textSoft else colors.text,
                                style = if (isTicked) Type.strong.copy(textDecoration = TextDecoration.LineThrough) else Type.strong,
                            )
                            Below(item, me, showing, now, isUnsent)
                            Recipes(item)
                        }
                        if (amount.isNotEmpty()) Text(amount, style = Type.strong, color = colors.textSoft)
                    }
                    Icon(Icons.next, contentDescription = null, Modifier.size(20.dp), tint = colors.textSoft)
                }
            }
            if (!row.isLast) HorizontalDivider(color = colors.line)
        }
    }
}

@Composable
private fun Below(item: Item, me: Author?, showing: Showing, now: Instant, isUnsent: Boolean) {
    val tick = item.ticks.firstOrNull()
    val comment = item.comments.lastOrNull()

    when {
        isUnsent -> Small(stringResource(R.string.not_sent_yet), Icons.clock)

        tick != null -> momentText(tick.at, now).let { time ->
            val isMine = me != null && tick.by.isSamePersonAs(me)
            Small(if (isMine) stringResource(R.string.ticked_by_you, time) else stringResource(R.string.ticked_by, tick.by.name, time))
        }

        comment != null -> Small("${comment.by.name}: ${comment.text}", Icons.comment)

        item.enough -> showQuantities(item.total, showing).let { amount ->
            Small(if (amount.isEmpty()) stringResource(R.string.enough_text_plain) else stringResource(R.string.enough_text, amount))
        }
    }
}

@Composable
private fun Small(text: String, icon: ImageVector? = null) =
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) Icon(icon, contentDescription = null, Modifier.size(15.dp), tint = colors.textSoft)
        Text(text, style = Type.small, color = colors.textSoft, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }

/** What it is for. */
@Composable
private fun Recipes(item: Item) {
    val labels = item.parts.mapNotNull { it.label }.distinct()
    if (labels.isEmpty()) return

    FlowRow(
        Modifier.padding(top = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        labels.forEach {
            Text(it, Modifier.background(colors.chip, CircleShape).padding(horizontal = 10.dp, vertical = 2.dp), style = Type.small)
        }
    }
}

@Composable
private fun Tick(isTicked: Boolean) {
    val round = Modifier.size(28.dp)

    if (isTicked) {
        Box(round.background(colors.accent, CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.check, contentDescription = null, Modifier.size(18.dp), tint = colors.onAccent)
        }
    } else {
        Box(round.border(2.dp, colors.control, CircleShape))
    }
}
