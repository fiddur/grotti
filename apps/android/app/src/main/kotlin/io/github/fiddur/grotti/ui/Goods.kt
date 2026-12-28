package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.nameKey
import kotlinx.coroutines.delay
import kotlin.coroutines.cancellation.CancellationException
import kotlin.time.Duration.Companion.milliseconds

private val BETWEEN_LETTERS = 150.milliseconds

/** Asks as someone writes. The last answer stays until there is another, and nothing is told when it fails. */
@Composable
fun <Value> askingAbout(
    account: Account,
    wanted: String,
    vararg again: Any?,
    ask: suspend (String) -> Value,
): State<Value?> {
    val contact by account.live.contact.collectAsStateWithLifecycle()

    return produceState(null, account, wanted, contact, *again) {
        if (contact != Contact.GOOD) return@produceState
        if (wanted.isNotEmpty()) delay(BETWEEN_LETTERS)
        try {
            value = ask(wanted)
        } catch (stopped: CancellationException) {
            throw stopped
        } catch (_: Exception) {
            return@produceState
        }
    }
}

private data class GoodsLike(val wanted: String, val names: List<String>)

private const val SHORTEST = 2
private const val MOST = 5

/** What ICA calls things like what someone has [written], to pick from. It has its room before ICA's names are known. */
@Composable
fun Goods(account: Account, written: String, onPick: (String) -> Unit) {
    val key = nameKey(written)
    val found by askingAbout(account, key) { q ->
        GoodsLike(q, if (q.length < SHORTEST) emptyList() else account.grotti.ica.findIcaGoods(q).names)
    }
    val names = found?.takeIf { it.wanted == key }?.names.orEmpty()
    val answered = if (names.any { nameKey(it) == key }) emptyList() else names.take(MOST)

    Row(
        Modifier.fillMaxWidth().height(48.dp).missedWhenNew(answered).horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (answered.isNotEmpty()) Text(stringResource(R.string.ica_calls_it), color = colors.textSoft)
        answered.forEach { name ->
            Box(
                Modifier
                    .height(48.dp)
                    .clip(CircleShape)
                    .background(colors.chip)
                    .clickable(role = Role.Button) { onPick(name) }
                    .padding(horizontal = 18.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(name, style = Type.strong)
            }
        }
    }
}
