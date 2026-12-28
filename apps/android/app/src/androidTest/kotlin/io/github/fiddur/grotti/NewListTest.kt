package io.github.fiddur.grotti

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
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

private const val HOME = "Majas kök"

/** Maja makes the first list in a household of her own. Runs against the server that the argument `server` names. */
@RunWith(AndroidJUnit4::class)
class NewListTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private val maja = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("maja"))
    private val homeId by lazy { runBlocking { maja.households.createHousehold(CreateHouseholdInput(HOME)).id } }

    private fun listNamed(name: String): ListSummary? =
        runBlocking { maja.lists.listLists().lists.find { it.name == name && it.deletedAt == null } }

    @Before
    fun startWithoutServer() = runBlocking { rule.activity.phone.leaveServer() }

    @After
    fun leave() {
        runBlocking {
            maja.lists.listLists().lists.filter { it.householdId == null }.forEach { maja.lists.deleteList(it.id) }
            maja.households.leaveHousehold(homeId, LeaveHouseholdInput(andDelete = true))
        }
        startWithoutServer()
    }

    @Test
    fun namesTheFirstListAndChoosesWhoSeesIt() = with(Hands(rule)) {
        val everyone = say(R.string.everyone_in, HOME)
        val household = homeId
        signIn(phoneLink("maja"))
        press(heading and hasText("Ekbacken"))
        press(HOME)
        waitFor(R.string.no_lists)
        rule.onNodeWithText(everyone).assertIsSelected()
        rule.onNodeWithText(say(R.string.make_list)).assertIsNotEnabled()
        rule.onAllNodesWithText(say(R.string.new_list)).assertCountEquals(0)
        picture("no-lists")

        write(R.string.list_name, "Båtgrejer")
        press(R.string.only_me)
        press(R.string.make_list)
        waitFor(R.string.list_empty)
        waitFor(heading and hasText("Båtgrejer"))
        val made = requireNotNull(listNamed("Båtgrejer"))
        assertEquals(null, made.householdId)

        goBack()
        waitFor(R.string.new_list)
        runBlocking { maja.lists.deleteList(made.id) }
        waitFor(R.string.no_lists)
        rule.onNodeWithText(everyone).assertIsSelected()
        rule.onAllNodes(hasSetTextAction() and hasText("Båtgrejer")).assertCountEquals(0)

        press(hasText(say(R.string.pharmacy)) and hasClickAction())
        waitFor(R.string.list_empty)
        assertEquals(household, requireNotNull(listNamed(say(R.string.pharmacy))).householdId)
    }
}
