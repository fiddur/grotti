package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangFrom
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class LanguageTest {
    private val ownSwedish = Language("sv", isTheirOwn = true)
    private val serversSwedish = Language("sv", isTheirOwn = false)

    @Test
    fun `speaks what the person or the server has chosen, and otherwise as the phone`() {
        assertEquals(ownSwedish, me().copy(langFrom = LangFrom.PERSON).language)
        assertEquals(serversSwedish, me().copy(langFrom = LangFrom.SERVER).language)
        assertEquals(asPhone, me().copy(langFrom = LangFrom.DEVICE).language)
    }

    @Test
    fun `speaks as the phone when the server is older, or knows a language that the app does not`() {
        assertEquals(asPhone, me().language)
        assertEquals(asPhone, me().copy(lang = Lang.UNKNOWN_DEFAULT_OPEN_API, langFrom = LangFrom.PERSON).language)
    }

    @Test
    fun `tells the phone what is new, also after an update to an Android that keeps it`() {
        assertEquals("sv", telling(ownSwedish, told = asPhone, onPhone = "").tag)
        assertEquals("sv", telling(serversSwedish, told = asPhone, onPhone = "").tag)
        assertEquals("", telling(asPhone, told = ownSwedish, onPhone = "sv").tag)
        assertEquals("", telling(asPhone, told = serversSwedish, onPhone = "sv").tag)
        assertEquals(Telling(null, ownSwedish), telling(ownSwedish, told = ownSwedish, onPhone = "sv"))
    }

    @Test
    fun `leaves what someone has chosen in the phone's settings, until they choose on their account`() {
        assertNull(telling(serversSwedish, told = asPhone, onPhone = "en").tag)
        assertNull(telling(asPhone, told = serversSwedish, onPhone = "en").tag)
        assertNull(telling(ownSwedish, told = ownSwedish, onPhone = "en").tag)
        assertEquals("sv", telling(ownSwedish, told = asPhone, onPhone = "en").tag)
        assertEquals("sv", telling(ownSwedish, told = serversSwedish, onPhone = "en").tag)
    }

    @Test
    fun `takes a choice on the account that is made again after the phone's settings were changed`() {
        for (between in listOf(asPhone, serversSwedish)) {
            val left = telling(between, told = ownSwedish, onPhone = "en")
            assertNull(left.tag)
            assertEquals("sv", telling(ownSwedish, left.told, onPhone = "en").tag)
        }
    }

    @Test
    fun `tells the server's default when the choice in the phone's settings is taken back`() {
        val left = telling(serversSwedish, told = asPhone, onPhone = "en")

        assertEquals("sv", telling(serversSwedish, left.told, onPhone = "").tag)
    }
}
