package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

class FindServerTest {
    private val server = MockWebServer()

    private val address by lazy { server.url("/").toString().trimEnd('/') }

    @BeforeTest
    fun start() = server.start()

    @AfterTest
    fun stop() = server.close()

    private fun ask(status: Int, body: String) = runBlocking {
        server.enqueue(MockResponse.Builder().code(status).body(body).build())
        askVersion(Grotti(address, "0.3.0", { null }))
    }

    @Test
    fun `finds a server and its version`() {
        val answer = ask(
            200,
            """{"version":"0.4.0","build":"abc","oldest_app":"0.2.0","android_app":null,
               "source_url":"https://github.com/fiddur/grotti"}""",
        )

        assertEquals("0.4.0", assertIs<Answer.Found>(answer).version.version)
        assertEquals("/api/version", server.takeRequest().target)
    }

    @Test
    fun `tells another site from one that does not work`() {
        assertEquals(Answer.NotGrotti, ask(200, "<html>Welcome</html>"))
        assertEquals(Answer.NotGrotti, ask(200, """{"hello":"world"}"""))
        assertEquals(Answer.NotGrotti, ask(404, "Not found"))
        assertEquals(Answer.NoAnswer, ask(502, "Bad gateway"))
        val closed = Grotti(address, "0.3.0", { null })
        server.close()
        assertEquals(Answer.NoAnswer, runBlocking { askVersion(closed) })
    }
}
