package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.LangChoice
import io.github.fiddur.grotti.api.models.WhoCanJoin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException

private val readable = Json {
    ignoreUnknownKeys = true
    coerceInputValues = true
}

/** What the sign-in page of a server is made from. It is not an operation, so the made client does not have it. */
@Serializable
data class ServerState(
    val name: String,
    @SerialName("who_can_join") val whoCanJoin: WhoCanJoin = WhoCanJoin.UNKNOWN_DEFAULT_OPEN_API,
    @SerialName("default_lang") val defaultLang: LangChoice = LangChoice.AUTO,
    val google: Boolean = false,
    val oidc: String? = null,
    @SerialName("sends_email") val sendsEmail: Boolean = false,
    @SerialName("offers_android_app") val offersAndroidApp: Boolean = false,
    @SerialName("offers_ica") val offersIca: Boolean = false,
)

suspend fun askState(client: OkHttpClient, address: String): ServerState = withContext(Dispatchers.IO) {
    client.newCall(Request.Builder().url("$address/api/auth/state").build()).execute().use { response ->
        if (!response.isSuccessful) throw IOException("The server answered ${response.code}")
        try {
            readable.decodeFromString<ServerState>(response.body.string())
        } catch (failure: SerializationException) {
            throw IOException("The server answered something else", failure)
        }
    }
}
