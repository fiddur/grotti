package io.github.fiddur.grotti

import android.app.Activity
import android.app.Instrumentation
import android.content.Intent
import android.net.Uri
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onFirst
import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.AddThingsInput
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.NewStock
import io.github.fiddur.grotti.api.models.NewThing
import io.github.fiddur.grotti.api.models.Pantry
import io.github.fiddur.grotti.api.models.SetStockInput
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.api.models.TickItemInput
import io.github.fiddur.grotti.api.models.UpdateThingInput
import kotlinx.coroutines.runBlocking
import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.atomic.AtomicReference

private const val SORTING = 10_000L
private const val PORRIDGE = "Risgrynsgröt i slökokare"

/** Looks after the pantry as Elin, while Olle does things from elsewhere. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class PantryTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 2)
    val between = BetweenServer()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private fun using(work: Hands.() -> Unit) = Hands(rule).work()
    private val elin = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("cookie"))
    private val olle = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("olle"))

    private val home by lazy {
        runBlocking {
            elin.households.getHousehold(elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id)
        }
    }

    private fun placeId(name: String): String = home.places.first { it.name == name }.id

    private fun named(name: String, amount: Double, unit: String) = NewItem(name, amount = amount, unit = unit)

    private fun pantry(): Pantry = runBlocking { elin.pantry.getPantry(home.id) }

    private fun Pantry.thing(name: String): Thing? = things.find { it.name == name && it.removed == null }

    private fun Pantry.stock(name: String, place: String): Stock? = thing(name)?.stock?.find { it.placeId == placeId(place) }

    private fun Stock?.holds(amount: Double): Boolean = this?.amounts?.singleOrNull()?.amount == amount

    @Before
    fun startWithoutServer() = runBlocking { rule.activity.phone.leaveServer() }

    @After
    fun leave() {
        between.isCut = false
        startWithoutServer()
    }

    @Test
    fun looksAfterThePantry() = using {
        val rice = requireNotNull(pantry().thing("Grötris")).id
        runBlocking {
            olle.pantry.setStock(rice, SetStockInput(placeId("Skafferiet"), StockLevel.SOME, 300.0, "g"))
        }
        signIn(phoneLink())
        press(R.string.pantry)
        waitFor(R.string.where_is_it)
        waitFor("Kylskåpet")
        picture("pantry")
        press(R.string.by_thing)
        waitFor("Bakpulver")
        picture("pantry-by-thing")
        press(R.string.by_place)

        write(R.string.where_is_it, "rundkorn")
        press("Grötris")
        waitFor(heading and hasText("Källarhyllan"))
        picture("thing")
        changesRice()
        looksAtDetails()
    }

    private fun Hands.level(id: Int) = hasContentDescription("${say(R.string.how_much_in, "Skafferiet")}: ${say(id)}")

    private fun Hands.changesRice() {
        val empty = hasText(say(R.string.amount_if_known)) and !hasText("1 kg")
        val amount = hasText(say(R.string.amount_if_known)) and hasText("300 g")
        write(amount, "200 g")
        enter("200 g")
        waitUntil("the rice is counted") { pantry().stock("Grötris", "Skafferiet").holds(200.0) }
        runBlocking {
            val rice = requireNotNull(pantry().thing("Grötris")).id
            olle.pantry.setStock(rice, SetStockInput(placeId("Skafferiet"), StockLevel.SOME, 400.0, "g"))
        }
        waitFor(hasSetTextAction() and hasText("400 g"))
        press(level(R.string.level_plenty))
        waitUntil("there is plenty of rice") { pantry().stock("Grötris", "Skafferiet")?.level == StockLevel.PLENTY }
        press(level(R.string.level_out))
        waitUntil("the rice is out") { pantry().stock("Grötris", "Skafferiet")?.level == StockLevel.OUT }
        write(empty, "300 g")
        waitFor(level(R.string.level_some) and isSelected())
        enter("300 g")
        waitUntil("there is some rice again") { pantry().stock("Grötris", "Skafferiet").holds(300.0) }
    }

    private fun Hands.looksAtDetails() {
        press(R.string.name_and_more)
        waitFor(R.string.other_names)
        picture("thing-details")
        write(R.string.note, "Köp gärna ekologiskt")
        press(R.string.save)
        waitFor("Köp gärna ekologiskt")
        waitUntil("the note is saved") { pantry().thing("Grötris")?.note == "Köp gärna ekologiskt" }
        runBlocking { olle.pantry.updateThing(requireNotNull(pantry().thing("Grötris")).id, UpdateThingInput(note = "")) }
    }

    private fun top(name: String): Float =
        rule.onAllNodes(hasText(name) and hasClickAction()).onFirst().fetchSemanticsNode().boundsInRoot.top

    /** What Olle adds goes last until Elin adds something, which sorts them. */
    @Test
    fun keepsTheRowsInTheirPlaces() = using {
        val fridge = placeId("Kylskåpet")
        signIn(phoneLink())
        press(R.string.pantry)
        waitFor("Senap")
        val ajvar = NewThing("Ajvar", stock = listOf(NewStock(placeId = fridge, level = StockLevel.SOME)))
        runBlocking { olle.pantry.addThings(home.id, AddThingsInput(listOf(ajvar))) }
        scrollTo("Ajvar")
        scrollTo("Senap")
        assertTrue("the ajvar goes last", top("Ajvar") > top("Senap"))

        pressAction(R.string.add_to_pantry)
        write(R.string.what_is_it, "Aioli")
        press(hasContentDescription(say(R.string.place), substring = true) and hasAnyAncestor(isDialog()))
        press("Kylskåpet")
        confirm(R.string.add)
        waitUntil("the aioli is in the fridge") { pantry().stock("Aioli", "Kylskåpet") != null }
        scrollTo("Aioli")
        rule.waitUntil("they are sorted", SORTING) { top("Aioli") < top("Ajvar") && top("Ajvar") < top("Mjölk") }
        runBlocking { listOf("Ajvar", "Aioli").forEach { olle.pantry.removeThing(requireNotNull(pantry().thing(it)).id) } }
    }

    @Test
    fun countsWithoutConnection() = using {
        signIn(between.phoneLink)
        press(R.string.pantry)
        pressAction(R.string.count_place)
        waitFor(R.string.count_which)
        picture("count-which")
        press("Kylskåpet")
        waitFor("Senap")
        picture("count")

        between.isCut = true
        write(hasContentDescription(say(R.string.amount_of, "Ägg")), "5")
        enter("5")
        val out = say(R.string.level_out)
        press(hasContentDescription("Senap: $out"))
        write(R.string.more_things, "2 pkt ost")
        enter("2 pkt ost")
        waitFor(R.string.counted_now, "ost")
        waitFor(R.string.counted_of, 3, 5)
        press(R.string.done)
        waitFor(hasText(say(R.string.no_connection), substring = true))
        scrollTo("ost")
        picture("pantry-offline")

        between.isCut = false
        waitUntil("what was counted is sent") {
            val now = pantry()
            now.stock("ost", "Kylskåpet").holds(2.0) && now.stock("Ägg", "Kylskåpet").holds(5.0) &&
                now.stock("Senap", "Kylskåpet")?.level == StockLevel.OUT
        }
        putsBack()
    }

    /** The next look finds the same as this one. */
    private fun putsBack() = runBlocking {
        val now = pantry()
        olle.pantry.setStock(requireNotNull(now.thing("Senap")).id, SetStockInput(placeId("Kylskåpet"), StockLevel.SOME))
        olle.pantry.setStock(requireNotNull(now.thing("Ägg")).id, SetStockInput(placeId("Kylskåpet"), StockLevel.SOME, amount = 8.0))
        olle.pantry.removeThing(requireNotNull(now.thing("ost")).id)
    }

    @Test
    fun putsAwayTheShopping() = using {
        val name = "Storhandling"
        pantry().thing("Halloumi")?.let { runBlocking { olle.pantry.removeThing(it.id) } }
        val before = pantry().stock("Mandelmjöl", "Skafferiet")?.amounts?.single()?.amount ?: 0.0
        val list = runBlocking {
            val made = olle.lists.createList(CreateListInput(name, home.id)).list
            val asked = listOf(named("Mandelmjöl", 200.0, "g"), named("Halloumi", 2.0, "pkt"), NewItem("Diskmedel"))
            olle.items.addItems(made.id, AddItemsInput(asked))
            olle.lists.getList(made.id).items.forEach { olle.items.tickItem(made.id, it.id, TickItemInput()) }
            made
        }
        signIn(phoneLink())
        press(name)
        waitFor(R.string.all_in_cart)
        pressIcon(R.string.list_menu)
        waitFor(R.string.put_away_line)
        picture("list-menu-pantry")
        press(R.string.put_away_line)

        waitFor(hasContentDescription(say(R.string.where_to_put, "Halloumi"), substring = true))
        press(hasContentDescription(say(R.string.where_to_put, "Halloumi"), substring = true))
        press(hasText("Frysen", substring = true))
        write(hasContentDescription(say(R.string.amount_of, "Halloumi")), "3 pkt")
        picture("put-away")
        press(rule.activity.resources.getQuantityString(R.plurals.put_in, 2, 2))

        waitUntil("the shopping is in the pantry") {
            val now = pantry()
            now.stock("Halloumi", "Frysen").holds(3.0) && now.stock("Mandelmjöl", "Skafferiet").holds(before + 200)
        }
        waitFor(R.string.all_done)
        assertEquals(emptyList<String>(), pantry().thing("Diskmedel")?.stock?.map { it.placeId })

        runBlocking {
            olle.pantry.removeThing(requireNotNull(pantry().thing("Halloumi")).id)
            olle.lists.deleteList(list.id)
        }
    }

    @Test
    fun findsTheRightBox() = using {
        val list = runBlocking { olle.lists.createList(CreateListInput("Allt till lådorna", home.id)).list }
        signIn(phoneLink())
        press(R.string.pantry)
        press("Källaren")
        press("Grötris · Vetemjöl")
        waitFor("Vetemjöl")
        picture("pantry-spots")
        press(R.string.count_exactly, "A")
        press(R.string.next_to_count, "B")
        waitFor("Krossade tomater")
        picture("count-spot")
        press(R.string.done)

        write(R.string.where_is_it, "vetemjöl")
        putsOnList(list.id, list.name)
        press("Vetemjöl")
        press(hasContentDescription(say(R.string.where_in_it_is, "Källarhyllan", "Vetemjöl"), substring = true))
        waitFor(R.string.put_there)
        picture("where-in")
        press("B")
        waitUntil("the flour is in the other box") { pantry().stock("Vetemjöl", "Källarhyllan")?.spot == "B" }
        assertEquals(4.0, pantry().stock("Vetemjöl", "Källarhyllan")?.amounts?.single()?.amount)

        runBlocking {
            val flour = requireNotNull(pantry().thing("Vetemjöl")).id
            olle.pantry.setStock(flour, SetStockInput(placeId("Källarhyllan"), spot = "A"))
            olle.lists.deleteList(list.id)
        }
    }

    private fun Hands.putsOnList(listId: String, name: String) {
        pressIcon(R.string.add_thing_to, "Vetemjöl", name)
        waitUntil("the flour is on the list") { elin.lists.getList(listId).items.singleOrNull()?.name == "Vetemjöl" }
        picture("pantry-added")
        pressIcon(R.string.undo_adding, "Vetemjöl", name)
        waitUntil("the flour is off the list") { elin.lists.getList(listId).items.isEmpty() }
    }

    @Test
    fun startsAPantry() = using {
        signIn(phoneLink())
        press(heading and hasText("Ekbacken"))
        press("Sommarstugan")
        waitFor("Handla till stugan")
        press(R.string.pantry)
        waitFor(R.string.fill_it)
        picture("pantry-empty")
        press(R.string.fill_one)
        waitFor(R.string.what_is_it)
        picture("pantry-add")
        press(hasText(say(R.string.cancel)) and hasAnyAncestor(isDialog()))
        press(heading and hasText("Sommarstugan"))
        press("Ekbacken")
        waitFor("Kylskåpet")
    }

    @Test
    fun addsFromARecipe() = using {
        runBlocking { elin.recipes.listRecipeSources().sources.forEach { elin.recipes.disconnectRecipeSource(it.id) } }
        val list = runBlocking { olle.lists.createList(CreateListInput("Till gröten", home.id)).list }
        signIn(phoneLink())
        press("Till gröten")
        waitFor(R.string.list_empty)
        pressIcon(R.string.list_menu)
        press(R.string.add_from_recipe)
        waitFor(R.string.byggvir_nothing)
        picture("recipes-none")
        press(R.string.byggvir_connect)
        press("http://localhost:3001")
        picture("byggvir")
        val back = answerByggvir { press(R.string.byggvir_continue) }
        rule.activityRule.scenario.onActivity { it.startActivity(back) }
        waitFor(R.string.byggvir_answer_connected)
        waitFor(R.string.byggvir_connected)
        picture("byggvir-connected")

        goBack()
        waitFor("Glutenfria mandelscones")
        picture("recipes")
        write(R.string.recipe_find, "rundkorn")
        waitUntilGone("Glutenfria mandelscones")
        press(PORRIDGE)
        shops(list.id)
        runBlocking { olle.lists.deleteList(list.id) }
    }

    private fun Hands.shops(listId: String) {
        waitFor(R.string.recipe_short_ones)
        picture("recipe")
        pressIcon(R.string.recipe_more)
        waitFor("5 portioner")
        waitFor(R.string.recipe_short_ones)
        pressIcon(R.string.recipe_fewer)
        waitFor("4 portioner")
        waitFor(R.string.recipe_short_ones)

        press(hasContentDescription("${say(R.string.recipe_have_it)}: Kanelstång"))
        write(R.string.recipe_find_thing, "stänger")
        press(hasText("Kanelstänger") and hasAnyAncestor(isDialog()))
        waitUntil("the name is remembered") { "Kanelstång" in pantry().thing("Kanelstänger")?.otherNames.orEmpty() }
        val add = rule.activity.resources.getQuantityString(R.plurals.recipe_add, 1, 1)
        press(add)
        waitFor(rule.activity.resources.getQuantityString(R.plurals.recipe_added, 1, 1, "Till gröten"))
        picture("recipe-added")
        press(R.string.recipe_open_list)
        waitFor("Mjölk")
        val milk = runBlocking { elin.lists.getList(listId).items.single() }
        assertEquals(PORRIDGE, milk.parts.single().label)

        runBlocking {
            val sticks = requireNotNull(pantry().thing("Kanelstänger"))
            olle.pantry.updateThing(sticks.id, UpdateThingInput(otherNames = emptyList()))
        }
    }

    /** The browser goes to Byggvir, which leads to the server, which leads to a page with a button back to the app. */
    private fun Hands.answerByggvir(ask: () -> Unit): Intent {
        val asked = AtomicReference<String>()
        val browser = object : Instrumentation.ActivityMonitor() {
            override fun onStartActivity(intent: Intent): Instrumentation.ActivityResult? {
                val page = intent.dataString?.takeIf { it.startsWith("http") } ?: return null
                asked.set(page)

                return Instrumentation.ActivityResult(Activity.RESULT_OK, null)
            }
        }
        val phone = InstrumentationRegistry.getInstrumentation()
        phone.addMonitor(browser)
        ask()
        waitUntil("the browser is asked for") { asked.get() != null }
        phone.removeMonitor(browser)

        val byggvir = server.replace("3000", "3001")
        val answered = redirectFrom(asked.get().replace("http://localhost:3001", byggvir))
        val answer = redirectFrom(answered).substringAfter("/app/byggvir#")

        return Intent(Intent.ACTION_VIEW, "grotti://byggvir?address=${Uri.encode(server)}&$answer".toUri())
            .setPackage(BuildConfig.APPLICATION_ID)
    }

    private fun redirectFrom(address: String): String =
        toServer.newBuilder().followRedirects(false).build()
            .newCall(Request.Builder().url(address).build()).execute()
            .use { requireNotNull(it.header("Location")) { "$address answers ${it.code}" } }
            .let { if (it.startsWith("/")) "$server$it" else it }
}
