package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.dropUnlessResumed
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Connecting
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.SignIn
import io.github.fiddur.grotti.Updater
import io.github.fiddur.grotti.scope
import io.github.fiddur.grotti.sendLater
import io.github.fiddur.grotti.whenConnected
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

@Serializable
private object Home

@Serializable
private object ThisPhone

@Serializable
private object UpdateApp

@Serializable
private data class OneList(val id: String)

@Composable
fun GrottiScreens(phone: Phone, updater: Updater) {
    val server by phone.server.collectAsStateWithLifecycle()
    val account by phone.account.collectAsStateWithLifecycle()

    Box(Modifier.fillMaxSize().background(colors.page)) {
        when (val address = server) {
            null -> ConnectScreen(phone)
            else -> account?.let { Connected(phone, it, updater, address) }
        }
    }
}

@Composable
private fun Connected(phone: Phone, account: Account, updater: Updater, address: String) {
    val signIn by account.signIn.collectAsStateWithLifecycle()
    val navigation = rememberNavController()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    val wanted by phone.wanted.collectAsStateWithLifecycle()

    var told by rememberSaveable { mutableStateOf<String?>(null) }
    var silent by rememberSaveable(address) { mutableStateOf<String?>(null) }

    LaunchedEffect(wanted, signIn) {
        val other = wanted
        when {
            other == null -> told = null

            other == address -> phone.forgetWanted()

            signIn == SignIn.NO -> {
                silent = null
                val result = phone.connectTo(other, isFromPage = true)
                phone.forgetWanted()
                if (result is Connecting.Failed) silent = other
            }

            told != other -> {
                told = other
                navigation.navigate(ThisPhone) { launchSingleTop = true }
            }
        }
    }

    LifecycleStartEffect(account, signIn) {
        val talking = scope.launch {
            launch { phone.askServer() }
            launch { if (signIn == SignIn.YES) account.live.stay() }
        }
        val stopWaiting = context.whenConnected(account.live::knock)
        onStopOrDispose {
            stopWaiting()
            talking.cancel()
            context.scope.launch { context.sendLater(account) }
        }
    }

    NavHost(navigation, startDestination = Home) {
        composable<Home> {
            val update = dropUnlessResumed { navigation.navigate(UpdateApp) }
            if (signIn != SignIn.NO) {
                HomeScreen(
                    phone,
                    account,
                    address,
                    onThisPhone = dropUnlessResumed { navigation.navigate(ThisPhone) },
                    onUpdate = update,
                    onOpen = { navigation.navigate(OneList(it.id)) { launchSingleTop = true } },
                )
            } else {
                SignInScreen(phone, account, address, silent, onUpdate = update)
            }
        }
        composable<ThisPhone> {
            ThisPhoneScreen(
                phone,
                account,
                address,
                onUpdate = dropUnlessResumed { navigation.navigate(UpdateApp) },
                onBack = dropUnlessResumed { navigation.popBackStack() },
            )
        }
        composable<OneList> {
            ListScreen(account, it.toRoute<OneList>().id, onBack = dropUnlessResumed { navigation.popBackStack() })
        }
        composable<UpdateApp> {
            UpdateScreen(phone, updater, address, onBack = dropUnlessResumed { navigation.popBackStack() })
        }
    }
}
