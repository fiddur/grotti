package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangName
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.hasId

val languages: List<Lang> = Lang.entries - Lang.UNKNOWN_DEFAULT_OPEN_API

private val icaSpeaks = Lang.SV

/** Null when the list shows what someone wrote, and for a language that only newer versions know. */
val ListSummary.language: Lang?
    get() = languages.find { it.value == lang?.value }

fun namesBeside(otherNames: List<String>, langNames: List<LangName>): List<String> =
    (otherNames + langNames.map { it.name }).filter { it.isNotEmpty() }.associateBy(::nameKey).values.toList()

/** What it is called besides its name, in any language. */
val Thing.namesBeside: List<String>
    get() = namesBeside(otherNames, langNames.orEmpty())

fun Thing.isCalled(name: String): Boolean = (namesBeside + this.name).any { nameKey(it) == nameKey(name) }

private fun List<LangName>.langsOf(name: String): List<Lang> =
    filter { nameKey(it.name) == nameKey(name) }.map { it.lang }

/** What was [written] stays, unless it is known to be in another language or is the main name. */
fun nameIn(lang: Lang, name: String, langNames: List<LangName>, written: String): String {
    val own = langNames.langsOf(written)
    val isAnotherName = own.isEmpty() && nameKey(written) != nameKey(name)
    if (lang in own || isAnotherName) return written

    return langNames.find { it.lang == lang }?.name
        ?: if (own.isNotEmpty() && langNames.langsOf(name).isEmpty()) name else written
}

/** Something on a list, called what the list shows. */
internal val Item.asShown: Item
    get() = nameHere?.let { copy(name = it, nameHere = null) } ?: this

/** The names that a thing has in each language, and empty ones for the languages that lists of its household need. */
fun Thing.namesToAskFor(lists: List<ListSummary>): List<LangName> {
    val needed = lists.filter { it.householdId == householdId }
        .flatMap { list -> listOfNotNull(list.language, icaSpeaks.takeIf { list.icaName != null }) }

    return languages.mapNotNull { lang ->
        langNames.orEmpty().find { it.lang == lang } ?: LangName(lang, "").takeIf { lang in needed }
    }
}

/** An empty name takes away the one that was there. */
fun namesChanged(before: List<LangName>, now: List<LangName>): List<LangName> =
    now.map { it.copy(name = it.name.trim()) }
        .filter { (lang, name) -> name != before.find { it.lang == lang }?.name.orEmpty() }

/** A thing that got a new name on a list. [isFirst] when it had none in the language of the list. */
data class Naming(val thing: Thing, val lang: Lang, val isFirst: Boolean)

/** What a new name on a list can be remembered as. */
fun Things.naming(list: ListSummary, item: Item, name: String): Naming? {
    val lang = list.language ?: return null
    val thing = item.thingId?.let { id -> all.find { it.removed == null && it.hasId(id) } } ?: return null
    if (name.isBlank() || thing.isCalled(name)) return null

    return Naming(thing, lang, thing.langNames.orEmpty().none { it.lang == lang })
}
