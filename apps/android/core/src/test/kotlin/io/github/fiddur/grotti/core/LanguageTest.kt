package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangFrom
import kotlin.test.Test
import kotlin.test.assertEquals

class LanguageTest {
    @Test
    fun `speaks what the person or the server has chosen, and otherwise as the phone`() {
        assertEquals("sv", me().copy(langFrom = LangFrom.PERSON).language)
        assertEquals("sv", me().copy(langFrom = LangFrom.SERVER).language)
        assertEquals(AS_PHONE, me().copy(langFrom = LangFrom.DEVICE).language)
    }

    @Test
    fun `speaks as the phone when the server is older, or knows a language that the app does not`() {
        assertEquals(AS_PHONE, me().language)
        assertEquals(AS_PHONE, me().copy(lang = Lang.UNKNOWN_DEFAULT_OPEN_API, langFrom = LangFrom.PERSON).language)
    }
}
