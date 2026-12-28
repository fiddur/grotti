package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.infrastructure.ClientError
import io.github.fiddur.grotti.api.infrastructure.ClientException
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

private fun refusal(code: String) =
    ClientException("Refused", 409, ClientError<String>("Refused", """{"error":"$code"}""", 409, emptyMap()))

class OrderTest {
    @Test
    fun `tries again when someone changed the same just then, but not for ever and not for anything else`() = runTest {
        var tries = 0
        assertEquals("saved", insisting { if (++tries < 3) throw refusal("conflict") else "saved" })
        assertEquals(3, tries)

        tries = 0
        assertFailsWith<ClientException> { insisting { tries += 1; throw refusal("conflict") } }
        assertEquals(5, tries)

        tries = 0
        assertFailsWith<ClientException> { insisting { tries += 1; throw refusal("not_allowed") } }
        assertEquals(1, tries)
    }

    @Test
    fun `puts it before what it was put before`() {
        assertEquals(0, indexAmong(listOf("a", "b", "c"), listOf("c", "a", "b"), "c"))
        assertEquals(1, indexAmong(listOf("a", "b", "c"), listOf("b", "a", "c"), "a"))
        assertEquals(2, indexAmong(listOf("a", "b", "c"), listOf("b", "c", "a"), "a"))
    }

    @Test
    fun `finds the place also when others have changed the rest meanwhile`() {
        assertEquals(1, indexAmong(listOf("new", "a", "c"), listOf("c", "a", "b"), "c"))
        assertEquals(2, indexAmong(listOf("a", "new", "c", "b"), listOf("a", "b", "gone", "c"), "b"))
        assertEquals(1, indexAmong(listOf("a", "new"), listOf("a", "b", "gone"), "b"))
        assertEquals(2, indexAmong(listOf("x", "y"), listOf("b"), "b"))
    }

    @Test
    fun `counts only its own room among all the places`() {
        assertEquals(2, indexAmong(listOf("fridge", "shed", "freezer", "larder"), listOf("fridge", "larder", "freezer"), "larder"))
    }

    @Test
    fun `moves one up or down`() {
        assertEquals(listOf("b", "a", "c"), listOf("a", "b", "c").moved(0, 1))
        assertEquals(listOf("c", "a", "b"), listOf("a", "b", "c").moved(2, 0))
    }
}
