package io.github.fiddur.grotti

import android.app.Application
import android.content.Context
import io.github.fiddur.grotti.api.Grotti

class GrottiApp : Application() {
    val phone by lazy {
        Phone(
            saved = getSharedPreferences("phone", MODE_PRIVATE),
            plainHosts = BuildConfig.PLAIN_HOSTS.split(",").filter(String::isNotEmpty).toSet(),
            connect = { address -> Grotti(address, BuildConfig.VERSION_NAME, { null }) },
        )
    }
}

val Context.phone: Phone
    get() = (applicationContext as GrottiApp).phone
