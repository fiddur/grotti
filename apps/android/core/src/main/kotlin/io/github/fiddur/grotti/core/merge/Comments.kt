package io.github.fiddur.grotti.core.merge

import io.github.fiddur.grotti.api.models.Comment

internal fun List<Comment>.with(made: Made, id: String, text: String): List<Comment> =
    (filter { it.id != id } + Comment(id, made.seq, made.by, made.at, text)).inOrder({ it.at }, { it.id })
