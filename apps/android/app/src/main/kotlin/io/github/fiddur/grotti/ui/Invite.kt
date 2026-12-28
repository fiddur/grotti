package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.CreateInviteInput
import io.github.fiddur.grotti.api.models.Invite
import io.github.fiddur.grotti.api.models.InviteTarget
import io.github.fiddur.grotti.api.models.NewInvite
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.WhoCanJoin
import io.github.fiddur.grotti.core.hostIn
import io.github.fiddur.grotti.core.instantOf
import java.time.LocalDate
import java.time.ZoneId

fun dayOf(at: String): LocalDate = instantOf(at).atZone(ZoneId.systemDefault()).toLocalDate()

private val told = mapOf(
    InviteTarget.SERVER to R.string.invite_server_text,
    InviteTarget.HOUSEHOLD to R.string.invite_household_text,
    InviteTarget.LIST to R.string.invite_list_text,
)

/** Makes an invitation to one thing, and shows those that nobody has used yet. */
@Composable
fun Inviting(account: Account, to: InviteTarget, householdId: String? = null, listId: String? = null) {
    val state = reading(account) { account.askState() }
    val waiting = reading(account) { invites.listInvites(householdId, listId).invites }
    var made by keeping<NewInvite>()
    var email by rememberSaveable { mutableStateOf("") }
    var isForMany by rememberSaveable { mutableStateOf(to == InviteTarget.HOUSEHOLD) }
    val said = if (to == InviteTarget.SERVER) mapOf(RefusalCode.CONFLICT to R.string.server_takes_nobody) else emptyMap()
    val asking = asking<NewInvite>(account, said) {
        made = it
        email = ""
        waiting.again()
    }
    val canAsk = isOn(account) && !asking.isBusy
    val invite = { address: String?, forMany: Boolean ->
        asking.ask {
            invites.createInvite(
                CreateInviteInput(to, householdId, listId, email = address, forMany = true.takeIf { forMany }),
            )
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        told[to]?.let { Intro(stringResource(it)) }
        if (state.value?.whoCanJoin == WhoCanJoin.NOBODY) {
            Problem(stringResource(if (to == InviteTarget.SERVER) R.string.server_takes_nobody else R.string.only_with_account))
        }
        when (val new = made) {
            null -> {
                if (to == InviteTarget.HOUSEHOLD) {
                    Rows(
                        listOf {
                            Toggle(
                                stringResource(R.string.invite_for_many),
                                stringResource(R.string.invite_for_many_text),
                                isForMany,
                            ) { isForMany = it }
                        },
                    )
                }
                MainButton(
                    stringResource(R.string.invite_by_link),
                    { invite(null, isForMany) },
                    Modifier.fillMaxWidth(),
                    enabled = canAsk,
                    icon = Icons.link,
                )
                if (state.value?.sendsEmail == true) {
                    ByEmail(email, { email = it }, canAsk) { invite(email.trim(), false) }
                }
                asking.problem?.let { Problem(it) }
                NeedsConnection(account)
            }

            else -> {
                Made(new)
                PlainButton(
                    stringResource(R.string.invite_another),
                    { made = null },
                    Modifier.fillMaxWidth(),
                    icon = Icons.plus,
                )
            }
        }
        Waiting(account, waiting, except = made?.invite?.id)
    }
}

@Composable
private fun ByEmail(email: String, onEmail: (String) -> Unit, canAsk: Boolean, onSend: () -> Unit) {
    val send = { if (canAsk && email.isNotBlank()) onSend() }

    Card {
        Field(
            email,
            onEmail,
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.email),
            enterKey = ImeAction.Send,
            kind = KeyboardType.Email,
            onEnter = send,
        )
        PlainButton(
            stringResource(R.string.invite_by_email),
            send,
            Modifier.fillMaxWidth(),
            enabled = canAsk && email.isNotBlank(),
        )
    }
}

@Composable
private fun Made(new: NewInvite) {
    val context = LocalContext.current
    val copy = copying(secret = true)
    val label = stringResource(R.string.link_to_give)
    val email = new.invite.email

    Card(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
        if (email != null) {
            if (new.emailed) {
                Text(stringResource(R.string.invite_emailed, email))
            } else {
                Problem(stringResource(R.string.invite_not_emailed))
            }
        }
        Column(
            Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Code(new.url, stringResource(R.string.invite_scan))
            Text(stringResource(R.string.let_them_scan), style = Type.small, color = colors.textSoft)
        }
        MainButton(
            stringResource(R.string.send_link),
            { context.share(new.url) },
            Modifier.fillMaxWidth(),
            icon = Icons.share,
        )
        PlainButton(stringResource(R.string.copy_link), { copy(label, new.url) }, Modifier.fillMaxWidth(), icon = Icons.copy)
        Text(
            stringResource(
                if (new.invite.forMany == true) R.string.invite_link_many_text else R.string.invite_link_text,
                dayText(dayOf(new.invite.expiresAt)),
            ),
            style = Type.small,
            color = colors.textSoft,
        )
    }
}

@Composable
private fun Waiting(account: Account, waiting: Reading<List<Invite>>, except: String?) {
    val stopping = asking<Unit>(account) { waiting.again() }
    val invites = waiting.value.orEmpty().filter { it.id != except }
    val problem = stopping.problem ?: waiting.problem
    if (invites.isEmpty()) {
        problem?.let { Problem(it) }
        return
    }

    Column {
        GroupName(stringResource(R.string.invites_open))
        Rows(
            invites.map { invite ->
                {
                    val by = invite.madeBy?.name ?: stringResource(R.string.someone)
                    val until = stringResource(
                        if (invite.forMany == true) R.string.invite_made_many else R.string.invite_made,
                        by,
                        dayText(dayOf(invite.expiresAt)),
                    )

                    Told(
                        invite.email ?: until,
                        until.takeIf { invite.email != null },
                        { Drawing(Icons.link) },
                        beside = {
                            TextAction(
                                stringResource(R.string.invite_stop),
                                { stopping.ask { this.invites.revokeInvite(invite.id) } },
                                enabled = isOn(account) && !stopping.isBusy,
                                about = invite.email ?: until,
                            )
                        },
                    )
                }
            },
        )
        problem?.let { Problem(it) }
    }
}

@Composable
fun InviteToHouseholdScreen(account: Account, householdId: String, onBack: () -> Unit) {
    val household = household(account, householdId)

    ScrolledPage(stringResource(R.string.invite_to_household), onBack, household?.name.orEmpty()) {
        Inviting(account, InviteTarget.HOUSEHOLD, householdId = householdId)
    }
}

@Composable
fun InviteToServerScreen(account: Account, onBack: () -> Unit) =
    ScrolledPage(stringResource(R.string.invite_user), onBack, hostIn(account.address)) {
        Inviting(account, InviteTarget.SERVER)
    }
