package io.github.fiddur.grotti.core

import kotlinx.serialization.Serializable
import kotlin.test.Test
import kotlin.test.assertEquals

@Serializable
private data class EmojiCase(val about: String, val before: String?, val written: String, val emoji: String?)

@Serializable
private data class EmojiCases(val suggested: List<String>, val written: List<EmojiCase>)

class EmojisTest {
    private val cases = casesIn<EmojiCases>("amount-cases/emojis.json")

    @Test
    fun `finds the emoji that somebody has written, as the web does`() {
        cases.written.forEach { assertEquals(it.emoji, emojiWritten(it.written, it.before), it.about) }
    }

    @Test
    fun `suggests the same as the web`() {
        assertEquals(cases.suggested, SUGGESTED_EMOJIS)
        SUGGESTED_EMOJIS.forEach { assertEquals(it, emojiWritten(it, null)) }
    }
}
