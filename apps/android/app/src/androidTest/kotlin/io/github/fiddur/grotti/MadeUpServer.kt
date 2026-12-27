package io.github.fiddur.grotti

import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import org.junit.rules.ExternalResource

/** A server that answers what a test says, and signs in whoever comes with the code `code`. */
class MadeUpServer : ExternalResource() {
    private val server = MockWebServer()
    private val answers = mutableMapOf(
        "/api/version" to json(version()),
        "/oauth/token" to json("""{"access_token":"a","refresh_token":"r","expires_in":3600}"""),
        "/oauth/revoke" to json("{}"),
        "/api/me" to json(
            """{"id":"ellen","name":"Ellen","email":null,"lang":"en","role":null,"app":null,"rights":[]}""",
        ),
    )

    val address: String
        get() = "http://localhost:${server.port}"

    /** What the QR code on the account page holds. */
    val phoneLink: String
        get() = "$address/app/link#code"

    fun answer(path: String, body: String, status: Int = 200) {
        answers[path] = json(body, status)
    }

    fun version(version: String = BuildConfig.VERSION_NAME, oldestApp: String = "0.0.1", app: String = "null") =
        """{"version":"$version","build":"abc","oldest_app":"$oldestApp","source_url":"https://example.org",
           "android_app":$app}"""

    override fun before() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) =
                answers[request.target] ?: json("""{"error":"not_built"}""", status = 501)
        }
        server.start()
    }

    override fun after() = server.close()

    private fun json(body: String, status: Int = 200) =
        MockResponse.Builder().code(status).addHeader("content-type", "application/json").body(body).build()
}
