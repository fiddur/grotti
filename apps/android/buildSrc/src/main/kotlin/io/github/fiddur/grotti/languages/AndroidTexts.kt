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

private val used = Regex("\\bR\\.(?:string|plurals)\\.(\\w+)|@string/(\\w+)")

fun usedIn(source: String): Set<String> = used.findAll(source).map { it.groupValues.drop(1).first(String::isNotEmpty) }.toSet()

private fun escaped(text: String): String = text
    .replace("\\", "\\\\")
    .replace("&", "&amp;")
    .replace("<", "&lt;")
    .replace("'", "\\'")
    .replace("\"", "\\\"")
    .replace("\n", "\\n")

/** At the start of a text, these would refer to something else. */
private fun started(text: String): String = if (text.startsWith("@") || text.startsWith("?")) "\\$text" else text

/** One text as Android wants it. [english] decides what it is given, and in which order when that is not in [arguments]. */
fun resourceOf(key: String, text: String, english: String, arguments: List<String>?): String {
    val source = readMessage(english)
    val given = arguments ?: source.shown()
    val counted = source.plural()?.count

    fun written(parts: List<Part>): String = started(parts.joinToString("") { part ->
        when (part) {
            is Part.Plain -> escaped(if (given.isEmpty()) part.text else part.text.replace("%", "%%"))

            is Part.Hole -> {
                val place = given.indexOf(part.name) + 1
                check(place > 0) { "$key is not given ${part.name}" }
                "%$place$" + if (part.name == counted) "d" else "s"
            }

            is Part.Plural -> error("$key has more than one plural")
        }
    })

    val forms = readMessage(text).forms()
    if (counted == null) return "    <string name=\"$key\">${written(forms.values.single())}</string>\n"

    val items = forms.map { (category, parts) -> "        <item quantity=\"$category\">${written(parts)}</item>\n" }

    return "    <plurals name=\"$key\">\n${items.joinToString("")}    </plurals>\n"
}

private fun folderFor(tag: String): String = when {
    tag == "en" -> "values"
    "-" in tag -> "values-b+${tag.replace('-', '+')}"
    else -> "values-$tag"
}

/** Makes Android's own texts out of the files in `languages`: the ones that the app uses, in every language. */
@CacheableTask
abstract class AndroidTexts : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val languages: DirectoryProperty

    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val api: RegularFileProperty

    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val arguments: RegularFileProperty

    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val sources: DirectoryProperty

    @get:OutputDirectory
    abstract val folder: DirectoryProperty

    @TaskAction
    fun make() {
        val all = languagesIn(languages.get().asFile, api.get().asFile)
        val english = all.first { it.tag == "en" }.texts
        val order = argumentsIn(arguments.get().asFile)
        val keys = sources.get().asFile.walk()
            .filter { it.extension == "kt" || it.extension == "xml" }
            .flatMap { usedIn(it.readText()) }
            .toSet()
        val out = folder.get().asFile
        out.deleteRecursively()

        for (language in all) {
            val texts = english.filterKeys { it in keys }.mapNotNull { (key, source) ->
                language.texts[key]?.let { resourceOf(key, it, source, order[key]) }
            }
            val tag = "    <string name=\"language_tag\">${language.tag}</string>\n"
            out.resolve(folderFor(language.tag)).apply { mkdirs() }.resolve("texts.xml")
                .writeText("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n$tag${texts.joinToString("")}</resources>\n")
        }
    }
}
