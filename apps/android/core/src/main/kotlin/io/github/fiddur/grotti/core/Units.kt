package io.github.fiddur.grotti.core

import java.text.Normalizer
import kotlin.math.abs

enum class UnitKind { WEIGHT, VOLUME, COUNT }

/** [name] is what it is called in the files in `languages`. */
data class MeasuringUnit(val id: String, val kind: UnitKind, val gramsOrMl: Double, val name: String)

val units: List<MeasuringUnit> = listOf(
    MeasuringUnit("krm", UnitKind.VOLUME, 1.0, "krm"),
    MeasuringUnit("tsk", UnitKind.VOLUME, 5.0, "tsk"),
    MeasuringUnit("msk", UnitKind.VOLUME, 15.0, "msk"),
    MeasuringUnit("ml", UnitKind.VOLUME, 1.0, "ml"),
    MeasuringUnit("cl", UnitKind.VOLUME, 10.0, "cl"),
    MeasuringUnit("dl", UnitKind.VOLUME, 100.0, "dl"),
    MeasuringUnit("l", UnitKind.VOLUME, 1000.0, "l"),
    MeasuringUnit("tsp", UnitKind.VOLUME, 5.0, "tsp"),
    MeasuringUnit("tbsp", UnitKind.VOLUME, 15.0, "tbsp"),
    MeasuringUnit("floz", UnitKind.VOLUME, 29.57, "floz"),
    MeasuringUnit("cup", UnitKind.VOLUME, 236.6, "cup"),
    MeasuringUnit("g", UnitKind.WEIGHT, 1.0, "g"),
    MeasuringUnit("oz", UnitKind.WEIGHT, 28.35, "oz"),
    MeasuringUnit("hg", UnitKind.WEIGHT, 100.0, "hg"),
    MeasuringUnit("lb", UnitKind.WEIGHT, 453.6, "lb"),
    MeasuringUnit("kg", UnitKind.WEIGHT, 1000.0, "kg"),
    MeasuringUnit("st", UnitKind.COUNT, 1.0, "piece"),
    MeasuringUnit("pkt", UnitKind.COUNT, 1.0, "packet"),
    MeasuringUnit("burk", UnitKind.COUNT, 1.0, "can"),
    MeasuringUnit("flaska", UnitKind.COUNT, 1.0, "bottle"),
    MeasuringUnit("påse", UnitKind.COUNT, 1.0, "bag"),
    MeasuringUnit("ask", UnitKind.COUNT, 1.0, "box"),
    MeasuringUnit("tub", UnitKind.COUNT, 1.0, "tube"),
    MeasuringUnit("rulle", UnitKind.COUNT, 1.0, "roll"),
    MeasuringUnit("kruka", UnitKind.COUNT, 1.0, "pot"),
    MeasuringUnit("par", UnitKind.COUNT, 1.0, "pair"),
    MeasuringUnit("knippe", UnitKind.COUNT, 1.0, "bunch"),
    MeasuringUnit("klyfta", UnitKind.COUNT, 1.0, "clove"),
    MeasuringUnit("skiva", UnitKind.COUNT, 1.0, "slice"),
    MeasuringUnit("nypa", UnitKind.COUNT, 1.0, "pinch"),
    MeasuringUnit("sats", UnitKind.COUNT, 1.0, "batch"),
    MeasuringUnit("portion", UnitKind.COUNT, 1.0, "serving"),
)

/** Every kind of space, also those that a phone's keyboard or a web page may put in. */
private val spaces = Regex("[\\s\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]+")

private const val FIRST_THAT_COMBINES = '\u0300'

/** Most texts are as they should be, and a pantry has many names. */
private fun isOneLine(text: String): Boolean = text.indices.all { at ->
    val letter = text[at]
    val isGap = letter == ' ' && at > 0 && at < text.lastIndex && text[at - 1] != ' '

    isGap || (letter > ' ' && letter < '\u007f') || (letter > '\u00a0' && letter < FIRST_THAT_COMBINES)
}

fun oneLine(text: String): String = if (isOneLine(text)) text else
    Normalizer.normalize(text, Normalizer.Form.NFC).replace(spaces, " ").trim(' ')

fun nameKey(name: String): String = oneLine(name).lowercase()

private fun plain(text: String): String = oneLine(text.replace(".", "")).lowercase()

private val byName: Map<String, MeasuringUnit> = buildMap {
    for (unit in units) put(unit.id, unit)
    for (language in spokenLanguages) {
        for (unit in units) {
            val words = language.units[unit.name].orEmpty().values + language.written[unit.name].orEmpty()
            words.forEach { putIfAbsent(plain(it), unit) }
        }
    }
}

fun findUnit(text: String): MeasuringUnit? = byName[plain(text)]

fun unitKey(text: String?): String? =
    if (text == null || plain(text).isEmpty()) null else findUnit(text)?.id ?: plain(text)

/** Which form of a plural an amount takes in English and Swedish. Up to one is one. */
fun oneOrOther(amount: Double): String = if (amount > 0 && amount <= 1) "one" else "other"

fun unitLabel(text: String?, amount: Double, showing: Showing): String {
    if (text == null) return ""
    val unit = findUnit(text) ?: return text
    val forms = formsOf(unit.name, showing.lang)

    return forms[showing.formFor(abs(amount))] ?: forms.getValue("other")
}
