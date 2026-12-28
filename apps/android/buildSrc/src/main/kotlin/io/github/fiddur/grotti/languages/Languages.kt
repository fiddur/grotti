package io.github.fiddur.grotti.languages

import groovy.json.JsonSlurper
import java.io.File

/** One of the files in `languages`. A text that is empty has not been translated yet. */
class Language(val tag: String, private val areas: Map<String, Map<String, String>>) {
    val texts: Map<String, String> = areas.values.fold(emptyMap()) { all, area -> all + area }

    fun area(name: String): Map<String, String> = areas[name].orEmpty()
}

private fun mapIn(json: Any?): Map<String, Any?> =
    (json as? Map<*, *>).orEmpty().entries.associate { (key, value) -> key.toString() to value }

private fun textsIn(json: Any?): Map<String, String> =
    mapIn(json).mapValues { (_, text) -> text.toString() }.filterValues(String::isNotEmpty)

/** The languages that the server knows, in the order of `openapi.json`. */
fun languagesIn(folder: File, api: File): List<Language> {
    val schemas = listOf("components", "schemas", "Lang").fold(JsonSlurper().parse(api, "UTF-8")) { json, key -> mapIn(json)[key] }
    val tags = (mapIn(schemas)["enum"] as? List<*>).orEmpty().map(Any?::toString)

    return tags.map { tag ->
        Language(tag, mapIn(JsonSlurper().parse(folder.resolve("$tag.json"), "UTF-8")).mapValues { (_, area) -> textsIn(area) })
    }
}

/** For the texts that are given two things or more: their names, in the order that the app gives them. */
fun argumentsIn(file: File): Map<String, List<String>> =
    mapIn(JsonSlurper().parse(file, "UTF-8")).mapValues { (_, names) -> (names as? List<*>).orEmpty().map(Any?::toString) }
