package io.github.fiddur.grotti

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
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val NEWS = """{"releases":[{"version":"9.9.0","date":"2027-12-27","notes":[
    {"sv":"Koppla en lista till din lista hos ICA","en":"Link a list to your ICA list"},
    {"sv":"Kommentarer på saker i skafferiet","en":"Comments on things in the pantry"}]}]}"""

/** Runs against a made-up server from the future. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class UpdateNoticeTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    private val future = MockWebServer()

    private fun say(id: Int, vararg given: Any) = rule.activity.getString(id, *given)

    private fun waitFor(id: Int, vararg given: Any) =
        rule.waitUntilExactlyOneExists(hasText(say(id, *given)), 20_000)

    private fun press(id: Int) = rule.onNodeWithText(say(id)).performClick()

    private fun connect(oldestApp: String) {
        future.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = when (request.target) {
                "/api/version" -> json(
                    """{"version":"9.9.0","build":"abc","oldest_app":"$oldestApp","source_url":"https://example.org",
                       "android_app":{"size":12300000,"sha256":"${"a".repeat(64)}"}}""",
                )

                "/api/changelog" -> json(NEWS)

                else -> MockResponse.Builder().code(404).build()
            }

            private fun json(body: String) =
                MockResponse.Builder().addHeader("content-type", "application/json").body(body).build()
        }
        future.start()
        rule.onNode(hasSetTextAction()).performTextReplacement("http://localhost:${future.port}")
        press(R.string.connect)
    }

    @Before
    fun startWithoutServer() = rule.runOnUiThread { rule.activity.phone.leaveServer() }

    @After
    fun leave() {
        startWithoutServer()
        future.close()
    }

    @Test
    fun tellsOfAnUpdateAndAsksForPermissionTheFirstTime() {
        connect(oldestApp = "0.1.0")
        waitFor(R.string.update_ready)
        shoot("update-ready")

        press(R.string.update_app)
        waitFor(R.string.update_new_in, "9.9.0")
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

        rule.onNodeWithContentDescription(say(R.string.this_phone)).performClick()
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
