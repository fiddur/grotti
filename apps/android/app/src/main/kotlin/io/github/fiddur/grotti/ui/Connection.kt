package io.github.fiddur.grotti.ui

import android.Manifest
import android.annotation.SuppressLint
import android.os.Build
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.SignIn
import io.github.fiddur.grotti.ToOpen
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.api.models.NoticeKind
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.KeptThing
import io.github.fiddur.grotti.core.RefusedChanges
import io.github.fiddur.grotti.core.Sent
import io.github.fiddur.grotti.core.SentNow
import io.github.fiddur.grotti.core.icaWaitsFor
import io.github.fiddur.grotti.core.isAboutIcaSignIn
import io.github.fiddur.grotti.mayNotify
import io.github.fiddur.grotti.scope
import io.github.fiddur.grotti.textOf
import io.github.fiddur.grotti.titleOf
import io.github.fiddur.grotti.toOpen
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.seconds

private val A_MOMENT = 10.seconds

private data class ToTell(
    val waiting: Int,
    val refused: RefusedChanges?,
    val notices: List<Notice>,
    val settled: Set<KeptThing>,
)

/**
 * What the person should know wherever they are: that there is no connection, what came of what they did without one,
 * and what others have done to it. [onList] is the list on the screen, which tells about its own things by itself. Null
 * until it is known.
 */
@Composable
fun messages(
    phone: Phone,
    account: Account,
    onList: String?,
    onOpen: (ToOpen) -> Unit,
    onDeleted: () -> Unit,
    onIca: () -> Unit,
): List<Message>? {
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val signIn by account.signIn.collectAsStateWithLifecycle()
    val sent by account.live.sent.collectAsStateWithLifecycle()
    val told by account.here {
        val settled = copy.untold.kept.filterNot(lists::isOpen).toSet()
        val isOnPage = onList?.let(copy::list)?.icaWaitsFor(me?.id) != null
        val notices = copy.notices().filter(lists::isOpen).filterNot { isOnPage && it.isAboutIcaSignIn }
        ToTell(lists.waitingCount(), lists.refused(), notices, settled)
    }
    val (waiting, refused, notices, settled) = told ?: return null
    val scope = LocalContext.current.scope
    val cutOffAt = remember(contact.isCutOff) {
        val at = account.cutOffAt ?: SystemClock.elapsedRealtime()
        at.also { account.cutOffAt = if (contact.isCutOff) at else null }
    }
    val forgetSent: () -> Unit = { scope.launch { account.live.forgetSent() } }
    val asksToNotify = contact.isCutOff && waiting > 0 && asksToNotify(phone)
    fun late(key: String, show: @Composable () -> Unit) = Message(key, isLate = true, show)
    val connection = when {
        contact.isCutOff -> late("cut off") {
            CutOff(
                stringResource(if (contact == Contact.NO_CONNECTION) R.string.no_connection else R.string.server_away),
                stringResource(R.string.saved_on_phone),
                waiting,
                shrinksAt = if (asksToNotify) cutOffAt else cutOffAt + A_MOMENT.inWholeMilliseconds,
            )
        }

        onList != null && signIn == SignIn.ENDED -> late("signed out") {
            CutOff(stringResource(R.string.signed_out), stringResource(R.string.sign_in_again_text), waiting)
        }

        onList != null && contact == Contact.TOO_OLD -> late("too old") {
            CutOff(stringResource(R.string.update_needed), stringResource(R.string.update_needed_text), waiting)
        }

        else -> sent?.let { late("sent") { SentCard(it, settled, forgetSent, onOpen) } }
    }

    return listOfNotNull(
        *notices.filter { onList == null || it.listId != onList }
            .map { Message("notice ${it.id}") { NoticeCard(account, it, onOpen, onDeleted, onIca) } }
            .toTypedArray(),
        refused?.let { late("refused") { RefusedCard(account, it) } },
        if (asksToNotify) late("notify") { AskToNotify(phone) } else null,
        connection,
    )
}

@Composable
private fun Telling(
    icon: ImageVector,
    background: Color,
    content: Color,
    text: @Composable () -> Unit,
    beside: @Composable () -> Unit = {},
) =
    Surface(
        Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
        shape = RoundedCornerShape(14.dp),
        color = background,
        contentColor = content,
        shadowElevation = if (LocalIsOnTop.current) 6.dp else 0.dp,
        border = if (LocalIsOnTop.current) BorderStroke(1.dp, colors.line) else null,
    ) {
        Row(
            Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Drawing(icon, size = 24.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) { text() }
            beside()
        }
    }

@Composable
private fun Strongly(first: String?, rest: String) = Text(
    buildAnnotatedString {
        if (first != null) withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append("$first ") }
        append(rest)
    },
)

/** From [shrinksAt] only the most important is left, so that it does not cover the page all the time, nor beside a question. */
@Composable
private fun CutOff(title: String, text: String, waiting: Int, shrinksAt: Long? = null) {
    fun left() = shrinksAt?.let { it - SystemClock.elapsedRealtime() }
    var isShort by remember { mutableStateOf(left()?.let { it <= 0 } ?: false) }
    LaunchedEffect(shrinksAt) {
        left()?.let {
            delay(it)
            isShort = true
        }
    }
    val howMany: @Composable () -> Unit = {
        if (waiting > 0) Text(pluralStringResource(R.plurals.changes_waiting, waiting, waiting), style = Type.strong)
    }

    Telling(
        Icons.noSignal,
        colors.bar,
        colors.barText,
        text = {
            Strongly(title, if (isShort) "" else text)
            if (!isShort) howMany()
        },
        beside = { if (isShort) howMany() },
    )
}

@Composable
private fun textOf(sent: Sent, wasAway: Boolean): String {
    val said = mutableListOf<String>()
    if (wasAway && sent.count > 0) said += pluralStringResource(R.plurals.changes_sent, sent.count, sent.count)
    sent.kept.singleOrNull()?.let {
        val who = it.who
        said += when {
            it.isUsedUp -> stringResource(R.string.kept_used_up_one, it.name, who ?: stringResource(R.string.someone))
            who == null -> stringResource(R.string.kept_one_by_someone, it.name)
            else -> stringResource(R.string.kept_one, it.name, who)
        }
    }
    if (sent.kept.size > 1) said += pluralStringResource(R.plurals.kept_many, sent.kept.size, sent.kept.size)
    if (sent.listsGone.isNotEmpty()) {
        said += pluralStringResource(R.plurals.lists_gone, sent.listsGone.size, sent.listsGone.joinToString())
    }

    return said.joinToString(" ")
}

@Composable
private fun SentCard(now: SentNow, settled: Set<KeptThing>, onForget: () -> Unit, onOpen: (ToOpen) -> Unit) {
    val wasAway = now.wasAway
    val sent = now.sent.copy(kept = now.sent.kept - settled)
    val hasText = sent.isNews || (wasAway && sent.count > 0)
    if (!sent.isNews) {
        LaunchedEffect(now, hasText) {
            if (hasText) delay(A_MOMENT)
            onForget()
        }
    }
    if (!hasText) return

    Telling(
        Icons.check,
        colors.chip,
        colors.text,
        text = {
            Strongly(if (wasAway) stringResource(R.string.back_online) else null, textOf(sent, wasAway))
            sent.kept.firstOrNull()?.toOpen?.let { what ->
                PlainButton(stringResource(R.string.look_at_it), { onOpen(what) })
            }
        },
        beside = { IconAction(Icons.cross, stringResource(R.string.close), onForget) },
    )
}

@Composable
private fun TwoButtons(yes: String, no: String, onYes: () -> Unit, onNo: () -> Unit, canNo: Boolean = true) =
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PlainButton(yes, onYes, Modifier.weight(1f))
        PlainButton(no, onNo, Modifier.weight(1f), enabled = canNo)
    }

/** Asked when it first matters, since the answer may come when the app is closed. */
@Composable
private fun asksToNotify(phone: Phone): Boolean {
    val hasAsked by phone.hasAskedToNotify.collectAsStateWithLifecycle()

    return !hasAsked && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !LocalContext.current.mayNotify
}

@SuppressLint("InlinedApi")
@Composable
private fun AskToNotify(phone: Phone) {
    val asking = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { phone.haveAskedToNotify() }

    Notice(Icons.comment, stringResource(R.string.notify_ask), stringResource(R.string.notify_ask_text)) {
        TwoButtons(
            stringResource(R.string.notify_yes),
            stringResource(R.string.not_now),
            onYes = { asking.launch(Manifest.permission.POST_NOTIFICATIONS) },
            onNo = phone::haveAskedToNotify,
        )
    }
}

@Composable
private fun RefusedCard(account: Account, refused: RefusedChanges) {
    val make = making(account)
    val count = refused.changes.size
    val names = refused.names.joinToString()

    Notice(
        Icons.cross,
        pluralStringResource(R.plurals.refused, count, count),
        if (names.isEmpty()) stringResource(R.string.refused_text_plain) else stringResource(R.string.refused_text, names),
    ) {
        PlainButton(stringResource(R.string.understood), { make { forget(refused) } }, Modifier.fillMaxWidth())
    }
}

@Composable
private fun NoticeCard(account: Account, notice: Notice, onOpen: (ToOpen) -> Unit, onDeleted: () -> Unit, onIca: () -> Unit) {
    val context = LocalContext.current
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val me by account.here { me }
    val asking = asking<Unit>(account) {}
    val what = notice.toOpen
    val understood = {
        asking.ask {
            this.me.dismissNotice(notice.id)
            account.sync.put { noticeGone(notice.id) }
        }
    }

    when (notice.kind) {
        NoticeKind.ITEM_KEPT, NoticeKind.THING_KEPT -> if (what != null && notice.kept != null && me != null) {
            Notice(if (what is ToOpen.InPantry) Icons.pantry else Icons.lists, context.titleOf(notice, me), context.textOf(notice)) {
                asking.problem?.let { Problem(it) }
                TwoButtons(
                    stringResource(R.string.look_at_it),
                    stringResource(R.string.understood),
                    onYes = { onOpen(what) },
                    onNo = understood,
                    canNo = contact == Contact.GOOD && !asking.isBusy,
                )
            }
        }

        NoticeKind.DELETED_LIST_CHANGED -> Notice(
            Icons.trash,
            stringResource(R.string.notice_deleted_changed, notice.by?.let { nameOf(it) } ?: stringResource(R.string.someone), notice.name),
            stringResource(R.string.notice_deleted_changed_text),
        ) {
            asking.problem?.let { Problem(it) }
            TwoButtons(
                stringResource(R.string.deleted_lists),
                stringResource(R.string.understood),
                onYes = onDeleted,
                onNo = understood,
                canNo = contact == Contact.GOOD && !asking.isBusy,
            )
        }

        NoticeKind.SIGN_IN_LINK_MADE -> {
            val who = notice.by?.let { nameOf(it) } ?: stringResource(R.string.someone)

            Notice(
                Icons.key,
                stringResource(R.string.notice_link, who),
                stringResource(R.string.notice_link_text, dayText(dayOf(notice.at)), who),
            ) {
                asking.problem?.let { Problem(it) }
                PlainButton(
                    stringResource(R.string.understood),
                    understood,
                    Modifier.fillMaxWidth(),
                    enabled = contact == Contact.GOOD && !asking.isBusy,
                )
            }
        }

        NoticeKind.APP_STOPPED -> {
            val listId = notice.listId

            Notice(
                Icons.sync,
                if (listId == null) stringResource(R.string.ica_again) else stringResource(R.string.ica_notice_gone, notice.name),
                stringResource(if (listId == null) R.string.ica_notice_again_text else R.string.ica_notice_gone_text),
            ) {
                asking.problem?.let { Problem(it) }
                TwoButtons(
                    stringResource(if (listId == null) R.string.ica_sign_in else R.string.recipe_open_list),
                    stringResource(R.string.understood),
                    onYes = { if (listId == null) onIca() else onOpen(ToOpen.WholeList(listId)) },
                    onNo = understood,
                    canNo = contact == Contact.GOOD && !asking.isBusy,
                )
            }
        }

        else -> Unit
    }
}
