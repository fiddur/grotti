package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangChoice

/**
 * What a file in `languages` says about units and about what people write. [units] has the forms of each name, and
 * [written] the words. The build makes `SpokenLanguages.kt` with all of them.
 */
internal data class SpokenLanguage(
    val tag: String,
    val name: String,
    val units: Map<String, Map<String, String>>,
    val written: Map<String, List<String>>,
)

/** Each by its own name, so that anyone finds theirs. */
val languages: List<Pair<LangChoice, String>> = LangChoice.entries
    .mapNotNull { choice -> spokenLanguages.find { it.tag == choice.value }?.let { choice to it.name } }
    .sortedBy { (_, name) -> name }

/** English when it is not one that the app speaks. */
fun langNamed(tag: String): Lang = Lang.entries.find { it.value == tag && it != Lang.UNKNOWN_DEFAULT_OPEN_API } ?: Lang.EN

private fun inLanguage(lang: Lang): SpokenLanguage = spokenLanguages.first { it.tag == langNamed(lang.value).value }

private val english = inLanguage(Lang.EN)

internal fun formsOf(unit: String, lang: Lang): Map<String, String> = inLanguage(lang).units[unit] ?: english.units.getValue(unit)

/** The words for [what] in every language, since someone may write in another one than the app speaks. */
internal fun writtenFor(what: String): List<String> = spokenLanguages.flatMap { it.written[what].orEmpty() }
