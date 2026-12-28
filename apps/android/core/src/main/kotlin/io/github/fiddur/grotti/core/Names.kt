package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangName
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.hasId

/** The languages that a thing can have a name in. */
val namesIn: List<Lang> = Lang.entries - Lang.UNKNOWN_DEFAULT_OPEN_API

private val icaSpeaks = Lang.SV

/** Null when the list shows what someone wrote, and for a language that only newer versions know. */
val ListSummary.language: Lang?
    get() = namesIn.find { it.value == lang?.value }

fun namesBeside(otherNames: List<String>, langNames: List<LangName>): List<String> =
    (otherNames + langNames.map { it.name }).filter { it.isNotEmpty() }.associateBy(::nameKey).values.toList()

/** What it is called besides its name, in any language. */
val Thing.namesBeside: List<String>
    get() = namesBeside(otherNames, langNames.orEmpty())

fun Thing.isCalled(name: String): Boolean = (namesBeside + this.name).any { nameKey(it) == nameKey(name) }

private fun List<LangName>.langsOf(name: String): List<Lang> =
    filter { nameKey(it.name) == nameKey(name) }.map { it.lang }

/** What it was called in each language, but is not any more. */
private val Thing.formerly: List<LangName>
    get() = formerNames.orEmpty().mapNotNull { one -> one.lang?.let { LangName(it, one.name) } }

fun Thing.isFormerName(name: String): Boolean =
    !isCalled(name) && formerNames.orEmpty().any { nameKey(it.name) == nameKey(name) }

private fun Thing.hasBeenMain(name: String): Boolean =
    formerNames.orEmpty().any { it.lang == null && nameKey(it.name) == nameKey(name) }

/** What has come instead of what was [written], if it is a name that the thing had. */
private fun Thing.nameNow(written: String): String {
    if (!isFormerName(written)) return written
    val lang = formerly.langsOf(written).firstOrNull()

    return langNames.orEmpty().find { it.lang == lang }?.name ?: name
}

/** What was [written] stays, unless it is a former name, is known to be in another language or is or was the main name. */
fun Thing.nameIn(lang: Lang, written: String): String {
    val names = langNames.orEmpty()
    val now = nameNow(written)
    val isMain = nameKey(now) == nameKey(name)
    val known = names.langsOf(now)
    val own = if (known.isNotEmpty() || isMain) known else formerly.langsOf(now)
    val isAnotherName = own.isEmpty() && !isMain && !hasBeenMain(now)
    if (lang in own || isAnotherName) return now

    return names.find { it.lang == lang }?.name ?: if (own.isNotEmpty() && names.langsOf(name).isEmpty()) name else now
}

/** Something on a list, called what the list shows. */
internal val Item.asShown: Item
    get() = nameHere?.let { copy(name = it, nameHere = null) } ?: this

/** The names that a thing has in each language, and empty ones for the languages that lists of its household need. */
fun Thing.namesToAskFor(lists: List<ListSummary>): List<LangName> {
    val needed = lists.filter { it.householdId == householdId }
        .flatMap { list -> listOfNotNull(list.language, icaSpeaks.takeIf { list.icaName != null }) }

    return namesIn.mapNotNull { lang ->
        langNames.orEmpty().find { it.lang == lang } ?: LangName(lang, "").takeIf { lang in needed }
    }
}

/** Whether what is written on the list is what ICA gets, so that it should be a name that ICA knows. */
val ListSummary.isNamedAsIca: Boolean
    get() = icaName != null && (language == null || language == icaSpeaks)

/** Whether ICA gets the name of this in [lang]. */
fun Thing.isIcaName(lang: Lang, lists: List<ListSummary>): Boolean =
    lang == icaSpeaks && lists.any { it.householdId == householdId && it.icaName != null }

/** A thing that got a new name on a list. */
data class Naming(val thing: Thing, val lang: Lang, val name: String)

/** What a new name on a list can be remembered as. */
fun Things.naming(list: ListSummary, item: Item, name: String): Naming? {
    val lang = list.language ?: return null
    val thing = item.thingId?.let { id -> all.find { it.removed == null && it.hasId(id) } } ?: return null
    if (name.isBlank() || thing.isCalled(name)) return null

    return Naming(thing, lang, name.trim())
}
