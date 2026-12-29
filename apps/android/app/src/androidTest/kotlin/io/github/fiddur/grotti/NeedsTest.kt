package io.github.fiddur.grotti

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.ActingFor
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.AddThingsInput
import io.github.fiddur.grotti.api.models.CreateApiKeyInput
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.Need
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.NewStock
import io.github.fiddur.grotti.api.models.NewThing
import io.github.fiddur.grotti.api.models.ReplaceNeedsInput
import io.github.fiddur.grotti.api.models.Right
import io.github.fiddur.grotti.api.models.SetStockInput
import io.github.fiddur.grotti.api.models.StockLevel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val BURN = "Midsommar"
private const val APP = "Sage Burner"

/** Shops as Elin from a list that another app keeps up to date. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class NeedsTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private val elin = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("cookie"))
    private val olle = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("olle"))

    private val homeId by lazy {
        runBlocking { elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id }
    }
    private val listId by lazy { runBlocking { elin.lists.createList(CreateListInput(BURN, homeId)).list.id } }
    private val connected by lazy {
        val rights = listOf(Right.LISTS_COLON_WRITE, Right.PANTRY_COLON_WRITE, Right.PEOPLE_COLON_ACT)
        runBlocking {
            elin.me.createApiKey(CreateApiKeyInput(APP, rights, listIds = listOf(listId), householdIds = listOf(homeId)))
        }
    }
    private val burner by lazy { Grotti(server, BuildConfig.VERSION_NAME, { connected.key }) }

    private fun stew(kilos: Double) = Need("stew", "Jasminris", amount = kilos, unit = "kg", label = "Gryta på torsdag")

    private val others = listOf(
        Need("biryani", "Jasminris", amount = 3.0, unit = "kg", label = "Biryani på fredag"),
        Need("hummus", "Kikärtor", amount = 6.0, unit = "kg", label = "Hummus på torsdag"),
        Need("breakfast", "Havregryn", amount = 4.0, unit = "kg", label = "Frukost varje dag"),
        Need("oil", "Rapsolja", amount = 3.0, unit = "l", label = "All matlagning"),
        Need("coffee", "Bryggkaffe", label = "14 vill ha"),
    )

    private val things = listOf(
        NewThing("Jasminris", stock = listOf(NewStock(amount = 2.0, unit = "kg"))),
        NewThing("Kikärtor", stock = listOf(NewStock(level = StockLevel.OUT))),
        NewThing("Havregryn"),
        NewThing("Rapsolja", stock = listOf(NewStock(level = StockLevel.PLENTY))),
    )

    private fun send(needs: List<Need>) = runBlocking { burner.items.replaceNeeds(listId, ReplaceNeedsInput(needs)) }

    private suspend fun thingId(name: String) =
        elin.pantry.getPantry(homeId).things.first { it.name == name && it.removed == null }.id

    @Before
    fun startWithoutServer() = runBlocking { rule.activity.phone.leaveServer() }

    @After
    fun leave() {
        runBlocking {
            elin.me.disconnectApp(connected.app.id)
            elin.lists.deleteList(listId)
            things.forEach { elin.pantry.removeThing(thingId(it.name)) }
        }
        startWithoutServer()
    }

    @Test
    fun shopsWhatAnotherAppNeeds() = with(Hands(rule)) {
        runBlocking {
            elin.pantry.addThings(homeId, AddThingsInput(things))
            send(others + stew(5.0))
            olle.items.addItems(listId, AddItemsInput(listOf(NewItem("Ljus"))))
        }
        signIn(phoneLink())
        press(BURN)
        waitFor(R.string.fed_by, APP)
        waitFor("${say(R.string.needed_amount, "8 kg")}, ${say(R.string.at_home, "2 kg")}")
        waitFor("${say(R.string.needed_amount, "6 kg")}, ${say(R.string.not_at_home)}")
        waitFor("${say(R.string.needed_amount, "4 kg")}, ${say(R.string.not_counted_at_home)}")
        waitFor("14 vill ha, ${say(R.string.missing_at_home)}")
        waitFor(R.string.added_by, "Olle Ek")
        picture("needs")
        scrollTo("${say(R.string.needed_amount, "3 l")}, ${say(R.string.plenty_at_home)}")

        buysRice()
        countsOats()
    }

    private fun Hands.buysRice() {
        scrollTo("Jasminris")
        press("Jasminris")
        waitFor("Gryta på torsdag")
        waitFor("Biryani på fredag")
        picture("needs-item")
        goBack()
        val tick = hasContentDescription(say(R.string.tick_off, "Jasminris"))
        press(tick)
        waitFor(R.string.in_the_cart_count, 1)
        press(R.string.clear)
        confirm(R.string.clear)
        waitUntilGone("Jasminris")
        waitUntil("the rice is bought") { elin.lists.getList(listId).items.none { it.name == "Jasminris" } }

        send(others + stew(9.0))
        waitFor("${say(R.string.needed_amount, "12 kg")}, ${say(R.string.at_home, "2 kg")}, ${say(R.string.bought_amount, "6 kg")}")
        waitFor("4 kg")
    }

    private fun Hands.countsOats() {
        press("Havregryn")
        press(R.string.count_first)
        waitFor(R.string.never_there)
        runBlocking {
            val count = SetStockInput(null, StockLevel.SOME, 5.0, "kg", actingFor = ActingFor("kim", "Kim"))
            burner.pantry.setStock(thingId("Havregryn"), count)
        }
        waitFor(hasText(say(R.string.through_app, "Kim", APP), substring = true))
        picture("needs-counted")
        goBack()
        waitFor("${say(R.string.needed_amount, "4 kg")}, ${say(R.string.at_home, "5 kg")}")
        goBack()
        waitFor(R.string.enough_at_home)
    }
}
