package io.github.fiddur.grotti.api

import io.github.fiddur.grotti.api.apis.CommentsApi
import io.github.fiddur.grotti.api.apis.HouseholdsApi
import io.github.fiddur.grotti.api.apis.IcaApi
import io.github.fiddur.grotti.api.apis.InvitesApi
import io.github.fiddur.grotti.api.apis.ItemsApi
import io.github.fiddur.grotti.api.apis.ListsApi
import io.github.fiddur.grotti.api.apis.MeApi
import io.github.fiddur.grotti.api.apis.PantryApi
import io.github.fiddur.grotti.api.apis.RecipesApi
import io.github.fiddur.grotti.api.apis.ServerApi
import io.github.fiddur.grotti.api.apis.VersionsApi
import io.github.fiddur.grotti.api.infrastructure.ApiClient
import io.github.fiddur.grotti.api.infrastructure.ClientError
import io.github.fiddur.grotti.api.infrastructure.ClientException
import io.github.fiddur.grotti.api.infrastructure.Serializer
import io.github.fiddur.grotti.api.infrastructure.ServerError
import io.github.fiddur.grotti.api.infrastructure.ServerException
import io.github.fiddur.grotti.api.models.Refusal
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient

/**
 * How the API's objects are written and read. The generator's own is set up here, before its first use, so nothing else
 * may touch that one.
 */
val apiJson: Json by lazy {
    // The server tells a field that is left out from one that is null, so null must be sent as null.
    Serializer.kotlinxSerializationJsonConfiguration = {
        encodeDefaults = false
        explicitNulls = true
    }
    Serializer.kotlinxSerializationJson
}

/** Every operation on the server at [address], such as `https://grotti.example.org`. */
class Grotti(
    address: String,
    appVersion: String,
    private val token: () -> String?,
    client: OkHttpClient = OkHttpClient(),
) {
    private val calls = client.newBuilder()
        .addInterceptor { chain ->
            chain.proceed(chain.request().newBuilder().header(APP_VERSION_HEADER, appVersion).build())
        }
        .build()

    val comments = CommentsApi(address, calls).signedIn()
    val households = HouseholdsApi(address, calls).signedIn()
    val ica = IcaApi(address, calls).signedIn()
    val invites = InvitesApi(address, calls).signedIn()
    val items = ItemsApi(address, calls).signedIn()
    val lists = ListsApi(address, calls).signedIn()
    val me = MeApi(address, calls).signedIn()
    val pantry = PantryApi(address, calls).signedIn()
    val recipes = RecipesApi(address, calls).signedIn()
    val server = ServerApi(address, calls).signedIn()
    val versions = VersionsApi(address, calls).signedIn()

    private fun <Api : ApiClient> Api.signedIn(): Api = apply { accessTokenProvider = token }

    companion object {
        const val APP_VERSION_HEADER = "grotti-app-version"

        init {
            apiJson
        }
    }
}

/** What the server answered when it did not do what was asked, or null when the failure is something else. */
fun refusalIn(failure: Throwable): Refusal? {
    val body = when (failure) {
        is ClientException -> (failure.response as? ClientError<*>)?.body
        is ServerException -> (failure.response as? ServerError<*>)?.body
        else -> null
    }

    return try {
        (body as? String)?.let { apiJson.decodeFromString<Refusal>(it) }
    } catch (_: SerializationException) {
        null
    }
}
