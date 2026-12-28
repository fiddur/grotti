package io.github.fiddur.grotti.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class NameWrittenTest {
    @Test
    fun `a name follows others until someone writes, and is sent once`() {
        val field = NameWritten("Tea")
        assertEquals(NameWritten("Green tea"), field.follow("Green tea"))

        val writing = field.write("Black tea ")
        assertEquals(writing, writing.follow("Green tea"))

        val (sent, name) = writing.done("Tea")
        assertEquals("Black tea", name)
        assertNull(sent.done("Tea").second)
        assertEquals(NameWritten("Black tea"), sent.follow("Black tea"))
    }

    @Test
    fun `a space after the name does not undo what others change`() {
        assertEquals(NameWritten("Green tea") to null, NameWritten("Tea").write("Tea ").follow("Green tea").done("Green tea"))

        val sent = NameWritten("Tea").write("Black tea ").done("Tea").first
        assertNull(sent.write("Black tea").done("Tea").second)
    }

    @Test
    fun `nothing is sent without a name, or when it is the same`() {
        assertEquals(NameWritten("Tea") to null, NameWritten("Tea").write(" ").done("Tea"))
        assertEquals(NameWritten("Tea") to null, NameWritten("Tea").write("Tea ").done("Tea"))
        assertEquals(NameWritten("Green tea") to null, NameWritten("Tea").done("Green tea"))
        assertEquals(NameWritten("Green tea") to null, NameWritten("Tea").write("Green tea").done("Green tea"))
    }
}
