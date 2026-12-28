package io.github.fiddur.grotti.core

import kotlin.test.Test
import kotlin.test.assertEquals

class WhoSeesTest {
    private val homes = listOf(household(), household().copy(id = "cabin"))

    @Test
    fun `is the household on the screen until someone picks`() {
        assertEquals("home", whoSees(null, "home", homes))
        assertEquals("cabin", whoSees(null, "cabin", homes))
        assertEquals(null, whoSees(null, null, emptyList()))
    }

    @Test
    fun `stays with only the person when another household is shown`() {
        val onlyMe = PickedWhoSees(null, "home")

        assertEquals(null, whoSees(onlyMe, "home", homes))
        assertEquals(null, whoSees(onlyMe, "cabin", homes))
        assertEquals(null, whoSees(onlyMe, null, emptyList()))
    }

    @Test
    fun `is the household that was picked, while the same one is shown and it is there`() {
        val cabin = PickedWhoSees("cabin", "home")

        assertEquals("cabin", whoSees(cabin, "home", homes))
        assertEquals("home", whoSees(cabin, "home", homes.take(1)))
        assertEquals("third", whoSees(cabin, "third", homes + household().copy(id = "third")))
    }
}
