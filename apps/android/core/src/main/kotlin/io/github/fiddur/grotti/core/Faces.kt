package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author

/** The id of everyone's picture, by the id of their account. */
fun LocalCopy.faces(): Map<String, String?> = together {
    val people = listOfNotNull(person) + households().flatMap { home -> home.members.map { it.person } } + lists().flatMap { it.people }

    people.associate { it.id to it.picture }
}

fun Map<String, String?>.pictureOf(by: Author): String? = by.accountId?.let(::get)
