package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Compared
import io.github.fiddur.grotti.api.models.Comparison
import io.github.fiddur.grotti.api.models.Enough
import io.github.fiddur.grotti.api.models.FinishRecipeSourceInput
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Recipe
import io.github.fiddur.grotti.api.models.RecipeIngredient
import io.github.fiddur.grotti.api.models.RecipeSummary
import kotlinx.serialization.Serializable
import java.net.URI
import java.net.URISyntaxException
import java.net.URLEncoder
import kotlin.math.ceil
import kotlin.math.floor

const val MOST_SERVINGS = 10_000.0

/** A recipe that does not say how many it is for is counted as one batch. */
val Recipe.servingsWritten: Double
    get() = servings?.takeIf { it > 0 } ?: 1.0

fun RecipeIngredient.neededFor(times: Double): Quantity? =
    (amountMax ?: amount)?.let { Quantity(tidy(it * times), unit) }

/** Null when it cannot be fewer. Half a batch is the least of a recipe that does not say how many it is for. */
fun Recipe.fewerThan(count: Double): Double? {
    val least = if (servings == null) 0.5 else 1.0

    return if (count > least) maxOf(least, ceil(count) - 1) else null
}

fun moreThan(count: Double): Double? = if (count < MOST_SERVINGS) floor(count) + 1 else null

val Compared.isShort: Boolean
    get() = state == Enough.SHORT || state == Enough.MISSING

private val Compared.usesSome: Boolean
    get() = (state == Enough.SHORT || state == Enough.ENOUGH) && needed.let { it != null && it.amount > 0 }

/** What there is to say about an ingredient. */
data class AboutIngredient(
    val state: Enough,
    val short: Quantity? = null,
    val amounts: List<Quantity> = emptyList(),
    val places: List<String> = emptyList(),
    val isShared: Boolean = false,
)

/** The rows [above] may use some of the same thing, so that what is at home does not add up on this row alone. */
fun Compared.about(above: List<Compared>): AboutIngredient {
    val isShared = thingId != null && above.any { it.thingId == thingId && it.usesSome }

    return AboutIngredient(state, toBuy, atHome, places, state == Enough.SHORT && isShared)
}

data class IngredientRow(
    val ingredient: RecipeIngredient,
    val compared: Compared?,
    val about: AboutIngredient?,
    val isShort: Boolean,
    val isPicked: Boolean,
)

/**
 * What is short is picked from the start, and everything when there is nothing to compare with. [picks] is what the
 * person has said by the ingredient's id. While the answer is awaited, nothing is picked.
 */
fun Recipe.rows(comparison: Comparison?, isAwaited: Boolean, picks: Map<String, Boolean>): List<IngredientRow> {
    val known = comparison?.ingredients.orEmpty().associateBy { it.id }
    val above = mutableListOf<Compared>()

    return ingredients.map { ingredient ->
        val compared = known[ingredient.id]
        val isShort = compared?.isShort ?: !isAwaited
        val about = compared?.about(above.toList())
        compared?.let(above::add)

        IngredientRow(ingredient, compared, about, isShort, picks[ingredient.id] ?: isShort)
    }
}

/** The list that someone came from, or else one of the household's. */
fun List<ListSummary>.firstFor(wanted: String?, householdId: String?): ListSummary? =
    find { it.id == wanted } ?: find { householdId != null && it.householdId == householdId } ?: firstOrNull()

private val SCHEME = Regex("^[a-z]+://", RegexOption.IGNORE_CASE)

private const val IN_ADDRESSES = ":/?#[]@!$&'()*+,;=%-._~"

/** The server takes a few signs that a [URI] does not. */
fun uriOf(address: String): URI = URI(
    address.map { if (it.isLetterOrDigit() || it in IN_ADDRESSES) "$it" else URLEncoder.encode("$it", "UTF-8").replace("+", "%20") }
        .joinToString(""),
)

/** As people write it, or null when it cannot be an address. */
fun webAddress(written: String): URI? {
    val address = written.trim()
    if (address.isEmpty() || address.any { it.isWhitespace() }) return null

    return try {
        uriOf(if (SCHEME.containsMatchIn(address)) address else "https://$address").takeIf { it.rawAuthority != null }
    } catch (_: URISyntaxException) {
        null
    }
}

fun shortAddress(address: String): String = address.removePrefix("https://")

/** A recipe that has been opened on this phone, which can be read without a connection too. */
@Serializable
data class OpenedRecipe(val at: String, val recipe: Recipe)

/** The recipes that someone has opened which fit [text], by title, category and what is in them. */
fun List<Recipe>.matching(text: String): List<RecipeSummary> {
    val wanted = nameKey(text)

    return filter { one ->
        val names = one.ingredients.map { it.name } + one.recipe.categories + one.recipe.title
        names.any { wanted in nameKey(it) }
    }.map { it.recipe }
}

/** What the browser led back to the app with, when someone had answered Byggvir. */
data class ByggvirAnswer(val address: String, val input: FinishRecipeSourceInput)

fun byggvirAnswerIn(link: String, plainHosts: Set<String> = emptySet()): ByggvirAnswer? {
    if (!link.startsWith("grotti://byggvir?")) return null
    val fields = runCatching { fieldsIn(link) }.getOrNull() ?: return null
    val address = fields["address"]?.let { serverAddressIn(it, plainHosts) } ?: return null
    val state = fields["state"] ?: return null

    return ByggvirAnswer(address, FinishRecipeSourceInput(state, fields["code"], fields["iss"], fields["error"]))
}
