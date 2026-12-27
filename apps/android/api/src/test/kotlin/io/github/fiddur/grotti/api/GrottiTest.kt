package io.github.fiddur.grotti.api

import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.Right
import io.github.fiddur.grotti.api.models.SetItemAmountInput
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFails
import kotlin.test.assertNull

class GrottiTest {
    private val server = MockWebServer()

    private val grotti by lazy {
        Grotti(server.url("/").toString().trimEnd('/'), "0.3.0", { "token-of-olle" })
    }

    @BeforeTest
    fun start() = server.start()

    @AfterTest
    fun stop() = server.close()

    private fun answer(body: String, status: Int = 200) = server.enqueue(
        MockResponse.Builder().code(status).body(body).addHeader("content-type", "application/json").build(),
    )

    @Test
    fun `asks as the person who is signed in, and says its version`() = runBlocking {
        answer(
            """{"id":"a","name":"Olle","email":null,"lang":"sv","role":"admin","app":"Pixel",
               "rights":["lists:write","something:new"],"added_in_a_later_version":1}""",
        )
        val me = grotti.me.getMe()
        val request = server.takeRequest()

        assertEquals("/api/me", request.target)
        assertEquals("Bearer token-of-olle", request.headers["authorization"])
        assertEquals("0.3.0", request.headers["grotti-app-version"])
        assertEquals("Olle", me.name)
        assertNull(me.email)
        assertEquals(listOf(Right.LISTS_COLON_WRITE, Right.UNKNOWN_DEFAULT_OPEN_API), me.rights)
    }

    @Test
    fun `sends null as null and leaves out what is not said`() = runBlocking {
        val written = """{"changes":[],"seen":3000000000}"""
        answer(written)
        answer(written)
        grotti.items.setItemAmount("list", "item", SetItemAmountInput(amount = null, unit = null))
        val added = grotti.items.addItems("list", AddItemsInput(listOf(NewItem(name = "Mjölk", amount = 2.0))))

        assertEquals("""{"amount":null,"unit":null}""", server.takeRequest().body?.utf8())
        assertEquals("""{"items":[{"name":"Mjölk","amount":2.0}]}""", server.takeRequest().body?.utf8())
        assertEquals(3_000_000_000, added.seen)
    }

    @Test
    fun `tells why something was refused`() {
        answer("""{"error":"app_too_old","message":"Update"}""", 426)
        answer("""{"error":"not_built"}""", 501)
        answer("<html>", 502)
        val refusals = List(3) { refusalIn(assertFails { runBlocking { grotti.me.getMe() } })?.error }

        assertEquals(listOf(RefusalCode.APP_TOO_OLD, RefusalCode.NOT_BUILT, null), refusals)
    }
}
