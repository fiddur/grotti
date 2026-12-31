package io.github.fiddur.grotti

import android.os.SystemClock
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.core.labelsIn
import io.github.fiddur.grotti.core.langNamed
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val LIST = "Söndagshandling"
private const val BUNS = "Kanelbullar"
private const val COFFEE = "Bryggkaffe"
private const val MARMALADE = "Apelsinmarmelad"
private const val TEA = "Örtte"
private const val WAIT = 30_000L

/** Longer than it takes until a row that is ticked off leaves its place. */
private const val LONG_AFTER = 5_000L

/** Sees to several things at once at home, where a tap only selects. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class SelectTest {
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
            val list = elin.lists.createList(CreateListInput(LIST, home)).list
            elin.items.addItems(list.id, AddItemsInput(listOf(BUNS, COFFEE, MARMALADE, TEA).map { NewItem(it) }))
            list.id
        }
    }

    private suspend fun items(): List<Item> = elin.lists.getList(listId).items

    private suspend fun item(name: String): Item = items().first { it.name == name }

    private suspend fun labelsOf(name: String): Int = item(name).labelIds.orEmpty().size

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

    private fun Hands.topOf(name: String): Float = rule.onNode(box(name)).fetchSemanticsNode().boundsInRoot.top

    private fun Hands.select(vararg names: String) {
        names.forEach { press(box(it)) }
        waitFor(R.string.label_it)
        SystemClock.sleep(JUST_LONGER)
    }

    @Test
    fun seesToSeveralAtOnce(): Unit = with(hands) {
        val labels = runBlocking { elin.lists.getList(listId) }.labels.orEmpty()
        val label = labelsIn(langNamed(say(R.string.language_tag)), labels).first().name
        signIn(phoneLink())
        press(LIST)
        waitFor(box(TEA))
        val tea = topOf(TEA)

        select(COFFEE, TEA)
        SystemClock.sleep(LONG_AFTER)
        rule.waitForIdle()
        rule.onNode(box(COFFEE)).assertIsOn()
        rule.onNode(box(BUNS)).assertIsOff()
        assertEquals(tea, topOf(TEA))
        assertEquals("Selecting is not ticking", 0, runBlocking { items() }.count { it.ticks.isNotEmpty() })
        picture("list-selected")

        press(R.string.label_it)
        waitFor(rule.activity.resources.getQuantityString(R.plurals.label_things, 2, 2))
        SystemClock.sleep(JUST_LONGER)
        picture("list-label")
        press(hasText(label) and isToggleable())
        waitFor(R.string.shop)
        waitUntil("both have the label") { labelsOf(COFFEE) == 1 && labelsOf(TEA) == 1 && labelsOf(BUNS) == 0 }
        rule.onNode(box(COFFEE)).assertIsOff()
        waitFor(hasText(COFFEE) and hasContentDescription(label, substring = true))
        assertEquals("Labels make no row higher", tea, topOf(TEA))
        picture("list-labelled")

        removesAndRegrets()
        regretsAfterAnotherPage()
        putsBack()
        putsAway()
    }

    private fun Hands.removesAndRegrets() {
        select(BUNS, MARMALADE)
        press(R.string.remove)
        waitFor(rule.activity.resources.getQuantityString(R.plurals.things_removed, 2, 2))
        rule.waitUntilDoesNotExist(box(BUNS), WAIT)
        waitUntil("both are gone") { items().map { it.name }.toSet() == setOf(COFFEE, TEA) }
        picture("list-removed")
        press(R.string.undo_remove)
        waitFor(box(BUNS))
        waitFor(box(MARMALADE))
        waitUntil("both are back") { items().size == 4 }
    }

    private fun Hands.regretsAfterAnotherPage() {
        SystemClock.sleep(JUST_LONGER)
        select(BUNS)
        press(R.string.remove)
        waitFor(say(R.string.thing_removed, BUNS))
        SystemClock.sleep(JUST_LONGER)
        press(tells(TEA) and !isToggleable())
        waitFor(R.string.labels)
        goBack()
        waitFor(R.string.undo_remove)
        SystemClock.sleep(JUST_LONGER)
        press(R.string.undo_remove)
        waitFor(box(BUNS))
        waitUntil("the buns are back") { items().size == 4 }
    }

    private fun Hands.putsBack() {
        runBlocking { olle.items.tickItem(listId, item(BUNS).id) }
        waitFor(R.string.ticked_off_count, 1)
        SystemClock.sleep(JUST_LONGER)
        select(BUNS)
        press(R.string.put_back)
        waitUntilGone(say(R.string.ticked_off_count, 1))
        waitUntil("the buns are not ticked off") { item(BUNS).ticks.isEmpty() }
    }

    private fun Hands.putsAway() {
        SystemClock.sleep(JUST_LONGER)
        select(MARMALADE)
        pressIcon(R.string.put_away)
        waitFor(MARMALADE)
        rule.onNode(hasText(TEA)).assertDoesNotExist()
        rule.onNode(hasText(say(R.string.just_clear))).assertDoesNotExist()
        SystemClock.sleep(JUST_LONGER)
        picture("put-away-selected")
        goBack()
        waitFor(box(TEA))
        rule.onNode(box(MARMALADE)).assertIsOn()
    }
}
