package io.github.fiddur.grotti.core

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class TurnsTest {
    private var now = 10_000L
    private val turns = Turns { now }.apply { shows(false) }

    @Test
    fun `a tap does nothing just after somebody else has changed it`() {
        turns.shows(true)
        now += JUST_NOW - 1
        assertFalse(turns.mayTurn())
        now += 1
        assertTrue(turns.mayTurn())
    }

    @Test
    fun `a tap takes back what the same person just did`() {
        assertTrue(turns.mayTurn())
        turns.shows(true)
        now += 100
        assertTrue(turns.mayTurn())
        turns.shows(false)
        now += 100
        turns.shows(true)
        assertFalse(turns.mayTurn())
    }

    @Test
    fun `a tap does nothing when it changed under the finger, however long that stayed`() {
        turns.press()
        turns.shows(true)
        now += 2 * JUST_NOW
        turns.release()
        assertFalse(turns.mayTurn())
        now += JUST_NOW
        turns.press()
        turns.release()
        assertTrue(turns.mayTurn())
    }
}
