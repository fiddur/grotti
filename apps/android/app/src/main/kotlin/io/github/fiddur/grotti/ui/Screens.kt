package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.dropUnlessResumed
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import io.github.fiddur.grotti.Phone
import kotlinx.serialization.Serializable

@Serializable
private object Home

@Serializable
private object ThisPhone

@Composable
fun GrottiScreens(phone: Phone) {
    val server by phone.server.collectAsStateWithLifecycle()

    Box(Modifier.fillMaxSize().background(colors.page)) {
        when (val address = server) {
            null -> ConnectScreen(phone)
            else -> Connected(phone, address)
        }
    }
}

@Composable
private fun Connected(phone: Phone, address: String) {
    val navigation = rememberNavController()

    NavHost(navigation, startDestination = Home) {
        composable<Home> { HomeScreen(onThisPhone = dropUnlessResumed { navigation.navigate(ThisPhone) }) }
        composable<ThisPhone> {
            ThisPhoneScreen(phone, address, onBack = dropUnlessResumed { navigation.popBackStack() })
        }
    }
}
