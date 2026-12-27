package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.infrastructure.ClientException
import io.github.fiddur.grotti.api.infrastructure.ServerException
import io.github.fiddur.grotti.api.models.VersionInfo
import kotlinx.serialization.SerializationException
import java.io.IOException

sealed interface Answer {
    data class Found(val version: VersionInfo) : Answer

    /** Something answered, but not a Grotti server. */
    data object NotGrotti : Answer

    data object NoAnswer : Answer
}

suspend fun askVersion(grotti: Grotti): Answer = try {
    Answer.Found(grotti.versions.getVersion())
} catch (_: IOException) {
    Answer.NoAnswer
} catch (_: ServerException) {
    Answer.NoAnswer
} catch (_: ClientException) {
    Answer.NotGrotti
} catch (_: SerializationException) {
    Answer.NotGrotti
}
