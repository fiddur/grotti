package io.github.fiddur.grotti.ui

import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.journeyapps.barcodescanner.ScanContract
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.AcceptInviteInput
import io.github.fiddur.grotti.api.models.CreateHouseholdInput
import io.github.fiddur.grotti.api.models.InviteOffer
import io.github.fiddur.grotti.api.models.InviteTarget
import io.github.fiddur.grotti.api.models.Joined
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.core.Invitation
import io.github.fiddur.grotti.core.Update
import io.github.fiddur.grotti.core.hostIn
import kotlinx.coroutines.CancellationException

/** What there is to join, when [offer] is not null. Otherwise the invitation does not work any more. */
private data class Offered(val offer: InviteOffer?)

@Composable
private fun offered(phone: Phone, account: Account, by: Invitation, open: Boolean): Reading<Offered> =
    reading(account, by, open = open) { Offered(phone.offerIn(by)) }

@Composable
private fun InviteOffer.maker(): String = madeBy?.name ?: stringResource(R.string.someone)

@Composable
private fun titleOf(offer: InviteOffer): String = when (offer.to) {
    InviteTarget.LIST -> stringResource(R.string.join_list, offer.maker())
    InviteTarget.HOUSEHOLD -> stringResource(R.string.join_household, offer.maker(), offer.name)
    else -> stringResource(R.string.join_server, offer.maker(), offer.name)
}

@Composable
private fun textOf(offer: InviteOffer): String {
    val count = offer.itemCount ?: 0

    return when (offer.to) {
        InviteTarget.LIST ->
            if (count < 2) {
                stringResource(R.string.join_list_text, offer.name)
            } else {
                pluralStringResource(R.plurals.join_list_count_text, count, offer.name, count)
            }

        InviteTarget.HOUSEHOLD -> stringResource(R.string.join_household_text)

        else -> stringResource(R.string.join_server_text)
    }
}

/** For someone who is not signed in here. They make an account in the browser, which then signs in the phone too. */
@Composable
fun InvitedOutside(
    phone: Phone,
    account: Account,
    by: Invitation,
    problem: String?,
    onJoin: () -> Unit,
    onHasAccount: () -> Unit,
    above: @Composable () -> Unit,
) {
    val offered = offered(phone, account, by, open = true)
    val found = offered.value
    val offer = found?.offer

    OutsidePage(
        when {
            offer != null -> titleOf(offer)
            found != null -> stringResource(R.string.invite_gone)
            else -> stringResource(R.string.connect_headline)
        },
    ) {
        above()
        (problem ?: offered.problem)?.let { Problem(it) }
        when {
            offer != null -> {
                Text(textOf(offer))
                Text(stringResource(R.string.join_outside_text, hostIn(by.address)), color = colors.textSoft)
                MainButton(stringResource(R.string.join_in_browser), onJoin, Modifier.fillMaxWidth())
            }

            found != null -> Text(stringResource(R.string.invite_gone_text))

            offered.problem != null -> MainButton(stringResource(R.string.try_again), offered.again, Modifier.fillMaxWidth())
        }
        PlainButton(stringResource(R.string.have_account), onHasAccount, Modifier.fillMaxWidth())
        TextAction(stringResource(R.string.not_now), phone::forgetInvitation)
    }
}

/** So that it can be shown at once. The server has done its part already, so it is no matter if this fails. */
private suspend fun Grotti.fetch(account: Account, joined: Joined) = try {
    joined.householdId?.let { id ->
        val household = households.getHousehold(id)
        account.sync.put { show(household) }
        account.chooseHousehold(id)
    }
    joined.listId?.let { id ->
        val list = lists.getList(id)
        account.sync.put { take(list) }
    }
} catch (stopped: CancellationException) {
    throw stopped
} catch (_: Exception) {
    null
}

@Composable
fun JoinScreen(
    phone: Phone,
    account: Account,
    onUpdate: () -> Unit,
    onJoined: (listId: String?) -> Unit,
    onBack: () -> Unit,
) {
    val invited by phone.invited.collectAsStateWithLifecycle()

    when (val by = invited?.by) {
        null -> LaunchedEffect(Unit) { onBack() }
        else -> key(by) { Joining(phone, account, by, onUpdate, onJoined, onBack) }
    }
}

@Composable
private fun Joining(
    phone: Phone,
    account: Account,
    by: Invitation,
    onUpdate: () -> Unit,
    onJoined: (listId: String?) -> Unit,
    onBack: () -> Unit,
) {
    val offered = offered(phone, account, by, open = false)
    val joining = asking<Joined>(account, mapOf(RefusalCode.NOT_FOUND to R.string.invite_gone)) {
        if (phone.invited.value?.by == by) {
            phone.forgetInvitation()
            onJoined(it.listId)
        }
    }
    val asked by phone.asked.collectAsStateWithLifecycle()
    val update = asked?.update
    val leave = {
        if (!joining.isBusy) {
            if (update !is Update.Needed) phone.forgetInvitation()
            onBack()
        }
    }

    BackHandler(onBack = leave)
    ScrolledPage(stringResource(R.string.invitation), leave, hostIn(by.address)) {
        if (update is Update.Needed) {
            UpdateNotice(update, notNow = null, onUpdate, onNotNow = {})
        } else {
            Loaded(account, offered) { (offer) -> Offer(account, by, offer, joining, leave) }
        }
    }
}

@Composable
private fun Offer(account: Account, by: Invitation, offer: InviteOffer?, joining: Asking<Joined>, onLeave: () -> Unit) {
    val me by account.here { me }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(
            offer?.let { titleOf(it) } ?: stringResource(R.string.invite_gone),
            Modifier.padding(horizontal = 4.dp).semantics { heading() },
            style = Type.display,
        )
        Text(
            offer?.let { textOf(it) } ?: stringResource(R.string.invite_gone_text),
            Modifier.padding(horizontal = 4.dp),
            color = colors.textSoft,
        )
        if (offer != null) {
            joining.problem?.let { Problem(it) }
            MainButton(
                stringResource(R.string.join_as, me?.name.orEmpty()),
                {
                    joining.ask {
                        invites.acceptInvite(AcceptInviteInput(by.token)).also { fetch(account, it) }
                    }
                },
                Modifier.fillMaxWidth(),
                enabled = isOn(account) && !joining.isBusy,
            )
        }
        PlainButton(
            stringResource(if (offer == null) R.string.close else R.string.not_now),
            onLeave,
            Modifier.fillMaxWidth(),
            enabled = !joining.isBusy,
        )
    }
}

/** A new household, or one that someone has invited to. */
@Composable
fun StartHouseholdScreen(phone: Phone, account: Account, onBack: () -> Unit) =
    ScrolledPage(stringResource(R.string.start_or_join), onBack) { StartHousehold(phone, account, onBack) }

@Composable
fun StartHousehold(phone: Phone, account: Account, onDone: () -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    val starting = asking<Unit>(account) { onDone() }
    val canStart = isOn(account) && !starting.isBusy && name.isNotBlank()
    val start = {
        if (canStart) {
            starting.ask {
                val made = households.createHousehold(CreateHouseholdInput(name.trim()))
                account.sync.put { show(made) }
                account.chooseHousehold(made.id)
            }
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Intro(stringResource(R.string.first_household_text))
        Card {
            Field(
                name,
                { name = it },
                Modifier.fillMaxWidth(),
                label = stringResource(R.string.household_name),
                below = stringResource(R.string.household_name_text),
                onEnter = start,
            )
            starting.problem?.let { Problem(it) }
            MainButton(stringResource(R.string.start_household), start, Modifier.fillMaxWidth(), enabled = canStart)
            NeedsConnection(account)
        }
        UseInvitation(phone)
    }
}

@Composable
private fun UseInvitation(phone: Phone) {
    var link by rememberSaveable { mutableStateOf("") }
    var isWrong by rememberSaveable { mutableStateOf(false) }
    val use = { written: String ->
        val by = phone.invitationHere(written)
        isWrong = by == null
        if (by != null) {
            link = ""
            phone.invite(by)
        }
    }
    val scan = rememberLauncherForActivityResult(ScanContract()) { scanned -> scanned.contents?.let(use) }
    val canScan = LocalContext.current.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
    val prompt = stringResource(R.string.scan_invitation_prompt)

    Card {
        Text(stringResource(R.string.use_invitation), Modifier.semantics { heading() }, style = Type.heading)
        if (canScan) {
            PlainButton(
                stringResource(R.string.scan_invitation),
                { scan.launch(scanOptions(prompt)) },
                Modifier.fillMaxWidth(),
                icon = Icons.scan,
            )
        }
        Field(
            link,
            {
                link = it
                isWrong = false
            },
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.invitation_link),
            longest = 1000,
            isWrong = isWrong,
            enterKey = ImeAction.Go,
            kind = KeyboardType.Uri,
            onEnter = { use(link) },
        )
        if (isWrong) Problem(stringResource(R.string.not_an_invitation))
        PlainButton(stringResource(R.string.go_on), { use(link) }, Modifier.fillMaxWidth(), enabled = link.isNotBlank())
    }
}
