package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Lang
import java.text.Normalizer
import kotlin.math.abs

enum class UnitKind { WEIGHT, VOLUME, COUNT }

data class MeasuringUnit(
    val id: String,
    val kind: UnitKind,
    val gramsOrMl: Double,
    val one: Map<Lang, String>,
    val many: Map<Lang, String>,
    val also: List<String>,
)

private fun inBoth(sv: String, en: String) = mapOf(Lang.SV to sv, Lang.EN to en)

private fun measure(
    id: String,
    kind: UnitKind,
    gramsOrMl: Double,
    sv: String,
    en: String,
    also: List<String> = emptyList(),
) = MeasuringUnit(id, kind, gramsOrMl, inBoth(sv, en), inBoth(sv, en), also)

private fun count(id: String, sv: List<String>, en: List<String>, also: List<String> = emptyList()) =
    MeasuringUnit(id, UnitKind.COUNT, 1.0, inBoth(sv[0], en[0]), inBoth(sv[1], en[1]), also)

val units: List<MeasuringUnit> = listOf(
    measure("krm", UnitKind.VOLUME, 1.0, "krm", "ml", listOf("kryddmått")),
    measure("tsk", UnitKind.VOLUME, 5.0, "tsk", "tsp", listOf("tesked", "teskedar")),
    measure("msk", UnitKind.VOLUME, 15.0, "msk", "tbsp", listOf("matsked", "matskedar")),
    measure("ml", UnitKind.VOLUME, 1.0, "ml", "ml", listOf("milliliter", "millilitre", "milliliters", "millilitres")),
    measure("cl", UnitKind.VOLUME, 10.0, "cl", "cl", listOf("centiliter", "centilitre", "centiliters", "centilitres")),
    measure("dl", UnitKind.VOLUME, 100.0, "dl", "dl", listOf("deciliter", "decilitre", "deciliters", "decilitres")),
    measure("l", UnitKind.VOLUME, 1000.0, "l", "l", listOf("liter", "litre", "liters", "litres")),
    measure("tsp", UnitKind.VOLUME, 5.0, "tsp", "tsp", listOf("teaspoon", "teaspoons")),
    measure("tbsp", UnitKind.VOLUME, 15.0, "tbsp", "tbsp", listOf("tbs", "tablespoon", "tablespoons")),
    measure("floz", UnitKind.VOLUME, 29.57, "fl oz", "fl oz", listOf("fluid ounce", "fluid ounces")),
    measure("cup", UnitKind.VOLUME, 236.6, "cup", "cup", listOf("cups")),
    measure("g", UnitKind.WEIGHT, 1.0, "g", "g", listOf("gram", "grams", "gr")),
    measure("oz", UnitKind.WEIGHT, 28.35, "oz", "oz", listOf("ounce", "ounces")),
    measure("hg", UnitKind.WEIGHT, 100.0, "hg", "hg", listOf("hekto")),
    measure("lb", UnitKind.WEIGHT, 453.6, "lb", "lb", listOf("lbs", "pound", "pounds")),
    measure("kg", UnitKind.WEIGHT, 1000.0, "kg", "kg", listOf("kilo", "kilos", "kilogram", "kilograms")),
    count("st", listOf("st", "st"), listOf("pc", "pcs"), listOf("styck", "stycken", "piece", "pieces")),
    count(
        "pkt",
        listOf("pkt", "pkt"),
        listOf("packet", "packets"),
        listOf("paket", "pack", "packs", "förp", "frp", "förpackning", "förpackningar"),
    ),
    count("burk", listOf("burk", "burkar"), listOf("can", "cans"), listOf("tin", "tins")),
    count("flaska", listOf("flaska", "flaskor"), listOf("bottle", "bottles")),
    count("påse", listOf("påse", "påsar"), listOf("bag", "bags")),
    count("ask", listOf("ask", "askar"), listOf("box", "boxes")),
    count("tub", listOf("tub", "tuber"), listOf("tube", "tubes")),
    count("rulle", listOf("rulle", "rullar"), listOf("roll", "rolls")),
    count("kruka", listOf("kruka", "krukor"), listOf("pot", "pots")),
    count("par", listOf("par", "par"), listOf("pair", "pairs")),
    count("knippe", listOf("knippe", "knippen"), listOf("bunch", "bunches"), listOf("knippa", "knippor")),
    count("klyfta", listOf("klyfta", "klyftor"), listOf("clove", "cloves")),
    count("skiva", listOf("skiva", "skivor"), listOf("slice", "slices")),
    count("nypa", listOf("nypa", "nypor"), listOf("pinch", "pinches")),
    count("sats", listOf("sats", "satser"), listOf("batch", "batches")),
    count("portion", listOf("portion", "portioner"), listOf("serving", "servings")),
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

private val swedishOnly = setOf("krm", "tsk", "msk")

private fun namesOf(unit: MeasuringUnit): List<String> {
    val english = if (unit.id in swedishOnly) emptyList() else listOf(unit.one[Lang.EN], unit.many[Lang.EN])

    return listOfNotNull(unit.id, unit.one[Lang.SV], unit.many[Lang.SV]) + english.filterNotNull() + unit.also
}

private val byName: Map<String, MeasuringUnit> =
    units.flatMap { unit -> namesOf(unit).map { it to unit } }.toMap()

fun findUnit(text: String): MeasuringUnit? = byName[plain(text)]

fun unitKey(text: String?): String? =
    if (text == null || plain(text).isEmpty()) null else findUnit(text)?.id ?: plain(text)

internal val Lang.known: Lang
    get() = if (this == Lang.SV) this else Lang.EN

fun unitLabel(text: String?, amount: Double, lang: Lang): String {
    if (text == null) return ""
    val unit = findUnit(text) ?: return text
    val label = if (amount != 0.0 && abs(amount) <= 1) unit.one else unit.many

    return label.getValue(lang.known)
}
