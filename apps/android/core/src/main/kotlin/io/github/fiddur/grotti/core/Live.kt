package io.github.fiddur.grotti.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okio.BufferedSource
import java.io.IOException
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.toJavaDuration

/** The server writes something every 25 seconds, so a longer silence means that the connection is gone. */
private val SILENCE = 60.seconds

/** Listens to what happens on the server, and rings when something has. What it was is read by [Sync]. */
class EventStream(client: OkHttpClient, private val address: String) {
    private val client = client.newBuilder().callTimeout(Duration.ZERO.toJavaDuration())
        .readTimeout(SILENCE.toJavaDuration()).build()

    /** Rings once when connected, since things may have happened before that, and returns when the connection ends. */
    suspend fun listen(onRing: () -> Unit) = withContext(Dispatchers.IO) {
        val asked = Request.Builder().url("$address/api/events").header("Accept", "text/event-stream").build()
        val call = client.newCall(asked)
        val hangingUp = launch {
            try {
                awaitCancellation()
            } finally {
                call.cancel()
            }
        }
        try {
            call.execute().use { response -> if (response.isSuccessful) readAll(response.body.source(), onRing) }
        } catch (_: IOException) {
            ensureActive()
        } finally {
            hangingUp.cancel()
        }
    }

    private fun readAll(source: BufferedSource, onRing: () -> Unit) {
        onRing()
        while (true) {
            val line = source.readUtf8Line() ?: return
            if (line.startsWith("data:")) onRing()
        }
    }
}

/** How long to wait between tries. The person can always knock. */
data class Patience(
    val first: Duration = 2.seconds,
    val longest: Duration = 1.minutes,
    val whenGood: Duration = 5.minutes,
)

/** Keeps in touch with the server while the app is open. */
class Live(
    private val catchUp: suspend () -> Contact,
    private val listen: suspend (onRing: () -> Unit) -> Unit,
    private val patience: Patience = Patience(),
) {
    private val knocks = Channel<Unit>(Channel.CONFLATED)
    private val last = MutableStateFlow<Contact?>(null)

    /** How it went the last time, or null before the first. */
    val contact: StateFlow<Contact?> = last

    /** There is something to send, or a reason to believe that there is a connection. */
    fun knock() {
        knocks.trySend(Unit)
    }

    /** Goes on until it is cancelled, or until there is no use in going on: signed out, or too old. */
    suspend fun stay() = coroutineScope {
        val listening = launch { keepListening() }
        var wait = patience.first
        while (true) {
            val contact = catchUp()
            last.value = contact
            if (contact == Contact.SIGNED_OUT || contact == Contact.TOO_OLD) break
            wait = if (contact == Contact.GOOD) patience.whenGood else longer(wait.takeIf { it < patience.whenGood })
            withTimeoutOrNull(wait) { knocks.receive() }
        }
        listening.cancel()
    }

    private suspend fun keepListening() {
        var wait = patience.first
        while (true) {
            var rang = false
            listen {
                rang = true
                knock()
            }
            wait = if (rang) patience.first else longer(wait)
            delay(wait)
        }
    }

    private fun longer(wait: Duration?): Duration =
        if (wait == null) patience.first else minOf(wait * 2, patience.longest)
}
