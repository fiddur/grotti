package io.github.fiddur.grotti

import android.content.SharedPreferences
import androidx.core.content.edit
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.core.Answer
import io.github.fiddur.grotti.core.askVersion
import io.github.fiddur.grotti.core.serverAddressIn
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

private const val SERVER = "server"

sealed interface Connecting {
    data object NotAnAddress : Connecting

    data class Failed(val address: String, val answer: Answer) : Connecting

    data object Connected : Connecting
}

/** What this phone knows: which server it uses. */
class Phone(
    private val saved: SharedPreferences,
    private val plainHosts: Set<String>,
    private val connect: (address: String) -> Grotti,
) {
    private val currentServer = MutableStateFlow(saved.getString(SERVER, null))

    val server: StateFlow<String?> = currentServer

    suspend fun connectTo(written: String): Connecting {
        val address = serverAddressIn(written, plainHosts) ?: return Connecting.NotAnAddress
        val answer = askVersion(connect(address))
        if (answer !is Answer.Found) return Connecting.Failed(address, answer)
        useServer(address)

        return Connecting.Connected
    }

    suspend fun askServer(address: String): Answer = askVersion(connect(address))

    fun leaveServer() = useServer(null)

    private fun useServer(address: String?) {
        saved.edit { putString(SERVER, address) }
        currentServer.value = address
    }
}
