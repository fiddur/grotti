package io.github.fiddur.grotti

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import androidx.activity.compose.setContent
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextReplacement
import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.fiddur.grotti.ui.GrottiScreens
import io.github.fiddur.grotti.ui.GrottiTheme
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.coroutines.CoroutineContext

private const val REFUSED = """{"error":"invalid_grant"}"""

/** Signs in on a made-up server, without the browser, since what it shows is the server's own page. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class SignInTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val picture = PictureOfFailure()

    @get:Rule(order = 2)
    val madeUp = MadeUpServer()

    @get:Rule(order = 3)
    val another = MadeUpServer()

    private val here get() = madeUp.address.removePrefix("http://")

    private val phone get() = rule.activity.phone

    private var cameWithServer: Phone? = null

    private fun say(id: Int, vararg given: Any) = rule.activity.getString(id, *given)

    private fun waitFor(id: Int, vararg given: Any) =
        rule.waitUntilExactlyOneExists(hasText(say(id, *given)), 20_000)

    private fun press(id: Int, vararg given: Any) =
        rule.onNodeWithText(say(id, *given)).performScrollTo().performSemanticsAction(SemanticsActions.OnClick)

    private fun signInByLink() {
        rule.onNode(hasSetTextAction()).performTextReplacement(madeUp.phoneLink)
        press(R.string.sign_in)
    }

    private fun open(link: String) = rule.activity.startActivity(Intent(Intent.ACTION_VIEW, link.toUri()))

    private fun comeBack(answer: String) = open("${Account.SIGNED_IN}?$answer")

    private fun openInApp(address: String) = open("grotti://connect?address=${Uri.encode(address)}")

    @Before
    fun startWithoutServer() = runBlocking { phone.leaveServer() }

    /** Also when a test has failed, or the next ones find someone signed in. */
    @After
    fun leave() = runBlocking {
        val used = cameWithServer ?: phone
        used.forgetWanted()
        used.leaveServer()
    }

    @Test
    fun aCodeThatHasBeenUsedCanBeFollowedByTheBrowser() {
        madeUp.answer("/oauth/token", REFUSED, status = 400)
        signInByLink()
        waitFor(R.string.sign_in_used_up)
        shoot("sign-in-used-up")
        madeUp.answer("/oauth/token", """{"access_token":"a","refresh_token":"r","expires_in":3600}""")

        val page = requireNotNull(phone.account.value).startSignIn().toUri()
        assertEquals(Account.SIGNED_IN, page.getQueryParameter("redirect_uri"))
        val state = page.getQueryParameter("state")

        comeBack("error=access_denied&state=$state&iss=${madeUp.address}")
        waitFor(R.string.sign_in_declined)

        val again = requireNotNull(phone.account.value).startSignIn().toUri().getQueryParameter("state")
        comeBack("code=code&state=$again&iss=${madeUp.address}")
        rule.waitUntil(20_000) { phone.account.value?.signIn?.value == SignIn.YES }
        rule.onNodeWithContentDescription(say(R.string.your_account)).performClick()
        press(R.string.this_phone)
        waitFor(R.string.signed_in_as, "Elin", madeUp.address.removePrefix("http://"))
    }

    @Test
    fun keepsWhatIsHereWhenTheServerEndsTheSignIn() {
        signInByLink()
        rule.waitUntil(20_000) { phone.account.value?.signIn?.value == SignIn.YES }

        madeUp.answer("/api/me", """{"error":"not_signed_in"}""", status = 401)
        madeUp.answer("/api/households", """{"error":"not_signed_in"}""", status = 401)
        madeUp.answer("/oauth/token", REFUSED, status = 400)
        runBlocking { phone.account.value?.sync?.catchUp() }

        waitFor(R.string.sign_in_again)
        shoot("sign-in-again")
    }

    /** As when "Open in the app" for another server is pressed just as the sign-in has been saved. */
    @Test
    fun leavesNobodySignedInWhenTheAttemptIsStopped() {
        val phone = phone
        val saved = rule.activity.getSharedPreferences("account", Context.MODE_PRIVATE)
        val attempt = Job()
        val stopsOnceSaved = object : CoroutineDispatcher() {
            override fun dispatch(context: CoroutineContext, block: Runnable) {
                if (saved.contains("access")) attempt.cancel()
                Dispatchers.Default.dispatch(context, block)
            }
        }
        runBlocking { launch(attempt + stopsOnceSaved) { phone.connectTo(madeUp.phoneLink) }.join() }

        assertTrue(attempt.isCancelled)
        assertNull(phone.server.value)
        assertFalse(saved.contains("access"))
        assertTrue("/oauth/revoke" in madeUp.asked)

        runBlocking { phone.comeBack("grotti://connect?address=${Uri.encode(madeUp.address)}") }
        waitFor(R.string.sign_in_text, here)
    }

    /** As when the browser has signed the person in while the other server was asked. */
    @Test
    fun staysWithTheServerThatSomeoneHasSignedInTo() {
        signInByLink()
        rule.waitUntil(20_000) { phone.account.value?.signIn?.value == SignIn.YES }

        assertEquals(Connecting.HasAnother, runBlocking { phone.connectTo(another.address, isFromPage = true) })
        assertEquals(madeUp.address, phone.server.value)
        assertEquals(SignIn.YES, phone.account.value?.signIn?.value)
    }

    @Test
    fun connectsToTheServerWhoseButtonWasPressed() {
        openInApp(madeUp.address)

        waitFor(R.string.sign_in_text, here)
        assertEquals(madeUp.address, phone.server.value)

        openInApp("https://other.invalid")
        waitFor(R.string.no_answer, "other.invalid")
        assertEquals(madeUp.address, phone.server.value)
    }

    @Test
    fun aButtonOnAPageComesBeforeAnAddressThatDoesNotAnswer() {
        rule.onNode(hasSetTextAction()).performTextReplacement("https://192.0.2.1")
        press(R.string.sign_in)
        openInApp(madeUp.address)

        waitFor(R.string.sign_in_text, here)
    }

    /** As when the app was downloaded from the server at [address]. The tests' own app comes from no server. */
    private fun openAsDownloadedFrom(address: String): Phone {
        val app = rule.activity.application as GrottiApp
        val phone = app.phoneFrom(address)
        cameWithServer = phone
        rule.runOnUiThread {
            rule.activity.viewModelStore.clear()
            rule.activity.setContent { GrottiTheme { GrottiScreens(phone, app.updater) } }
        }

        return phone
    }

    @Test
    fun signsInToTheServerThatTheAppCameFrom() {
        val phone = openAsDownloadedFrom(madeUp.address)
        waitFor(R.string.sign_in_text, here)
        rule.onNode(hasSetTextAction()).assertDoesNotExist()
        shoot("connect-known")

        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val toWeb = IntentFilter(Intent.ACTION_VIEW).apply { addDataScheme("http") }
        val browser = instrumentation.addMonitor(toWeb, null, true)
        press(R.string.sign_in)
        rule.waitUntil(20_000) { browser.hits == 1 }
        instrumentation.removeMonitor(browser)
        assertEquals(madeUp.address, phone.server.value)

        press(R.string.other_server)
        waitFor(R.string.back_to_server, here)
        assertNull(phone.server.value)
    }

    @Test
    fun choosesAnotherServerThanTheOneThatTheAppCameFrom() {
        val phone = openAsDownloadedFrom("https://other.invalid")
        press(R.string.sign_in)
        waitFor(R.string.no_answer, "other.invalid")

        press(R.string.other_server)
        waitFor(R.string.back_to_server, "other.invalid")
        rule.onNodeWithText(say(R.string.no_answer, "other.invalid")).assertDoesNotExist()
        shoot("connect-other")
        press(R.string.back_to_server, "other.invalid")
        waitFor(R.string.sign_in_text, "other.invalid")

        press(R.string.other_server)
        signInByLink()
        rule.waitUntil(20_000) { phone.server.value == madeUp.address }
        assertEquals(SignIn.YES, phone.account.value?.signIn?.value)

        runBlocking { phone.leaveServer() }
        waitFor(R.string.sign_in_text, "other.invalid")
    }

    @Test
    fun aButtonOnAPageComesBeforeTheServerThatTheAppCameFrom() {
        val phone = openAsDownloadedFrom(madeUp.address)
        waitFor(R.string.sign_in_text, here)

        runBlocking { phone.comeBack("grotti://connect?address=${Uri.encode("https://other.invalid")}") }
        waitFor(R.string.no_answer, "other.invalid")
        waitFor(R.string.back_to_server, here)

        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }
        waitFor(R.string.sign_in_text, here)
        rule.onNodeWithText(say(R.string.no_answer, "other.invalid")).assertDoesNotExist()
    }

    @Test
    fun asksToLeaveTheServerBeforeItConnectsToAnother() {
        signInByLink()
        rule.waitUntil(20_000) { phone.account.value?.signIn?.value == SignIn.YES }

        openInApp("https://other.invalid")
        waitFor(R.string.leave_server_first, "other.invalid", here)
        shoot("leave-server-first")
        assertEquals(madeUp.address, phone.server.value)

        press(R.string.leave_server)
        waitFor(R.string.no_answer, "other.invalid")
    }
}
