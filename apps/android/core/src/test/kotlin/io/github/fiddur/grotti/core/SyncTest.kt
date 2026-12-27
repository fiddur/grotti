package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.infrastructure.Serializer
import io.github.fiddur.grotti.api.models.Changes
import io.github.fiddur.grotti.api.models.HouseholdRole
import io.github.fiddur.grotti.api.models.HouseholdSummary
import io.github.fiddur.grotti.api.models.Households
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.ShoppingList
import io.github.fiddur.grotti.api.models.ShoppingLists
import io.github.fiddur.grotti.api.models.Written
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import java.time.Instant
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

class SyncTest {
    private val json = Serializer.kotlinxSerializationJson
    private val server = MockWebServer()
    private val sql = TestSql()
    private val copy = LocalCopy(sql, "0.3.0")
    private var made = 0
    private val waiting = Waiting(sql, copy, "0.3.0", { Instant.parse(NOON) }, { "change-${++made}" })
    private val answers = mutableMapOf<String, (RecordedRequest) -> MockResponse>()
    private val asked = mutableListOf<String>()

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
    fun `reads everything the first time, and then only what is new`() {
        assertEquals(Contact.GOOD, catchUp())
        assertEquals(setOf("milk 2"), items())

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
    fun `goes on where it was when the first reading is cut off`() {
        lists(listed("week", seen = 5, item("milk", 2)), listed("zoo", seen = 6))
        val whole = answers.getValue("GET /api/lists/zoo")
        answers["GET /api/lists/zoo"] = { refusal(500, "failed") }
        assertEquals(Contact.SERVER_TROUBLE, catchUp())
        assertEquals(setOf("milk 2"), items())

        asked.clear()
        answers["GET /api/lists/zoo"] = whole

        assertEquals(Contact.GOOD, catchUp())
        assertEquals(listOf("GET /api/lists/zoo", "GET /api/changes?after=5"), asked)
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
}
