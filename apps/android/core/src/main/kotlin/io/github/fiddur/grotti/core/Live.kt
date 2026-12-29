package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.ListPresence
import io.github.fiddur.grotti.api.models.StreamHere
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.updateAndGet
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.SerializationException
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okio.BufferedSource
import java.io.IOException
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.toJavaDuration

/** The events after which there is something to read. */
private val ringing = setOf("hello", "change", "start_over")

sealed interface Heard {
    data object Ring : Heard

    /** Who has which list open now, for every list that someone has open. */
    data class Here(val lists: List<ListPresence>) : Heard
}

class EventStream(client: OkHttpClient, private val address: String, silence: Duration = 60.seconds) {
    private val client = client.newBuilder().callTimeout(Duration.ZERO.toJavaDuration())
        .readTimeout(silence.toJavaDuration()).build()

    /** [open] is the list on the screen, so that others see who is there. */
    suspend fun listen(open: String?, onHeard: (Heard) -> Unit) = withContext(Dispatchers.IO) {
        val url = "$address/api/events".toHttpUrl().newBuilder()
        open?.let { url.addQueryParameter("open", it) }
        val asked = Request.Builder().url(url.build()).header("Accept", "text/event-stream").build()
        val call = client.newCall(asked)
        val hangingUp = launch {
            try {
                awaitCancellation()
            } finally {
                call.cancel()
            }
        }
        try {
            call.execute().use { response -> if (response.isStream) readAll(response.body.source(), onHeard) }
        } catch (_: IOException) {
            ensureActive()
        } finally {
            hangingUp.cancel()
        }
    }

    private val Response.isStream: Boolean
        get() = isSuccessful && header("Content-Type").orEmpty().startsWith("text/event-stream")

    private fun readAll(source: BufferedSource, onHeard: (Heard) -> Unit) {
        var event = ""
        while (true) {
            val line = source.readUtf8Line() ?: return
            val said = line.substringAfter(":").trim()
            when {
                line.startsWith("event:") -> {
                    event = said
                    if (event in ringing) onHeard(Heard.Ring)
                }

                line.startsWith("data:") && event == "here" -> hereIn(said)?.let(onHeard)
            }
        }
    }

    /** Each `here` is one line of JSON. */
    private fun hereIn(said: String): Heard.Here? = try {
        Heard.Here(apiJson.decodeFromString<StreamHere>(said).lists)
    } catch (_: SerializationException) {
        null
    }
}

data class Patience(
    val first: Duration = 2.seconds,
    val longest: Duration = 15.seconds,
    val whenGood: Duration = 5.minutes,
)

/** [wasAway] when there had been no connection, so that the person may wonder if it was all sent. */
data class SentNow(val sent: Sent, val wasAway: Boolean)

class Live(
    private val catchUp: suspend () -> Contact,
    private val untold: suspend () -> Sent,
    private val haveTold: suspend (Sent) -> Unit,
    private val listen: suspend (open: String?, onHeard: (Heard) -> Unit) -> Unit,
    private val patience: Patience = Patience(),
) {
    private val knocks = Channel<Unit>(Channel.CONFLATED)
    private val last = MutableStateFlow<Contact?>(null)
    private val lastSent = MutableStateFlow<SentNow?>(null)
    private val present = MutableStateFlow(emptyList<ListPresence>())
    private val open = MutableStateFlow<String?>(null)

    /** A screen that is turned starts a new stay, and the one before it may end later than that. */
    private val stays = MutableStateFlow(0)

    /** One failure in a row does not count, since phones change networks all the time. */
    val contact: StateFlow<Contact?> = last
    val sent: StateFlow<SentNow?> = lastSent
    val here: StateFlow<List<ListPresence>> = present

    /** While the app is on the screen. */
    val isStaying: Boolean
        get() = stays.value > 0

    fun knock() {
        knocks.trySend(Unit)
    }

    /** The phone has no network, so there is no need to try before the person is told. */
    fun haveLostNetwork() {
        if (isStaying) last.value = Contact.NO_CONNECTION
        knock()
    }

    /** The person has seen it. Until then it is told again, also when the app has been closed. */
    suspend fun forgetSent() {
        val told = lastSent.value ?: return
        haveTold(told.sent)
        lastSent.compareAndSet(told, null)
    }

    /** The list that the person looks at now, if any. */
    fun watch(listId: String?) {
        open.value = listId
    }

    suspend fun stay() = coroutineScope {
        val listening = launch { keepListening() }
        var next = patience.first
        var failures = 0
        stays.update { it + 1 }
        try {
            while (true) {
                val contact = catchUp()
                failures = if (contact == Contact.GOOD) 0 else failures + 1
                tell(contact, failures)
                if (contact == Contact.SIGNED_OUT || contact == Contact.TOO_OLD) break
                val wait = if (contact == Contact.GOOD) patience.whenGood else next
                val knocked = withTimeoutOrNull(wait) { knocks.receive() } != null
                next = if (knocked || contact == Contact.GOOD) patience.first else longer(next)
            }
        } finally {
            if (stays.updateAndGet { it - 1 } == 0) present.value = emptyList()
            listening.cancel()
        }
    }

    private suspend fun tell(contact: Contact, failures: Int) {
        val sent = untold()
        val before = last.value
        val wasAway = before != null && before != Contact.GOOD
        val isHiccup = before == Contact.GOOD && failures == 1 &&
            (contact == Contact.NO_CONNECTION || contact == Contact.SERVER_TROUBLE)
        if (!isHiccup) last.value = contact
        val mayWonder = wasAway || lastSent.value?.wasAway == true
        when {
            sent.isNews || (sent.count > 0 && mayWonder) -> lastSent.value = SentNow(sent, mayWonder)
            sent.count > 0 -> haveTold(sent)
        }
    }

    private suspend fun keepListening(): Nothing = open.collectLatest { keepListening(it) }

    private suspend fun keepListening(listId: String?) {
        var wait = patience.first
        while (true) {
            var rang = false
            listen(listId) { heard ->
                when (heard) {
                    is Heard.Here -> present.value = heard.lists

                    Heard.Ring -> {
                        rang = true
                        knock()
                    }
                }
            }
            present.value = emptyList()
            // It may be the connection that is gone, and then the person should know.
            if (rang) knock()
            wait = if (rang) patience.first else longer(wait)
            delay(wait)
        }
    }

    private fun longer(wait: Duration): Duration = minOf(wait * 2, patience.longest)
}
