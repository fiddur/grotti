package io.github.fiddur.grotti.ui

import android.os.SystemClock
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.ToOpen
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.FeedingApp
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.ENOUGH_AT_HOME
import io.github.fiddur.grotti.core.Figures
import io.github.fiddur.grotti.core.InPantry
import io.github.fiddur.grotti.core.JUST_ADDED
import io.github.fiddur.grotti.core.ListRow
import io.github.fiddur.grotti.core.Lists
import io.github.fiddur.grotti.core.Lying
import io.github.fiddur.grotti.core.NEEDS_A_LOOK
import io.github.fiddur.grotti.core.RowsNow
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.StillRows
import io.github.fiddur.grotti.core.TICKED_OFF
import io.github.fiddur.grotti.core.Things
import io.github.fiddur.grotti.core.Turns
import io.github.fiddur.grotti.core.aboutFor
import io.github.fiddur.grotti.core.adderOn
import io.github.fiddur.grotti.core.clearable
import io.github.fiddur.grotti.core.figures
import io.github.fiddur.grotti.core.hasAnyLeft
import io.github.fiddur.grotti.core.hasSamePlaces
import io.github.fiddur.grotti.core.icaWaitsFor
import io.github.fiddur.grotti.core.isNeeded
import io.github.fiddur.grotti.core.isSamePersonAs
import io.github.fiddur.grotti.core.isTicked
import io.github.fiddur.grotti.core.language
import io.github.fiddur.grotti.core.reasons
import io.github.fiddur.grotti.core.rowToKeep
import io.github.fiddur.grotti.core.rows
import io.github.fiddur.grotti.core.showQuantities
import io.github.fiddur.grotti.core.sorted
import kotlinx.coroutines.delay
import java.time.Instant

data class OpenList(
    val shown: ShownList?,
    val household: Household?,
    val hasRead: Boolean,
    val things: Things?,
    val readAt: Instant?,
    val me: Author?,
) {
    val hasPantry = things != null
}

fun Account.open(listId: String): OpenList {
    val shown = lists.list(listId)
    val household = copy.households().find { it.id == shown?.list?.householdId }

    val things = household?.let { lists.pantry.of(it.id)?.known }

    return OpenList(shown, household, copy.hasRead(listId), things, copy.readAt, me)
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
    onIca: () -> Unit,
    onPutAway: () -> Unit,
    onRecipes: () -> Unit,
    onDeleted: () -> Unit,
    onBack: () -> Unit,
) {
    val found by account.here(listId) { open(listId) }
    val open = found ?: return
    val shown = open.shown
    val make = making(account)
    val offersIca by phone.offersIca.collectAsStateWithLifecycle()
    var inMenu by rememberSaveable { mutableStateOf<InMenu?>(null) }

    LaunchedEffect(open.household?.id) {
        open.household?.let { account.chooseHousehold(it.id) }
    }

    FullPage(bottom = if (shown == null || !open.hasRead) null else ({ AddButton(onAdd) })) {
        if (shown == null) {
            PageHeader(stringResource(R.string.lists), "", onBack)
            Said(stringResource(R.string.list_gone_or_hidden))
            return@FullPage
        }
        Header(account, open, shown, onMenu = { inMenu = InMenu.MENU }, onBack)
        val icaWaits = shown.list.icaWaitsFor(open.me?.id)?.let { Message("ica") { IcaWaits(it, onIca) } }
        val told = told(listId, messages(phone, account, listId, onItem, onDeleted, onIca)?.plus(listOfNotNull(icaWaits)))
        val covered = remember { Covered() }
        val lying = remember { Lying(SystemClock::elapsedRealtime) }
        if (told.first.isNotEmpty()) AboveTheList { Messages(told.first) }
        Box(Modifier.weight(1f).missedWhenItMoves().missedWhereItLay(lying)) {
            if (open.hasRead) {
                ItemsOnList(
                    account,
                    open,
                    shown,
                    make,
                    isElsewhere = inMenu != null,
                    covered.height,
                    onClear = { inMenu = InMenu.CLEAR },
                    onPutAway,
                    onItem = { onItem(ToOpen.OnList(listId, it)) },
                )
            } else {
                Said(readingText(account))
            }
            OnTop(told.later, covered, lying)
        }
    }
    if (shown != null) {
        val lead = ListLeads(onSettings, onShare, onIca, onPutAway, onRecipes)

        ListMenu(account, open, shown, inMenu, onChoose = { inMenu = it }, make, lead, offersIca, onLeft = onBack)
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
            .padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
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
        Row(
            Modifier.heightIn(min = 24.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (others.isNotEmpty()) Avatars(others)
            Text(about, style = Type.small, color = colors.textSoft, maxLines = 1, overflow = TextOverflow.Ellipsis)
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

/**
 * While someone adds things there are only the rows after what is [first], and those with [added] ids, the last one first,
 * are at the top of them.
 */
@Composable
fun ItemsOnList(
    account: Account,
    open: OpenList,
    shown: ShownList,
    make: Make,
    isElsewhere: Boolean,
    covered: Dp,
    onClear: () -> Unit,
    onPutAway: () -> Unit,
    onItem: (itemId: String) -> Unit,
    added: List<String>? = null,
    first: (@Composable () -> Unit)? = null,
) {
    val isAdding = added != null
    val isFed = remember(shown) { shown.items.any { it.isNeeded } }
    val feeding = if (isAdding) emptyList() else shown.list.fedBy
    val above = listOf(first != null, feeding.isNotEmpty()).count { it }
    val showing = showing(open.household?.measures)
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val isWaiting = contact != null && contact != Contact.GOOD
    val now = nowFor(shown)
    val place = rememberLazyListState()
    val touched = remember { intArrayOf(NOT_TOUCHED) }
    val still = remember { StillRows(SystemClock::elapsedRealtime) }
    val sections = shownSections(shown.sections, shown.list.language)
    val sorted = remember(shown, sections, added) { shown.copy(sections = sections).sorted(added.orEmpty()).rows() }
    val placed = stillRows(still, sorted, shown.items, added.orEmpty(), place, isElsewhere)
    val rows = placed.rows
    var before by remember { mutableStateOf(rows) }
    if (before != rows) {
        SideEffect {
            if (placed.hasLanded) {
                place.requestScrollToItem(0)
            } else if (!hasSamePlaces(before, rows)) {
                val touchedAt = touched[0].takeIf { it != NOT_TOUCHED }
                rowToKeep(place.layoutInfo.spots(), before, rows, touchedAt)
                    ?.let { place.requestScrollToItem(it.at + above, -it.top) }
            }
            before = rows
        }
    }
    val order = Triple(feeding.isEmpty(), rows.map { it.key to it.group }, rows.hasAnyLeft())
    val touches = Modifier.missingWhatJustMoved(place, order) {
        touched[0] = it
        still.touch()
    }

    LazyColumn(
        touches,
        state = place,
        contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 24.dp + covered),
    ) {
        if (first != null) item(key = "first") { first() }
        if (feeding.isNotEmpty()) item(key = "fed by") { FedBy(feeding) }
        items(rows, key = { it.key }, contentType = { it::class }) { row ->
            when (row) {
                is ListRow.Heading -> Heading(row, onClear.takeIf { !isAdding }, onPutAway.takeIf { open.hasPantry && !isAdding })

                is ListRow.OfItem -> {
                    val item = row.item
                    val kept = item.kept.takeIf { row.group == NEEDS_A_LOOK && !row.isGone }
                    val onOpen = { onItem(item.id) }
                    if (kept == null) {
                        ItemRow(
                            Modifier.neverLower(row.group),
                            row,
                            open,
                            item.figures(open.things),
                            isFed,
                            showing,
                            now,
                            isUnsent = isWaiting && item.id in shown.unsent,
                            onOpen,
                            make,
                        )
                    } else {
                        Box(Modifier.neverLower(row.group).padding(bottom = 10.dp)) {
                            KeptOnList(item, kept, open.me, showing, now, onOpen) { make { resolveKept(item.id, it) } }
                        }
                    }
                }
            }
        }
        if (!isAdding && !rows.hasAnyLeft()) item(key = "nothing left") {
            NothingLeft(account, open, shown, make, onPutAway.takeIf { open.hasPantry && shown.clearable.isNotEmpty() })
        }
    }
}

private const val NOT_TOUCHED = Int.MIN_VALUE

/** The rows as they are to be shown now, looked at again when they may move. */
@Composable
private fun stillRows(
    still: StillRows,
    next: List<ListRow>,
    items: List<Item>,
    added: List<String>,
    place: LazyListState,
    isElsewhere: Boolean,
): RowsNow {
    var looks by remember { mutableIntStateOf(0) }
    val leave: () -> Unit = {
        still.leave()
        looks++
    }
    var wasElsewhere by remember { mutableStateOf(isElsewhere) }
    LaunchedEffect(isElsewhere) {
        if (isElsewhere != wasElsewhere) leave()
        wasElsewhere = isElsewhere
    }
    LifecycleResumeEffect(Unit) { onPauseOrDispose { leave() } }
    LaunchedEffect(place) { snapshotFlow { place.isScrollInProgress }.collect { if (it) still.scroll() } }
    LaunchedEffect(next, looks) {
        if (still.left == 0L) return@LaunchedEffect
        while (still.left > 0) delay(still.left)
        still.settle()
        looks++
    }

    return remember(next, looks) { still.show(next, items, added) }
}

/** What stands under a row stays there when the row has less to say. */
@Composable
private fun Modifier.neverLower(group: String): Modifier {
    var most by remember(group) { mutableIntStateOf(0) }

    return heightIn(min = with(LocalDensity.current) { most.toDp() }).onSizeChanged { most = maxOf(most, it.height) }
}

@Composable
private fun FedBy(feeding: List<FeedingApp>) =
    Column(Modifier.padding(bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val pages = pages()
        feeding.forEach { app ->
            val address = app.address
            Surface(Modifier.fillMaxWidth(), RoundedCornerShape(14.dp), color = colors.chip, contentColor = colors.text) {
                Row(
                    Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Drawing(Icons.link)
                    Column(Modifier.weight(1f)) {
                        Text(stringResource(R.string.fed_by, app.name), style = Type.strong)
                        if (address != null) {
                            Text(
                                stringResource(R.string.open_app, app.name),
                                Modifier
                                    .clickable(role = Role.Button) { pages.open(address) }
                                    .heightIn(min = 48.dp)
                                    .wrapContentHeight(),
                                style = Type.strong,
                                color = colors.link,
                            )
                        }
                        if (pages.isMissing) Problem(stringResource(R.string.no_browser))
                    }
                }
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
private fun Heading(row: ListRow.Heading, onClear: (() -> Unit)?, onPutAway: (() -> Unit)?) =
    FlowRow(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        GroupName(
            when (row.group) {
                JUST_ADDED -> stringResource(R.string.just_added)
                NEEDS_A_LOOK -> stringResource(R.string.needs_a_look)
                ENOUGH_AT_HOME -> stringResource(R.string.enough_at_home)
                TICKED_OFF -> stringResource(R.string.in_the_cart)
                else -> row.name ?: stringResource(R.string.other_things)
            },
        )
        if (row.group == TICKED_OFF && (onPutAway != null || onClear != null)) {
            FlowRow(Modifier.padding(top = 8.dp)) {
                if (onPutAway != null) TextAction(stringResource(R.string.put_away), onPutAway)
                if (onClear != null) TextAction(stringResource(R.string.clear), onClear)
            }
        }
    }

@Composable
private fun ItemRow(
    modifier: Modifier,
    row: ListRow.OfItem,
    open: OpenList,
    figures: Figures?,
    isFed: Boolean,
    showing: Showing,
    now: Instant,
    isUnsent: Boolean,
    onOpen: () -> Unit,
    make: (Lists.() -> Unit) -> Unit,
) {
    val item = row.item
    if (row.isGone) return GoneRow(modifier, row)
    val isTicked = item.isTicked
    val amount = when {
        item.enough && figures != null && !isTicked -> emptyList()
        item.enough || (isTicked && item.toBuy.isEmpty()) -> item.total
        else -> item.toBuy
    }.let { showQuantities(it, showing) }
    val tickOff = stringResource(R.string.tick_off, item.name)
    val turns = remember { Turns(SystemClock::elapsedRealtime) }.apply { shows(isTicked) }
    val below = below(item, open, figures, isFed, showing, now, isUnsent)
    val showsRecipes = !isFed && !isTicked && !isUnsent && item.reasons.isNotEmpty()
    val lineItWouldHave = with(LocalDensity.current) { Type.small.lineHeight.toDp() }
    val room = if (below == null && !showsRecipes) lineItWouldHave / 2 else 0.dp
    val top = if (row.isFirst) 14.dp else 0.dp
    val bottom = if (row.isLast) 14.dp else 0.dp

    Surface(modifier, RoundedCornerShape(top, top, bottom, bottom), color = colors.surface, contentColor = colors.text) {
        Column {
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).heightIn(min = 64.dp)) {
                Box(
                    Modifier
                        .width(58.dp)
                        .fillMaxHeight()
                        .watchingTouches(turns) {
                            when (it.type) {
                                PointerEventType.Press -> turns.press()
                                PointerEventType.Release -> turns.release()
                            }
                        }
                        .toggleable(isTicked, role = Role.Checkbox) { wanted ->
                            if (!turns.mayTurn()) return@toggleable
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
                    Column(Modifier.weight(1f).padding(vertical = room)) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                item.name,
                                Modifier.weight(1f),
                                color = if (isTicked) colors.textSoft else colors.text,
                                style = if (isTicked) Type.strong.copy(textDecoration = TextDecoration.LineThrough) else Type.strong,
                            )
                            if (amount.isNotEmpty()) {
                                Text(
                                    amount,
                                    Modifier.widthIn(max = 130.dp),
                                    style = Type.strong,
                                    color = colors.textSoft,
                                    textAlign = TextAlign.End,
                                )
                            }
                        }
                        below?.let { Small(it.text, it.icon, it.lines) }
                        if (showsRecipes) Recipes(item.reasons)
                    }
                    Icon(Icons.next, contentDescription = null, Modifier.size(20.dp), tint = colors.textSoft)
                }
            }
            if (!row.isLast) HorizontalDivider(color = colors.line)
        }
    }
}

/** Somebody has removed it. The row stays for a while, so that the ones under it do not move. */
@Composable
private fun GoneRow(modifier: Modifier, row: ListRow.OfItem) =
    InCard(row.isFirst, row.isLast, modifier.fillMaxWidth()) {
        Column(
            Modifier.heightIn(min = 64.dp).padding(start = 58.dp, top = 9.dp, end = 10.dp, bottom = 9.dp),
            verticalArrangement = Arrangement.Center,
        ) {
            Text(row.item.name, style = Type.strong, color = colors.textSoft)
            Small(stringResource(R.string.item_gone))
        }
    }

private data class About(val text: String, val icon: ImageVector? = null, val lines: Int = 1)

/** The line under the name of an item. A row has room for one from the start, since what is ticked gets one. */
@Composable
private fun below(
    item: Item,
    open: OpenList,
    figures: Figures?,
    isFed: Boolean,
    showing: Showing,
    now: Instant,
    isUnsent: Boolean,
): About? {
    val tick = item.ticks.firstOrNull()
    val comment = item.comments.lastOrNull()
    val me = open.me
    val adder = open.shown?.list?.let(item::adderOn) ?: item.addedBy

    return when {
        isUnsent -> About(stringResource(R.string.not_sent_yet), Icons.clock)

        tick != null -> momentText(tick.at, now).let { time ->
            val isMine = me != null && tick.by.isSamePersonAs(me)
            About(if (isMine) stringResource(R.string.ticked_by_you, time) else stringResource(R.string.ticked_by, nameOf(tick.by), time))
        }

        comment != null -> About("${nameOf(comment.by)}: ${comment.text}", Icons.comment)

        figures != null && !(item.enough && figures.home == null && figures.bought == null) ->
            About(textOf(figures, item.reasons, showing), Icons.clock.takeIf { (figures.home as? InPantry.There)?.isNotCounted == true }, lines = 2)

        item.enough -> showQuantities(item.total, showing).let { amount ->
            About(if (amount.isEmpty()) stringResource(R.string.enough_text_plain) else stringResource(R.string.enough_text, amount))
        }

        isFed && item.reasons.isNotEmpty() -> About(item.reasons.joinToString())

        isFed -> About(
            if (adder.isMe(me)) stringResource(R.string.added_by_you) else stringResource(R.string.added_by, nameOf(adder)),
        )

        else -> null
    }
}

@Composable
private fun Small(text: String, icon: ImageVector? = null, lines: Int = 1) =
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) Icon(icon, contentDescription = null, Modifier.size(15.dp), tint = colors.textSoft)
        Text(text, style = Type.small, color = colors.textSoft, maxLines = lines, overflow = TextOverflow.Ellipsis)
    }

/** What it is for. */
@Composable
private fun Recipes(labels: List<String>) =
    FlowRow(
        Modifier.padding(top = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        labels.forEach {
            Text(it, Modifier.background(colors.chip, CircleShape).padding(horizontal = 10.dp, vertical = 2.dp), style = Type.small)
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
