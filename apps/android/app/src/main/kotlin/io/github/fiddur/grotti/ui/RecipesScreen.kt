package io.github.fiddur.grotti.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.infrastructure.ClientException
import io.github.fiddur.grotti.api.models.RecipeSource
import io.github.fiddur.grotti.api.models.RecipeSourceState
import io.github.fiddur.grotti.api.models.RecipeSummary
import io.github.fiddur.grotti.api.models.Recipes
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.matching
import io.github.fiddur.grotti.core.shortAddress
import kotlinx.coroutines.delay

private const val MOST = 100

/** How long to wait for someone who is still writing. */
private const val PATIENCE = 300L

val readingRecipes = mapOf(
    RefusalCode.NOT_FOUND to R.string.recipe_gone,
    RefusalCode.NOT_ALLOWED to R.string.byggvir_not_listed,
    RefusalCode.CONFLICT to R.string.byggvir_sign_in_again_text,
    RefusalCode.OTHER_SERVER_FAILED to R.string.byggvir_unread,
)

/** Then the connection to the Byggvir may have ended, which its card tells of. */
private val aboutTheSource = setOf(RefusalCode.CONFLICT, RefusalCode.NOT_ALLOWED, RefusalCode.NOT_FOUND)

private data class Found(val text: String, val recipes: Recipes)

/** The recipes to choose from, for [Tab] and for a list. What has been opened on the phone is there without a connection. */
@Composable
fun FindRecipes(
    account: Account,
    onOpen: (RecipeSummary) -> Unit,
    onByggvir: () -> Unit,
    modifier: Modifier = Modifier,
    top: @Composable () -> Unit,
) {
    val sources = recipeSources(account)
    val opened by account.here { copy.recipes() }
    val on = isOn(account)
    val focus = LocalFocusManager.current
    var text by rememberSaveable { mutableStateOf("") }
    val connected = sources.value?.takeIf { it.canConnect }?.sources.orEmpty().filter { it.state == RecipeSourceState.CONNECTED }
    val search = reading(account, text, connected.map { it.id }, said = readingRecipes) {
        if (text.isNotEmpty()) delay(PATIENCE)
        try {
            Found(text, recipes.searchRecipes(text, limit = MOST).also { if (it.unanswered.isNotEmpty()) sources.again() })
        } catch (failure: ClientException) {
            if (refusalIn(failure)?.error in aboutTheSource) sources.again()
            throw failure
        }
    }
    val held = opened.orEmpty()
    val known = sources.value
    val isHere = if (on) connected.isNotEmpty() else held.isNotEmpty()

    Box(modifier) {
        TopAnd(top, listOf(on, known, held, search.value, search.problem)) {
            when {
                isHere -> Unit
                known == null && on && sources.problem != null -> item(key = "problem") { Column(wide) { Loaded(account, sources) {} } }
                known == null -> item(key = "waiting") { Column(wide) { Loaded(account, sources) {} } }
                !known.canConnect -> item(key = "off") { Column(wide) { Card { Text(stringResource(R.string.byggvir_off)) } } }
                known.sources.isEmpty() -> item(key = "none") { Column(wide) { NoByggvir(onByggvir) } }
                !on -> item(key = "cut off") { Column(wide) { NeedsConnection(account) } }
            }
            if (on && known?.canConnect == true) {
                items(known.sources.filter { it.state != RecipeSourceState.CONNECTED }, key = { it.id }) {
                    Column(wide.padding(bottom = 12.dp)) { ConnectAgain(account, it) }
                }
            }
            if (isHere) {
                item(key = "search") {
                    Field(
                        text,
                        { text = it },
                        wide,
                        label = stringResource(R.string.recipe_find),
                        placeholder = stringResource(R.string.recipe_find_text),
                        longest = 100,
                        enterKey = ImeAction.Search,
                        onEnter = { focus.clearFocus() },
                    )
                }
                if (on) FoundOnServer(search, connected, onOpen) else foundHere(held.matching(text), onOpen)
            }
        }
    }
}

private fun LazyListScope.FoundOnServer(
    search: Reading<Found>,
    connected: List<RecipeSource>,
    onOpen: (RecipeSummary) -> Unit,
) {
    val found = search.value
    val silent = connected.filter { it.id in found?.recipes?.unanswered.orEmpty() }

    items(silent, key = { "silent ${it.id}" }) {
        Text(
            stringResource(R.string.byggvir_silent, shortAddress(it.address)),
            wide.padding(top = 12.dp),
            color = colors.warningText,
        )
    }
    if (search.problem != null) {
        item(key = "problem") {
            Column(wide.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Problem(search.problem)
                PlainButton(stringResource(R.string.try_again), search.again)
            }
        }
    } else if (found == null) {
        item(key = "waiting") { Text(stringResource(R.string.reading_lists), wide.padding(top = 12.dp), color = colors.textSoft) }
    } else if (found.recipes.recipes.isEmpty() && silent.isEmpty()) {
        item(key = "nothing") {
            Text(
                stringResource(if (found.text.isBlank()) R.string.recipe_none else R.string.recipe_none_found),
                wide.padding(top = 12.dp),
                color = colors.textSoft,
            )
        }
    }
    rows(found?.recipes?.recipes.orEmpty(), onOpen)
    item(key = "about") {
        Column(wide.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if ((found?.recipes?.recipes?.size ?: 0) >= MOST) Hint(stringResource(R.string.recipe_first, MOST))
            Hint(stringResource(R.string.recipes_saved))
        }
    }
}

private fun LazyListScope.foundHere(recipes: List<RecipeSummary>, onOpen: (RecipeSummary) -> Unit) {
    item(key = "about") {
        Text(
            stringResource(if (recipes.isEmpty()) R.string.recipe_none_opened else R.string.recipes_opened),
            wide.padding(top = 12.dp),
            color = colors.textSoft,
        )
    }
    rows(recipes, onOpen)
}

private fun LazyListScope.rows(recipes: List<RecipeSummary>, onOpen: (RecipeSummary) -> Unit) {
    item(key = "space") { Box(Modifier.padding(top = 12.dp)) }
    itemsIndexed(recipes, key = { _, recipe -> "${recipe.sourceId} ${recipe.id}" }) { at, recipe ->
        InCard(at == 0, at == recipes.lastIndex, wide) { RecipeRow(recipe) { onOpen(recipe) } }
    }
}

@Composable
private fun RecipeRow(recipe: RecipeSummary, onOpen: () -> Unit) = Row(
    Modifier
        .fillMaxWidth()
        .clickable(role = Role.Button, onClick = onOpen)
        .heightIn(min = 60.dp)
        .padding(horizontal = 16.dp, vertical = 9.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    Column(Modifier.weight(1f)) {
        Text(recipe.title, style = Type.strong)
        if (recipe.categories.isNotEmpty()) {
            Text(recipe.categories.joinToString(), style = Type.small, color = colors.textSoft)
        }
    }
    if (recipe.isPrivate) {
        Drawing(Icons.lock, size = 16.dp)
        Text(stringResource(R.string.recipe_private), style = Type.small, color = colors.textSoft)
    }
}

@Composable
private fun NoByggvir(onByggvir: () -> Unit) = Card {
    Text(stringResource(R.string.byggvir_nothing))
    MainButton(stringResource(R.string.byggvir_connect), onByggvir, Modifier.fillMaxWidth(), icon = Icons.link)
}

@Composable
private fun ConnectAgain(account: Account, source: RecipeSource) {
    val connecting = connecting(account)

    Card {
        Text(shortAddress(source.address), style = Type.heading)
        Text(stringResource(R.string.byggvir_sign_in_again_text))
        connecting.problem?.let { Problem(it) }
        MainButton(
            stringResource(R.string.byggvir_again),
            { connecting.again(source) },
            Modifier.fillMaxWidth(),
            enabled = !connecting.isBusy,
        )
    }
}

/** For the list that someone came from. */
@Composable
fun FindRecipeScreen(account: Account, onOpen: (RecipeSummary) -> Unit, onByggvir: () -> Unit, onBack: () -> Unit) = FullPage {
    FindRecipes(account, onOpen, onByggvir) { PageHeader(stringResource(R.string.add_from_recipe), "", onBack) }
}
