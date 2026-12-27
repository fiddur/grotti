package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.AuthorKind

/** The same person can use several apps, and has an author in each. */
fun Author.isSamePersonAs(other: Author): Boolean {
    val isPeople = kind == AuthorKind.PERSON && other.kind == AuthorKind.PERSON

    return id == other.id || (isPeople && accountId != null && accountId == other.accountId)
}
