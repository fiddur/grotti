package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangFrom
import io.github.fiddur.grotti.api.models.Me

/** An empty [tag] is what Android calls no language of its own. [isTheirOwn] when they have chosen it on their account. */
data class Language(val tag: String, val isTheirOwn: Boolean)

val asPhone = Language("", isTheirOwn = false)

/** What the app speaks to them. A language that only a newer version of the app knows is none here. */
val Me.language: Language
    get() = when {
        lang == Lang.UNKNOWN_DEFAULT_OPEN_API -> asPhone
        langFrom == LangFrom.PERSON -> Language(lang.value, isTheirOwn = true)
        langFrom == LangFrom.SERVER -> Language(lang.value, isTheirOwn = false)
        else -> asPhone
    }

/** What a phone that keeps a language for each app is told now, if anything, and what is remembered that it was told. */
data class Telling(val tag: String?, val told: Language)

/**
 * When the phone has another language, [onPhone], than it was [told] here, the person has chosen that in its settings.
 * Only a choice on their account replaces it, also when that is the same one as before.
 */
fun telling(wanted: Language, told: Language, onPhone: String): Telling = when {
    wanted == told -> Telling(null, told)
    wanted.isTheirOwn || onPhone == told.tag -> Telling(wanted.tag, wanted)
    else -> Telling(null, told.copy(isTheirOwn = false))
}
