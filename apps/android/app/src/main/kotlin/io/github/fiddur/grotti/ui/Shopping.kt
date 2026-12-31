package io.github.fiddur.grotti.ui

import android.os.SystemClock
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.core.AddedMeanwhile
import io.github.fiddur.grotti.core.JUST_NOW
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.Turns
import io.github.fiddur.grotti.core.clearable
import io.github.fiddur.grotti.core.countedWhile
import io.github.fiddur.grotti.core.isForNextTime
import io.github.fiddur.grotti.core.isLeft
import io.github.fiddur.grotti.core.lookedAtSince
import io.github.fiddur.grotti.core.whatIsLeft
import io.github.fiddur.grotti.scope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val NOW_AND_THEN = 60_000L

/** The list on this phone, read again when nobody has touched it for so long that the shopping is over. */
@Composable
fun Account.opened(listId: String): State<OpenList?> {
    var looks by remember { mutableIntStateOf(0) }
    val found = here(listId, looks) { open(listId) }
    val beganAt = found.value?.beganAt

    LaunchedEffect(beganAt) {
        if (beganAt == null) return@LaunchedEffect
        while (true) {
            val trip = withContext(Dispatchers.IO) { lists.trips.on(listId) } ?: break
            delay(lists.trips.left(trip).toMillis() + 1)
        }
        looks++
    }
    LifecycleResumeEffect(Unit) {
        looks++
        onPauseOrDispose {}
    }

    return found
}

/** Whoever touches the page is still shopping. */
@Composable
fun Modifier.touchesShopping(account: Account, listId: String, beganAt: String?): Modifier {
    val scope = LocalContext.current.scope
    val touchedAt = remember(beganAt) { longArrayOf(-NOW_AND_THEN) }

    return if (beganAt == null) this else watchingTouches(beganAt) {
        val now = SystemClock.elapsedRealtime()
        if (it.type == PointerEventType.Press && now - touchedAt[0] >= NOW_AND_THEN) {
            touchedAt[0] = now
            scope.launch { account.save { account.lists.trips.touch(listId) } }
        }
    }
}

/** Starts to shop, or is done with it. The second of two quick taps would take back the first, so it does nothing. */
@Composable
fun turningShopping(open: OpenList, listId: String, make: Make): () -> Unit {
    val turnedAt = remember { longArrayOf(-JUST_NOW) }
    val isShopping = open.beganAt != null

    return {
        val now = SystemClock.elapsedRealtime()
        if (now - turnedAt[0] >= JUST_NOW) {
            turnedAt[0] = now
            make { if (isShopping) stopShopping(listId) else startShopping(listId) }
        }
    }
}

@Composable
fun ShopButton(isShopping: Boolean, isMain: Boolean, onTurn: () -> Unit) =
    Button(
        onClick = onTurn,
        modifier = Modifier.missedWhenNew(isShopping).widthIn(min = 136.dp).heightIn(min = 54.dp),
        shape = RoundedCornerShape(10.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = if (isMain) colors.accent else colors.surface,
            contentColor = if (isMain) colors.onAccent else colors.text,
        ),
        border = BorderStroke(1.dp, if (isMain) colors.accent else colors.fieldBorder),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
    ) {
        val icon = if (!isShopping) Icons.cart else Icons.check.takeIf { isMain }
        if (icon != null) Drawing(icon, Modifier.padding(end = 9.dp))
        Text(stringResource(if (isShopping) R.string.done else R.string.shop), style = Type.button.copy(fontSize = 19.sp))
    }

/** On [FullPage]'s green top. */
@Composable
fun ShoppingHeader(shown: ShownList, beganAt: String, about: String, onBack: () -> Unit) {
    val counted = shown.countedWhile(beganAt)

    PageHeader(shown.list.name, onBack, beside = { Dial(counted.left, counted.ticked, rest = colors.barLine) }) {
        Row(
            Modifier.heightIn(min = 24.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Drawing(Icons.cart, size = 16.dp, tint = colors.barTextSoft)
            Text(about, style = Type.small, color = colors.barTextSoft, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/**
 * What is told of what is in the cart, until someone closes it. When somebody else empties the cart it goes together with
 * the rows, and says the same until then.
 */
class CartCard(val told: ShownList?, val close: () -> Unit) {
    val isShown get() = told != null
}

/**
 * It only comes when someone is done with shopping on this page. Otherwise what is in the cart is seen to beside its
 * heading. The web has the same in lists/cart-card.tsx.
 */
@Composable
fun cartCard(shown: ShownList, beganAt: String?): CartCard {
    var hasShopped by rememberSaveable { mutableStateOf(false) }
    val isWorthIt = shown.clearable.isNotEmpty()
    var isOpen by rememberSaveable(beganAt) { mutableStateOf(beganAt == null && isWorthIt && hasShopped) }
    if (beganAt != null) SideEffect { hasShopped = true }
    val last = remember { arrayOf(shown) }
    if (isWorthIt) last[0] = shown

    return CartCard(last[0].takeIf { isOpen }) { isOpen = false }
}

@Composable
fun leftText(shown: ShownList, isLater: (Item) -> Boolean): String {
    val (later, others) = shown.whatIsLeft(isLater)
    if (later + others == 0) return stringResource(R.string.all_in_cart)

    return listOfNotNull(
        if (later == 0) null else pluralStringResource(R.plurals.things_for_next_time, later, later),
        if (others == 0) null else pluralStringResource(R.plurals.things_left, others, others),
    ).joinToString(" ")
}

/** The most that can be told of what is left, so that nothing moves when somebody else leaves something for next time. */
@Composable
private fun longestLeftText(shown: ShownList): String {
    val count = shown.items.count { it.isLeft }.coerceAtLeast(1)

    return listOf(R.plurals.things_for_next_time, R.plurals.things_left)
        .map { pluralStringResource(it, count, count) }
        .joinToString(" ")
}

@Composable
private fun Highlighted(content: @Composable () -> Unit) =
    Surface(
        Modifier.fillMaxWidth(),
        RoundedCornerShape(14.dp),
        color = colors.highlight,
        contentColor = colors.text,
        content = content,
    )

@Composable
fun InTheCart(shown: ShownList, onClear: () -> Unit, onPutAway: (() -> Unit)?, onClose: () -> Unit) = Highlighted {
    Column(
        Modifier.padding(start = 16.dp, top = 4.dp, end = 4.dp, bottom = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f).padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                val count = shown.clearable.size
                Text(
                    pluralStringResource(R.plurals.things_in_cart, count, count),
                    Modifier.semantics { heading() },
                    style = Type.heading,
                )
                Box {
                    val style = Type.small.copy(fontSize = 15.sp)
                    Text(leftText(shown) { it.isForNextTime(shown.list) }, style = style)
                    Text(longestLeftText(shown), Modifier.alpha(0f).clearAndSetSemantics {}, style = style)
                }
            }
            IconAction(Icons.cross, stringResource(R.string.close), onClose)
        }
        Row(Modifier.padding(end = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val clear = stringResource(R.string.clear)
            if (onPutAway == null) {
                MainButton(clear, onClear, Modifier.weight(1f))
            } else {
                MainButton(stringResource(R.string.put_away), onPutAway, Modifier.weight(1f))
                PlainButton(clear, onClear, Modifier.heightIn(min = 54.dp))
            }
        }
    }
}

@Composable
fun ShoppingHint(onClose: () -> Unit) = Highlighted {
    Row(
        Modifier.padding(start = 16.dp, top = 6.dp, end = 4.dp, bottom = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(stringResource(R.string.shopping_hint), Modifier.weight(1f).padding(vertical = 6.dp))
        IconAction(Icons.cross, stringResource(R.string.close), onClose)
    }
}

private val meanwhileInBundle = Saver<AddedMeanwhile, String>(
    save = { apiJson.encodeToString(it) },
    restore = { apiJson.decodeFromString(it) },
)

/** To someone who is shopping, of what others have added since they opened the list. It must not push the rows. */
@Composable
fun addedMeanwhile(shown: ShownList, beganAt: String, me: Author?, onShow: (ids: List<String>) -> Unit): Message? {
    if (me == null) return null
    var saved by rememberSaveable(beganAt, stateSaver = meanwhileInBundle) { mutableStateOf(shown.lookedAtSince(beganAt)) }
    val now = (saved.takeIf { it.beganAt == beganAt } ?: shown.lookedAtSince(beganAt)).with(shown, me)
    SideEffect { saved = now }
    val untold = now.untold.mapNotNull { (id, by) -> shown.item(id)?.let { it to by } }
    if (untold.isEmpty()) return null
    val close = { saved = now.told() }

    return Message("added meanwhile", isLate = true) {
        val one = untold.singleOrNull()
        ToldInPassing(
            Icons.plus,
            if (one == null) {
                pluralStringResource(R.plurals.added_while_shopping_many, untold.size, untold.size)
            } else {
                stringResource(R.string.added_while_shopping, whoAdded(one.second, me), one.first.name)
            },
            stringResource(R.string.show_added),
            onAct = {
                close()
                onShow(now.untold.map { it.id })
            },
            close,
        )
    }
}

/** What comes through an app that someone has connected themself, such as ICA, may be from anybody. */
@Composable
private fun whoAdded(by: Author, me: Author): String = by.through?.takeIf { by.isMe(me) } ?: nameOf(by)

/** Lies on top of the end of a page, perhaps with something to do about it, and more to tell [about] it. */
@Composable
fun ToldInPassing(icon: ImageVector, text: String, act: String?, onAct: () -> Unit, onClose: () -> Unit, about: String? = null) =
    Surface(
        Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
        RoundedCornerShape(14.dp),
        color = colors.chip,
        contentColor = colors.text,
        shadowElevation = 6.dp,
        border = BorderStroke(1.dp, colors.line),
    ) {
        Row(
            Modifier.heightIn(min = 60.dp).padding(start = 16.dp, top = 4.dp, end = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Drawing(icon, Modifier.padding(end = 12.dp))
            Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
                Text(text, maxLines = 3, overflow = TextOverflow.Ellipsis)
                if (about != null) Text(about, style = Type.small, color = colors.textSoft)
            }
            if (act != null) TextAction(act, onAct)
            IconAction(Icons.cross, stringResource(R.string.close), onClose)
        }
    }

/**
 * For the page of one thing, to someone who is shopping. It has room for what is told [about] who did something with it, and
 * stays where it is when somebody else has ticked it off, so that nothing under it moves.
 */
@Composable
fun NextTimeOrNow(about: String?, isAway: Boolean, isPossible: Boolean, onNextTime: () -> Unit, onTick: () -> Unit) {
    val turns = remember { Turns(SystemClock::elapsedRealtime) }.apply { if (isPossible) shows(isAway) }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        MainButton(stringResource(R.string.tick_it_off), onTick, Modifier.fillMaxWidth(), enabled = isPossible, icon = Icons.check)
        PlainButton(
            stringResource(if (isAway) R.string.get_now else R.string.get_next_time),
            { if (turns.mayTurn()) onNextTime() },
            Modifier.fillMaxWidth().watchingTurns(turns),
            enabled = isPossible,
            icon = if (isAway) Icons.cart else Icons.later,
        )
        Text(about.orEmpty(), color = colors.textSoft, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
