package io.github.fiddur.grotti

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val NEWS = """{"releases":[{"version":"9.9.0","date":"2027-12-27","notes":[
    {"sv":"Koppla en lista till din lista hos ICA","en":"Link a list to your ICA list"},
    {"sv":"Kommentarer på saker i skafferiet","en":"Comments on things in the pantry"}]},
    {"version":"9.8.0","date":"2027-11-27","notes":[
    {"sv":"Bilder på varor","en":"Pictures of things"}]},
    {"version":"0.0.1","date":"2026-11-27","notes":[
    {"sv":"Den första versionen","en":"The first version"}]}]}"""

/** Runs against a made-up server from the future. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class UpdateNoticeTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val picture = PictureOfFailure()

    @get:Rule(order = 2)
    val future = MadeUpServer()

    private fun say(id: Int, vararg given: Any) = rule.activity.getString(id, *given)

    private fun waitFor(id: Int, vararg given: Any) =
        rule.waitUntilExactlyOneExists(hasText(say(id, *given)), 20_000)

    private fun press(id: Int) = rule.onNodeWithText(say(id)).performClick()

    private fun connect(oldestApp: String) {
        val app = """{"size":12300000,"sha256":"${"a".repeat(64)}"}"""
        future.answer("/api/version", future.version("9.9.0", oldestApp, app))
        future.answer("/api/changelog", NEWS)
        rule.onNode(hasSetTextAction()).performTextReplacement(future.phoneLink)
        rule.onNodeWithText(say(R.string.sign_in)).performScrollTo().performSemanticsAction(SemanticsActions.OnClick)
    }

    @Before
    fun startWithoutServer() = runBlocking { rule.activity.phone.leaveServer() }

    @After
    fun leave() = startWithoutServer()

    @Test
    fun tellsOfAnUpdateAndAsksForPermissionTheFirstTime() {
        connect(oldestApp = "0.1.0")
        waitFor(R.string.update_ready)
        shoot("update-ready")

        press(R.string.update_app)
        waitFor(R.string.update_new_in, "9.9.0")
        waitFor(R.string.update_new_in, "9.8.0")
        rule.onAllNodesWithText(say(R.string.update_new_in, "0.0.1")).assertCountEquals(0)
        shoot("update")

        press(R.string.update_download)
        waitFor(R.string.allow_title)
        shoot("update-allow")

        press(R.string.not_now)
        waitFor(R.string.update_download)
        rule.onNodeWithContentDescription(say(R.string.back)).performClick()
        waitFor(R.string.update_ready)
        press(R.string.not_now)
        rule.onAllNodesWithText(say(R.string.update_ready)).assertCountEquals(0)

        rule.onNodeWithContentDescription(say(R.string.your_account)).performClick()
        waitFor(R.string.this_phone)
        press(R.string.this_phone)
        waitFor(R.string.update_app)
    }

    @Test
    fun keepsWorkingWhenItIsTooOld() {
        connect(oldestApp = "9.0.0")
        waitFor(R.string.update_needed)
        shoot("update-needed")
        rule.onAllNodesWithText(say(R.string.not_now)).assertCountEquals(0)

        press(R.string.pantry)
        rule.waitUntilExactlyOneExists(
            SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading) and hasText(say(R.string.pantry)),
        )
    }
}
