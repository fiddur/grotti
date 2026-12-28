package io.github.fiddur.grotti.core

/**
 * A name in a field. It follows what others change until someone writes, and never undoes them. What was written is sent
 * once, also when it is not shown yet. Without a name, it goes back to the one it had.
 */
data class NameWritten(val text: String, val settled: String = text, val isSent: Boolean = false) {
    /** When the name becomes [now]. */
    fun follow(now: String): NameWritten = if (text == settled || text.trim() == now) NameWritten(now) else this

    fun write(text: String): NameWritten = copy(text = text)

    /** When they are done with it. The name to send comes with it, and is null when there is none. */
    fun done(now: String): Pair<NameWritten, String?> {
        val wanted = text.trim()

        return when {
            text == settled && isSent -> this to null
            text == settled || wanted.isEmpty() || wanted == now -> NameWritten(now) to null
            else -> NameWritten(text, isSent = true) to wanted
        }
    }
}
