package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.LangChoice
import io.github.fiddur.grotti.api.models.WhoCanJoin
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class ServerStateTest {
    private suspend fun answered(code: Int, body: String): ServerState = MockWebServer().use { server ->
        server.start()
        server.enqueue(MockResponse.Builder().code(code).body(body).build())
        askState(OkHttpClient(), server.url("/").toString().trimEnd('/')).also {
            assertEquals("/api/auth/state", server.takeRequest().target)
        }
    }

    @Test
    fun `reads what it knows, also from a newer server`() = runTest {
        assertEquals(
            ServerState("Ekbacken", WhoCanJoin.NOBODY, LangChoice.SV, google = true, oidc = "Pocket ID", sendsEmail = true, offersAndroidApp = true, offersIca = true),
            answered(
                200,
                """{"name":"Ekbacken","who_can_join":"nobody","google":true,"oidc":"Pocket ID","sends_email":true,""" +
                    """"offers_android_app":true,"offers_ica":true,"default_lang":"sv","new_field":[1]}""",
            ),
        )
        assertEquals(
            WhoCanJoin.UNKNOWN_DEFAULT_OPEN_API,
            answered(200, """{"name":"Ekbacken","who_can_join":"friends"}""").whoCanJoin,
        )
    }

    @Test
    fun `fails as when there is no answer when something else answers`() = runTest {
        assertFailsWith<IOException> { answered(200, "<html>") }
        assertFailsWith<IOException> { answered(502, "") }
    }
}
