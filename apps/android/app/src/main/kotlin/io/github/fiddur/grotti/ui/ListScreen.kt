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
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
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
import io.github.fiddur.grotti.core.AboutList
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.ENOUGH_AT_HOME
import io.github.fiddur.grotti.core.JUST_ADDED
import io.github.fiddur.grotti.core.ListRow
import io.github.fiddur.grotti.core.Lying
import io.github.fiddur.grotti.core.NEEDS_A_LOOK
import io.github.fiddur.grotti.core.NEXT_TIME
import io.github.fiddur.grotti.core.RowsNow
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.StillRows
import io.github.fiddur.grotti.core.TICKED_OFF
import io.github.fiddur.grotti.core.Things
import io.github.fiddur.grotti.core.aboutFor
import io.github.fiddur.grotti.core.clearable
import io.github.fiddur.grotti.core.countedWhile
import io.github.fiddur.grotti.core.endOfSections
import io.github.fiddur.grotti.core.figures
import io.github.fiddur.grotti.core.folded
import io.github.fiddur.grotti.core.hasAnyLeft
import io.github.fiddur.grotti.core.hasSamePlaces
import io.github.fiddur.grotti.core.icaWaitsFor
import io.github.fiddur.grotti.core.isAllDone
import io.github.fiddur.grotti.core.isNeeded
import io.github.fiddur.grotti.core.isPutOff
import io.github.fiddur.grotti.core.isTicked
import io.github.fiddur.grotti.core.itemsIn
import io.github.fiddur.grotti.core.language
import io.github.fiddur.grotti.core.lastPutOff
import io.github.fiddur.grotti.core.rowToKeep
import io.github.fiddur.grotti.core.rows
import io.github.fiddur.grotti.core.sorted
import io.github.fiddur.grotti.core.toGetIn
import io.github.fiddur.grotti.scope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.time.Instant

/** [beganAt] is when someone started to shop from it with this phone, and null when nobody does. */
data class OpenList(
    val shown: ShownList?,
    val household: Household?,
    val things: Things?,
    val readAt: Instant?,
    val me: Author?,
    val beganAt: String? = null,
    val knowsShopping: Boolean = true,
) {
    val hasPantry = things != null
}

fun Account.open(listId: String): OpenList {
    val shown = lists.list(listId)
    val household = copy.households().find { it.id == shown?.list?.householdId }

    val things = household?.let { lists.pantry.of(it.id)?.known }

    val beganAt = lists.trips.on(listId)?.beganAt

    return OpenList(shown, household, things, copy.readAt, me, beganAt, copy.knowsShopping)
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
    onPutAway: (itemIds: List<String>) -> Unit,
    onLabels: (householdId: String) -> Unit,
    onRecipes: () -> Unit,
    onDeleted: () -> Unit,
    onBack: () -> Unit,
) {
    val found by account.opened(listId)
    val open = found ?: return
    val shown = open.shown
    val beganAt = open.beganAt
    val make = making(account)
    val offersIca by phone.offersIca.collectAsStateWithLifecycle()
    var inMenu by rememberSaveable { mutableStateOf<InMenu?>(null) }

    LaunchedEffect(open.household?.id) {
        open.household?.let { account.chooseHousehold(it.id) }
    }

    val present by account.live.here.collectAsStateWithLifecycle()
    val about = shown?.list?.aboutFor(
        open.me?.id,
        present.find { it.listId == listId },
        shown.items.count { it.kept != null },
        nowFor(open),
        isShopping = beganAt != null,
    )
    val card = if (shown == null || !shown.hasRead) null else cartCard(shown, beganAt)
    val turn = turningShopping(open, listId, make)
    val selection = selecting(account, open, make, onPutAway, onLabels)
    val selected = selection.bar
    val putAwayTicked = { onPutAway(emptyList()) }

    FullPage(
        Modifier.touchesShopping(account, listId, beganAt),
        bottom = if (shown == null || card == null) null else ({
            Box(Modifier.missedWhenItMoves(selected != null)) {
                if (selected != null) {
                    selected()
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        AddButton(Modifier.weight(1f), onAdd)
                        val isMain = when {
                            beganAt != null -> shown.countedWhile(beganAt).left == 0
                            card.isShown -> false
                            else -> !(offersPutAway(open, shown) && remember(shown) { shown.isAllDone })
                        }
                        ShopButton(beganAt != null, isMain, turn)
                    }
                }
            }
        }),
        isGreenBottom = selected != null,
        greenTop = if (shown == null || beganAt == null) null else ({
            ShoppingHeader(shown, beganAt, textOf(about ?: AboutList.Nothing, nowFor(open)).orEmpty(), onBack)
        }),
    ) {
        if (shown == null) {
            PageHeader(stringResource(R.string.lists), "", onBack)
            Said(stringResource(R.string.list_gone_or_hidden))
            return@FullPage
        }
        if (beganAt == null) Header(account, open, shown, about, onMenu = { inMenu = InMenu.MENU }, onBack)
        val icaWaits = shown.list.icaWaitsFor(open.me?.id)?.let { Message("ica") { IcaWaits(it, onIca) } }
        var toShow by remember { mutableStateOf(emptyList<String>()) }
        val added = if (beganAt == null || !shown.hasRead) null else addedMeanwhile(shown, beganAt, open.me) { toShow = it }
        val told = told(listId, messages(phone, account, listId, onItem, onDeleted, onIca)?.plus(listOfNotNull(icaWaits, added, selection.told)))
        val covered = remember { Covered() }
        val lying = remember { Lying(SystemClock::elapsedRealtime) }
        if (told.first.isNotEmpty()) AboveTheList(if (beganAt == null) 0.dp else 12.dp) { Messages(told.first) }
        Box(Modifier.weight(1f).missedWhenItMoves().missedWhereItLay(lying)) {
            if (card != null) {
                val scope = LocalContext.current.scope
                val clear = { inMenu = InMenu.CLEAR }
                val inCart = card.told?.let {
                    Message("in the cart") { InTheCart(it, clear, putAwayTicked.takeIf { open.hasPantry }, card.close) }
                }
                val hint = Message("hint") {
                    ShoppingHint { scope.launch { account.save { account.copy.haveShownShopping() } } }
                }
                ItemsOnList(
                    account,
                    open,
                    shown,
                    make,
                    isElsewhere = inMenu != null,
                    covered.height,
                    selection.rows,
                    onClear = clear.takeIf { beganAt == null && !card.isShown },
                    putAwayTicked,
                    onItem = { onItem(ToOpen.OnList(listId, it)) },
                    inCart = inCart,
                    onCartGone = card.close,
                    first = hint.takeIf { beganAt != null && !open.knowsShopping },
                    toShow = toShow,
                    onShown = { if (toShow == it) toShow = emptyList() },
                    acts = selection.acts,
                )
            } else {
                Said(readingText(account))
            }
            OnTop(told.later, covered, lying)
        }
    }
    if (shown != null) {
        val lead = ListLeads(onSettings, onShare, onIca, putAwayTicked, onRecipes)

        ListMenu(account, open, shown, inMenu, onChoose = { inMenu = it }, make, lead, offersIca, onLeft = onBack)
    }
}

/** Whether [NothingLeft] has a button of its own that is what someone most likely wants to do. */
private fun offersPutAway(open: OpenList, shown: ShownList) = open.hasPantry && shown.clearable.isNotEmpty()

/** No more than a part of the screen, so that the list is always there. */
@Composable
private fun ColumnScope.AboveTheList(top: Dp, content: @Composable () -> Unit) {
    val most = with(LocalDensity.current) { (LocalWindowInfo.current.containerSize.height * 0.45f).toDp() }

    Column(
        Modifier
            .align(Alignment.CenterHorizontally)
            .fillMaxWidth()
            .heightIn(max = most)
            .verticalScroll(rememberScrollState())
            .padding(start = 12.dp, top = top, end = 12.dp, bottom = 12.dp),
    ) { content() }
}

@Composable
private fun Header(
    account: Account,
    open: OpenList,
    shown: ShownList,
    about: AboutList?,
    onMenu: () -> Unit,
    onBack: () -> Unit,
) {
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val here by account.live.here.collectAsStateWithLifecycle()
    val now = nowFor(open)
    val list = shown.list
    val others = here.find { it.listId == list.id }?.here.orEmpty().filter { it.id != open.me?.id }
    val readAt = open.readAt
    val text = if (contact.isCutOff && readAt != null) {
        stringResource(R.string.last_updated, momentText(readAt, now))
    } else {
        about?.let { textOf(it, now) }.orEmpty()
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
            Text(text, style = Type.small, color = colors.textSoft, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun AddButton(modifier: Modifier, onAdd: () -> Unit) =
    Row(
        modifier
            .clip(RoundedCornerShape(10.dp))
            .border(1.dp, colors.fieldBorder, RoundedCornerShape(10.dp))
            .clickable(role = Role.Button, onClick = onAdd)
            .heightIn(min = 54.dp)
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
 * While someone adds things there are only rows after what is [first], and those with [added] ids, the last one first, are at the top of them.
 * What is told of what is [inCart] goes when the rows in the cart do. They can only be seen to from the rows with an
 * [onClear]. The rows with ids [toShow] are lit up with the first of them in sight, and then [onShown] is told. When [acts]
 * has grown, someone has done something with what they had selected, which shows at once.
 */
@Composable
fun ItemsOnList(
    account: Account,
    open: OpenList,
    shown: ShownList,
    make: Make,
    isElsewhere: Boolean,
    covered: Dp,
    selecting: Selecting,
    onClear: (() -> Unit)?,
    onPutAway: () -> Unit,
    onItem: (itemId: String) -> Unit,
    added: List<String>? = null,
    inCart: Message? = null,
    onCartGone: () -> Unit = {},
    first: Message? = null,
    toShow: List<String> = emptyList(),
    onShown: (List<String>) -> Unit = {},
    acts: Int = 0,
) {
    val isAdding = added != null
    val beganAt = open.beganAt
    val isFed = remember(shown) { shown.items.any { it.isNeeded } }
    val feeding = if (isAdding) emptyList() else shown.list.fedBy
    val showing = showing(open.household?.measures)
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val isWaiting = contact != null && contact != Contact.GOOD
    val now = nowFor(shown)
    val place = rememberLazyListState()
    val touched = remember { intArrayOf(NOT_TOUCHED) }
    val still = remember { StillRows(SystemClock::elapsedRealtime) }
    val sections = shownSections(shown.sections, shown.list.language)
    val labels = shownLabels(shown)
    val sorted = remember(shown, sections, added, beganAt) {
        shown.copy(sections = sections).sorted(added.orEmpty(), beganAt).rows()
    }
    val placed = stillRows(still, sorted, shown.items, added.orEmpty(), beganAt, place, isElsewhere, toShow, acts)
    var isUnfolded by rememberSaveable(beganAt) { mutableStateOf(false) }
    val rows = remember(placed, isUnfolded) { placed.rows.folded(isUnfolded) }
    val nothingLeft = !isAdding && !rows.hasAnyLeft()
    val isGot = beganAt != null && shown.items.any { it.isTicked || it.lastPutOff != null }
    val hasCart = placed.rows.any { it.group == TICKED_OFF }
    if (inCart != null && !hasCart) SideEffect(onCartGone)
    val tops = listOfNotNull(
        inCart.takeIf { hasCart },
        first,
        if (feeding.isEmpty()) null else Message("fed by") { FedBy(feeding) },
        if (!nothingLeft || !isGot) null else Message("nothing left") { NothingToGet(shown, beganAt.orEmpty()) },
    )
    val endOfStore = rows.endOfSections()
    val hasPinned = rows.any(ListRow::isPinned)
    val hasEnd = hasPinned && endOfStore < rows.size
    val placeOf = { at: Int -> tops.size + at + if (hasEnd && at >= endOfStore) 1 else 0 }
    val lit = remember { LitUp() }
    // Rows that go elsewhere stop a list that is scrolling, so they have to be there first.
    val settled by rememberUpdatedState(rows.takeIf { placed.leaving.isEmpty() }.orEmpty() to placeOf)
    LaunchedEffect(toShow) {
        if (toShow.isEmpty()) return@LaunchedEffect
        try {
            val (at, keys) = withTimeoutOrNull(A_WHILE) {
                snapshotFlow {
                    val (now, place) = settled
                    val found = now.withIndex().filter { (_, row) -> row.isAnyOf(toShow) }
                    found.firstOrNull()?.let { place(it.index) to found.map { (_, row) -> row.key }.toSet() }
                }.filterNotNull().first()
            } ?: return@LaunchedEffect
            place.animateScrollToItem(at, -place.layoutInfo.viewportSize.height / 3)
            lit.show(keys)
        } finally {
            onShown(toShow)
        }
    }
    val left = leftOfWait(still, placed.leaving.isNotEmpty())
    var before by remember { mutableStateOf(rows) }
    if (before != rows) {
        SideEffect {
            if (placed.hasLanded || placed.hasTurned) {
                place.requestScrollToItem(0)
            } else if (!hasSamePlaces(before, rows)) {
                val touchedAt = touched[0].takeIf { it != NOT_TOUCHED }
                rowToKeep(place.layoutInfo.spotsInSight(), before, rows, touchedAt)
                    ?.let { place.requestScrollToItem(placeOf(it.at), -it.top) }
            }
            before = rows
        }
    }
    val order = Triple(tops.map { it.key }, rows.map { it.key to it.group }, nothingLeft)
    val touches = Modifier.missingWhatJustMoved(place, order) {
        touched[0] = it
        still.touch()
    }

    LazyColumn(
        touches,
        state = place,
        contentPadding = PaddingValues(
            start = 12.dp,
            top = when {
                beganAt == null -> 0.dp
                tops.isNotEmpty() -> 12.dp
                rows.firstOrNull()?.isPinned == true -> 6.dp
                rows.firstOrNull() is ListRow.Heading -> 0.dp
                else -> 12.dp
            },
            end = 12.dp,
            bottom = 24.dp + covered,
        ),
    ) {
        items(tops, key = { it.key }, contentType = { it.key }) {
            val next = rows.firstOrNull().takeIf { _ -> it === tops.last() }
            val apart = when {
                next?.isPinned == true -> if (isAdding) 6.dp else BEFORE_SECTION
                isAdding || next is ListRow.Heading -> 0.dp
                else -> 16.dp
            }
            Box(Modifier.padding(bottom = apart)) { it.show() }
        }
        rows.forEachIndexed { at, row ->
            if (hasEnd && at == endOfStore) stickyHeader("end of the store", PINNED) { Spacer(Modifier) }
            when {
                row is ListRow.Heading && row.isPinned -> stickyHeader(row.key, PINNED) {
                    SectionName(row.name ?: stringResource(R.string.no_section), placed.rows.toGetIn(row.group, beganAt.orEmpty()))
                }

                row is ListRow.Heading -> item(row.key, ListRow.Heading::class) {
                    val items = placed.rows.itemsIn(row.group)
                    if (row.group == NEXT_TIME) {
                        Later(items.map { it.name }, isUnfolded) { isUnfolded = !isUnfolded }
                    } else {
                        Heading(row, items.size, isShopping = beganAt != null, onClear, onPutAway.takeIf { open.hasPantry })
                    }
                }

                row is ListRow.OfItem -> item(row.key, ListRow.OfItem::class) {
                    val item = row.item
                    val kept = item.kept.takeIf { row.group == NEEDS_A_LOOK && !row.isGone }
                    val onOpen = { onItem(item.id) }
                    val apart = if (rows.getOrNull(at + 1)?.isPinned == true) BEFORE_SECTION else 0.dp
                    val isHeld = Modifier.padding(bottom = apart).neverLower(row.group)
                    if (kept == null) {
                        ItemRow(
                            isHeld,
                            row,
                            open,
                            shown.list,
                            labels,
                            item.figures(open.things),
                            isFed,
                            showing,
                            now,
                            isUnsent = isWaiting && item.id in shown.unsent,
                            onOpen,
                            selecting,
                            make,
                            cue = Modifier
                                .then(if (row.key in placed.leaving) Modifier.waits(left) else Modifier)
                                .then(if (row.key in lit.keys) Modifier.isLitUp(lit) else Modifier),
                        )
                    } else {
                        Box(isHeld.padding(bottom = if (apart > 0.dp) 0.dp else 10.dp)) {
                            KeptOnList(item, kept, open.me, showing, now, onOpen) { make { resolveKept(item.id, it) } }
                        }
                    }
                }
            }
        }
        if (nothingLeft && !isGot) item(key = "all done") {
            if (inCart == null) NothingLeft(shown, onPutAway.takeIf { offersPutAway(open, shown) })
            if (beganAt == null) OftenBought(account, open, shown) { item, thingId -> make { add(shown.list.id, item, thingId) } }
        }
    }
}

private const val NOT_TOUCHED = Int.MIN_VALUE

/** How long to look for a row that is to be shown, since it may just have been removed. */
private const val A_WHILE = 1000L

private val BEFORE_SECTION = 12.dp

/** The name of a part of the store stays at the top while its rows are there. */
private val ListRow.isPinned get() = this is ListRow.Heading && isInSection

private fun ListRow.isAnyOf(ids: List<String>) =
    this is ListRow.OfItem && !isGone && (item.id in ids || item.alsoIds.any(ids::contains))

/** How much is still to get in a part of the store. A tap on it must not reach the row that has been scrolled under it. */
@Composable
private fun SectionName(name: String, toGet: Int) = Text(
    stringResource(R.string.section_count, name, toGet),
    Modifier
        .fillMaxWidth()
        .background(colors.page)
        .pointerInput(Unit) {}
        .heightIn(min = 28.dp)
        .wrapContentHeight()
        .padding(horizontal = 4.dp)
        .semantics { heading() },
    style = Type.group,
    color = colors.textSoft,
    maxLines = 2,
    overflow = TextOverflow.Ellipsis,
)

/** The rows as they are to be shown now, looked at again when they may move. */
@Composable
private fun stillRows(
    still: StillRows,
    next: List<ListRow>,
    items: List<Item>,
    added: List<String>,
    beganAt: String?,
    place: LazyListState,
    isElsewhere: Boolean,
    toShow: List<String>,
    acts: Int,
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
    LaunchedEffect(toShow) { if (toShow.isNotEmpty()) leave() }
    LaunchedEffect(acts) { if (acts > 0) leave() }
    LifecycleResumeEffect(Unit) { onPauseOrDispose { leave() } }
    LaunchedEffect(place) { snapshotFlow { place.isScrollInProgress }.collect { if (it) still.scroll() } }
    LaunchedEffect(next, looks) {
        if (still.left == 0L) return@LaunchedEffect
        while (still.left > 0) delay(still.left)
        still.settle()
        looks++
    }

    return remember(next, looks) { still.show(next, items, added, beganAt) }
}

/** What stands under a row stays there when the row has less to say. */
@Composable
private fun Modifier.neverLower(group: String): Modifier {
    var most by remember(group) { mutableIntStateOf(0) }

    return heightIn(min = with(LocalDensity.current) { most.toDp() }).onSizeChanged { most = maxOf(most, it.height) }
}

@Composable
private fun FedBy(feeding: List<FeedingApp>) =
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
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
private fun NothingLeft(shown: ShownList, onPutAway: (() -> Unit)?) =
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
    }

/** To someone who is shopping, when all is in the cart or kept for next time. */
@Composable
private fun NothingToGet(shown: ShownList, beganAt: String) =
    Surface(
        Modifier.fillMaxWidth(),
        RoundedCornerShape(14.dp),
        color = colors.chip,
        contentColor = colors.text,
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(stringResource(R.string.nothing_left), Modifier.semantics { heading() }, style = Type.heading)
            Text(leftText(shown) { it.isPutOff(beganAt) })
        }
    }

/** What is out of the way until next time, in one row that can be unfolded. */
@Composable
private fun Later(names: List<String>, isUnfolded: Boolean, onFold: () -> Unit) {
    val end = if (isUnfolded) 0.dp else 14.dp
    val fold = { onFold().let { true } }

    Surface(
        Modifier.fillMaxWidth().padding(top = 16.dp),
        RoundedCornerShape(14.dp, 14.dp, end, end),
        color = colors.surface,
        contentColor = colors.text,
    ) {
        Row(
            Modifier
                .clickable(role = Role.Button, onClick = onFold)
                .semantics { if (isUnfolded) collapse(action = fold) else expand(action = fold) }
                .heightIn(min = 60.dp)
                .padding(horizontal = 16.dp, vertical = 9.dp),
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Drawing(Icons.later, Modifier.padding(start = 2.dp), tint = colors.link)
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.next_time_count, names.size), style = Type.strong)
                if (!isUnfolded) {
                    Text(
                        names.joinToString(),
                        style = Type.small,
                        color = colors.textSoft,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Drawing(if (isUnfolded) Icons.up else Icons.down, size = 20.dp, tint = colors.textSoft)
        }
    }
}

@Composable
private fun Heading(row: ListRow.Heading, count: Int, isShopping: Boolean, onClear: (() -> Unit)?, onPutAway: (() -> Unit)?) =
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
                TICKED_OFF -> stringResource(if (isShopping) R.string.in_the_cart_count else R.string.ticked_off_count, count)
                else -> row.name.orEmpty()
            },
        )
        if (row.group == TICKED_OFF && onClear != null) {
            FlowRow(Modifier.padding(top = 8.dp)) {
                if (onPutAway != null) TextAction(stringResource(R.string.put_away), onPutAway)
                TextAction(stringResource(R.string.clear), onClear)
            }
        }
    }
