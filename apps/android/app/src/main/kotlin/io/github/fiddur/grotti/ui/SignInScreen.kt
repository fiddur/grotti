package io.github.fiddur.grotti.ui

import android.content.ActivityNotFoundException
import android.content.Context
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import io.github.fiddur.grotti.core.hostIn
import io.github.fiddur.grotti.scope
import kotlinx.coroutines.launch

@Composable
private fun problemWith(result: SigningIn?, address: String): String? = when (result) {
    null, SigningIn.DONE -> null
    SigningIn.DECLINED -> stringResource(R.string.sign_in_declined)
    SigningIn.NOT_OURS, SigningIn.USED_UP -> stringResource(R.string.sign_in_used_up)
    SigningIn.NO_ANSWER -> stringResource(R.string.no_answer, hostIn(address))
}

/** Opens a tab of the phone's browser over the app, or the browser itself. */
private fun Context.openInBrowser(page: String): Boolean = try {
    CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this, page.toUri())
    true
} catch (_: ActivityNotFoundException) {
    false
}

@Composable
fun SignInScreen(phone: Phone, account: Account, address: String, onUpdate: () -> Unit) {
    val context = LocalContext.current
    val result by phone.signingIn.collectAsStateWithLifecycle()
    val asked by phone.asked.collectAsStateWithLifecycle()
    var opened by rememberSaveable { mutableStateOf(false) }
    var hasBrowser by rememberSaveable { mutableStateOf(true) }
    val open = {
        opened = true
        phone.forgetSigningIn()
        hasBrowser = context.openInBrowser(account.startSignIn())
    }
    val problem = if (hasBrowser) problemWith(result, address) else stringResource(R.string.no_browser)
    val update = asked?.update

    LaunchedEffect(account) {
        if (!opened && result == null && phone.isNewServer) open()
    }

    OutsidePage(stringResource(R.string.sign_in_headline)) {
        if (update is Update.Needed) UpdateNotice(update, notNow = null, onUpdate, onNotNow = {})
        if (problem != null) Problem(problem)
        Text(stringResource(R.string.sign_in_text, hostIn(address)), color = colors.textSoft)
        MainButton(stringResource(R.string.sign_in), onClick = open, modifier = Modifier.fillMaxWidth())
        PlainButton(
            stringResource(R.string.other_server),
            onClick = { context.scope.launch { phone.leaveServer() } },
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
