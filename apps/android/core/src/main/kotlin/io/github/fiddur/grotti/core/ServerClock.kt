package io.github.fiddur.grotti.core

import okhttp3.Interceptor
import okhttp3.Response
import java.time.Duration
import java.time.Instant

/** The server's Date has whole seconds and has travelled, so a smaller difference than this says nothing. */
private val UNSURE = Duration.ofSeconds(5)

class ServerClock(
    private val phone: () -> Instant,
    private val remembered: () -> Duration,
    private val remember: (Duration) -> Unit,
) : Interceptor {
    fun now(): Instant = phone().plus(remembered())

    override fun intercept(chain: Interceptor.Chain): Response {
        val response = chain.proceed(chain.request())
        response.headers.getInstant("Date")?.let { date ->
            val seen = Duration.between(phone(), date)
            val differs = if (seen.abs() < UNSURE) Duration.ZERO else seen
            if (differs.minus(remembered()).abs() >= UNSURE) remember(differs)
        }

        return response
    }
}
