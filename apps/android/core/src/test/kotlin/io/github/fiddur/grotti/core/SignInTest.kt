package io.github.fiddur.grotti.core

import okhttp3.HttpUrl.Companion.toHttpUrl
import okio.ByteString.Companion.encodeUtf8
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNull

private const val BACK = "io.github.fiddur.grotti:/signed-in"

class SignInTest {
    private val started = startSignIn("https://grotti.example.org")

    @Test
    fun `opens the page where the person says yes`() {
        val page = signInPage(started, BACK, "Ådas Pixel 9").toHttpUrl()

        assertEquals("https://grotti.example.org/oauth/authorize", page.newBuilder().query(null).build().toString())
        assertEquals(
            mapOf(
                "response_type" to "code",
                "client_id" to "grotti-android",
                "redirect_uri" to BACK,
                "code_challenge" to started.verifier.encodeUtf8().sha256().base64Url().trimEnd('='),
                "code_challenge_method" to "S256",
                "state" to started.state,
                "device_name" to "Ådas Pixel 9",
            ),
            page.queryParameterNames.associateWith(page::queryParameter),
        )
    }

    @Test
    fun `makes new secrets each time`() {
        val again = startSignIn(started.address)

        assertEquals(43, started.verifier.length)
        assertNotEquals(started.state, again.state)
        assertNotEquals(started.verifier, again.verifier)
        assertNotEquals(started.state, started.verifier)
    }

    @Test
    fun `reads what the browser came back with`() {
        val ours = "state=${started.state}&iss=https%3A%2F%2Fgrotti.example.org"

        assertEquals(SignInAnswer.Code("a+b"), readSignIn(started, "$BACK?code=a%2Bb&$ours"))
        assertEquals(SignInAnswer.Declined, readSignIn(started, "$BACK?error=access_denied&$ours"))
    }

    @Test
    fun `takes no answer that belongs to something else`() {
        val state = "state=${started.state}"
        val answers = listOf(
            BACK,
            "$BACK?code=a&state=other&iss=https%3A%2F%2Fgrotti.example.org",
            "$BACK?code=a&$state",
            "$BACK?code=%zz&$state",
        )

        assertEquals(answers.map { SignInAnswer.NotOurs }, answers.map { readSignIn(started, it) })
    }

    @Test
    fun `tells when the server goes by another address, and never uses its code`() {
        val back = "$BACK?code=a&state=${started.state}&iss=https%3A%2F%2Fother.example.org"

        assertEquals(SignInAnswer.OtherAddress, readSignIn(started, back))
    }

    @Test
    fun `reads the code from the web app`() {
        assertEquals(
            PhoneLink("https://grotti.example.org", "abc-123"),
            phoneLinkIn("https://grotti.example.org/app/link#abc-123"),
        )
        assertEquals(
            PhoneLink("http://10.0.2.2:3000", "abc"),
            phoneLinkIn("http://10.0.2.2:3000/app/link#abc", setOf("10.0.2.2")),
        )
        listOf("https://grotti.example.org/app/link", "https://grotti.example.org/join#abc", "mjölk", "").forEach {
            assertNull(phoneLinkIn(it))
        }
    }
}
