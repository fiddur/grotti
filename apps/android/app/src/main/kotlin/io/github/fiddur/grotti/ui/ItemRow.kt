package io.github.fiddur.grotti.ui

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Tick
import io.github.fiddur.grotti.core.Figures
import io.github.fiddur.grotti.core.InPantry
import io.github.fiddur.grotti.core.ListRow
import io.github.fiddur.grotti.core.NEXT_TIME
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.Turns
import io.github.fiddur.grotti.core.adderOn
import io.github.fiddur.grotti.core.figures
import io.github.fiddur.grotti.core.isForNextTime
import io.github.fiddur.grotti.core.isPutOff
import io.github.fiddur.grotti.core.isSamePersonAs
import io.github.fiddur.grotti.core.isTicked
import io.github.fiddur.grotti.core.lastPutOff
import io.github.fiddur.grotti.core.reasons
import io.github.fiddur.grotti.core.showQuantities
import java.time.Instant

/** One thing on the list. While someone shops, all of the row ticks it off, and it is held to be opened. */
@Composable
fun ItemRow(
    modifier: Modifier,
    row: ListRow.OfItem,
    open: OpenList,
    list: ListSummary,
    figures: Figures?,
    isFed: Boolean,
    showing: Showing,
    now: Instant,
    isUnsent: Boolean,
    onOpen: () -> Unit,
    make: Make,
    cue: Modifier = Modifier,
) {
    if (row.isGone) return GoneRow(modifier, cue, row, isPlanned = open.beganAt == null)
    val item = row.item
    val beganAt = open.beganAt
    val isTicked = item.isTicked
    val amount = when {
        item.enough && figures != null && !isTicked -> emptyList()
        item.enough || (isTicked && item.toBuy.isEmpty()) -> item.total
        else -> item.toBuy
    }.let { showQuantities(it, showing) }
    val isAmongLater = row.group == NEXT_TIME
    val below = if (isAmongLater) null else below(item, open, figures, isFed, showing, now, isUnsent)
    val showsRecipes = beganAt == null && !isFed && !isTicked && !isUnsent && item.reasons.isNotEmpty()
    val top = if (row.isFirst && !isAmongLater) 14.dp else 0.dp
    val bottom = if (row.isLast) 14.dp else 0.dp
    val recipes = item.reasons.takeIf { showsRecipes }.orEmpty()

    Surface(modifier, RoundedCornerShape(top, top, bottom, bottom), color = colors.surface, contentColor = colors.text) {
        Column(cue) {
            if (isAmongLater && row.isFirst) HorizontalDivider(color = colors.line)
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).heightIn(min = 64.dp)) {
                if (beganAt == null) {
                    TickOff(item, make)
                    Between()
                    Row(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clickable(role = Role.Button, onClick = onOpen)
                            .padding(start = BESIDE_LINE, top = 9.dp, end = 10.dp, bottom = 9.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val mark: @Composable () -> Unit = { NextTimeMark() }
                        val isMarked = item.isForNextTime(list) && !item.enough
                        NameAndMore(Modifier.weight(1f), item, isTicked, amount, below, recipes, mark.takeIf { isMarked })
                        Icon(Icons.next, contentDescription = null, Modifier.size(20.dp), tint = colors.textSoft)
                    }
                } else {
                    val isAway = item.isPutOff(beganAt)
                    val canWait = item.canWait
                    Row(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .ticksOff(item, listOfNotNull(amount.ifEmpty { null }, below?.text), onOpen, make)
                            .padding(top = 9.dp, end = 8.dp, bottom = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.width(TICK), contentAlignment = Alignment.Center) {
                            Tick(isTicked, isFaint = isAway && !isAmongLater)
                        }
                        NameAndMore(Modifier.weight(1f), item, isTicked || (isAway && !isAmongLater), amount, below, recipes)
                        if (!canWait) Spacer(Modifier.width(roomBeside() + 1.dp))
                    }
                    if (canWait) {
                        Between()
                        NextTime(item, isAway, isAmongLater, make)
                    }
                }
            }
            if (!row.isLast) HorizontalDivider(color = colors.line)
        }
    }
}

/** Whether someone who shops can leave it for next time. */
val Item.canWait: Boolean
    get() = !isTicked && !enough && kept == null

private val TICK = 58.dp

private val BESIDE_LINE = 10.dp

/** Stands between the two parts of a row that do different things when they are pressed. */
@Composable
private fun RowScope.Between() =
    Box(Modifier.align(Alignment.CenterVertically).size(1.dp, 24.dp).background(colors.line))

/** Has room for what the arrow turns into, so that nothing moves when it does. */
@Composable
private fun pill(): Dp = with(LocalDensity.current) { 52.sp.toDp() }.coerceAtLeast(52.dp)

@Composable
private fun roomBeside(): Dp = pill() + 12.dp

fun Modifier.watchingTurns(turns: Turns): Modifier = watchingTouches(turns) {
    when (it.type) {
        PointerEventType.Press -> turns.press()
        PointerEventType.Release -> turns.release()
    }
}

private fun Make.turn(item: Item) =
    this { if (item.isTicked) untick(item.listId, item.id) else tick(item.listId, item.id) }

@Composable
private fun TickOff(item: Item, make: Make) {
    val tickOff = stringResource(R.string.tick_off, item.name)
    val turns = remember { Turns(SystemClock::elapsedRealtime) }.apply { shows(item.isTicked) }

    Box(
        Modifier
            .width(TICK)
            .fillMaxHeight()
            .watchingTurns(turns)
            .toggleable(item.isTicked, role = Role.Checkbox) { if (turns.mayTurn()) make.turn(item) }
            .semantics { contentDescription = tickOff },
        contentAlignment = Alignment.Center,
    ) {
        Tick(item.isTicked)
    }
}

/** For a whole row, which also tells what else is written in it to someone who hears it. */
@Composable
private fun Modifier.ticksOff(item: Item, more: List<String>, onHold: () -> Unit, make: Make): Modifier {
    val said = (listOf(stringResource(R.string.tick_off, item.name)) + more).joinToString()
    val turns = remember { Turns(SystemClock::elapsedRealtime) }.apply { shows(item.isTicked) }

    return watchingTurns(turns)
        .combinedClickable(role = Role.Checkbox, onLongClick = onHold) { if (turns.mayTurn()) make.turn(item) }
        .semantics {
            contentDescription = said
            toggleableState = ToggleableState(item.isTicked)
        }
}

@Composable
private fun NextTime(item: Item, isAway: Boolean, isAmongLater: Boolean, make: Make) {
    val turns = remember { Turns(SystemClock::elapsedRealtime) }.apply { shows(isAway) }
    val said = stringResource(
        when {
            !isAway -> R.string.next_time_named
            isAmongLater -> R.string.get_now_named
            else -> R.string.next_time_undo_named
        },
        item.name,
    )

    Box(
        Modifier
            .widthIn(min = roomBeside())
            .fillMaxHeight()
            .watchingTurns(turns)
            .clickable(role = Role.Button) {
                if (turns.mayTurn()) make { if (isAway) bringBack(item.listId, item.id) else putOff(item.listId, item.id) }
            }
            .semantics { contentDescription = said },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier
                .padding(horizontal = 6.dp)
                .widthIn(min = pill())
                .heightIn(min = 38.dp)
                .border(1.dp, colors.fieldBorder, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            if (isAway) {
                Text(
                    stringResource(if (isAmongLater) R.string.get_now else R.string.next_time_undo),
                    Modifier.padding(horizontal = if (isAmongLater) 12.dp else 4.dp).clearAndSetSemantics {},
                    style = Type.small.copy(fontWeight = FontWeight.Bold),
                    color = colors.link,
                )
            } else {
                Drawing(Icons.later, size = 23.dp, tint = colors.link)
            }
        }
    }
}

@Composable
private fun NextTimeMark() =
    Row(
        Modifier.background(colors.chip, CircleShape).padding(horizontal = 10.dp, vertical = 1.5.dp),
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Drawing(Icons.later, size = 14.dp)
        Text(stringResource(R.string.next_time), style = Type.tab.copy(fontWeight = FontWeight.SemiBold), maxLines = 1)
    }

@Composable
private fun HowMuch(amount: String) {
    if (amount.isEmpty()) return
    Text(
        amount,
        Modifier.widthIn(max = 130.dp),
        style = Type.strong,
        color = colors.textSoft,
        textAlign = TextAlign.End,
    )
}

/** The name and the amount, with room for a line under them from the start, since what is ticked gets one. */
@Composable
private fun NameAndMore(
    modifier: Modifier,
    item: Item,
    isSoft: Boolean,
    amount: String,
    below: About?,
    recipes: List<String>,
    mark: (@Composable () -> Unit)? = null,
) {
    val lineItWouldHave = with(LocalDensity.current) { Type.small.lineHeight.toDp() }
    val room = if (below == null && recipes.isEmpty() && mark == null) lineItWouldHave / 2 else 0.dp

    Column(modifier.padding(vertical = room)) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                item.name,
                Modifier.weight(1f),
                color = if (isSoft) colors.textSoft else colors.text,
                style = if (item.isTicked) Type.strong.copy(textDecoration = TextDecoration.LineThrough) else Type.strong,
            )
            HowMuch(amount)
        }
        if (below != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                mark?.invoke()
                Small(below.text, below.icon, below.lines)
            }
        }
        if (recipes.isNotEmpty()) {
            Recipes(recipes, mark.takeIf { below == null })
        } else if (below == null) {
            mark?.invoke()
        }
    }
}

/** Somebody has removed it. The row stays for a while, so that the ones under it do not move. */
@Composable
private fun GoneRow(modifier: Modifier, cue: Modifier, row: ListRow.OfItem, isPlanned: Boolean) =
    InCard(row.isFirst, row.isLast, modifier.fillMaxWidth()) {
        val start = if (isPlanned) TICK + 1.dp + BESIDE_LINE else TICK
        Column(
            cue.fillMaxWidth().heightIn(min = 64.dp).padding(start = start, top = 9.dp, end = 10.dp, bottom = 9.dp),
            verticalArrangement = Arrangement.Center,
        ) {
            Text(row.item.name, style = Type.strong, color = colors.textSoft)
            Small(stringResource(R.string.item_gone))
        }
    }

private data class About(val text: String, val icon: ImageVector? = null, val lines: Int = 1)

@Composable
fun putOffBy(put: Tick, me: Author?, now: Instant): String = momentText(put.at, now).let { time ->
    if (put.by.isMe(me)) stringResource(R.string.put_off_by_you, time) else stringResource(R.string.put_off_by, nameOf(put.by), time)
}

/** Who has done it is told by the row, so on a phone there is only who and when. */
@Composable
private fun doneTo(put: Tick?, tick: Tick?, me: Author?, now: Instant): String? = when {
    put != null -> if (isNarrow()) {
        stringResource(R.string.next_time_by, whoIs(put.by, me), shortMoment(put.at, now))
    } else {
        putOffBy(put, me, now)
    }

    tick != null -> if (isNarrow()) {
        stringResource(R.string.who_when, whoIs(tick.by, me), shortMoment(tick.at, now))
    } else {
        tickedBy(tick, me, now)
    }

    else -> null
}

@Composable
fun tickedBy(tick: Tick, me: Author?, now: Instant): String = momentText(tick.at, now).let { time ->
    if (tick.by.isMe(me)) stringResource(R.string.ticked_by_you, time) else stringResource(R.string.ticked_by, nameOf(tick.by), time)
}

@Composable
private fun putOffText(item: Item, me: Author?, now: Instant, beganAt: String): String? {
    val put = item.lastPutOff?.takeIf { !item.isTicked } ?: return null

    return if (put.by.isMe(me) && item.isPutOff(beganAt)) stringResource(R.string.next_time) else doneTo(put, null, me, now)
}

/** The line under the name of an item. */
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
    val putOff = open.beganAt?.let { putOffText(item, me, now, it) }

    return when {
        putOff != null -> About(putOff)

        isUnsent -> About(stringResource(R.string.not_sent_yet), Icons.clock)

        tick != null -> About(doneTo(null, tick, me, now).orEmpty())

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

/** What it is for. Each has its full width, since a row as low as it can be otherwise has no room for the last ones. */
@Composable
private fun Recipes(labels: List<String>, mark: (@Composable () -> Unit)?) =
    FlowRow(
        Modifier.padding(top = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        if (mark != null) Box(Modifier.width(IntrinsicSize.Max)) { mark() }
        labels.forEach {
            Text(
                it,
                Modifier.width(IntrinsicSize.Max).background(colors.chip, CircleShape).padding(horizontal = 10.dp, vertical = 2.dp),
                style = Type.small,
            )
        }
    }

@Composable
private fun Tick(isTicked: Boolean, isFaint: Boolean = false) {
    val round = Modifier.size(28.dp)

    if (isTicked) {
        Box(round.background(colors.accent, CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.check, contentDescription = null, Modifier.size(18.dp), tint = colors.onAccent)
        }
    } else {
        Box(round.border(2.dp, if (isFaint) colors.line else colors.control, CircleShape))
    }
}
