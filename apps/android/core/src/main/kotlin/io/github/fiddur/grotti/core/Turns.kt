package io.github.fiddur.grotti.core

/**
 * A tick that somebody else has just turned means the opposite to a finger that was on its way, so a tap then does
 * nothing. Taking back what one just did oneself always works. The web has the same in lists/turns.ts.
 */
class Turns(private val now: () -> Long) {
    private var value: Boolean? = null
    private var asked: Boolean? = null
    private var changedAt: Long? = null
    private var isDown = false
    private var isUnder = false

    fun shows(next: Boolean) {
        if (next == value) return
        if (value != null && next != asked) {
            changedAt = now()
            isUnder = isDown
        }
        value = next
        asked = null
    }

    fun press() {
        isDown = true
        isUnder = false
    }

    fun release() {
        if (isUnder) changedAt = now()
        isDown = false
        isUnder = false
    }

    fun mayTurn(): Boolean {
        if (changedAt?.let { now() - it < JUST_NOW } == true) return false
        asked = value != true

        return true
    }
}
