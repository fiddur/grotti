package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Label
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangChoice
import io.github.fiddur.grotti.api.models.Section

/**
 * What a file in `languages` says about units, about what people write and about the usual sections of a store and labels.
 * [units] has the forms of each name, and [written] the words. The build makes `SpokenLanguages.kt` with all of them.
 */
internal data class SpokenLanguage(
    val tag: String,
    val name: String,
    val units: Map<String, Map<String, String>>,
    val written: Map<String, List<String>>,
    val sections: Map<String, String>,
    val labels: Map<String, String>,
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

/** The names that a household starts with, in every language. */
private class Usual(private val names: (SpokenLanguage) -> Map<String, String>) {
    private val keys: Map<String, String> =
        spokenLanguages.flatMap { names(it).entries }.associate { (key, name) -> nameKey(name) to key }

    fun keyOf(name: String): String? = keys[nameKey(name)]

    /**
     * The usual ones in the language of whoever looks, and any other as somebody has written it. When one is there in two
     * languages, both are shown as they are saved, since nobody could tell them apart otherwise.
     */
    fun <One> shownIn(lang: Lang, all: List<One>, nameOf: (One) -> String, renamed: (One, String) -> One): List<One> {
        val found = all.map { keyOf(nameOf(it)) }

        return all.zip(found) { one, key ->
            if (key == null || found.count { it == key } > 1) return@zip one
            val name = names(inLanguage(lang))[key] ?: names(english).getValue(key)

            if (nameKey(name) == nameKey(nameOf(one))) one else renamed(one, name)
        }
    }
}

private val usualSections = Usual { it.sections }
private val usualLabels = Usual { it.labels }

/** Which of the usual sections of a store has this [name] in any language, if one has. */
internal fun usualSection(name: String): String? = usualSections.keyOf(name)

fun sectionsIn(lang: Lang, sections: List<Section>): List<Section> =
    usualSections.shownIn(lang, sections, { it.name }) { section, name -> section.copy(name = name) }

fun labelsIn(lang: Lang, labels: List<Label>): List<Label> =
    usualLabels.shownIn(lang, labels, { it.name }) { label, name -> label.copy(name = name) }
