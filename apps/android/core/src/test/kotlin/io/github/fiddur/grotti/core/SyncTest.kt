package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.ChangeKind
import io.github.fiddur.grotti.api.models.Changes
import io.github.fiddur.grotti.api.models.HouseholdRole
import io.github.fiddur.grotti.api.models.HouseholdSummary
import io.github.fiddur.grotti.api.models.Households
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.ShoppingList
import io.github.fiddur.grotti.api.models.ShoppingLists
import io.github.fiddur.grotti.api.models.Written
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import mockwebserver3.SocketEffect
import java.time.Instant
import java.util.Collections
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SyncTest {
    private val json = apiJson
    private val server = MockWebServer()
    private val sql = TestSql()
    private val copy = LocalCopy(sql, "0.3.0")
    private var made = 0
    private val waiting = Waiting(sql, copy, "0.3.0", { Instant.parse(NOON) }, { "change-${++made}" })
    private val answers = mutableMapOf<String, (RecordedRequest) -> MockResponse>()
    private val asked = Collections.synchronizedList(mutableListOf<String>())

    private val sync by lazy { Sync(copy, waiting, Grotti(server.url("/").toString().trimEnd('/'), "0.3.0", { "token" })) }

    @BeforeTest
    fun start() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val question = "${request.method} ${request.target}"
                asked += question

                return answers[question]?.invoke(request) ?: refusal(404, "not_found")
            }
        }
        server.start()
        answer("GET /api/me", me())
        answer("GET /api/households", Households(listOf(HouseholdSummary("home", "Ekbacken", HouseholdRole.MEMBER, emptyList(), 1))))
        answer("GET /api/households/home", household("dairy"))
        lists(listed("week", seen = 5, item("milk", 2)))
        changes(after = 5, Changes(emptyList(), 5, more = false, startOver = false))
    }

    @AfterTest
    fun stop() {
        server.close()
        sql.close()
    }

    private fun refusal(status: Int, code: String) =
        MockResponse.Builder().code(status).addHeader("content-type", "application/json").body("""{"error":"$code"}""").build()

    private inline fun <reified Body> answer(question: String, body: Body) {
        val text = json.encodeToString(body)
        answers[question] = { MockResponse.Builder().addHeader("content-type", "application/json").body(text).build() }
    }

    private fun lists(vararg all: ShoppingList) {
        answer("GET /api/lists", ShoppingLists(all.map { it.list }))
        all.forEach { answer("GET /api/lists/${it.list.id}", it) }
    }

    private fun changes(after: Long, answer: Changes) = answer("GET /api/changes?after=$after", answer)

    private fun catchUp(): Contact = runBlocking { sync.catchUp() }

    private fun tick(item: String) = waiting.add(
        "tick_item",
        JsonObject(mapOf("list_id" to JsonPrimitive("week"), "item_id" to JsonPrimitive(item))),
    )

    private fun items() = copy.items("week").map { "${it.id} ${it.seq}" }.toSet()

    @Test
    fun `reads everything the first time, households first, and then only what is new`() {
        assertEquals(Contact.GOOD, catchUp())
        assertEquals(setOf("milk 2"), items())
        assertTrue(asked.indexOf("GET /api/households/home") < asked.indexOf("GET /api/lists/week"), "$asked")

        asked.clear()
        changes(after = 5, Changes(listOf(changed(item("eggs", 6))), 6, more = true, startOver = false))
        changes(after = 6, Changes(listOf(changed(item("milk", 7))), 7, more = false, startOver = false))

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(setOf("milk 7", "eggs 6"), items())
        assertEquals(listOf("GET /api/changes?after=5", "GET /api/changes?after=6"), asked)
    }

    @Test
    fun `sends what waits before it reads what others have done`() {
        catchUp()
        asked.clear()
        tick("milk")
        var sent: JsonObject? = null
        answers["POST /api/lists/week/items/milk/tick"] = { request ->
            sent = json.parseToJsonElement(request.body?.utf8().orEmpty()).jsonObject
            val body = json.encodeToString(Written(listOf(changed(item("milk", 8))), 8))
            MockResponse.Builder().addHeader("content-type", "application/json").body(body).build()
        }

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(listOf("POST /api/lists/week/items/milk/tick", "GET /api/changes?after=5"), asked)
        assertEquals<Any?>(json.parseToJsonElement("""{"change":{"id":"change-1","made_at":"$NOON","seen":5}}"""), sent)
        assertEquals(setOf("milk 8"), items())
        assertEquals(emptyList(), waiting.all())
    }

    @Test
    fun `keeps the lists and what waits when there is no connection`() {
        catchUp()
        tick("milk")
        server.close()

        assertEquals(Contact.NO_CONNECTION, catchUp())
        assertEquals(setOf("milk 2"), items())
        assertEquals(listOf(null), waiting.all().map { it.refused })
    }

    @Test
    fun `goes on after a change that the server will not have`() {
        catchUp()
        tick("gone")
        tick("milk")
        answer("POST /api/lists/week/items/milk/tick", Written(listOf(changed(item("milk", 8))), 8))

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(listOf<RefusalCode?>(RefusalCode.NOT_FOUND), waiting.all().map { it.refused })
        assertEquals(setOf("milk 8"), items())
    }

    @Test
    fun `everything waits when the server has trouble, the app is too old or the sign-in has ended`() {
        catchUp()
        tick("milk")
        val troubles = mapOf(
            refusal(500, "failed") to Contact.SERVER_TROUBLE,
            refusal(429, "too_many") to Contact.SERVER_TROUBLE,
            refusal(426, "app_too_old") to Contact.TOO_OLD,
            refusal(401, "not_signed_in") to Contact.SIGNED_OUT,
            MockResponse.Builder().code(502).body("<html>Bad gateway</html>").build() to Contact.SERVER_TROUBLE,
        )

        for ((response, contact) in troubles) {
            answers["POST /api/lists/week/items/milk/tick"] = { response }

            assertEquals(contact, catchUp())
            assertEquals(listOf(null), waiting.all().map { it.refused })
        }
    }

    @Test
    fun `reads everything again when it has been away for too long`() {
        catchUp()
        changes(after = 5, Changes(emptyList(), 90, more = false, startOver = true))
        changes(after = 90, Changes(emptyList(), 90, more = false, startOver = false))
        lists(listed("party", seen = 91, item("crisps", 80, list = "party")))

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(listOf("party"), copy.lists().map { it.id })
        assertEquals(emptySet(), items())
        assertEquals(90, copy.seen)
    }

    @Test
    fun `starts over when the server has gone back in time`() {
        catchUp()
        changes(after = 5, Changes(emptyList(), 3, more = false, startOver = false))
        changes(after = 3, Changes(emptyList(), 3, more = false, startOver = false))
        lists(listed("week", seen = 3, item("milk", 1)))

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(setOf("milk 1"), items())
        assertEquals(3, copy.seen)
    }

    @Test
    fun `finds a list that was made and a section that was moved while the first reading was cut off`() {
        val whole = answers.getValue("GET /api/lists/week")
        answers["GET /api/lists/week"] = { refusal(500, "failed") }
        assertEquals(Contact.SERVER_TROUBLE, catchUp())

        lists(listed("week", seen = 9, item("milk", 2)), listed("party", seen = 9))
        answers["GET /api/lists/week"] = whole
        answer("GET /api/households/home", household("bread"))

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(listOf("party", "week"), copy.lists().map { it.id })
        assertEquals(listOf("bread"), copy.sections("week").map { it.id })
    }

    @Test
    fun `forgets a list that is gone before it could be read`() {
        answer("GET /api/lists", ShoppingLists(listOf(list("week"), list("gone"))))
        answers["GET /api/lists/gone"] = {
            answer("GET /api/lists", ShoppingLists(listOf(list("week"))))
            refusal(404, "not_found")
        }

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(listOf("week"), copy.lists().map { it.id })
    }

    @Test
    fun `never sends what one person did as another`() {
        catchUp()
        tick("milk")
        answer("GET /api/me", me("olle"))
        asked.clear()

        runBlocking { sync.startAs(me("olle")) { assertEquals("olle", copy.person?.id) } }

        assertEquals(emptyList(), waiting.all())
        assertEquals(Contact.GOOD, catchUp())
        assertEquals(emptyList(), asked.filter { it.startsWith("POST") })
    }

    @Test
    fun `asks who it is when the app starts, before anything is sent`() {
        catchUp()
        tick("milk")
        answer("GET /api/me", me("olle"))
        asked.clear()

        val restarted = Sync(copy, waiting, Grotti(server.url("/").toString().trimEnd('/'), "0.3.0", { "token" }))
        assertEquals(Contact.GOOD, runBlocking { restarted.catchUp() })

        assertEquals(emptyList(), asked.filter { it.startsWith("POST") })
        assertEquals("olle", copy.person?.id)
    }

    @Test
    fun `sends a change once when the app and the job run at the same time`() {
        catchUp()
        tick("milk")
        answer("POST /api/lists/week/items/milk/tick", Written(listOf(changed(item("milk", 8))), 8))
        asked.clear()

        runBlocking { List(4) { async(Dispatchers.Default) { sync.catchUp() } }.awaitAll() }

        assertEquals(1, asked.count { it.startsWith("POST") })
    }

    @Test
    fun `reads what others did even when the server fails on a change`() {
        catchUp()
        tick("milk")
        answers["POST /api/lists/week/items/milk/tick"] = { refusal(500, "failed") }
        changes(after = 5, Changes(listOf(changed(item("eggs", 6))), 6, more = false, startOver = false))

        assertEquals(Contact.SERVER_TROUBLE, catchUp())
        assertEquals(setOf("milk 2", "eggs 6"), items())
        assertEquals(1, waiting.all().size)
    }

    @Test
    fun `gives up on what cannot be sent at all`() {
        catchUp()
        waiting.add("tick_item", JsonObject(mapOf("list_id" to JsonPrimitive("week"))))
        waiting.add("from_the_future", JsonObject(emptyMap()))
        waiting.add("set_item_amount", tick("milk").input)

        catchUp()

        val refused = waiting.all().filter { it.operation != "tick_item" || "item_id" !in it.input }.map { it.refused }
        assertEquals(List<RefusalCode?>(3) { RefusalCode.BAD_REQUEST }, refused)
    }

    @Test
    fun `leaves nothing behind when the person leaves`() {
        catchUp()
        tick("milk")

        val tokens = runBlocking {
            sync.end {
                assertNull(copy.person)
                "tokens"
            }
        }

        assertEquals("tokens", tokens)

        assertNull(copy.person)
        assertEquals(emptyList(), copy.lists())
        assertEquals(emptyList(), waiting.all())
    }

    @Test
    fun `goes on where it was when the first reading is cut off`() {
        lists(listed("week", seen = 5, item("milk", 2)), listed("zoo", seen = 6))
        val whole = answers.getValue("GET /api/lists/zoo")
        answers["GET /api/lists/zoo"] = { refusal(500, "failed") }
        assertEquals(Contact.SERVER_TROUBLE, catchUp())
        assertEquals(setOf("milk 2"), items())

        asked.clear()
        answers["GET /api/lists/zoo"] = whole

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(listOf("GET /api/lists/zoo"), asked.filter { it.startsWith("GET /api/lists/") })
        assertEquals("GET /api/changes?after=5", asked.last())
    }

    @Test
    fun `someone without lists has read everything too`() {
        lists()
        answer("GET /api/lists", ShoppingLists(emptyList()))
        changes(after = 0, Changes(emptyList(), 40, more = false, startOver = true))
        changes(after = 40, Changes(emptyList(), 40, more = false, startOver = false))

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(40, copy.seen)
    }

    @Test
    fun `nobody signs in after the person has left`() {
        catchUp()
        runBlocking { sync.end {} }

        assertFalse(runBlocking { sync.startAs(me()) { error("Nothing may be saved") } })
        assertEquals(Contact.SIGNED_OUT, catchUp())
        assertNull(copy.person)
        assertEquals(emptyList(), copy.lists())
    }

    @Test
    fun `lets someone in on a phone where nobody was, also when the server could not say who it is`() {
        var saved = false
        assertTrue(runBlocking { sync.startAs(null) { saved = true } })
        assertTrue(saved)

        assertEquals(Contact.GOOD, catchUp())
        assertEquals("elin", copy.person?.id)
        assertFalse(runBlocking { sync.startAs(null) { error("Nothing may be saved") } })
    }

    @Test
    fun `reads a household it gets, and forgets it if it is gone already`() {
        catchUp()
        val households = listOf("cabin", "gone").map { change(ChangeKind.HOUSEHOLD_ADDED, it, 6) }
        changes(after = 5, Changes(households, 6, more = false, startOver = false))
        answer("GET /api/households/cabin", household("tools").copy(id = "cabin"))

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(listOf("cabin", "home"), copy.households().map { it.id })
        assertEquals(emptyList(), copy.unreadHouseholds)
    }

    @Test
    fun `has not seen a list that it has yet to read`() {
        catchUp()
        val added = change(ChangeKind.LIST_ADDED, "week", 50, list = list("week", seq = 50))
        changes(after = 5, Changes(listOf(added), 50, more = false, startOver = false))
        changes(after = 50, Changes(emptyList(), 50, more = false, startOver = false))
        answers["GET /api/lists/week"] = { refusal(500, "failed") }

        assertEquals(Contact.SERVER_TROUBLE, catchUp())
        assertEquals(5, copy.seen)

        lists(listed("week", seen = 50, item("milk", 49)))
        assertEquals(Contact.GOOD, catchUp())
        assertEquals(setOf("milk 49"), items())
        assertEquals(50, copy.seen)
    }

    @Test
    fun `reads what others did even when a change gets no answer`() {
        catchUp()
        tick("milk")
        answers["POST /api/lists/week/items/milk/tick"] =
            { MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() }
        changes(after = 5, Changes(listOf(changed(item("eggs", 6))), 6, more = false, startOver = false))

        assertEquals(Contact.NO_CONNECTION, catchUp())
        assertEquals(setOf("milk 2", "eggs 6"), items())
        assertEquals(listOf(null), waiting.all().map { it.refused })
    }

    @Test
    fun `gives up on an address that is none and an id that is no text, and still shows the list`() {
        catchUp()
        val item = JsonObject(mapOf("name" to JsonPrimitive("Eggs"), "recipe_url" to JsonPrimitive("http://a b")))
        waiting.add(
            "add_items",
            JsonObject(mapOf("list_id" to JsonPrimitive("week"), "items" to JsonArray(listOf(item)))),
        )
        assertEquals(listOf("milk"), Lists(copy, waiting).list("week")?.items?.map { it.id })
        waiting.add("tick_item", JsonObject(mapOf("list_id" to JsonObject(emptyMap()), "item_id" to JsonPrimitive("milk"))))

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(List<RefusalCode?>(2) { RefusalCode.BAD_REQUEST }, waiting.all().map { it.refused })
    }

    @Test
    fun `asks for the lists once more, for what changed before the first of them was read`() {
        answers.getValue("GET /api/lists/week").let { whole ->
            answers["GET /api/lists/week"] = {
                lists(listed("week", seen = 5, item("milk", 2)), listed("party", seen = 5))
                whole(it)
            }
        }

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(listOf("party", "week"), copy.lists().map { it.id })
        assertTrue(copy.hasRead("party"))
    }

    @Test
    fun `reads a list that was gone and came back while the first reading was cut off`() {
        answer("GET /api/lists", ShoppingLists(listOf(list("back"), list("week"))))
        val whole = answers.getValue("GET /api/lists/week")
        answers["GET /api/lists/week"] = { refusal(500, "failed") }
        assertEquals(Contact.SERVER_TROUBLE, catchUp())

        lists(listed("back", seen = 5, item("flour", 4, list = "back")), listed("week", seen = 5))
        answers["GET /api/lists/week"] = whole

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(listOf("flour"), copy.items("back").map { it.id })
    }
}
