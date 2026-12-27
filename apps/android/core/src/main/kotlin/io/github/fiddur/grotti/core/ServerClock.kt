package io.github.fiddur.grotti.core

import okhttp3.Interceptor
import okhttp3.Response
import java.time.Duration
import java.time.Instant

/** The server's Date has whole seconds and has travelled, so a smaller difference than this says nothing. */
private val UNSURE = Duration.ofSeconds(5)

/**
 * The time by the server's clock, since changes from several phones are put in order by their times. How much this
 * phone's clock differs is seen in each answer, and [remember]ed for when there is no connection.
 */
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
