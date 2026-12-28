package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Section

private const val NOT_MADE_YET = "new "

/** The server gives a new section its id, so until then it has one made of its name. */
private fun idUntilMade(name: String) = "$NOT_MADE_YET${nameKey(name)}"

internal fun isMade(sectionId: String) = !sectionId.startsWith(NOT_MADE_YET)

/** A usual section has a name in each language, but the one that is called just [name] comes first. */
private fun List<Section>.with(name: String): Section? =
    find { nameKey(it.name) == nameKey(name) } ?: usualSection(name)?.let { key -> find { usualSection(it.name) == key } }

internal fun List<Section>.named(name: String): Section = with(name) ?: Section(idUntilMade(name), name)

/** With those that people have named on this phone and the server has not made yet. */
internal fun List<Section>.with(names: List<String>): List<Section> =
    names.fold(this) { all, name -> all.named(name).let { if (it in all) all else all + it } }

/** The section with [id], also when it got another one from the server after it was chosen. */
fun ShownList.section(id: String): Section? =
    sections.find { it.id == id }
        ?: if (isMade(id)) null else sections.with(id.removePrefix(NOT_MADE_YET))

/** What to write about an item that goes to the section with [id], and an empty one is none. */
fun ShownList.intoSection(id: String): NewDetails {
    val section = section(id) ?: return NewDetails(sectionId = id)

    return into(section)
}

/** The same as if it had been chosen, when there is one with that name already. */
fun ShownList.intoNewSection(name: String): NewDetails = into(sections.named(name.trim()))

private fun into(section: Section) =
    if (isMade(section.id)) NewDetails(sectionId = section.id) else NewDetails(sectionName = section.name)
