package io.github.fiddur.grotti

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.AddThingsInput
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.NewStock
import io.github.fiddur.grotti.api.models.NewThing
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Thing
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val LIST = "Kalashandling"
private const val SYRUP = "Flädersirap"
private const val CONCENTRATE = "Fläderkoncentrat"
private const val CORDIAL = "Elderflower cordial"

/** Merges two rows into one as Elin, first on a list and then in the pantry. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class MergingTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private val hands = Hands(rule)
    private val elin = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("cookie"))

    private val homeId by lazy {
        runBlocking { elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id }
    }

    private val listId by lazy {
        runBlocking {
            val list = elin.lists.createList(CreateListInput(LIST, homeId)).list
            elin.items.addItems(
                list.id,
                AddItemsInput(listOf(NewItem(SYRUP, amount = 1.0, unit = "l"), NewItem(CORDIAL, amount = 5.0, unit = "l"))),
            )
            list.id
        }
    }

    private suspend fun items(): List<Item> = elin.lists.getList(listId).items

    private suspend fun things(): List<Thing> =
        elin.pantry.getPantry(homeId).things.filter { it.removed == null && it.name in listOf(SYRUP, CONCENTRATE, CORDIAL) }

    private suspend fun removeThings() = things().forEach { elin.pantry.removeThing(it.id) }

    private fun leave() = runBlocking { rule.activity.phone.leaveServer() }

    @Before
    fun start() {
        runBlocking {
            removeThings()
            elin.pantry.addThings(
                homeId,
                AddThingsInput(
                    listOf(
                        NewThing(SYRUP, stock = listOf(NewStock(amount = 2.0, unit = "l"))),
                        NewThing(CONCENTRATE, stock = listOf(NewStock(amount = 1.0, unit = "l"))),
                    ),
                ),
            )
        }
        listId
        leave()
    }

    @After
    fun putBack() {
        leave()
        runBlocking {
            elin.lists.deleteList(listId)
            removeThings()
        }
    }

    @Test
    fun mergesTwoRows() = with(hands) {
        signIn(phoneLink())
        press(LIST)
        press(CORDIAL)
        write(R.string.amount, "2 l")
        press(R.string.merge)
        waitFor(R.string.merge_which)
        press(SYRUP)
        waitFor(R.string.merge_which_name)
        press(SYRUP)
        waitFor(R.string.merge_becomes, SYRUP, "3 l")
        picture("merge-items")
        press(R.string.merge_do)
        waitFor(heading and hasText(SYRUP))
        waitUntil("one row is left") { items().singleOrNull()?.total == listOf(Quantity(3.0, "l")) }
        waitUntil("the name is remembered") { things().any { it.name == SYRUP && CORDIAL in it.otherNames } }
        goBack()
        goBack()

        press(R.string.pantry)
        write(R.string.where_is_it, CORDIAL)
        press(SYRUP)
        pressIcon(R.string.more_about_thing, SYRUP)
        press(R.string.merge)
        waitFor(CONCENTRATE)
        picture("merge-which")
        write(R.string.merge_search, "koncentrat")
        press(CONCENTRATE)
        waitFor(R.string.merge_becomes, SYRUP, "3 l")
        picture("merge-things")
        press(R.string.merge_do)
        waitFor(R.string.also_called, "$CORDIAL, $CONCENTRATE")
        waitUntil("one thing is left") { things().map { it.name } == listOf(SYRUP) }
    }
}
