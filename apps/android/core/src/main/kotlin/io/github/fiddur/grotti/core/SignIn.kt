package io.github.fiddur.grotti.core

import okhttp3.HttpUrl.Companion.toHttpUrl
import okio.ByteString.Companion.encodeUtf8
import okio.ByteString.Companion.toByteString
import java.net.URI
import java.net.URLDecoder
import java.security.SecureRandom

const val CLIENT = "grotti-android"

data class SignInStarted(val address: String, val state: String, val verifier: String)

sealed interface SignInAnswer {
    data class Code(val code: String) : SignInAnswer

    data object Declined : SignInAnswer

    data object NotOurs : SignInAnswer

    data object OtherAddress : SignInAnswer
}

private fun ByteArray.inAddress(): String = toByteString().base64Url().trimEnd('=')

private fun secret(random: SecureRandom): String = ByteArray(32).also(random::nextBytes).inAddress()

fun startSignIn(address: String, random: SecureRandom = SecureRandom()): SignInStarted =
    SignInStarted(address, state = secret(random), verifier = secret(random))

fun signInPage(started: SignInStarted, back: String, phone: String): String =
    "${started.address}/oauth/authorize".toHttpUrl().newBuilder()
        .addQueryParameter("response_type", "code")
        .addQueryParameter("client_id", CLIENT)
        .addQueryParameter("redirect_uri", back)
        .addQueryParameter("code_challenge", started.verifier.encodeUtf8().sha256().toByteArray().inAddress())
        .addQueryParameter("code_challenge_method", "S256")
        .addQueryParameter("state", started.state)
        .addQueryParameter("device_name", phone)
        .build()
        .toString()

internal fun fieldsIn(address: String): Map<String, String> =
    (runCatching { URI(address).rawQuery }.getOrNull() ?: "")
        .split("&")
        .filter { "=" in it }
        .associate { field ->
            val (name, value) = field.split("=", limit = 2).map { URLDecoder.decode(it, "UTF-8") }
            name to value
        }

fun readSignIn(started: SignInStarted, back: String): SignInAnswer {
    val fields = runCatching { fieldsIn(back) }.getOrDefault(emptyMap())
    if (fields["state"] != started.state || "iss" !in fields) return SignInAnswer.NotOurs
    if (fields["iss"] != started.address) return SignInAnswer.OtherAddress

    return fields["code"]?.let(SignInAnswer::Code) ?: SignInAnswer.Declined
}

data class PhoneLink(val address: String, val code: String)

fun phoneLinkIn(scanned: String, plainHosts: Set<String> = emptySet()): PhoneLink? {
    val (page, code) = scanned.trim().split("#", limit = 2).takeIf { it.size == 2 } ?: return null
    if (!page.endsWith("/app/link") || code.isEmpty()) return null

    return serverAddressIn(page, plainHosts)?.let { PhoneLink(it, code) }
}

/** The server that the button "Open in the app" on its web pages names. */
fun serverToOpenIn(link: String, plainHosts: Set<String> = emptySet()): String? {
    if (!link.startsWith("grotti://connect?")) return null

    return runCatching { fieldsIn(link) }.getOrNull()?.get("address")?.let { serverAddressIn(it, plainHosts) }
}

private val APP_PAGE = Regex("https?://[^/]+/app")

/** The code on the account page signs the phone in, and the one on the page with the app only tells of the server. */
fun isServerCode(scanned: String, plainHosts: Set<String> = emptySet()): Boolean =
    phoneLinkIn(scanned, plainHosts) != null ||
        APP_PAGE.matches(scanned.trim())
