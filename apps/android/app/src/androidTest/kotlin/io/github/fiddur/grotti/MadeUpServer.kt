package io.github.fiddur.grotti

import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import org.junit.rules.ExternalResource
import java.util.concurrent.CopyOnWriteArraySet

class MadeUpServer : ExternalResource() {
    private val server = MockWebServer()
    private val answers = mutableMapOf(
        "/api/version" to json(version()),
        "/oauth/token" to json("""{"access_token":"a","refresh_token":"r","expires_in":3600}"""),
        "/oauth/revoke" to json("{}"),
        "/api/me" to json(
            """{"id":"elin","name":"Elin","email":null,"lang":"en","role":null,"app":null,"rights":[]}""",
        ),
    )

    /** The paths that have been asked for. */
    val asked = CopyOnWriteArraySet<String>()

    val address: String
        get() = "http://localhost:${server.port}"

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
            override fun dispatch(request: RecordedRequest): MockResponse {
                asked += request.target

                return answers[request.target] ?: json("""{"error":"not_built"}""", status = 501)
            }
        }
        server.start()
    }

    override fun after() = server.close()

    private fun json(body: String, status: Int = 200) =
        MockResponse.Builder().code(status).addHeader("content-type", "application/json").body(body).build()
}
