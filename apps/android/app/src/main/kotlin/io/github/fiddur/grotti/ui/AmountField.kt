package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleStartEffect
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.core.AmountWritten
import io.github.fiddur.grotti.core.merge.Count

const val LONGEST_AMOUNT = 60

private val inBundle = listSaver<AmountWritten, Any>(
    save = { listOf(it.text, it.settled, it.isSent, it.isWrong) },
    restore = { (text, settled, isSent, isWrong) ->
        AmountWritten(text as String, settled as String, isSent as Boolean, isWrong as Boolean)
    },
)

/** What stands in an amount field, for the buttons beside it that depend on it. */
class AmountHeld(state: MutableState<AmountWritten>, private val now: String, private val onAmount: (Quantity?) -> Unit) {
    var written by state
        private set

    fun write(text: String) {
        written = written.write(text)
    }

    fun save() {
        val (after, amount) = written.done(now)
        written = after
        amount?.let { onAmount(it.quantity) }
    }

    fun choose(level: StockLevel, stock: Stock): Count? {
        val (after, count) = written.choose(level, stock, now)
        written = after

        return count
    }

    /** The level to show for [stock], which follows what is written until somebody has said something else. */
    @Composable
    fun levelOf(stock: Stock): StockLevel {
        val over = remember(written) { stock.level }

        return if (over == stock.level) written.levelOver(stock.level, now) else stock.level
    }

    fun empty() {
        written = written.emptied(now)
    }
}

/** What is written is saved when someone is done with it, also by leaving the page. */
@Composable
fun holdingAmount(now: String, level: StockLevel? = null, onAmount: (Quantity?) -> Unit): AmountHeld {
    val state = rememberSaveable(stateSaver = inBundle) { mutableStateOf(AmountWritten(now)) }
    val held = AmountHeld(state, now, onAmount)
    val latest by rememberUpdatedState(held)

    LaunchedEffect(now) { state.value = state.value.follow(now) }
    LaunchedEffect(level) { state.value = state.value.followLevel(now) }
    LifecycleStartEffect(Unit) { onStopOrDispose { latest.save() } }

    return held
}

/** With [about] it is a narrow one in a row that says what it is about. It is [isFaint] when there is nothing to tell of. */
@Composable
fun AmountField(
    held: AmountHeld,
    label: String,
    modifier: Modifier = Modifier,
    about: String? = null,
    isFaint: Boolean = false,
) {
    val focus = LocalFocusManager.current
    val shape = if (about == null) Modifier.fillMaxWidth() else Modifier.width(118.dp).semantics { contentDescription = about }

    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Field(
            held.written.text,
            held::write,
            shape.onFocusChanged { if (!it.isFocused) held.save() },
            label = label.takeIf { about == null },
            placeholder = label.takeIf { about != null },
            longest = LONGEST_AMOUNT,
            isWrong = held.written.isWrong,
            isFaint = isFaint,
            onEnter = { focus.clearFocus() },
        )
        if (held.written.isWrong && about == null) Problem(stringResource(R.string.amount_wrong))
    }
}
