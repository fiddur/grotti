package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.AuthorKind
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.Touch

/** The app that somebody without an account here did something in. */
val Author.actingThrough: String?
    get() = through.takeIf { kind == AuthorKind.OUTSIDE_PERSON }

fun Author.isSamePersonAs(other: Author): Boolean {
    val isPeople = kind == AuthorKind.PERSON && other.kind == AuthorKind.PERSON

    return id == other.id || (isPeople && accountId != null && accountId == other.accountId)
}

/** An app does by itself what it does for its needs, whoever connected it. */
private fun Author.whenDoing(did: Deed): Author = through.takeIf { did == Deed.NEEDS }
    ?.let { app -> Author(id = app, name = app, kind = AuthorKind.APP, accountId = null, through = null) }
    ?: this

val Removal.doneBy: Author
    get() = by.whenDoing(did)

val Touch.doneBy: Author
    get() = by.whenDoing(did)
