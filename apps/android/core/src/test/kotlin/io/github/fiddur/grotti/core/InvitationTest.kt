package io.github.fiddur.grotti.core

import okhttp3.HttpUrl.Companion.toHttpUrl
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

private const val HOME = "https://grotti.example.org"
private const val TOKEN = "Ab-1_z"

class InvitationTest {
    @Test
    fun `reads the link that someone was sent`() {
        assertEquals(Invitation(HOME, TOKEN), invitationIn(" $HOME/join#$TOKEN\n"))
        assertEquals(Invitation("$HOME:8443", TOKEN), invitationIn("$HOME:8443/join?lang=sv#$TOKEN"))
        assertEquals(Invitation("http://10.0.2.2:3000", TOKEN), invitationIn("http://10.0.2.2:3000/join#$TOKEN", setOf("10.0.2.2")))
    }

    @Test
    fun `takes nothing else for an invitation`() {
        listOf(HOME, "$HOME/join", "$HOME/join#", "$HOME/app/link#$TOKEN", "$HOME/join#a b", "$HOME/join#a&b=c", TOKEN)
            .forEach { assertNull(invitationIn(it), it) }
    }

    @Test
    fun `reads what the button on the page opens the app with`() {
        val address = "https%3A%2F%2Fgrotti.example.org"

        assertEquals(Invitation(HOME, TOKEN), invitationToOpenIn("grotti://join?address=$address&token=$TOKEN"))
        listOf(
            "grotti://join?address=$address",
            "grotti://join?token=$TOKEN",
            "grotti://join?address=$address&token=a%23b",
            "grotti://connect?address=$address&token=$TOKEN",
        ).forEach { assertNull(invitationToOpenIn(it), it) }
    }

    @Test
    fun `sends the browser on to sign in on the phone after joining`() {
        val signIn = signInPage(startSignIn(HOME), "io.github.fiddur.grotti:/signed-in", "Åsas Pixel & co")
        val page = joinPage(Invitation(HOME, TOKEN), signIn).toHttpUrl()
        val next = "$HOME${page.queryParameter("next")}".toHttpUrl()

        assertEquals("/join", page.encodedPath)
        assertEquals(TOKEN, page.fragment)
        assertEquals(signIn.toHttpUrl(), next)
    }
}
