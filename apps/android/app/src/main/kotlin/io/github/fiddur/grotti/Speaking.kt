package io.github.fiddur.grotti

import android.app.Activity
import android.app.LocaleManager
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.LocaleList
import io.github.fiddur.grotti.core.AS_PHONE

/** From Android 13 on, the phone keeps the language of each app. Before that, every context has to be told. */
fun Context.inItsLanguage(): Context {
    val language = phone.language
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU || language == AS_PHONE) return this
    val spoken = Configuration().apply {
        fontScale = 0f
        setLocales(LocaleList.forLanguageTags(language))
    }

    return createConfigurationContext(spoken)
}

/** Only when it is not what was last set here, since the person may have chosen another one in the phone's settings. */
fun Activity.speak(language: String) {
    if (language == phone.language) return
    phone.language = language
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        getSystemService(LocaleManager::class.java).applicationLocales = LocaleList.forLanguageTags(language)
    } else {
        recreate()
    }
}
