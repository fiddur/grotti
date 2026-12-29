package io.github.fiddur.grotti

import android.content.pm.ActivityInfo
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.CreateHouseholdInput
import io.github.fiddur.grotti.api.models.LeaveHouseholdInput
import io.github.fiddur.grotti.api.models.ListSummary
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val HOME = "Greta’s kitchen"
private const val WIDE = 600
private const val TURNING = 20_000L

/** Gun makes the first list in a new household. SettingsTest pauses Maja, who is then signed out. Runs against the server that the argument `server` names. */
@RunWith(AndroidJUnit4::class)
class NewListTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private val gun = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("gun"))
    private val homeId by lazy { runBlocking { gun.households.createHousehold(CreateHouseholdInput(HOME)).id } }

    private fun listNamed(name: String): ListSummary? =
        runBlocking { gun.lists.listLists().lists.find { it.name == name && it.deletedAt == null } }

    private val isTablet
        get() = rule.activity.resources.configuration.smallestScreenWidthDp >= WIDE

    private fun turn(way: Int, isTurned: (widthDp: Int) -> Boolean) {
        rule.runOnUiThread { rule.activity.requestedOrientation = way }
        rule.waitUntil("the phone is turned", TURNING) { isTurned(rule.activity.resources.configuration.screenWidthDp) }
    }

    @Before
    fun startWithoutServer() = runBlocking { rule.activity.phone.leaveServer() }

    @After
    fun leave() {
        runBlocking {
            gun.lists.listLists().lists.filter { it.householdId == null }.forEach { gun.lists.deleteList(it.id) }
            gun.households.leaveHousehold(homeId, LeaveHouseholdInput(andDelete = true))
        }
        startWithoutServer()
    }

    @Test
    fun namesTheFirstListAndChoosesWhoSeesIt() = with(Hands(rule)) {
        val everyone = say(R.string.everyone_in, HOME)
        val household = homeId
        val named = hasSetTextAction() and hasText("Boat things")
        signIn(phoneLink("gun"))
        press(heading and hasText("Ekbacken"))
        press(HOME)
        waitFor(R.string.what_to_buy)
        rule.onNodeWithText(everyone).assertIsSelected()
        rule.onNodeWithText(say(R.string.make_list)).assertIsNotEnabled()
        rule.onAllNodesWithText(say(R.string.new_list)).assertCountEquals(0)
        picture("no-lists")

        write(R.string.list_name, "Boat things")
        press(R.string.only_me)
        turn(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE) { it >= WIDE || isTablet }
        waitFor(named)
        rule.onNodeWithText(say(R.string.only_me)).assertIsSelected()
        turn(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT) { it < WIDE || isTablet }
        waitFor(named)
        rule.onNodeWithText(say(R.string.only_me)).assertIsSelected()
        waitFor(hasText(say(R.string.make_list)) and isEnabled())
        press(R.string.make_list)
        waitFor(R.string.list_empty)
        waitFor(heading and hasText("Boat things"))
        val made = requireNotNull(listNamed("Boat things"))
        assertEquals(null, made.householdId)

        goBack()
        waitFor(R.string.new_list)
        runBlocking { gun.lists.deleteList(made.id) }
        waitFor(R.string.what_to_buy)
        rule.onNodeWithText(everyone).assertIsSelected()
        rule.onAllNodes(named).assertCountEquals(0)

        press(hasText(say(R.string.pharmacy)) and hasClickAction())
        waitFor(R.string.list_empty)
        assertEquals(household, requireNotNull(listNamed(say(R.string.pharmacy))).householdId)
    }
}
