package io.github.fiddur.grotti

import android.os.SystemClock
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isOff
import androidx.compose.ui.test.isOn
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.UpdateItemInput
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val LIST = "Lördagshandling"
private const val MILK = "Lättmjölk"
private const val CREAM = "Grädde"
private const val BREAD = "Tunnbröd"
private const val SALT = "Flingsalt"
private const val CHEESE = "Getost"
private const val OIL = "Rapsolja med smak av smör"
private const val RICE = "Rundkornigt ris"
private const val PORRIDGE = "Risgrynsgröt i slökokare"
private const val STEW = "Kycklinggryta med ris"
private const val WAIT = 30_000L
private const val JUST_LONGER = 700L

/** Shops as Elin, while Olle ticks and shops from elsewhere. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class TripTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private val hands = Hands(rule)
    private val elin = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("cookie"))
    private val olle = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("olle"))

    private val listId by lazy {
        runBlocking {
            val home = elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id
            val sections = elin.households.getHousehold(home).sections
            val list = elin.lists.createList(CreateListInput(LIST, home)).list
            val things = listOf(BREAD to 1, CREAM to 0, MILK to 0, SALT to 1)
            things.forEach { (name, at) ->
                elin.items.addItems(list.id, AddItemsInput(listOf(NewItem(name, sectionId = sections[at].id))))
            }
            list.id
        }
    }

    private suspend fun item(name: String): Item = elin.lists.getList(listId).items.first { it.name == name }

    private fun leave() = runBlocking { rule.activity.phone.leaveServer() }

    @Before
    fun start() {
        listId
        leave()
    }

    @After
    fun putBack() {
        leave()
        runBlocking { elin.lists.deleteList(listId) }
    }

    /** While someone shops, all of the row is the tick. */
    private fun Hands.row(name: String) = hasContentDescription(say(R.string.tick_off, name), substring = true)

    private fun Hands.topOf(name: String): Float = rule.onNode(row(name)).fetchSemanticsNode().boundsInRoot.top

    private fun Hands.order(): List<String> = listOf(BREAD, CREAM, MILK, SALT).sortedBy { topOf(it) }

    @Test
    fun shops() = with(hands) {
        signIn(phoneLink())
        press(LIST)
        waitFor(row(SALT))
        assertEquals(listOf(SALT, CREAM, MILK, BREAD), order())
        picture("list-planned")

        press(R.string.shop)
        waitFor(R.string.shopping_hint)
        assertEquals(listOf(CREAM, MILK, BREAD, SALT), order())
        waitUntil("others see who shops") { olle.lists.getList(listId).list.shopping.orEmpty().any { it.name == "Elin Ek" } }
        pressIcon(R.string.close)
        waitUntilGone(say(R.string.shopping_hint))

        leavesTheMilk()
        opensByHolding()
        isDone()
        shopsAgain()
    }

    @Test
    fun keepsItsPlacesWhenOthersChangeThem() = with(hands) {
        startsToShop()
        press(row(BREAD))
        waitFor(row(BREAD) and isOn())
        press(R.string.done)
        val card = rule.activity.resources.getQuantityString(R.plurals.things_in_cart, 1, 1)
        waitFor(card)
        SystemClock.sleep(JUST_LONGER)
        val cream = topOf(CREAM)
        runBlocking { elin.items.putOffItem(listId, item(SALT).id) }
        waitFor(R.string.next_time)
        assertEquals(cream, topOf(CREAM))
        runBlocking { elin.items.untickItem(listId, item(BREAD).id) }
        waitFor(row(BREAD) and isOff())
        assertEquals(cream, topOf(CREAM))
        rule.onNode(hasText(card)).assertExists()
        waitUntilGone(card)

        SystemClock.sleep(JUST_LONGER)
        press(R.string.shop)
        waitFor(R.string.done)
        SystemClock.sleep(JUST_LONGER)
        rule.onNode(row(MILK)).performTouchInput { longClick() }
        waitFor(R.string.get_next_time)
        val button = rule.onNode(hasText(say(R.string.get_next_time))).fetchSemanticsNode().boundsInRoot
        runBlocking { olle.items.putOffItem(listId, item(MILK).id) }
        waitFor(R.string.get_now)
        assertEquals(button, rule.onNode(hasText(say(R.string.get_now))).fetchSemanticsNode().boundsInRoot)
        val section = rule.onNode(hasText(say(R.string.section))).fetchSemanticsNode().boundsInRoot
        runBlocking { olle.items.tickItem(listId, item(MILK).id) }
        waitFor(hasText("Olle Ek", substring = true) and hasText(say(R.string.ticked_by, "Olle Ek", "").trim(), substring = true))
        assertEquals(section, rule.onNode(hasText(say(R.string.section))).fetchSemanticsNode().boundsInRoot)
    }

    /** A list with something in the cart only has links beside it until someone has shopped from it. */
    @Test
    fun hasNoCardWhenItIsOpened() = with(hands) {
        runBlocking { olle.items.tickItem(listId, item(BREAD).id) }
        signIn(phoneLink())
        press(LIST)
        waitFor(R.string.in_the_cart_count, 1)
        waitFor(hasText(say(R.string.clear)))
        val card = rule.activity.resources.getQuantityString(R.plurals.things_in_cart, 1, 1)
        rule.onNode(hasText(card)).assertDoesNotExist()
    }

    /** What has just been ticked goes to the cart when the list goes to what was added, and must not stop it on its way. */
    @Test
    fun showsWhatIsAddedWhileATickedRowWaits(): Unit = with(hands) {
        startsToShop()
        val section = runBlocking { item(SALT) }.sectionId
        val many = (10..39).map { NewItem("$SALT $it", sectionId = section) }
        runBlocking { olle.items.addItems(listId, AddItemsInput(many)) }
        waitFor(rule.activity.resources.getQuantityString(R.plurals.added_while_shopping_many, 30, 30))
        pressIcon(R.string.close)
        SystemClock.sleep(JUST_LONGER)
        val last = "Örtsalt"
        runBlocking { olle.items.addItems(listId, AddItemsInput(listOf(NewItem(last, sectionId = section)))) }
        waitFor(R.string.added_while_shopping, "Olle Ek", last)
        SystemClock.sleep(JUST_LONGER)
        rule.onNode(row(last)).assertDoesNotExist()
        press(row(CREAM))
        waitFor(row(CREAM) and isOn())
        press(R.string.show_added)
        waitUntil("the row that was added is in sight") { rule.onAllNodes(row(last)).fetchSemanticsNodes().isNotEmpty() }
        rule.onNode(row(last)).assertIsDisplayed()
    }

    @Test
    fun tellsWhatOthersAdd() = with(hands) {
        startsToShop()
        runBlocking { olle.items.addItems(listId, AddItemsInput(listOf(NewItem(CHEESE)))) }
        waitFor(R.string.added_while_shopping, "Olle Ek", CHEESE)
        SystemClock.sleep(JUST_LONGER)
        picture("shopping-added")

        press(R.string.show_added)
        waitFor(row(CHEESE))
        waitFor(R.string.section_count, say(R.string.no_section), 1)
        waitUntilGone(say(R.string.added_while_shopping, "Olle Ek", CHEESE))
        assertTrue(topOf(CHEESE) < topOf(CREAM))

        SystemClock.sleep(JUST_LONGER)
        rule.onNode(row(CHEESE)).performTouchInput { longClick() }
        waitFor(R.string.set_section)
        val merge = rule.onNode(hasText(say(R.string.merge))).fetchSemanticsNode().boundsInRoot
        runBlocking { olle.items.updateItem(listId, item(CHEESE).id, UpdateItemInput(sectionId = item(CREAM).sectionId)) }
        waitFor(R.string.section)
        assertEquals(merge, rule.onNode(hasText(say(R.string.merge))).fetchSemanticsNode().boundsInRoot)
    }

    @Test
    fun tellsAtHomeWhatIsForNextTime(): Unit = with(hands) {
        runBlocking {
            val things = listOf(NewItem(OIL, amount = 2.0, unit = "dl")) + listOf(PORRIDGE, STEW).map { NewItem(RICE, recipeName = it) }
            elin.items.addItems(listId, AddItemsInput(things))
        }
        signIn(phoneLink())
        press(LIST)
        waitFor(row(OIL))
        runBlocking { listOf(OIL, RICE).forEach { olle.items.putOffItem(listId, item(it).id) } }
        val marks = rule.onAllNodes(hasText(say(R.string.next_time)), useUnmergedTree = true)
        rule.waitUntil("both have the mark", WAIT) { marks.fetchSemanticsNodes().size == 2 }
        listOf(OIL, "2 dl", RICE, PORRIDGE, STEW).forEach {
            rule.onNode(hasText(it), useUnmergedTree = true).assertIsDisplayed()
        }
        repeat(2) { marks[it].assertIsDisplayed() }
        picture("list-next-time")
    }

    private fun Hands.startsToShop() {
        signIn(phoneLink())
        press(LIST)
        waitFor(row(SALT))
        press(R.string.shop)
        waitFor(R.string.shopping_hint)
        pressIcon(R.string.close)
        waitUntilGone(say(R.string.shopping_hint))
        SystemClock.sleep(JUST_LONGER)
    }

    private fun Hands.leavesTheMilk() {
        val bread = topOf(BREAD)
        press(row(CREAM))
        waitFor(row(CREAM) and isOn())
        pressIcon(R.string.next_time_named, MILK)
        waitFor(hasContentDescription(say(R.string.next_time_undo_named, MILK)))
        waitFor(R.string.next_time)
        assertEquals(bread, topOf(BREAD))
        picture("shopping")
        waitUntil("the milk waits on the server") { item(MILK).nextTime.orEmpty().size == 1 }

        waitFor(R.string.next_time_count, 1)
        waitFor(R.string.in_the_cart_count, 1)
        press(R.string.next_time_count, 1)
        waitFor(hasContentDescription(say(R.string.get_now_named, MILK)))
        picture("shopping-next-time")
    }

    /** A finger on what has just moved does nothing. */
    private fun Hands.opensByHolding() {
        SystemClock.sleep(JUST_LONGER)
        rule.onNode(row(SALT)).performTouchInput { longClick() }
        waitFor(R.string.get_next_time)
        picture("item-shopping")
        press(R.string.tick_it_off)
        waitFor(R.string.in_the_cart_count, 2)

        runBlocking { olle.items.tickItem(listId, item(BREAD).id) }
        waitFor(R.string.nothing_left)
        picture("shopping-nothing-left")
    }

    private fun Hands.isDone() {
        press(R.string.done)
        waitFor(rule.activity.resources.getQuantityString(R.plurals.things_in_cart, 3, 3))
        waitFor(rule.activity.resources.getQuantityString(R.plurals.things_for_next_time, 1, 1))
        picture("shopping-done")
        press(R.string.clear)
        confirm(R.string.clear)
        waitUntilGone(BREAD)
        waitFor(R.string.next_time)
        waitUntil("only the milk is left") { elin.lists.getList(listId).items.map { it.name } == listOf(MILK) }
    }

    private fun Hands.shopsAgain() {
        runBlocking { olle.lists.startShopping(listId) }
        waitFor(R.string.is_shopping, "Olle Ek")
        rule.waitUntilDoesNotExist(hasText(say(R.string.next_time)), WAIT)
        press(R.string.shop)
        waitFor(R.string.shopping_too, "Olle Ek")
        waitFor(hasContentDescription(say(R.string.next_time_named, MILK)))
        SystemClock.sleep(JUST_LONGER)
        press(R.string.done)
        waitFor(R.string.shop)
    }
}
