package io.github.fiddur.grotti.core

import kotlinx.serialization.Serializable
import kotlin.test.Test
import kotlin.test.assertEquals

@Serializable
private data class EmojiCase(val about: String, val written: String, val emoji: String?)

@Serializable
private data class EmojiCases(val suggested: List<String>, val last: List<EmojiCase>)

class EmojisTest {
    private val cases = casesIn<EmojiCases>("amount-cases/emojis.json")

    @Test
    fun `finds the emoji that was written last, as the web does`() {
        cases.last.forEach { assertEquals(it.emoji, lastEmoji(it.written), it.about) }
    }

    @Test
    fun `suggests the same as the web`() {
        assertEquals(cases.suggested, SUGGESTED_EMOJIS)
        SUGGESTED_EMOJIS.forEach { assertEquals(it, lastEmoji(it)) }
    }
}
