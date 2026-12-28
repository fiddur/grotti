package io.github.fiddur.grotti.ui

import androidx.compose.runtime.key
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.ToOpen
import io.github.fiddur.grotti.api.models.RecipeSummary
import kotlinx.serialization.Serializable

/** What is about the pantry and recipes. */
@Serializable
sealed interface PantryPage {
    @Serializable
    data class OneThing(val thingId: String) : PantryPage

    @Serializable
    data class ThingDetails(val thingId: String) : PantryPage

    @Serializable
    data class MergeThing(val thingId: String) : PantryPage

    @Serializable
    data class CountWhich(val householdId: String) : PantryPage

    /** Without a place it is what has none. With a [spot] the counting starts there. */
    @Serializable
    data class CountPlace(val householdId: String, val placeId: String? = null, val spot: String? = null) : PantryPage

    @Serializable
    data class AlwaysAtHome(val householdId: String) : PantryPage

    @Serializable
    data class PutAway(val listId: String) : PantryPage

    @Serializable
    data class FindRecipe(val listId: String) : PantryPage

    /** The list is the one that someone came from. */
    @Serializable
    data class OneRecipe(val sourceId: String, val recipeId: String, val listId: String? = null) : PantryPage
}

/** How a page about the pantry leads on. [home] is all the way back to the tabs. */
class PantryWays(
    val open: (PantryPage) -> Unit,
    val openItem: (ToOpen) -> Unit,
    val openList: (listId: String) -> Unit,
    val openByggvir: () -> Unit,
    val home: () -> Unit,
    val back: () -> Unit,
)

fun NavGraphBuilder.pantryPages(account: Account, waysFrom: (NavBackStackEntry) -> PantryWays) {
    composable<PantryPage.OneThing> {
        val (thingId) = it.toRoute<PantryPage.OneThing>()
        val ways = waysFrom(it)
        key(thingId) {
            ThingScreen(
                account,
                thingId,
                FromThing(
                    onDetails = { ways.open(PantryPage.ThingDetails(thingId)) },
                    onMerge = { ways.open(PantryPage.MergeThing(thingId)) },
                    onItem = ways.openItem,
                    onBack = ways.back,
                ),
            )
        }
    }
    composable<PantryPage.ThingDetails> {
        ThingDetailsScreen(account, it.toRoute<PantryPage.ThingDetails>().thingId, waysFrom(it).back)
    }
    composable<PantryPage.MergeThing> {
        MergeThingScreen(account, it.toRoute<PantryPage.MergeThing>().thingId, waysFrom(it).back)
    }
    composable<PantryPage.CountWhich> {
        val (householdId) = it.toRoute<PantryPage.CountWhich>()
        val ways = waysFrom(it)
        CountWhichScreen(account, householdId, { placeId -> ways.open(PantryPage.CountPlace(householdId, placeId)) }, ways.back)
    }
    composable<PantryPage.CountPlace> {
        val (householdId, placeId, spot) = it.toRoute<PantryPage.CountPlace>()
        val ways = waysFrom(it)
        CountScreen(account, householdId, placeId, spot, { id -> ways.open(PantryPage.OneThing(id)) }, ways.home, ways.back)
    }
    composable<PantryPage.AlwaysAtHome> {
        val ways = waysFrom(it)
        AlwaysScreen(
            account,
            it.toRoute<PantryPage.AlwaysAtHome>().householdId,
            { id -> ways.open(PantryPage.OneThing(id)) },
            ways.back,
        )
    }
    composable<PantryPage.PutAway> { PutAwayScreen(account, it.toRoute<PantryPage.PutAway>().listId, waysFrom(it).back) }
    composable<PantryPage.FindRecipe> {
        val (listId) = it.toRoute<PantryPage.FindRecipe>()
        val ways = waysFrom(it)
        FindRecipeScreen(
            account,
            onOpen = { recipe -> ways.open(PantryPage.OneRecipe(recipe.sourceId, recipe.id, listId)) },
            onByggvir = ways.openByggvir,
            onBack = ways.back,
        )
    }
    composable<PantryPage.OneRecipe> {
        val (sourceId, recipeId, listId) = it.toRoute<PantryPage.OneRecipe>()
        val ways = waysFrom(it)
        RecipeScreen(account, sourceId, recipeId, listId, ways.openList, ways.back)
    }
}
