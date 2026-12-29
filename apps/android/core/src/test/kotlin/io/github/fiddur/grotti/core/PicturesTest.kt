package io.github.fiddur.grotti.core

import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import okio.Buffer
import java.io.File
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertNull

private const val MAJA = "0b9d6c7e-3a53-4b1c-9d3e-5f0a7c1e2d44"
private const val OLLE = "7f1c2a90-58de-4f6b-8a21-c3d4e5f60718"

class PicturesTest {
    private val server = MockWebServer()
    private val folder = File(Files.createTempDirectory("grotti").toFile(), "pictures")
    private val content = byteArrayOf(1, 2, 3)

    @BeforeTest
    fun start() = server.start()

    @AfterTest
    fun stop() {
        server.close()
        folder.parentFile.deleteRecursively()
    }

    private fun pictures() = Pictures(OkHttpClient(), server.url("/").toString().trimEnd('/'), folder)

    private fun answer(body: ByteArray, status: Int = 200) =
        server.enqueue(MockResponse.Builder().code(status).body(Buffer().write(body)).build())

    private fun left() = folder.list().orEmpty().toSet()

    @Test
    fun `asks for a picture once, and has it without a connection after that`() = runBlocking {
        answer(content)
        assertContentEquals(content, pictures().read(MAJA))
        assertEquals("/api/pictures/$MAJA", server.takeRequest().target)

        server.close()
        assertContentEquals(content, pictures().read(MAJA))
        assertNull(pictures().read(OLLE))
        assertEquals(setOf(MAJA), left())
    }

    @Test
    fun `keeps nothing of a picture that is gone, and asks again`() = runBlocking {
        answer("""{"error":"not_found"}""".toByteArray(), 404)
        assertNull(pictures().read(MAJA))
        assertEquals(emptySet(), left())

        answer(content)
        assertContentEquals(content, pictures().read(MAJA))
    }

    @Test
    fun `asks for nothing that is not the id of a picture`() = runBlocking {
        listOf("", "../../me", "$MAJA/..", MAJA.uppercase()).forEach { assertNull(pictures().read(it)) }
        assertEquals(0, server.requestCount)
    }

    @Test
    fun `forgets the pictures that nobody has any longer, and all of them when the person leaves`() = runBlocking {
        val pictures = pictures()
        repeat(2) { answer(content) }
        pictures.read(MAJA)
        pictures.read(OLLE)
        pictures.keepOnly(setOf(OLLE))
        assertEquals(setOf(OLLE), left())

        pictures.end()
        assertEquals(emptySet(), left())
        answer(content)
        assertContentEquals(content, pictures.read(MAJA))
        assertEquals(emptySet(), left())
    }
}
