package io.github.fiddur.grotti.languages

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class AndroidTextsTest {
    private fun string(text: String, english: String = text, arguments: List<String>? = null) =
        resourceOf("key", text, english, arguments).trim().removePrefix("<string name=\"key\">").removeSuffix("</string>")

    @Test
    fun `finds the texts that the app uses`() {
        val source = """Text(stringResource(R.string.save)); pluralStringResource(R.plurals.things, 2); R.drawable.logo; "@string/app_name""""

        assertEquals(setOf("save", "things", "app_name"), usedIn(source))
    }

    @Test
    fun `gives every language the same order, whatever comes first in the text`() {
        assertEquals("%1\$s on %2\$s", string("{name} on {list}"))
        assertEquals("På %2\$s: %1\$s", string("På {list}: {name}", english = "{name} on {list}"))
        assertEquals("%2\$s on %1\$s", string("{name} on {list}", arguments = listOf("list", "name")))
        assertFailsWith<IllegalStateException> { string("{namn} på {list}", english = "{name} on {list}") }
    }

    @Test
    fun `writes signs as Android wants them`() {
        assertEquals("Tom &amp; \\\"Jerry\\\" &lt;3", string("Tom & \"Jerry\" <3"))
        assertEquals("\\?", string("?"))
        assertEquals("Pause %1\$s?", string("Pause {name}?"))
        assertEquals("One\\nTwo", string("One\nTwo"))
        assertEquals("100 %", string("100 %"))
        assertEquals("100 %% of %1\$s", string("100 % of {name}"))
    }

    @Test
    fun `writes the whole text for each form of a plural`() {
        val english = "{list}: {count, plural, one {# thing} other {# things}} left"
        val polish = "{list}: {count, plural, one {została # rzecz} few {zostały # rzeczy} other {zostało # rzeczy}}"

        assertEquals(
            """
                <plurals name="left">
                    <item quantity="one">%1${'$'}s: została %2${'$'}d rzecz</item>
                    <item quantity="few">%1${'$'}s: zostały %2${'$'}d rzeczy</item>
                    <item quantity="other">%1${'$'}s: zostało %2${'$'}d rzeczy</item>
                </plurals>
            """.trimIndent(),
            resourceOf("left", polish, english, null).trimIndent().trim(),
        )
        assertEquals(
            "<plurals name=\"left\">\n    <item quantity=\"other\">%1\$s：残り%2\$d個</item>\n</plurals>",
            resourceOf("left", "{list}：残り{count}個", english, null).trimIndent().trim(),
        )
    }

    @Test
    fun `reads no text that is written wrong`() {
        for (text in listOf("Add {name", "Add name}", "Add {}", "{count, plural, one {#}}", "{count, plural, few {#} other {#}")) {
            assertFailsWith<IllegalStateException>(text) { readMessage(text) }
        }
    }
}
