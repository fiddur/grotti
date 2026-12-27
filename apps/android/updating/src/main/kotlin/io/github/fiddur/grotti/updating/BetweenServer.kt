package io.github.fiddur.grotti.updating

import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okio.Buffer
import org.junit.rules.ExternalResource
import java.io.IOException
import java.util.concurrent.TimeUnit

private const val APP_VERSION = "grotti-app-version"

private val notPassedOn = setOf("host", "content-length", "accept-encoding", "connection", "transfer-encoding")

/**
 * Stands between the app and the real server, so that a test can choose when the server still syncs with the old app, and
 * when nothing answers at all.
 */
class BetweenServer(private val real: String, private val newVersion: String) : ExternalResource() {
    private val server = MockWebServer()
    private val client = OkHttpClient.Builder().readTimeout(1, TimeUnit.MINUTES).build()

    @Volatile
    var takesOldApp = true

    val address: String
        get() = "http://localhost:${server.port}"

    override fun before() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse =
                if (request.target.startsWith("/api/events")) MockResponse(code = 503) else passOn(request)
        }
        server.start()
    }

    override fun after() = server.close()

    fun stop() = server.close()

    private fun passOn(request: RecordedRequest): MockResponse {
        val asked = Request.Builder().url("$real${request.target}")
        request.headers.filter { (name) -> name.lowercase() !in notPassedOn }.forEach { (name, value) -> asked.header(name, value) }
        if (takesOldApp && request.headers[APP_VERSION] != null) asked.header(APP_VERSION, newVersion)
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
            MockResponse(code = 502)
        }
    }
}
