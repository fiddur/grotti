package io.github.fiddur.grotti.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.LangChoice
import io.github.fiddur.grotti.api.models.LangFrom
import io.github.fiddur.grotti.api.models.Me

/** Each by its own name, so that anyone finds theirs. */
val languages = listOf(LangChoice.EN to "English", LangChoice.SV to "Svenska")

/** What they have chosen themselves. */
val Me.ownLanguage: LangChoice
    get() = when (langFrom) {
        LangFrom.SERVER, LangFrom.DEVICE -> LangChoice.AUTO
        else -> languages.firstOrNull { (choice) -> choice.value == lang.value }?.first ?: LangChoice.AUTO
    }

@Composable
fun nameOfNone(serversOwn: LangChoice): String =
    languages.firstOrNull { (choice) -> choice == serversOwn }
        ?.let { (_, name) -> stringResource(R.string.language_of_server, name) }
        ?: stringResource(R.string.language_of_device)
