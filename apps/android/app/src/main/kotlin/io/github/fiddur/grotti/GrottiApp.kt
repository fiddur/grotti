package io.github.fiddur.grotti

import android.app.Application
import android.content.Context
import io.github.fiddur.grotti.api.Grotti
import okhttp3.OkHttpClient
import java.time.Duration

class GrottiApp : Application() {
    private val client by lazy { OkHttpClient.Builder().followSslRedirects(false).build() }

    private val questions by lazy { client.newBuilder().callTimeout(Duration.ofSeconds(20)).build() }

    val phone by lazy {
        Phone(
            saved = getSharedPreferences("phone", MODE_PRIVATE),
            plainHosts = BuildConfig.PLAIN_HOSTS.split(",").filter(String::isNotEmpty).toSet(),
            connect = { address -> Grotti(address, BuildConfig.VERSION_NAME, { null }, questions) },
        )
    }
}

val Context.phone: Phone
    get() = (applicationContext as GrottiApp).phone
