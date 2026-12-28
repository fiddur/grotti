package io.github.fiddur.grotti.core

import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import okhttp3.Request
import java.time.Duration
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals

class ServerClockTest {
    private var phone = Instant.parse("2026-12-27T12:00:00Z")
    private var saved = Duration.ZERO
    private var times = 0
    private val clock = ServerClock({ phone }, { saved }) {
        saved = it
        times += 1
    }

    private fun answerWith(date: String?, through: ServerClock = clock) = MockWebServer().use { server ->
        server.enqueue(MockResponse.Builder().apply { date?.let { addHeader("Date", it) } }.build())
        server.start()
        OkHttpClient.Builder().addInterceptor(through).build()
            .newCall(Request.Builder().url(server.url("/")).build()).execute().use { it.code }
    }

    @Test
    fun `goes by the server when the phone is wrong`() {
        answerWith("Sun, 27 Dec 2026 11:00:00 GMT")

        assertEquals(Instant.parse("2026-12-27T11:00:00Z"), clock.now())

        phone = phone.plusSeconds(90)
        answerWith("Sun, 27 Dec 2026 11:01:31 GMT")
        assertEquals(Instant.parse("2026-12-27T11:01:30Z"), clock.now())
        assertEquals(1, times)
    }

    @Test
    fun `leaves a phone that is right alone`() {
        answerWith("Sun, 27 Dec 2026 12:00:03 GMT")
        answerWith("not a date")
        answerWith(null)

        assertEquals(phone, clock.now())
        assertEquals(0, times)
    }

    @Test
    fun `goes by the phone again when its clock has been set right`() {
        saved = Duration.ofHours(-1)
        answerWith("Sun, 27 Dec 2026 12:00:00 GMT")

        assertEquals(phone, clock.now())
    }

    @Test
    fun `answers also when the phone is too full to remember the difference`() {
        val full = ServerClock({ phone }, { saved }) { error("The disk is full") }

        assertEquals(200, answerWith("Sun, 27 Dec 2026 11:00:00 GMT", full))
        assertEquals(phone, full.now())
    }
}
