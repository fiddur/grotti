package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.infrastructure.ServerException
import io.github.fiddur.grotti.api.models.VersionInfo
import kotlinx.coroutines.CancellationException
import java.io.IOException
import javax.net.ssl.SSLException

sealed interface Answer {
    data class Found(val version: VersionInfo) : Answer

    /** Something answered, but not a Grotti server. */
    data object NotGrotti : Answer

    /** The server has no https, or a certificate that this phone does not trust. */
    data object NotSafe : Answer

    data object NoAnswer : Answer
}

/** The client throws many kinds of exceptions when what answers is any other site, so all of them count. */
suspend fun askVersion(grotti: Grotti): Answer = try {
    Answer.Found(grotti.versions.getVersion())
} catch (stopped: CancellationException) {
    throw stopped
} catch (_: SSLException) {
    Answer.NotSafe
} catch (_: IOException) {
    Answer.NoAnswer
} catch (_: ServerException) {
    Answer.NoAnswer
} catch (_: Exception) {
    Answer.NotGrotti
}

/** The page with the source code, unless the server names something that is not a page. */
fun sourcePageOf(version: VersionInfo): String? =
    version.sourceUrl.toString().takeIf { it.startsWith("https://") || it.startsWith("http://") }
