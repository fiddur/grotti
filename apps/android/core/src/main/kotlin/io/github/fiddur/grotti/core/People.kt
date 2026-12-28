package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.AuthorKind

/** The app that somebody without an account here did something in. */
val Author.actingThrough: String?
    get() = through.takeIf { kind == AuthorKind.OUTSIDE_PERSON }

fun Author.isSamePersonAs(other: Author): Boolean {
    val isPeople = kind == AuthorKind.PERSON && other.kind == AuthorKind.PERSON

    return id == other.id || (isPeople && accountId != null && accountId == other.accountId)
}
