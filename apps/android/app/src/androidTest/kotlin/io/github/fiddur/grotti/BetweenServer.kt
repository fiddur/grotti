package io.github.fiddur.grotti

import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import mockwebserver3.SocketEffect
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okio.Buffer
import org.junit.rules.ExternalResource
import java.io.IOException

private val notPassedOn = setOf("host", "content-length", "accept-encoding", "connection", "transfer-encoding")

/** Stands between the app and the real server, so that the app can be cut off while others still reach the server. */
class BetweenServer : ExternalResource() {
    private val between = MockWebServer()
    private val client = OkHttpClient()

    @Volatile
    var isCut = false

    val phoneLink: String
        get() = phoneLink().replace(server, "http://localhost:${between.port}")

    override fun before() {
        between.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = when {
                isCut -> cutOff
                request.target.startsWith("/api/events") -> MockResponse(code = 503)
                else -> passOn(request)
            }
        }
        between.start()
    }

    override fun after() = between.close()

    private val cutOff = MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()

    private fun passOn(request: RecordedRequest): MockResponse {
        val asked = Request.Builder().url("$server${request.target}")
        request.headers.filter { (name) -> name.lowercase() !in notPassedOn }.forEach { (name, value) -> asked.header(name, value) }
        val hasBody = request.method !in setOf("GET", "HEAD")
        asked.method(request.method, if (hasBody) (request.body?.toByteArray() ?: ByteArray(0)).toRequestBody() else null)

        return try {
            client.newCall(asked.build()).execute().use { answer ->
                val headers = answer.headers.newBuilder()
                notPassedOn.forEach(headers::removeAll)
                MockResponse.Builder().code(answer.code).headers(headers.build())
                    .body(Buffer().write(answer.body.bytes())).build()
            }
        } catch (_: IOException) {
            cutOff
        }
    }
}
