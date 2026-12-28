package io.github.fiddur.grotti.languages

sealed interface Part {
    data class Plain(val text: String) : Part

    data class Hole(val name: String) : Part

    data class Plural(val count: String, val forms: Map<String, List<Part>>) : Part
}

private val plain = Regex("^[^{}#]+")
private val hole = Regex("^\\{(\\w+)}")
private val plural = Regex("^\\{\\s*(\\w+)\\s*,\\s*plural\\s*,\\s*")
private val form = Regex("^(zero|one|two|few|many|other)\\s*\\{")

private class Reader(private var rest: String) {
    val isAtEnd get() = rest.isEmpty()

    fun parts(count: String?): List<Part> = buildList {
        while (rest.isNotEmpty() && !rest.startsWith("}")) add(part(count))
    }

    private fun take(what: Regex): MatchResult? = what.find(rest)?.also { rest = rest.drop(it.value.length) }

    private fun part(count: String?): Part {
        take(plain)?.let { return Part.Plain(it.value) }
        if (rest.startsWith("#")) {
            rest = rest.drop(1)

            return if (count == null) Part.Plain("#") else Part.Hole(count)
        }
        take(hole)?.let { return Part.Hole(it.groupValues[1]) }
        val counted = checkNotNull(take(plural).takeIf { count == null }) { "What is this: $rest" }.groupValues[1]
        val forms = buildMap {
            while (!rest.startsWith("}")) {
                val category = checkNotNull(take(form)) { "This is no form: $rest" }.groupValues[1]
                put(category, parts(counted))
                check(rest.startsWith("}")) { "The form $category has no end" }
                rest = rest.drop(1).trimStart()
            }
        }
        check("other" in forms) { "There is no other" }
        rest = rest.drop(1)

        return Part.Plural(counted, forms)
    }
}

/** The same texts as `message.ts` in `packages/shared` reads: `{name}` and `{count, plural, one {…} other {…}}`. */
fun readMessage(text: String): List<Part> {
    val reader = Reader(text)

    return reader.parts(count = null).also { check(reader.isAtEnd) { "There is a } too much: $text" } }
}

fun List<Part>.plural(): Part.Plural? = filterIsInstance<Part.Plural>().firstOrNull()

/** What is written in the text, in the order it comes. */
fun List<Part>.shown(): List<String> = flatMap { part ->
    when (part) {
        is Part.Plain -> emptyList()
        is Part.Hole -> listOf(part.name)
        is Part.Plural -> part.forms.values.flatMap(List<Part>::shown)
    }
}.distinct()

/** The whole text once for every form of its plural, or for `other` when it has none. */
fun List<Part>.forms(): Map<String, List<Part>> {
    val counted = plural() ?: return mapOf("other" to this)

    return counted.forms.mapValues { (_, form) -> flatMap { if (it === counted) form else listOf(it) } }
}
