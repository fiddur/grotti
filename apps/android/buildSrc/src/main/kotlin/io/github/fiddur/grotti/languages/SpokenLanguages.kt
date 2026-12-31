package io.github.fiddur.grotti.languages

import org.gradle.api.DefaultTask
import org.gradle.api.file.DirectoryProperty
import org.gradle.api.file.RegularFileProperty
import org.gradle.api.tasks.CacheableTask
import org.gradle.api.tasks.InputDirectory
import org.gradle.api.tasks.InputFile
import org.gradle.api.tasks.OutputDirectory
import org.gradle.api.tasks.PathSensitive
import org.gradle.api.tasks.PathSensitivity
import org.gradle.api.tasks.TaskAction

private fun quoted(text: String): String =
    "\"" + text.replace("\\", "\\\\").replace("\"", "\\\"").replace("$", "\\$") + "\""

private fun wordsIn(text: String): List<String> = text.split(',').map(String::trim).filter(String::isNotEmpty)

private fun formsOf(text: String): Map<String, String> = readMessage(text).forms()
    .mapValues { (_, parts) -> parts.filterIsInstance<Part.Plain>().joinToString("", transform = Part.Plain::text) }

fun codeOf(language: Language): String {
    val units = language.area("units").map { (key, text) ->
        val forms = formsOf(text).map { (category, label) -> "${quoted(category)} to ${quoted(label)}" }

        "            ${quoted(key.removePrefix("unit_"))} to mapOf(${forms.joinToString()}),\n"
    }
    val written = language.area("written").map { (key, text) ->
        "            ${quoted(key.removePrefix("written_"))} to listOf(${wordsIn(text).joinToString(transform = ::quoted)}),\n"
    }
    fun namesIn(area: String) =
        language.area(area).map { (key, name) -> "            ${quoted(key)} to ${quoted(name)},\n" }.joinToString("")

    return """
        |    SpokenLanguage(
        |        tag = ${quoted(language.tag)},
        |        name = ${quoted(language.texts.getValue("language_name"))},
        |        units = mapOf(
        |${units.joinToString("")}        ),
        |        written = mapOf(
        |${written.joinToString("")}        ),
        |        sections = mapOf(
        |${namesIn("sections")}        ),
        |        labels = mapOf(
        |${namesIn("labels")}        ),
        |    ),
        |
    """.trimMargin()
}

/**
 * Makes what `core` has to know of each language, since it cannot read Android's texts: units, what people write and the
 * usual sections of a store and labels.
 */
@CacheableTask
abstract class SpokenLanguages : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val languages: DirectoryProperty

    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val api: RegularFileProperty

    @get:OutputDirectory
    abstract val folder: DirectoryProperty

    @TaskAction
    fun make() {
        val all = languagesIn(languages.get().asFile, api.get().asFile)
        folder.get().asFile.resolve("SpokenLanguages.kt").writeText(
            "package io.github.fiddur.grotti.core\n\n" +
                "internal val spokenLanguages: List<SpokenLanguage> = listOf(\n${all.joinToString("", transform = ::codeOf)})\n",
        )
    }
}
