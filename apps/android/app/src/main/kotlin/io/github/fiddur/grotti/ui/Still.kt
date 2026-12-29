package io.github.fiddur.grotti.ui

import android.os.SystemClock
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.withInfiniteAnimationFrameMillis
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyListLayoutInfo
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.FloatState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.core.Area
import io.github.fiddur.grotti.core.JUST_NOW
import io.github.fiddur.grotti.core.JustMoved
import io.github.fiddur.grotti.core.Lying
import io.github.fiddur.grotti.core.STILL
import io.github.fiddur.grotti.core.Spot
import io.github.fiddur.grotti.core.StillRows
import io.github.fiddur.grotti.core.below
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay

private val FAR = 8.dp

/** What a heading that stays at the top is called, for [LazyListLayoutInfo.spots]. */
const val PINNED = "pinned"

/** Without the headings that stay at the top, which have not moved when the rows have been scrolled under them. */
fun LazyListLayoutInfo.spots(): List<Spot> =
    visibleItemsInfo.filter { it.contentType != PINNED }.map { Spot("${it.key}", it.offset, it.size) }

/** The [spots] that are not hidden by a heading that stays at the top. */
fun LazyListLayoutInfo.spotsInSight(): List<Spot> {
    val pinned = visibleItemsInfo.filter { it.contentType == PINNED && it.offset <= 0 }

    return spots().below(pinned.maxOfOrNull { it.offset + it.size } ?: Int.MIN_VALUE)
}

fun Modifier.watchingTouches(key: Any?, onTouch: (PointerEvent) -> Unit): Modifier = pointerInput(key) {
    awaitPointerEventScope { while (true) onTouch(awaitPointerEvent(PointerEventPass.Initial)) }
}

private class Drawn(var order: Any?, var search: String, var before: LazyListLayoutInfo? = null, var last: LazyListLayoutInfo? = null)

/**
 * For a list whose rows can change places by themselves. A finger that comes down on a row that has just moved was on its
 * way to something else, so it does nothing. [order] is what the places come from, and [onTouch] is told how far down.
 * The flow tells of new places a little after they are drawn, so a finger looks for itself too. Someone who changes the
 * [search] means what it finds, so that may be pressed at once.
 */
@Composable
fun Modifier.missingWhatJustMoved(
    place: LazyListState,
    order: Any?,
    search: String = "",
    onTouch: (y: Int) -> Unit = {},
): Modifier {
    val moved = remember { JustMoved(SystemClock::elapsedRealtime) }
    val drawn = remember { Drawn(order, search) }
    val far = with(LocalDensity.current) { FAR.roundToPx() }
    val tell by rememberUpdatedState(onTouch)

    if (drawn.order != order || drawn.search != search) {
        SideEffect {
            val isSearch = drawn.search != search
            drawn.before = place.layoutInfo.takeIf { !isSearch && it.visibleItemsInfo.isNotEmpty() }
            if (isSearch) drawn.last = null
            drawn.order = order
            drawn.search = search
        }
    }
    val look = { now: LazyListLayoutInfo ->
        val before = drawn.before
        if (before == null) {
            drawn.last?.let { moved.lookAtHeights(it.spots(), now.spots(), far) }
        } else if (before !== now) {
            moved.look(before.spots(), now.spots(), far)
            drawn.before = null
        }
        drawn.last = now
    }
    LaunchedEffect(place) { snapshotFlow { place.layoutInfo }.collect { look(it) } }

    return watchingTouches(place) { event ->
        look(place.layoutInfo)
        val y = event.changes.first().position.y.toInt() + place.layoutInfo.viewportStartOffset
        val row = place.layoutInfo.spots().find { y in it.top..<it.top + it.height }
        if (event.type == PointerEventType.Press && row != null && row.key in moved) event.changes.forEach { it.consume() }
        tell(y)
    }
}

/**
 * For half a second after all of it has moved on its page, changed size or got something else to show, a finger that comes
 * down here was on its way elsewhere.
 */
@Composable
fun Modifier.missedWhenItMoves(shows: Any? = null): Modifier {
    val changed = remember { longArrayOf(0) }
    val showed = remember { arrayOf(shows) }
    if (showed[0] != shows) {
        SideEffect {
            changed[0] = SystemClock.elapsedRealtime()
            showed[0] = shows
        }
    }
    val was = remember { arrayOfNulls<Rect>(1) }
    val page = LocalSliding.current

    return onGloballyPositioned {
        val now = if (page == null) it.boundsInWindow() else page.at?.localBoundingBoxOf(it)
        if (was[0] != null && was[0] != now) changed[0] = SystemClock.elapsedRealtime()
        was[0] = now
    }.watchingTouches(Unit) { event ->
        val isNew = SystemClock.elapsedRealtime() - changed[0] < JUST_NOW
        if (event.type == PointerEventType.Press && isNew) event.changes.forEach { it.consume() }
    }
}

/**
 * For half a second after what is above it on the page has pushed it, a finger that comes down here does nothing. The same
 * goes for what [isLate], since it has come where something else was.
 */
@Composable
fun Modifier.missedWhenPushed(isLate: Boolean = false): Modifier {
    val pushedAt = remember { longArrayOf(if (isLate) SystemClock.elapsedRealtime() else 0) }
    val was = remember { arrayOfNulls<Offset>(1) }

    return onGloballyPositioned {
        val now = it.positionInParent()
        if (was[0] != null && was[0] != now) pushedAt[0] = SystemClock.elapsedRealtime()
        was[0] = now
    }.watchingTouches(Unit) { event ->
        val isNew = SystemClock.elapsedRealtime() - pushedAt[0] < JUST_NOW
        if (event.type == PointerEventType.Press && isNew) event.changes.forEach { it.consume() }
    }
}

/** Whether this has been drawn before, so that what is new in it now has come while someone looked. */
@Composable
fun isDrawn(): Boolean {
    val drawn = remember { booleanArrayOf(false) }
    SideEffect { drawn[0] = true }

    return drawn[0]
}

/** [Rows] that can come and go while someone looks at them. */
@Composable
fun <One> ChangingRows(all: List<One>, idOf: (One) -> Any?, row: @Composable (One) -> Unit) {
    val isLate = isDrawn()

    Surface(Modifier.fillMaxWidth(), RoundedCornerShape(14.dp), color = colors.surface, contentColor = colors.text) {
        Column {
            all.forEachIndexed { at, one ->
                key(idOf(one)) {
                    Column(Modifier.missedWhenPushed(isLate)) {
                        if (at > 0) HorizontalDivider(color = colors.line)
                        row(one)
                    }
                }
            }
        }
    }
}

/** For what [OnTop] lies on. A finger that was on its way to a message that has just gone does nothing to what was under it. */
@Composable
fun Modifier.missedWhereItLay(lying: Lying): Modifier = watchingTouches(lying) { event ->
    val (x, y) = event.changes.first().position
    if (event.type == PointerEventType.Press && lying.justLeft(x, y)) event.changes.forEach { it.consume() }
}

/** Also of what has no height, for which boundsInParent only tells of nothing at all. */
private fun LayoutCoordinates.area(): Area {
    val (left, top) = positionInParent()

    return Area(left, top, left + size.width, top + size.height)
}

/** Something to tell. [isLate] is for what never is a part of the page, since it comes and goes by itself. */
class Message(val key: String, val isLate: Boolean = false, val show: @Composable () -> Unit)

class Told(val first: List<Message>, val later: List<Message>)

/**
 * What is told when a page opens is first on it. What comes later must not push the page down under a finger, so it goes
 * [OnTop]. [all] is null until it has been read, and [page] is what is open.
 */
@Composable
fun told(page: Any?, all: List<Message>?): Told {
    val there = remember(page, all == null) { all.orEmpty().filterNot { it.isLate }.map { it.key }.toSet() }
    val (first, later) = all.orEmpty().partition { it.key in there }

    return Told(first, later)
}

val LocalIsOnTop = staticCompositionLocalOf { false }

/** How much of the end of the page [OnTop] has covered. */
val LocalCovered = compositionLocalOf { 0.dp }

@Composable
fun Messages(messages: List<Message>) = Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
    messages.forEach { key(it.key) { Box(Modifier.missedWhenPushed()) { it.show() } } }
}

/** How much of the end of a page [OnTop] has covered, which the page can be scrolled past. It only grows. */
class Covered {
    var height by mutableStateOf(0.dp)
        private set

    fun by(covered: Dp) {
        height = maxOf(height, covered)
    }
}

/** Lies over the end of a page, on no more than a part of the screen. */
@Composable
fun BoxScope.OnTop(messages: List<Message>, covered: Covered, lying: Lying, modifier: Modifier = Modifier) {
    val density = LocalDensity.current
    val far = with(density) { FAR.toPx() }
    val most = with(density) { (LocalWindowInfo.current.containerSize.height * 0.45f).toDp() }

    Column(
        modifier
            .align(Alignment.BottomCenter)
            .widthIn(max = 720.dp)
            .fillMaxWidth()
            .heightIn(max = most)
            .onSizeChanged { covered.by(with(density) { it.height.toDp() }) }
            .onGloballyPositioned { lying.at(it.area(), far) }
            .missedWhenItMoves()
            .verticalScroll(rememberScrollState(), reverseScrolling = true)
            .padding(horizontal = 12.dp),
    ) {
        if (messages.isNotEmpty()) {
            CompositionLocalProvider(LocalIsOnTop provides true) {
                Column(Modifier.padding(top = 12.dp, bottom = 12.dp)) { Messages(messages) }
            }
        }
    }
}

/** For half a second after there is something new here, a finger that comes down was on its way to what was here before. */
@Composable
fun Modifier.missedWhenNew(what: Any?): Modifier {
    val since = remember(what) { SystemClock.elapsedRealtime() }

    return watchingTouches(since) { event ->
        val isNew = SystemClock.elapsedRealtime() - since < JUST_NOW
        if (event.type == PointerEventType.Press && isNew) event.changes.forEach { it.consume() }
    }
}

private val LINE = 2.dp

/** How much is left of the wait until the rows move, from 1 to 0. It is only to be read when something is drawn. */
@Composable
fun leftOfWait(still: StillRows, isWaiting: Boolean): FloatState {
    val left = remember { mutableFloatStateOf(1f) }
    if (isWaiting) {
        LaunchedEffect(Unit) {
            left.floatValue = 1f
            if (currentCoroutineContext()[MotionDurationScale]?.scaleFactor == 0f) return@LaunchedEffect
            while (true) withInfiniteAnimationFrameMillis { left.floatValue = still.left.toFloat() / STILL }
        }
    }

    return left
}

/** Tells by a line that gets shorter that a row only waits in its place. */
@Composable
fun Modifier.waits(left: FloatState): Modifier {
    val color = colors.controlOn

    return drawWithContent {
        drawContent()
        val high = LINE.toPx()
        drawRect(color, Offset(0f, size.height - high), Size(size.width * left.floatValue, high))
    }
}

/** Lights up what someone has asked to be shown, for a moment. */
class LitUp {
    var keys by mutableStateOf(emptySet<String>())
        private set
    val light = Animatable(0f)

    suspend fun show(rows: Set<String>) {
        keys = rows
        light.snapTo(1f)
        delay(A_LOOK)
        light.animateTo(0f, tween(FADES))
        keys = emptySet()
    }
}

private const val A_LOOK = 900L
private const val FADES = 700

@Composable
fun Modifier.isLitUp(by: LitUp): Modifier {
    val color = colors.highlight

    return drawBehind { drawRect(color, alpha = by.light.value) }
}

/** Neither seen nor pressed, but what is around it stays where it is. */
fun Modifier.onlyRoom(): Modifier = layout { measurable, constraints ->
    val room = measurable.measure(constraints)

    layout(room.width, room.height) {}
}
