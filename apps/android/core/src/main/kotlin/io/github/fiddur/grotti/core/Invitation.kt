package io.github.fiddur.grotti.core

import okhttp3.HttpUrl.Companion.toHttpUrl

/** To a list, a household or a server. Whoever has the [token] gets in, most often once. */
data class Invitation(val address: String, val token: String)

private val TOKEN = Regex("[A-Za-z0-9_-]{1,200}")

private fun invitationOf(address: String?, token: String?): Invitation? =
    if (address != null && token != null && TOKEN.matches(token)) Invitation(address, token) else null

/** In the link that someone was sent, which is also what the code to scan holds. */
fun invitationIn(written: String, plainHosts: Set<String> = emptySet()): Invitation? {
    val (page, token) = written.trim().split("#", limit = 2).takeIf { it.size == 2 } ?: return null
    if (!page.substringBefore("?").endsWith("/join")) return null

    return invitationOf(serverAddressIn(page, plainHosts), token)
}

/** Behind the button "Open in the app" on the page that the link leads to. */
fun invitationToOpenIn(link: String, plainHosts: Set<String> = emptySet()): Invitation? {
    if (!link.startsWith("grotti://join?")) return null
    val fields = runCatching { fieldsIn(link) }.getOrNull() ?: return null

    return invitationOf(fields["address"]?.let { serverAddressIn(it, plainHosts) }, fields["token"])
}

/** Where someone makes an account with the invitation, and is then sent on to [signInPage] on the same server. */
fun joinPage(invitation: Invitation, signInPage: String): String {
    val next = signInPage.toHttpUrl().let { "${it.encodedPath}?${it.encodedQuery}" }

    return "${invitation.address}/join".toHttpUrl().newBuilder()
        .addQueryParameter("next", next)
        .fragment(invitation.token)
        .build()
        .toString()
}
