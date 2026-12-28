package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Compared
import io.github.fiddur.grotti.api.models.Comparison
import io.github.fiddur.grotti.api.models.Enough
import io.github.fiddur.grotti.api.models.FinishRecipeSourceInput
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Recipe
import io.github.fiddur.grotti.api.models.RecipeIngredient
import io.github.fiddur.grotti.api.models.RecipeSummary
import java.net.URI
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class RecipesTest {
    private val milk = Compared(
        id = "1",
        name = "Mjölk",
        thingId = "milk",
        needed = Quantity(1.0, "l"),
        state = Enough.SHORT,
        atHome = listOf(Quantity(3.0, "dl")),
        places = listOf("Kylskåpet"),
        toBuy = Quantity(7.0, "dl"),
    )

    private fun ingredient(id: String, name: String = id, amount: Double? = null, most: Double? = null) =
        RecipeIngredient(id, name, amount, most, "dl", null, null)

    private fun recipe(id: String, vararg ingredients: RecipeIngredient, servings: Double? = 4.0, source: String = "ours") =
        Recipe(
            RecipeSummary(id, source, id, listOf("Jul"), false, "https://byggvir.example.org/$id"),
            servings,
            null,
            ingredients.toList(),
        )

    @Test
    fun `a recipe needs the most it asks for, times the servings`() {
        assertEquals(Quantity(7.0, "dl"), ingredient("1", amount = 3.0, most = 3.5).neededFor(2.0))
        assertEquals(Quantity(0.333333, "dl"), ingredient("1", amount = 1.0).neededFor(1 / 3.0))
        assertNull(ingredient("1").neededFor(2.0))
        assertEquals(listOf(4.0, 1.0, 1.0), listOf(4.0, null, 0.0).map { recipe("1", servings = it).servingsWritten })
    }

    @Test
    fun `the servings go up and down by whole ones, and down to half a batch`() {
        val forFour = recipe("1")
        val batch = recipe("1", servings = null)

        assertEquals(listOf(3.0, 2.0, 1.0, null), listOf(4.0, 2.5, 1.5, 1.0).map(forFour::fewerThan))
        assertEquals(listOf(1.0, 0.5, null), listOf(2.0, 1.0, 0.5).map(batch::fewerThan))
        assertEquals(listOf(1.0, 3.0, null), listOf(0.5, 2.5, MOST_SERVINGS).map(::moreThan))
    }

    @Test
    fun `tells when rows above use some of the same thing`() {
        fun isShared(vararg above: Compared, row: Compared = milk) = row.about(above.toList()).isShared

        assertEquals(AboutIngredient(Enough.SHORT, milk.toBuy, milk.atHome, milk.places), milk.about(emptyList()))
        assertEquals(true, isShared(milk.copy(state = Enough.ENOUGH)))
        assertEquals(true, isShared(milk))
        assertEquals(false, isShared(milk.copy(state = Enough.SOME, needed = null)))
        assertEquals(false, isShared(milk.copy(state = Enough.ENOUGH, needed = Quantity(0.0, "dl"))))
        assertEquals(false, isShared(milk.copy(state = Enough.ENOUGH, thingId = "cream")))
        assertEquals(false, isShared(milk.copy(thingId = null), row = milk.copy(thingId = null)))
        assertEquals(false, isShared(milk, row = milk.copy(state = Enough.ENOUGH)))
    }

    @Test
    fun `only what is short is picked from the start, or everything when there is nothing to compare with`() {
        val porridge = recipe("porridge", ingredient("1"), ingredient("2"), ingredient("3"))
        val compared = Comparison("home", listOf(milk, milk.copy(id = "2", state = Enough.ENOUGH), milk.copy(id = "3", state = Enough.MISSING)))
        fun picked(comparison: Comparison?, isAwaited: Boolean = false, picks: Map<String, Boolean> = emptyMap()) =
            porridge.rows(comparison, isAwaited, picks).filter { it.isPicked }.map { it.ingredient.id }

        assertEquals(listOf("1", "3"), picked(compared))
        assertEquals(listOf("2", "3"), picked(compared, picks = mapOf("1" to false, "2" to true)))
        assertEquals(listOf("1", "2", "3"), picked(null))
        assertEquals(emptyList(), picked(null, isAwaited = true))
    }

    @Test
    fun `starts with the list that someone came from, and otherwise one of the household's`() {
        val lists = listOf(list("mine", household = null), list("cabin", household = "cabin"), list("week"))

        assertEquals("cabin", lists.firstFor("cabin", "home")?.id)
        assertEquals("week", lists.firstFor("gone", "home")?.id)
        assertEquals("mine", lists.firstFor(null, null)?.id)
        assertNull(emptyList<Nothing>().firstFor(null, "home"))
    }

    @Test
    fun `an address may be written without https`() {
        assertEquals(URI("https://byggvir.example.org"), webAddress(" byggvir.example.org "))
        assertEquals(URI("http://192.168.1.2:3000/"), webAddress("http://192.168.1.2:3000/"))
        assertEquals(URI("https://localhost:3000"), webAddress("localhost:3000"))
        assertEquals(listOf(null, null, null), listOf("", "min byggvir", "https://").map(::webAddress))
        assertEquals("byggvir.example.org", shortAddress("https://byggvir.example.org"))
    }

    @Test
    fun `opened recipes are kept on the phone until their source is gone`() {
        val sql = TestSql()
        val copy = LocalCopy(sql, "0.1.0")
        fun titles() = copy.recipes().map { it.recipe.title }
        val at = Instant.parse(NOON)
        copy.haveOpened(recipe("porridge", ingredient("1", "Mjölk")), at)
        copy.haveOpened(recipe("scones", source = "theirs"), at.plusSeconds(1))
        copy.haveOpened(recipe("porridge", ingredient("1", "Havremjölk")), at.plusSeconds(2))

        assertEquals(listOf("porridge", "scones"), titles())
        assertEquals("Havremjölk", copy.recipe("ours", "porridge")?.ingredients?.single()?.name)
        assertEquals(listOf("porridge"), copy.recipes().matching(" MJÖLK").map { it.title })
        assertEquals(listOf("porridge", "scones"), copy.recipes().matching("jul").map { it.title })
        assertEquals(listOf("porridge", "scones"), copy.recipes().matching("").map { it.title })

        copy.startReading()
        assertEquals(listOf("porridge", "scones"), titles())
        copy.keepRecipesOf(setOf("ours"))
        assertEquals(listOf("porridge"), titles())
        copy.recipeGone("ours", "porridge")
        assertEquals(emptyList(), titles())

        repeat(105) { copy.haveOpened(recipe("r$it"), at.plusSeconds(it.toLong())) }
        assertEquals(100, titles().size)
        assertEquals("r104", titles().first())
        copy.clear()
        assertEquals(emptyList(), titles())
    }

    @Test
    fun `reads what the browser led back with from Byggvir`() {
        val here = "address=https%3A%2F%2Fgrotti.example.org"
        val said = byggvirAnswerIn("grotti://byggvir?$here&state=s&code=c&iss=https%3A%2F%2Fbyggvir.example.org")

        assertEquals(
            ByggvirAnswer("https://grotti.example.org", FinishRecipeSourceInput("s", "c", "https://byggvir.example.org")),
            said,
        )
        assertEquals("access_denied", byggvirAnswerIn("grotti://byggvir?$here&state=s&error=access_denied")?.input?.error)
        assertEquals(null, byggvirAnswerIn("grotti://byggvir?$here&code=c"))
        assertEquals(null, byggvirAnswerIn("grotti://byggvir?state=s&code=c"))
        assertEquals(null, byggvirAnswerIn("grotti://join?$here&state=s"))
        assertEquals(null, byggvirAnswerIn("https://grotti.example.org/app/byggvir?$here&state=s"))
    }
}
