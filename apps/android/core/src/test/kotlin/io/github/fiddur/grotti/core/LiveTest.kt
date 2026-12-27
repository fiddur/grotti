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
        assertEquals(listOf<Long>(0, 4, 12, 28, 60, 120), tried)

        live.knock()
        advanceTimeBy(1.seconds)
        assertEquals(130, tried.last())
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
            val body = ": hello\n\nid: 7\nevent: change\ndata: {}\n\n: still here\n\ndata: {}\n\n"
            server.enqueue(MockResponse.Builder().addHeader("content-type", "text/event-stream").body(body).build())
            server.enqueue(MockResponse(code = 501))
            server.start()
            val events = EventStream(OkHttpClient(), server.url("/").toString().trimEnd('/'))
            var rings = 0

            events.listen { rings += 1 }
            assertEquals(3, rings)

            events.listen { rings += 1 }
            assertEquals(3, rings)
        }
    }

    @Test
    fun `hangs up when the app is closed`() = runBlocking {
        MockWebServer().use { server ->
            val slow = MockResponse.Builder().body("data: {}\n\n".repeat(1000)).throttleBody(10, 1, TimeUnit.SECONDS)
            server.enqueue(slow.build())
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
