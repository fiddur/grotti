package io.github.fiddur.grotti

import android.content.Context.MODE_PRIVATE
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isOff
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.core.hostIn
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Runs against the server that the argument `server` names. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class FirstLookTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val picture = PictureOfFailure()

    private fun say(id: Int, vararg given: Any) = rule.activity.getString(id, *given)

    private val heading = SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)

    private fun waitFor(text: String) = rule.waitUntilExactlyOneExists(hasText(text), 20_000)

    private fun write(address: String) = rule.onNode(hasSetTextAction()).performTextReplacement(address)

    private fun press(id: Int) = rule.onNodeWithText(say(id)).performScrollTo().performSemanticsAction(SemanticsActions.OnClick)

    /** Also what has just moved, which a finger would miss. */
    private fun press(what: SemanticsMatcher) = rule.onNode(what).performSemanticsAction(SemanticsActions.OnClick)

    @Before
    fun startWithoutServer() = runBlocking { rule.activity.phone.leaveServer() }

    @Test
    fun connectsToTheServerAndLooksAround() {
        rule.onNodeWithText(say(R.string.connect_headline)).assertExists()
        shoot("connect")

        write("min egen server")
        press(R.string.sign_in)
        waitFor(say(R.string.not_an_address))

        write("localhost:9")
        press(R.string.sign_in)
        waitFor(say(R.string.no_answer, "localhost:9"))
        rule.waitUntil("the keyboard leaves what went wrong in view", 20_000) {
            rule.waitForIdle()
            rule.onNodeWithText(say(R.string.no_answer, "localhost:9")).fetchSemanticsNode().run { boundsInRoot.height >= size.height }
        }
        rule.waitForIdle()
        shoot("connect-no-answer")

        write(phoneLink())
        press(R.string.sign_in)
        waitFor("Veckohandling")
        waitFor(say(R.string.only_me))
        waitFor(say(R.string.new_list))
        rule.waitForIdle()
        shoot("lists")

        rule.onNodeWithText("Veckohandling").performScrollTo().performClick()
        waitFor("Dill")
        shoot("list")
        press(hasText(say(R.string.shop)))
        waitFor(say(R.string.done))
        ticksTheTopRowAndStaysThere()
        press(hasText(say(R.string.done)))
        waitFor(say(R.string.shop))
        rule.onNodeWithContentDescription(say(R.string.back)).performClick()
        waitFor("Veckohandling")

        rule.onNodeWithText(say(R.string.pantry)).performClick()
        waitFor(say(R.string.where_is_it))

        rule.onNodeWithContentDescription(say(R.string.your_account)).performClick()
        waitFor(say(R.string.this_phone))
        press(R.string.this_phone)
        rule.waitUntilNodeCount(hasText(BuildConfig.VERSION_NAME), 2, 20_000)
        waitFor(say(R.string.signed_in_as, "Elin Ek", hostIn(server)))
        shoot("this-phone")

        press(R.string.leave_server)
        waitFor(say(R.string.connect_headline))
    }

    private fun ticksTheTopRowAndStaysThere() {
        val rows = rule.onNode(hasScrollToIndexAction())
        rows.performScrollToIndex(0)
        val tick = hasContentDescription(say(R.string.tick_off, "Dill"), substring = true)
        rule.onNode(tick).assertIsOff()
        press(tick)
        rule.waitUntilExactlyOneExists(hasText("Gul lök"))
        rule.waitUntil(20_000) { rule.onAllNodes(tick and isOff()).fetchSemanticsNodes().isEmpty() }
        rule.onNodeWithText("Gul lök").assertIsDisplayed()

        rows.performScrollToNode(tick)
        rule.onNode(tick).assertIsOn()
        press(tick)
        rows.performScrollToIndex(0)
        rule.waitUntilExactlyOneExists(tick and isOff(), 20_000)
    }

    @Test
    fun remembersTheServer() {
        write(phoneLink())
        press(R.string.sign_in)
        rule.waitUntilExactlyOneExists(heading and hasText("Ekbacken"), 20_000)

        val saved = rule.activity.getSharedPreferences("phone", MODE_PRIVATE)
        assertEquals(server, saved.getString("server", null))

        rule.activityRule.scenario.recreate()
        rule.waitUntilExactlyOneExists(heading and hasText("Ekbacken"))
    }
}
