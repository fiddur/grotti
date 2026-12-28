package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.infrastructure.ClientException
import io.github.fiddur.grotti.api.models.AddRecipeToListInput
import io.github.fiddur.grotti.api.models.ChangeStamp
import io.github.fiddur.grotti.api.models.CompareIngredientsInput
import io.github.fiddur.grotti.api.models.Comparison
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.Enough
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Recipe
import io.github.fiddur.grotti.api.models.RecipeIngredient
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.api.models.UpdateThingInput
import io.github.fiddur.grotti.api.refusalIn
import io.github.fiddur.grotti.core.AboutIngredient
import io.github.fiddur.grotti.core.IngredientRow
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.chosen
import io.github.fiddur.grotti.core.fewerThan
import io.github.fiddur.grotti.core.firstFor
import io.github.fiddur.grotti.core.hostIn
import io.github.fiddur.grotti.core.isShort
import io.github.fiddur.grotti.core.moreThan
import io.github.fiddur.grotti.core.nameKey
import io.github.fiddur.grotti.core.namesBeside
import io.github.fiddur.grotti.core.neededFor
import io.github.fiddur.grotti.core.rows
import io.github.fiddur.grotti.core.servingsWritten
import io.github.fiddur.grotti.core.showNumber
import io.github.fiddur.grotti.core.showQuantities
import io.github.fiddur.grotti.core.showQuantity
import kotlinx.coroutines.delay
import java.time.Instant
import java.util.UUID
import kotlin.math.ceil

private const val PATIENCE = 250L
private const val NEW_LIST = ""

private data class AtHand(
    val opened: Recipe?,
    val lists: List<ListSummary>,
    val households: List<Household>,
    val household: Household?,
)

private fun Account.atHand(sourceId: String, recipeId: String): AtHand {
    val households = copy.households()

    return AtHand(copy.recipe(sourceId, recipeId), copy.lists(), households, households.chosen(copy.chosenHousehold))
}

/** What came before the answer that is on the screen is still known without a connection. */
@Composable
private fun readRecipe(account: Account, sourceId: String, recipeId: String): Reading<Recipe> =
    reading(account, said = readingRecipes) {
        try {
            recipes.getRecipe(sourceId, recipeId).also { account.save { account.copy.haveOpened(it, account.now()) } }
        } catch (failure: ClientException) {
            if (refusalIn(failure)?.error == RefusalCode.NOT_FOUND) account.save { account.copy.recipeGone(sourceId, recipeId) }
            throw failure
        }
    }

@Composable
fun RecipeScreen(
    account: Account,
    sourceId: String,
    recipeId: String,
    wantedList: String?,
    onList: (listId: String) -> Unit,
    onBack: () -> Unit,
) {
    val atHand by account.here { atHand(sourceId, recipeId) }
    val read = readRecipe(account, sourceId, recipeId)
    val now = atHand ?: return
    val recipe = read.value ?: now.opened

    if (recipe == null) {
        ScrolledPage(stringResource(R.string.recipe), onBack) { Loaded(account, read) {} }
    } else {
        OneRecipe(account, recipe, now, wantedList, read, onList, onBack)
    }
}

/** What was compared, and with what. */
private data class ComparedWith(val householdId: String?, val servings: Double, val comparison: Comparison?)

/** A list that was perhaps made, though the answer was lost. [known] are those that were there before. */
private data class TriedList(val name: String, val known: Set<String>)

/** What was sent when the answer was lost. Another list is another addition. */
private data class TriedAdding(val listId: String, val input: AddRecipeToListInput)

private sealed interface Added {
    data class To(val listId: String, val name: String, val count: Int) : Added

    data object ListGone : Added
}

private fun TriedAdding.isSameAs(other: TriedAdding): Boolean = withoutId == other.withoutId

private val TriedAdding.withoutId: TriedAdding
    get() = copy(input = input.copy(change = null))

@Composable
private fun OneRecipe(
    account: Account,
    recipe: Recipe,
    now: AtHand,
    wantedList: String?,
    read: Reading<Recipe>,
    onList: (listId: String) -> Unit,
    onBack: () -> Unit,
) {
    val (id, sourceId) = recipe.recipe
    val on = isOn(account)
    val pages = pages()
    var chosenServings by rememberSaveable { mutableStateOf<Double?>(null) }
    val first = rememberSaveable { now.lists.firstFor(wantedList, now.household?.id)?.id ?: NEW_LIST }
    var otherList by keeping<String>()
    var savedList by rememberSaveable { mutableStateOf<String?>(null) }
    SideEffect { savedList = otherList ?: savedList }
    val chosenList = otherList ?: savedList ?: first
    var picks by rememberSaveable { mutableStateOf(emptyMap<String, Boolean>()) }
    var newName by rememberSaveable { mutableStateOf(recipe.recipe.title) }
    var asksAbout by rememberSaveable { mutableStateOf<String?>(null) }
    var added by keeping<Added>()
    var triedList by keeping<TriedList>()
    var tried by keeping<TriedAdding>()
    val servings = chosenServings ?: recipe.servingsWritten
    val list = now.lists.find { it.id == chosenList }
    val isNew = chosenList == NEW_LIST
    val household = if (isNew) now.household else now.households.find { it.id == list?.householdId }

    val asked = reading(account, household?.id, servings, said = readingRecipes - RefusalCode.NOT_FOUND) {
        delay(PATIENCE)
        val compared = household?.let { recipes.compareIngredients(it.id, CompareIngredientsInput(sourceId, id, servings)) }

        ComparedWith(household?.id, servings, compared)
    }
    val latest = asked.value?.takeIf { it.householdId == household?.id }
    val isUpToDate = household == null || latest?.servings == servings
    val problem = asked.problem.takeIf { on && !isUpToDate && !asked.isBusy }
    val isAwaited = !isUpToDate && problem == null
    val compared = latest?.comparison?.takeIf { isUpToDate || (on && isAwaited) }
    val rows = recipe.rows(compared, isAwaited, picks)
    val picked = rows.filter { it.isPicked }
    val showing = showing(household?.measures)

    val adding = asking<Added>(account, readingRecipes + (RefusalCode.CONFLICT to R.string.ask_conflict)) {
        added = it
        if (it is Added.To) {
            tried = null
            picks = recipe.ingredients.associate { one -> one.id to false }
        }
    }
    val isGone = !isNew && list == null && !adding.isBusy && added !is Added.To
    val canAdd = on && !adding.isBusy && !isAwaited && picked.isNotEmpty() && if (isNew) newName.isNotBlank() else list != null
    val add = {
        val name = newName.trim()
        val chosen = list?.let { it.id to it.name }
        added = null
        adding.ask {
            val (listId, listName) = chosen ?: (listCalled(account, name, now, triedList) { triedList = it } to name)
            otherList = listId
            triedList = null
            addTo(listId, listName, recipe, servings, picked.map { it.ingredient.id }, tried, account.now()) { tried = it }
        }
    }
    val pickAll = { isPicked: Boolean -> picks = recipe.ingredients.associate { it.id to isPicked } }

    FullPage(
        bottom = {
            if (recipe.ingredients.isNotEmpty()) Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                (added as? Added.To)?.let { AddedTo(it) { onList(it.listId) } }
                if (added == Added.ListGone || isGone) Problem(stringResource(R.string.recipe_list_gone))
                adding.problem?.let { Problem(it) }
                MainButton(
                    if (picked.isEmpty()) {
                        stringResource(R.string.recipe_add_none)
                    } else {
                        pluralStringResource(R.plurals.recipe_add, picked.size, picked.size)
                    },
                    add,
                    Modifier.fillMaxWidth(),
                    enabled = canAdd,
                )
                NeedsConnection(account)
            }
        },
    ) {
        PageHeader(recipe.recipe.title, stringResource(R.string.recipe_from, hostIn(recipe.recipe.url)), onBack)
        val place = rememberLazyListState()
        val order = rows.map { it.ingredient.id to (compared != null && it.isShort) }
        LazyColumn(
            Modifier.missingWhatJustMoved(place, order),
            state = place,
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
        ) {
            item(key = "how much") {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (on) read.problem?.let { Problem(it) }
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f)) {
                            TextAction(stringResource(R.string.recipe_open), { pages.open(recipe.recipe.url) })
                        }
                        Stepper(recipe, servings, showing) {
                            chosenServings = it
                            picks = emptyMap()
                        }
                    }
                    if (pages.isMissing) Problem(stringResource(R.string.no_browser))
                    if (problem != null) {
                        Problem("${stringResource(R.string.recipe_not_compared)} $problem")
                        PlainButton(stringResource(R.string.try_again), asked.again)
                    }
                    if (recipe.ingredients.isEmpty()) Text(stringResource(R.string.recipe_empty), color = colors.textSoft)
                }
            }
            ingredients(rows, compared != null, servings / recipe.servingsWritten, showing, on, { asksAbout = it.name }) { one, isPicked ->
                picks = picks + (one.id to isPicked)
            }
            if (rows.isNotEmpty()) {
                item(key = "where") {
                    Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        when {
                            picked.size < rows.size -> PlainButton(stringResource(R.string.recipe_tick_all), { pickAll(true) })
                            rows.all { it.isShort } -> PlainButton(stringResource(R.string.recipe_tick_none), { pickAll(false) })
                            else -> PlainButton(stringResource(R.string.recipe_tick_short), { picks = emptyMap() })
                        }
                        Select(
                            stringResource(R.string.recipe_put_on),
                            now.lists.map { it.id to nameOf(it, now) } + (NEW_LIST to stringResource(R.string.recipe_new_list)),
                            chosenList,
                            Modifier.fillMaxWidth(),
                        ) { next ->
                            val before = household?.id
                            val after = if (next == NEW_LIST) now.household?.id else now.lists.find { it.id == next }?.householdId
                            otherList = next
                            added = null
                            if (before != after) picks = emptyMap()
                        }
                        if (isNew) {
                            Field(
                                newName,
                                { newName = it },
                                Modifier.fillMaxWidth(),
                                label = stringResource(R.string.recipe_list_name),
                                onEnter = { if (canAdd) add() },
                            )
                        }
                        Hint(stringResource(if (household == null) R.string.recipe_text_all else R.string.recipe_text))
                    }
                }
            }
        }
    }
    if (household != null) asksAbout?.let { name ->
        HaveIt(account, household.id, name, onClose = { asksAbout = null }) {
            asksAbout = null
            asked.again()
        }
    }
}

private fun nameOf(list: ListSummary, now: AtHand): String {
    val other = now.households.find { it.id == list.householdId && it.id != now.household?.id }

    return listOfNotNull(list.name, other?.name).joinToString()
}

private suspend fun Grotti.listCalled(
    account: Account,
    name: String,
    now: AtHand,
    tried: TriedList?,
    onTry: (TriedList) -> Unit,
): String {
    val householdId = now.household?.id
    val before = tried?.takeIf { it.name == name }
    val there = if (before == null) emptyList() else lists.listLists().lists
    val made = there.find { it.name == name && it.householdId == householdId && it.id !in before?.known.orEmpty() }
    if (made != null) {
        val there = lists.getList(made.id)
        account.sync.put { take(there) }

        return made.id
    }
    onTry(before ?: TriedList(name, now.lists.map { it.id }.toSet()))
    val list = lists.createList(CreateListInput(name, householdId))
    account.sync.put { take(list) }

    return list.list.id
}

/** The same addition is sent with the same id again, so that it is only done once. */
private suspend fun Grotti.addTo(
    listId: String,
    listName: String,
    recipe: Recipe,
    servings: Double,
    ingredientIds: List<String>,
    tried: TriedAdding?,
    now: Instant,
    onTry: (TriedAdding) -> Unit,
): Added {
    val seen = try {
        lists.getList(listId).seen
    } catch (failure: ClientException) {
        if (refusalIn(failure)?.error in setOf(RefusalCode.NOT_FOUND, RefusalCode.DELETED)) return Added.ListGone
        throw failure
    }
    val (id, sourceId) = recipe.recipe
    val stamp = ChangeStamp(UUID.randomUUID().toString(), now.toString(), seen)
    val wanted = TriedAdding(listId, AddRecipeToListInput(sourceId, id, servings, ingredientIds, stamp))
    val adding = tried?.takeIf { it.isSameAs(wanted) } ?: wanted
    onTry(adding)
    recipes.addRecipeToList(listId, adding.input)

    return Added.To(listId, listName, ingredientIds.size)
}

@Composable
private fun AddedTo(added: Added.To, onOpen: () -> Unit) =
    Row(
        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Drawing(Icons.check)
        Text(pluralStringResource(R.plurals.recipe_added, added.count, added.count, added.name), Modifier.weight(1f))
        TextAction(stringResource(R.string.recipe_open_list), onOpen)
    }

@Composable
private fun servingsText(recipe: Recipe, servings: Double, showing: Showing): String {
    val number = showNumber(servings, null, showing.lang)
    val about = if (servings == 1.0) 1 else ceil(servings).toInt().coerceAtLeast(2)
    val unit = recipe.servingsText

    return when {
        recipe.servings != null && unit != null -> "$number $unit"
        recipe.servings != null -> pluralStringResource(R.plurals.recipe_servings, about, number)
        servings == 1.0 -> stringResource(R.string.recipe_once)
        else -> pluralStringResource(R.plurals.recipe_times, about, number)
    }
}

@Composable
private fun Stepper(recipe: Recipe, servings: Double, showing: Showing, onServings: (Double) -> Unit) {
    val fewer = recipe.fewerThan(servings)
    val more = moreThan(servings)

    Row(
        Modifier.background(colors.surface, CircleShape).border(1.dp, colors.fieldBorder, CircleShape),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconAction(Icons.minus, stringResource(R.string.recipe_fewer), { fewer?.let(onServings) }, enabled = fewer != null)
        Text(
            servingsText(recipe, servings, showing),
            Modifier.widthIn(max = 160.dp).semantics { liveRegion = LiveRegionMode.Polite },
            style = Type.strong,
            textAlign = TextAlign.Center,
        )
        IconAction(Icons.plus, stringResource(R.string.recipe_more), { more?.let(onServings) }, enabled = more != null)
    }
}

/** What is short comes first, when it is known. */
private fun LazyListScope.ingredients(
    rows: List<IngredientRow>,
    isCompared: Boolean,
    times: Double,
    showing: Showing,
    isOn: Boolean,
    onHaveIt: (RecipeIngredient) -> Unit,
    onPick: (RecipeIngredient, Boolean) -> Unit,
) {
    val (short, there) = if (isCompared) rows.partition { it.isShort } else rows to emptyList()
    val group = { name: Int?, some: List<IngredientRow> ->
        if (some.isNotEmpty()) {
            item(key = "group $name") {
                if (name == null) Box(Modifier.padding(top = 12.dp)) else GroupName(stringResource(name))
            }
        }
        itemsIndexed(some, key = { _, row -> row.ingredient.id }) { at, row ->
            InCard(at == 0, at == some.lastIndex) {
                Ingredient(row, times, showing, isOn, { onHaveIt(row.ingredient) }) { onPick(row.ingredient, it) }
            }
        }
    }

    group(if (isCompared) R.string.recipe_short_ones else null, short)
    group(R.string.recipe_there_ones, there)
}

@Composable
private fun Ingredient(
    row: IngredientRow,
    times: Double,
    showing: Showing,
    isOn: Boolean,
    onHaveIt: () -> Unit,
    onPick: (Boolean) -> Unit,
) {
    val (ingredient, compared, about, isShort, isPicked) = row
    val needed = ingredient.neededFor(times)

    Row(
        Modifier
            .fillMaxWidth()
            .toggleable(isPicked, role = Role.Checkbox, onValueChange = onPick)
            .heightIn(min = 60.dp)
            .padding(horizontal = 16.dp, vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(
            isPicked,
            onCheckedChange = null,
            colors = CheckboxDefaults.colors(checkedColor = colors.controlOn, uncheckedColor = colors.control),
        )
        Column(Modifier.weight(1f)) {
            Text(ingredient.name, style = Type.strong)
            ingredient.note?.let { Text(it, style = Type.small, color = colors.textSoft) }
            about?.let {
                Text(textOf(it, showing), style = Type.small, color = if (isShort) colors.warningText else colors.textSoft)
            }
        }
        if (needed != null) Text(showQuantity(needed, showing), Modifier.widthIn(max = 130.dp), textAlign = TextAlign.End)
    }
    if (compared != null && compared.state == Enough.MISSING && compared.thingId == null) {
        Box(Modifier.padding(start = 40.dp, bottom = 4.dp)) {
            TextAction(stringResource(R.string.recipe_have_it), onHaveIt, enabled = isOn, about = ingredient.name)
        }
    }
}

@Composable
private fun textOf(about: AboutIngredient, showing: Showing): String {
    val amount = showQuantities(about.amounts, showing)
    val where = together(about.places)
    val isSomewhere = where.isNotEmpty()

    return when (about.state) {
        Enough.MISSING -> stringResource(R.string.recipe_missing)

        Enough.ALWAYS -> stringResource(R.string.recipe_always)

        Enough.ENOUGH -> when {
            amount.isEmpty() && isSomewhere -> stringResource(R.string.recipe_plenty, where)
            amount.isEmpty() -> stringResource(R.string.recipe_plenty_home)
            isSomewhere -> stringResource(R.string.recipe_enough, amount, where)
            else -> stringResource(R.string.recipe_enough_home, amount)
        }

        Enough.SHORT -> {
            val short = about.short?.let { showQuantity(it, showing) }.orEmpty()

            when {
                about.isShared -> stringResource(R.string.recipe_short_shared, short)
                isSomewhere -> stringResource(R.string.recipe_short, short, amount, where)
                else -> stringResource(R.string.recipe_short_home, short, amount)
            }
        }

        else -> when {
            amount.isEmpty() && isSomewhere -> stringResource(R.string.recipe_some, where)
            amount.isEmpty() -> stringResource(R.string.recipe_some_home)
            isSomewhere -> stringResource(R.string.recipe_some_amount, amount, where)
            else -> stringResource(R.string.recipe_some_amount_home, amount)
        }
    }
}

/** What the server knows of, since it is what remembers the name. */
private fun Account.knownThings(householdId: String): List<Thing>? {
    val sent = copy.things(householdId) ?: return null

    return lists.pantry.of(householdId)?.things?.filter { sent.withId(it.id) != null }
}

/** The name in the recipe is remembered on the thing, so that it is found the next time too. */
@Composable
private fun HaveIt(account: Account, householdId: String, name: String, onClose: () -> Unit, onDone: () -> Unit) {
    val shown by account.here(householdId) { knownThings(householdId) }
    var text by rememberSaveable { mutableStateOf("") }
    val focus = LocalFocusManager.current
    val asking = asking<Unit>(account) { onDone() }
    val all = shown.orEmpty()
    val wanted = nameKey(text)
    val found = all.filter { thing -> (thing.namesBeside + thing.name).any { wanted in nameKey(it) } }

    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(stringResource(R.string.recipe_which, name), style = Type.heading) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.recipe_which_text), style = Type.body)
                if (all.isNotEmpty()) {
                    Field(
                        text,
                        { text = it },
                        Modifier.fillMaxWidth(),
                        label = stringResource(R.string.recipe_find_thing),
                        enterKey = ImeAction.Search,
                        onEnter = { focus.clearFocus() },
                    )
                }
                asking.problem?.let { Problem(it) }
                if (shown != null && found.isEmpty()) {
                    Text(
                        stringResource(if (all.isEmpty()) R.string.recipe_no_things else R.string.recipe_no_such_thing),
                        style = Type.body,
                        color = colors.textSoft,
                    )
                }
                LazyColumn(Modifier.weight(1f, fill = false)) {
                    items(found, key = { it.id }) { thing ->
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clickable(enabled = !asking.isBusy, role = Role.Button) {
                                    asking.ask {
                                        val names = pantry.getThing(thing.id).thing.otherNames
                                        pantry.updateThing(thing.id, UpdateThingInput(otherNames = names + name))
                                    }
                                }
                                .heightIn(min = 52.dp)
                                .padding(vertical = 8.dp),
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Text(thing.name, style = Type.strong)
                            if (thing.namesBeside.isNotEmpty()) {
                                Text(thing.namesBeside.joinToString(), style = Type.small, color = colors.textSoft)
                            }
                        }
                    }
                }
            }
        },
        confirmButton = { PlainButton(stringResource(R.string.cancel), onClose) },
        shape = RoundedCornerShape(14.dp),
        containerColor = colors.surface,
        titleContentColor = colors.text,
        textContentColor = colors.text,
    )
}
