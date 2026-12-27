package io.github.fiddur.grotti.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ServerAddressTest {
    @Test
    fun `takes the address the way people write it`() {
        val written = listOf(
            "https://grotti.example.org",
            "grotti.example.org",
            " Grotti.Example.org/ ",
            "https://grotti.example.org/lists/abc?from=mail#top",
            "http://grotti.example.org",
            "https://elin:secret@grotti.example.org",
        )

        assertEquals(List(written.size) { "https://grotti.example.org" }, written.map { serverAddressIn(it) })
    }

    @Test
    fun `keeps a port`() {
        assertEquals("https://grotti.example.org:8443", serverAddressIn("grotti.example.org:8443"))
        assertEquals("https://192.168.1.20:3000", serverAddressIn("http://192.168.1.20:3000"))
    }

    @Test
    fun `goes without https only to the hosts that are named`() {
        assertEquals("http://10.0.2.2:3000", serverAddressIn("http://10.0.2.2:3000", setOf("10.0.2.2")))
        assertEquals("https://10.0.2.3:3000", serverAddressIn("http://10.0.2.3:3000", setOf("10.0.2.2")))
    }

    @Test
    fun `refuses what is not an address`() {
        assertEquals(
            listOf(null, null, null, null),
            listOf("", "  ", "min egen server", "ftp://grotti.example.org").map { serverAddressIn(it) },
        )
        assertNull(serverAddressIn("https://"))
    }

    @Test
    fun `shows the host, with the port only when it is needed`() {
        assertEquals("grotti.example.org", hostIn("https://grotti.example.org"))
        assertEquals("grotti.example.org:8443", hostIn("https://grotti.example.org:8443"))
    }
}
