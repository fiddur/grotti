package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangFrom
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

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
        assertTrue(shouldTell(ownSwedish, told = asPhone, onPhone = ""))
        assertTrue(shouldTell(serversSwedish, told = asPhone, onPhone = ""))
        assertTrue(shouldTell(asPhone, told = ownSwedish, onPhone = "sv"))
        assertTrue(shouldTell(asPhone, told = serversSwedish, onPhone = "sv"))
        assertFalse(shouldTell(ownSwedish, told = ownSwedish, onPhone = "sv"))
    }

    @Test
    fun `leaves what someone has chosen in the phone's settings, until they choose on their account`() {
        assertFalse(shouldTell(serversSwedish, told = asPhone, onPhone = "en"))
        assertFalse(shouldTell(asPhone, told = serversSwedish, onPhone = "en"))
        assertFalse(shouldTell(ownSwedish, told = ownSwedish, onPhone = "en"))
        assertTrue(shouldTell(ownSwedish, told = asPhone, onPhone = "en"))
        assertTrue(shouldTell(ownSwedish, told = serversSwedish, onPhone = "en"))
    }
}
