package io.github.fiddur.grotti.core

import okhttp3.OkHttpClient
import java.io.IOException
import java.net.SocketTimeoutException
import java.time.Duration

private class Connected(var isSo: Boolean = false)

/** When a server has several addresses, what went wrong with the others comes along with the first. */
private val IOException.isUnanswered: Boolean
    get() = (listOf(this) + suppressed).any { it is SocketTimeoutException }

/**
 * A phone that changes networks may get no answer when it connects, and then get one at once. So it tries once more
 * when no connection was made. Nothing has been sent by then, so nothing is done twice. [patience] is how long it waits
 * each time for the server to take the connection.
 */
fun OkHttpClient.tryingToConnectAgain(patience: Duration = Duration.ofSeconds(5)): OkHttpClient = newBuilder()
    .connectTimeout(patience)
    .addInterceptor { chain ->
        val connected = Connected()
        val asked = chain.request().newBuilder().tag(Connected::class.java, connected).build()
        try {
            chain.proceed(asked)
        } catch (failure: IOException) {
            if (connected.isSo || !failure.isUnanswered) throw failure
            chain.proceed(asked)
        }
    }
    .addNetworkInterceptor { chain ->
        chain.request().tag(Connected::class.java)?.isSo = true
        chain.proceed(chain.request())
    }
    .build()
