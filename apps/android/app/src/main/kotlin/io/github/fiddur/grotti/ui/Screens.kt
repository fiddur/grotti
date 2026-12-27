package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.dropUnlessResumed
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.Updater
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

@Serializable
private object Home

@Serializable
private object ThisPhone

@Serializable
private object UpdateApp

@Composable
fun GrottiScreens(phone: Phone, updater: Updater) {
    val server by phone.server.collectAsStateWithLifecycle()

    Box(Modifier.fillMaxSize().background(colors.page)) {
        when (val address = server) {
            null -> ConnectScreen(phone)
            else -> Connected(phone, updater, address)
        }
    }
}

@Composable
private fun Connected(phone: Phone, updater: Updater, address: String) {
    val navigation = rememberNavController()
    val scope = rememberCoroutineScope()

    LifecycleStartEffect(address) {
        val asking = scope.launch { phone.askServer() }
        onStopOrDispose { asking.cancel() }
    }

    NavHost(navigation, startDestination = Home) {
        composable<Home> {
            HomeScreen(
                phone,
                onThisPhone = dropUnlessResumed { navigation.navigate(ThisPhone) },
                onUpdate = dropUnlessResumed { navigation.navigate(UpdateApp) },
            )
        }
        composable<ThisPhone> {
            ThisPhoneScreen(
                phone,
                address,
                onUpdate = dropUnlessResumed { navigation.navigate(UpdateApp) },
                onBack = dropUnlessResumed { navigation.popBackStack() },
            )
        }
        composable<UpdateApp> {
            UpdateScreen(phone, updater, address, onBack = dropUnlessResumed { navigation.popBackStack() })
        }
    }
}
