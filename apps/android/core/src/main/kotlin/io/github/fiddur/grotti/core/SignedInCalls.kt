package io.github.fiddur.grotti.core

import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException

private const val HEADER = "Authorization"
private const val BEFORE_TOKEN = "Bearer "

/** There is nobody signed in to ask as. */
class SignedOut : IOException("Nobody is signed in")

private fun Request.with(token: String): Request = newBuilder().header(HEADER, BEFORE_TOKEN + token).build()

private fun TokenKeeper.orStop(token: String?): String =
    token ?: throw if (isSignedIn) IOException("The server did not renew the sign-in") else SignedOut()

/** Asks as the person that [keeper] has the tokens of. A token that the server does not take is renewed once. */
fun OkHttpClient.signedInWith(keeper: TokenKeeper): OkHttpClient = newBuilder()
    .addInterceptor { chain ->
        chain.proceed(chain.request().with(keeper.orStop(runBlocking { keeper.access() })))
    }
    .authenticator { _, response ->
        val refused = response.request.header(HEADER)?.removePrefix(BEFORE_TOKEN)
        if (refused == null || response.priorResponse != null) {
            null
        } else {
            response.request.with(keeper.orStop(runBlocking { keeper.accessAfter(refused) }))
        }
    }
    .build()
