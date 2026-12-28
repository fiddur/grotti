package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.ListPresence
import io.github.fiddur.grotti.api.models.Person
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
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
            untold = { Sent() },
            haveTold = {},
            listen = { _, _ -> awaitCancellation() },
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
    fun `catches up when the server rings and when the stream ends, and then listens again`() = runTest {
        var caughtUp = 0
        var listened = 0
        val live = Live(
            catchUp = {
                caughtUp += 1
                Contact.GOOD
            },
            untold = { Sent() },
            haveTold = {},
            listen = { _, onHeard ->
                listened += 1
                if (listened <= 2) onHeard(Heard.Ring) else awaitCancellation()
            },
        )
        val staying = launch { live.stay() }

        advanceTimeBy(1.seconds)
        assertEquals(listOf(3, 1), listOf(caughtUp, listened))

        advanceTimeBy(2.seconds)
        assertEquals(listOf(5, 2), listOf(caughtUp, listened))

        advanceTimeBy(4.minutes)
        assertEquals(listOf(5, 3), listOf(caughtUp, listened))
        staying.cancel()
    }

    @Test
    fun `stops when there is no use in going on`() = runTest {
        for (contact in listOf(Contact.SIGNED_OUT, Contact.TOO_OLD)) {
            val live = Live({ contact }, untold = { Sent() }, haveTold = {}, listen = { _, _ -> awaitCancellation() })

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
                events.listen(null) { if (it == Heard.Ring) rings += 1 }
                assertEquals(3, rings)
            }
        }
    }

    @Test
    fun `tells which list is open, and hears who else is there`() = runBlocking {
        MockWebServer().use { server ->
            val here = """{"lists":[{"list_id":"week","here":[{"id":"olle","name":"Olle"}],"ticking":null}]}"""
            val body = "event: here\ndata: $here\n\nevent: here\ndata: from another time\n\n"
            server.enqueue(MockResponse.Builder().addHeader("content-type", "text/event-stream").body(body).build())
            server.start()
            val heard = mutableListOf<Heard>()

            EventStream(OkHttpClient(), server.url("/").toString().trimEnd('/')).listen("a week") { heard += it }

            assertEquals("/api/events?open=a%20week", server.takeRequest().target)
            assertEquals<List<Heard>>(
                listOf(Heard.Here(listOf(ListPresence("week", listOf(Person("olle", "Olle")), null)))),
                heard,
            )
        }
    }

    @Test
    fun `listens again with the list that is opened, and forgets who was there when it hangs up`() = runTest {
        val there = listOf(ListPresence("week", listOf(Person("olle", "Olle")), null))
        val opened = mutableListOf<String?>()
        val live = Live(
            catchUp = { Contact.GOOD },
            untold = { Sent() },
            haveTold = {},
            listen = { open, onHeard ->
                opened += open
                onHeard(Heard.Here(there))
                awaitCancellation()
            },
        )
        val staying = launch { live.stay() }
        advanceTimeBy(1.seconds)
        live.watch("week")
        advanceTimeBy(1.seconds)
        live.watch("party")
        advanceTimeBy(1.seconds)

        assertEquals(listOf(null, "week", "party"), opened)
        assertEquals(there, live.here.value)
        assertTrue(live.isStaying)

        staying.cancel()
        advanceTimeBy(1.seconds)
        assertEquals(emptyList(), live.here.value)
        assertFalse(live.isStaying)
    }

    private class Told(vararg all: Pair<Contact, Sent>) {
        private val rest = all.toMutableList()
        private var untold = Sent()
        val live = opened()

        fun opened() = Live(
            catchUp = {
                val (contact, sent) = if (rest.size > 1) rest.removeAt(0) else rest.single()
                untold += sent
                contact
            },
            untold = { untold },
            haveTold = { untold -= it },
            listen = { _, _ -> awaitCancellation() },
        )
    }

    private val good = Contact.GOOD to Sent()
    private val lost = Contact.NO_CONNECTION to Sent()

    @Test
    fun `says that there is no connection first when it fails twice, and then tells what was sent`() = runTest {
        val live = Told(good, lost, Contact.GOOD to Sent(1), lost, lost, Contact.GOOD to Sent(2), good).live
        val staying = launch { live.stay() }
        advanceTimeBy(1.seconds)
        val told = List(5) {
            live.knock()
            advanceTimeBy(1.seconds)
            live.contact.value to live.sent.value
        }

        assertEquals(
            listOf(
                Contact.GOOD to null,
                Contact.GOOD to null,
                Contact.GOOD to null,
                Contact.NO_CONNECTION to null,
                Contact.GOOD to SentNow(Sent(2), wasAway = true),
            ),
            told,
        )

        live.forgetSent()
        assertNull(live.sent.value)
        staying.cancel()
    }

    @Test
    fun `tells what was kept also when it was never away`() = runTest {
        val kept = Sent(1, listOf(KeptThing("dill", "week", "Dill", "Gun")))
        val live = Told(Contact.GOOD to kept, good).live
        val staying = launch { live.stay() }
        advanceTimeBy(1.seconds)

        assertEquals(SentNow(kept, wasAway = false), live.sent.value)
        staying.cancel()
    }

    @Test
    fun `tells what was kept until the person has seen it, also in an app that has been closed`() = runTest {
        val kept = Sent(1, listOf(KeptThing("dill", "week", "Dill", "Gun")))
        val sending = Told(Contact.GOOD to kept, lost)
        val before = launch { sending.live.stay() }
        advanceTimeBy(1.seconds)
        before.cancel()

        val again = sending.opened()
        val after = launch { again.stay() }
        advanceTimeBy(1.seconds)
        assertEquals(kept, again.sent.value?.sent)

        again.forgetSent()
        again.knock()
        advanceTimeBy(1.seconds)
        assertNull(again.sent.value)
        after.cancel()
    }

    @Test
    fun `says at once that the phone has lost its network, and nothing when the app is closed`() = runTest {
        val live = Told(good, lost).live
        val staying = launch { live.stay() }
        advanceTimeBy(1.seconds)

        live.haveLostNetwork()
        assertEquals(Contact.NO_CONNECTION, live.contact.value)

        staying.cancel()
        advanceTimeBy(1.seconds)
        val closed = Told(good).live
        closed.haveLostNetwork()
        assertNull(closed.contact.value)
    }

    @Test
    fun `a screen that is turned stays, also when the one before it takes long to end`() = runTest {
        var tries = 0
        val live = Live(
            catchUp = {
                tries += 1
                if (tries == 1) withContext(NonCancellable) { delay(1.seconds) }
                Contact.GOOD
            },
            untold = { Sent() },
            haveTold = {},
            listen = { _, onHeard ->
                onHeard(Heard.Here(listOf(ListPresence("week", listOf(Person("gun", "Gun")), null))))
                awaitCancellation()
            },
        )
        val before = launch { live.stay() }
        advanceTimeBy(100.milliseconds)
        before.cancel()
        val after = launch { live.stay() }
        advanceTimeBy(10.seconds)

        assertEquals(true, before.isCompleted)
        assertEquals(true, live.isStaying)
        assertEquals(listOf("week"), live.here.value.map { it.listId })

        after.cancel()
        advanceTimeBy(1.seconds)
        assertFalse(live.isStaying)
        assertEquals(emptyList(), live.here.value)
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

            withTimeout(1.seconds) { EventStream(OkHttpClient(), address, 200.milliseconds).listen(null) { rings += 1 } }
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
            val listening = launch { events.listen(null) { rang.complete(Unit) } }

            rang.await()
            withTimeout(5.seconds) {
                listening.cancel()
                listening.join()
            }
        }
    }
}
