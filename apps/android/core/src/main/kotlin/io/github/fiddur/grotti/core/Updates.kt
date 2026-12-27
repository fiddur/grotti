package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.infrastructure.ClientException
import io.github.fiddur.grotti.api.infrastructure.ServerException
import io.github.fiddur.grotti.api.models.AndroidApp
import io.github.fiddur.grotti.api.models.Changelog
import io.github.fiddur.grotti.api.models.ReleaseNote
import io.github.fiddur.grotti.api.models.VersionInfo
import kotlinx.serialization.SerializationException
import java.io.IOException

/** The app on this phone. [sha256] is only known for builds that change without a new version. */
data class InstalledApp(val version: String, val sha256: String? = null)

sealed interface Update {
    data object None : Update

    /** The server has another app, and the one on the phone still works. */
    data class Ready(val version: String, val app: AndroidApp) : Update

    /** The app on the phone is too old for the server, which may not carry a newer one. */
    data class Needed(val version: String, val app: AndroidApp?) : Update
}

private fun numbersIn(version: String): List<Int> = version.split(".").map { it.toIntOrNull() ?: 0 }

fun isOlder(version: String, other: String): Boolean =
    numbersIn(version).zip(numbersIn(other)).firstOrNull { (a, b) -> a != b }?.let { (a, b) -> a < b } ?: false

fun updateFor(installed: InstalledApp, server: VersionInfo): Update {
    val offered = server.androidApp?.takeIf {
        isOlder(installed.version, server.version) ||
            (installed.version == server.version && installed.sha256 != null && installed.sha256 != it.sha256)
    }

    return when {
        isOlder(installed.version, server.oldestApp) -> Update.Needed(server.version, offered)
        offered != null -> Update.Ready(server.version, offered)
        else -> Update.None
    }
}

/** What is new on the server since the version on this phone, newest first. */
fun newsSince(version: String, changelog: Changelog): List<ReleaseNote> =
    changelog.releases.filter { isOlder(version, it.version) }.flatMap { it.notes }

/** What is new on the server, or null when it does not tell. */
suspend fun askNews(grotti: Grotti, version: String): List<ReleaseNote>? = try {
    newsSince(version, grotti.versions.getChangelog())
} catch (_: IOException) {
    null
} catch (_: ServerException) {
    null
} catch (_: ClientException) {
    null
} catch (_: SerializationException) {
    null
}
