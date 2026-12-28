package io.github.fiddur.grotti

import android.app.Activity
import android.app.LocaleManager
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.LocaleList
import io.github.fiddur.grotti.core.Language
import io.github.fiddur.grotti.core.asPhone
import io.github.fiddur.grotti.core.shouldTell

/** From Android 13 on, the phone keeps the language of each app. Before that, every context has to be told. */
fun Context.inItsLanguage(): Context {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU || phone.language == asPhone) return this
    val spoken = Configuration().apply {
        fontScale = 0f
        setLocales(LocaleList.forLanguageTags(phone.language.tag))
    }

    return createConfigurationContext(spoken)
}

fun Activity.speak(language: Language) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        val locales = getSystemService(LocaleManager::class.java)
        if (!shouldTell(language, phone.toldAndroid, locales.applicationLocales.toLanguageTags())) return
        phone.toldAndroid = language
        locales.applicationLocales = LocaleList.forLanguageTags(language.tag)
    } else if (language.tag != phone.language.tag) {
        phone.language = language
        recreate()
    }
}
