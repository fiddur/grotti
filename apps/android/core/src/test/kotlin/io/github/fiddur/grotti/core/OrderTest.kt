package io.github.fiddur.grotti.core

import kotlin.test.Test
import kotlin.test.assertEquals

class OrderTest {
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
