package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import java.net.ServerSocket
import kotlin.concurrent.thread
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull

class FindServerTest {
    private val server = MockWebServer()

    private val address by lazy { server.url("/").toString().trimEnd('/') }

    @BeforeTest
    fun start() = server.start()

    @AfterTest
    fun stop() = server.close()

    private fun ask(status: Int, body: String, type: String = "application/json") = runBlocking {
        server.enqueue(MockResponse.Builder().code(status).body(body).addHeader("content-type", type).build())
        askVersion(Grotti(address, "0.3.0", { null }))
    }

    private fun versionWith(source: String) =
        """{"version":"0.4.0","build":"abc","oldest_app":"0.2.0","android_app":null,"source_url":"$source"}"""

    @Test
    fun `finds a server and its version`() {
        val answer = ask(200, versionWith("https://github.com/fiddur/grotti"))

        assertEquals("0.4.0", assertIs<Answer.Found>(answer).version.version)
        assertEquals("/api/version", server.takeRequest().target)
    }

    @Test
    fun `tells another site from one that does not work`() {
        assertEquals(Answer.NotGrotti, ask(200, "<html>Welcome</html>", "text/html; charset=utf-8"))
        assertEquals(Answer.NotGrotti, ask(200, "<html>Welcome</html>"))
        assertEquals(Answer.NotGrotti, ask(200, ""))
        assertEquals(Answer.NotGrotti, ask(200, "null"))
        assertEquals(Answer.NotGrotti, ask(204, ""))
        assertEquals(Answer.NotGrotti, ask(302, "Moved"))
        assertEquals(Answer.NotGrotti, ask(200, versionWith("not a uri")))
        assertEquals(Answer.NotGrotti, ask(200, """{"hello":"world"}"""))
        assertEquals(Answer.NotGrotti, ask(404, "Not found"))
        assertEquals(Answer.NoAnswer, ask(502, "Bad gateway"))
        val closed = Grotti(address, "0.3.0", { null })
        server.close()
        assertEquals(Answer.NoAnswer, runBlocking { askVersion(closed) })
    }

    @Test
    fun `tells when there is no safe connection`() = ServerSocket(0).use { withoutHttps ->
        thread(isDaemon = true) {
            while (!withoutHttps.isClosed) {
                runCatching {
                    withoutHttps.accept().use {
                        it.getInputStream().read(ByteArray(16_384))
                        it.getOutputStream().write("HTTP/1.1 400 Bad Request\r\n\r\n".encodeToByteArray())
                        it.shutdownOutput()
                        it.getInputStream().readBytes()
                    }
                }
            }
        }
        val grotti = Grotti("https://localhost:${withoutHttps.localPort}", "0.3.0", { null })

        assertEquals(Answer.NotSafe, runBlocking { askVersion(grotti) })
    }

    @Test
    fun `only leads to pages with the source code`() {
        fun pageIn(source: String) = sourcePageOf(assertIs<Answer.Found>(ask(200, versionWith(source))).version)

        assertEquals("https://github.com/fiddur/grotti", pageIn("https://github.com/fiddur/grotti"))
        assertNull(pageIn("tel:112"))
        assertNull(pageIn(""))
    }
}
