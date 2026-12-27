package io.github.fiddur.grotti.core

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withTimeout
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class LiveTest {
    @Test
    fun `waits longer and longer for a connection, and tries at once when someone knocks`() = runTest {
        val tried = mutableListOf<Long>()
        val live = Live(
            catchUp = {
                tried += currentTime / 1000
                Contact.NO_CONNECTION
            },
            listen = { awaitCancellation() },
        )
        val staying = launch { live.stay() }

        advanceTimeBy(130.seconds)
        assertEquals(listOf<Long>(0, 2, 6, 14, 30, 62, 122), tried)

        live.knock()
        advanceTimeBy(5.seconds)
        assertEquals(listOf<Long>(130, 132), tried.takeLast(2))
        assertEquals(Contact.NO_CONNECTION, live.contact.value)
        staying.cancel()
    }

    @Test
    fun `catches up when the server rings, and listens again when the stream ends`() = runTest {
        var caughtUp = 0
        var listened = 0
        val live = Live(
            catchUp = {
                caughtUp += 1
                Contact.GOOD
            },
            listen = { onRing ->
                listened += 1
                if (listened <= 2) onRing() else awaitCancellation()
            },
        )
        val staying = launch { live.stay() }

        advanceTimeBy(1.seconds)
        assertEquals(listOf(2, 1), listOf(caughtUp, listened))

        advanceTimeBy(2.seconds)
        assertEquals(listOf(3, 2), listOf(caughtUp, listened))

        advanceTimeBy(4.minutes)
        assertEquals(listOf(3, 3), listOf(caughtUp, listened))
        staying.cancel()
    }

    @Test
    fun `stops when there is no use in going on`() = runTest {
        for (contact in listOf(Contact.SIGNED_OUT, Contact.TOO_OLD)) {
            val live = Live(catchUp = { contact }, listen = { awaitCancellation() })

            live.stay()

            assertEquals(contact, live.contact.value)
        }
    }

    @Test
    fun `rings for each event, not for the lines that only keep the stream open`() = runBlocking {
        MockWebServer().use { server ->
            val body = listOf("hello", "seen", "change", "here", "start_over", "seen")
                .joinToString("") { "event: $it\nid: 7\ndata: {}\n\n" }
            server.enqueue(MockResponse.Builder().addHeader("content-type", "text/event-stream").body(body).build())
            server.enqueue(MockResponse(code = 501))
            server.enqueue(MockResponse(body = body))
            server.start()
            val events = EventStream(OkHttpClient(), server.url("/").toString().trimEnd('/'))
            var rings = 0

            repeat(3) {
                events.listen { rings += 1 }
                assertEquals(3, rings)
            }
        }
    }

    private val slowStream = MockResponse.Builder().addHeader("content-type", "text/event-stream")
        .body("event: hello\n\n".repeat(1000)).throttleBody(14, 2, TimeUnit.SECONDS).build()

    @Test
    fun `hangs up when nothing has come for a while`() = runBlocking {
        MockWebServer().use { server ->
            server.enqueue(slowStream)
            server.start()
            val address = server.url("/").toString().trimEnd('/')
            var rings = 0

            withTimeout(1.seconds) { EventStream(OkHttpClient(), address, 200.milliseconds).listen { rings += 1 } }
            assertEquals(1, rings)
        }
    }

    @Test
    fun `hangs up when the app is closed`() = runBlocking {
        MockWebServer().use { server ->
            server.enqueue(slowStream)
            server.start()
            val events = EventStream(OkHttpClient(), server.url("/").toString().trimEnd('/'))
            val rang = CompletableDeferred<Unit>()
            val listening = launch { events.listen { rang.complete(Unit) } }

            rang.await()
            withTimeout(5.seconds) {
                listening.cancel()
                listening.join()
            }
        }
    }
}
