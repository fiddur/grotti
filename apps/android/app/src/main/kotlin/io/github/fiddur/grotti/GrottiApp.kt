package io.github.fiddur.grotti

import android.app.Application
import android.content.Context
import android.os.Build
import android.provider.Settings
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.core.InstalledApp
import io.github.fiddur.grotti.core.cameFrom
import io.github.fiddur.grotti.core.hashOf
import io.github.fiddur.grotti.core.tryingToConnectAgain
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import okhttp3.OkHttpClient
import java.io.File
import java.time.Duration

class GrottiApp : Application() {
    private val client by lazy { OkHttpClient.Builder().followSslRedirects(false).build().tryingToConnectAgain() }

    private val questions by lazy { client.newBuilder().callTimeout(Duration.ofSeconds(20)).build() }

    val phone by lazy { phoneFrom(ownServer) }

    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    val updater by lazy { Updater(this, scope, client) }

    private val sql by lazy { PhoneSql(this, "grotti.db") }

    private val name by lazy {
        Settings.Global.getString(contentResolver, Settings.Global.DEVICE_NAME)?.ifBlank { null } ?: Build.MODEL
    }

    private val plainHosts = BuildConfig.PLAIN_HOSTS.split(",").filter(String::isNotEmpty).toSet()

    private val ownFile get() = File(applicationInfo.sourceDir)

    private val ownServer by lazy { cameFrom(ownFile, plainHosts) }

    /** Only an app that a server has written its address in can be the same file as the one that a server carries. */
    private val ownHash by lazy { if (ownServer == null) null else hashOf(ownFile) }

    fun phoneFrom(server: String?) = Phone(
        saved = getSharedPreferences("phone", MODE_PRIVATE),
        plainHosts = plainHosts,
        installed = {
            InstalledApp(BuildConfig.VERSION_NAME, if (BuildConfig.CHANGES_WITHIN_VERSION) ownHash else null)
        },
        connect = { address -> Grotti(address, BuildConfig.VERSION_NAME, { null }, questions) },
        accountOn = { address ->
            Account(address, getSharedPreferences("account", MODE_PRIVATE), sql, questions, name, File(cacheDir, "pictures"))
        },
        cameFrom = server,
    )
}

val Context.phone: Phone
    get() = (applicationContext as GrottiApp).phone

val Context.scope: CoroutineScope
    get() = (applicationContext as GrottiApp).scope

val Context.updater: Updater
    get() = (applicationContext as GrottiApp).updater
