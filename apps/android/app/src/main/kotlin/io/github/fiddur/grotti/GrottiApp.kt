package io.github.fiddur.grotti

import android.app.Application
import android.content.Context
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.core.InstalledApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import okhttp3.OkHttpClient
import okio.HashingSource
import okio.blackholeSink
import okio.buffer
import okio.source
import java.io.File
import java.time.Duration

class GrottiApp : Application() {
    private val client by lazy { OkHttpClient.Builder().followSslRedirects(false).build() }

    private val questions by lazy { client.newBuilder().callTimeout(Duration.ofSeconds(20)).build() }

    val phone by lazy {
        Phone(
            saved = getSharedPreferences("phone", MODE_PRIVATE),
            plainHosts = BuildConfig.PLAIN_HOSTS.split(",").filter(String::isNotEmpty).toSet(),
            installed = {
                InstalledApp(BuildConfig.VERSION_NAME, if (BuildConfig.CHANGES_WITHIN_VERSION) ownHash else null)
            },
            connect = { address -> Grotti(address, BuildConfig.VERSION_NAME, { null }, questions) },
        )
    }

    val updater by lazy { Updater(this, CoroutineScope(SupervisorJob() + Dispatchers.Main), client) }

    private val ownHash by lazy {
        HashingSource.sha256(File(applicationInfo.sourceDir).source()).use { hashing ->
            hashing.buffer().readAll(blackholeSink())
            hashing.hash.hex()
        }
    }
}

val Context.phone: Phone
    get() = (applicationContext as GrottiApp).phone

val Context.updater: Updater
    get() = (applicationContext as GrottiApp).updater
