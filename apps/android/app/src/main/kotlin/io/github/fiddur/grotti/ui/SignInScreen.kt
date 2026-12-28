package io.github.fiddur.grotti.ui

import android.content.ActivityNotFoundException
import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.ui.res.stringResource
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.SigningIn
import io.github.fiddur.grotti.core.Update
import io.github.fiddur.grotti.core.Invitation
import io.github.fiddur.grotti.core.hostIn
import io.github.fiddur.grotti.core.joinPage
import io.github.fiddur.grotti.scope
import kotlinx.coroutines.launch

@Composable
private fun problemWith(result: SigningIn?, address: String): String? = when (result) {
    null, SigningIn.DONE -> null
    SigningIn.DECLINED -> stringResource(R.string.sign_in_declined)
    SigningIn.OTHER_ADDRESS -> stringResource(R.string.sign_in_other_address, hostIn(address))
    SigningIn.NOT_OURS, SigningIn.USED_UP -> stringResource(R.string.sign_in_used_up)
    SigningIn.TOO_OLD -> stringResource(R.string.update_needed)
    SigningIn.NOT_SAVED -> stringResource(R.string.not_saved)
    SigningIn.NO_ANSWER -> stringResource(R.string.no_answer, hostIn(address))
}

fun Context.openInBrowser(page: String): Boolean = try {
    CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this, page.toUri())
    true
} catch (_: ActivityNotFoundException) {
    false
}

private class SignInDoor(val open: () -> Unit, val problem: String?)

@Composable
private fun signInDoor(phone: Phone, account: Account, address: String, by: Invitation? = null): SignInDoor {
    val context = LocalContext.current
    val result by phone.signingIn.collectAsStateWithLifecycle()
    var hasBrowser by rememberSaveable { mutableStateOf(true) }

    return SignInDoor(
        open = {
            phone.forgetSigningIn()
            val signIn = account.startSignIn()
            hasBrowser = context.openInBrowser(if (by == null) signIn else joinPage(by, signIn))
            if (by != null && hasBrowser) phone.haveGoneToBrowser()
        },
        problem = if (hasBrowser) problemWith(result, address) else stringResource(R.string.no_browser),
    )
}

@Composable
fun SignInAgain(phone: Phone, account: Account, address: String) {
    val door = signInDoor(phone, account, address)

    Notice(Icons.lock, stringResource(R.string.sign_in_again), stringResource(R.string.sign_in_again_text)) {
        door.problem?.let { Problem(it) }
        MainButton(stringResource(R.string.sign_in), onClick = door.open, modifier = Modifier.fillMaxWidth())
    }
}

@Composable
fun SignInScreen(phone: Phone, account: Account, address: String, silent: String?, onUpdate: () -> Unit) {
    val context = LocalContext.current
    val asked by phone.asked.collectAsStateWithLifecycle()
    val invited by phone.invited.collectAsStateWithLifecycle()
    var hasAccount by rememberSaveable(invited?.by, invited?.times) { mutableStateOf(false) }
    val by = invited?.by?.takeIf { it.address == address && !hasAccount }
    val door = signInDoor(phone, account, address, by)
    var isFirst by rememberSaveable { mutableStateOf(phone.isNewServer) }
    val update = asked?.update

    LaunchedEffect(account) {
        if (isFirst && door.problem == null && update !is Update.Needed) door.open()
        isFirst = false
    }

    val updateFirst = @Composable {
        if (update is Update.Needed) UpdateNotice(update, notNow = null, onUpdate, onNotNow = {})
    }

    if (by != null) {
        val problem = door.problem ?: silent?.let { stringResource(R.string.no_answer, hostIn(it)) }
        key(by) {
            InvitedOutside(
                phone,
                account,
                by,
                problem,
                onJoin = door.open,
                onHasAccount = { hasAccount = true },
                above = updateFirst,
            )
        }

        return
    }
    val isInvitedHere = hasAccount && invited?.by?.address == address
    BackHandler(isInvitedHere) { hasAccount = false }
    OutsidePage(stringResource(R.string.sign_in_headline)) {
        updateFirst()
        val problem = door.problem ?: silent?.let { stringResource(R.string.no_answer, hostIn(it)) }
        problem?.let { Problem(it) }
        Text(stringResource(R.string.sign_in_text, hostIn(address)), color = colors.textSoft)
        MainButton(stringResource(R.string.sign_in), onClick = door.open, modifier = Modifier.fillMaxWidth())
        PlainButton(
            stringResource(R.string.other_server),
            onClick = { context.scope.launch { phone.leaveServer(isForAnother = true) } },
            modifier = Modifier.fillMaxWidth(),
        )
        if (isInvitedHere) TextAction(stringResource(R.string.invitation), { hasAccount = false })
    }
}
