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
import okhttp3.Response
import okio.BufferedSource
import java.io.IOException
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.toJavaDuration

/** The events after which there is something to read. The others only tell who is here, and that the stream is alive. */
private val ringing = setOf("hello", "change", "start_over")

class EventStream(client: OkHttpClient, private val address: String, silence: Duration = 60.seconds) {
    private val client = client.newBuilder().callTimeout(Duration.ZERO.toJavaDuration())
        .readTimeout(silence.toJavaDuration()).build()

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
            call.execute().use { response -> if (response.isStream) readAll(response.body.source(), onRing) }
        } catch (_: IOException) {
            ensureActive()
        } finally {
            hangingUp.cancel()
        }
    }

    private val Response.isStream: Boolean
        get() = isSuccessful && header("Content-Type").orEmpty().startsWith("text/event-stream")

    private fun readAll(source: BufferedSource, onRing: () -> Unit) {
        while (true) {
            val line = source.readUtf8Line() ?: return
            if (line.startsWith("event:") && line.substringAfter(":").trim() in ringing) onRing()
        }
    }
}

data class Patience(
    val first: Duration = 2.seconds,
    val longest: Duration = 1.minutes,
    val whenGood: Duration = 5.minutes,
)

class Live(
    private val catchUp: suspend () -> Contact,
    private val listen: suspend (onRing: () -> Unit) -> Unit,
    private val patience: Patience = Patience(),
) {
    private val knocks = Channel<Unit>(Channel.CONFLATED)
    private val last = MutableStateFlow<Contact?>(null)

    val contact: StateFlow<Contact?> = last

    fun knock() {
        knocks.trySend(Unit)
    }

    suspend fun stay() = coroutineScope {
        val listening = launch { keepListening() }
        var next = patience.first
        while (true) {
            val contact = catchUp()
            last.value = contact
            if (contact == Contact.SIGNED_OUT || contact == Contact.TOO_OLD) break
            val wait = if (contact == Contact.GOOD) patience.whenGood else next
            val knocked = withTimeoutOrNull(wait) { knocks.receive() } != null
            next = if (knocked || contact == Contact.GOOD) patience.first else longer(next)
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

    private fun longer(wait: Duration): Duration = minOf(wait * 2, patience.longest)
}
