package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangFrom
import io.github.fiddur.grotti.api.models.Me

/** No language of its own, which Android writes as an empty tag too. */
const val AS_PHONE = ""

private val chosen = setOf(LangFrom.PERSON, LangFrom.SERVER)

/** What the app speaks to them. A language that only a newer version of the app knows is none here. */
val Me.language: String
    get() = if (langFrom in chosen && lang != Lang.UNKNOWN_DEFAULT_OPEN_API) lang.value else AS_PHONE
