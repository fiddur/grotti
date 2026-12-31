package io.github.fiddur.grotti

import android.os.SystemClock
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextReplacement
import kotlinx.coroutines.runBlocking

private const val WAIT = 30_000L

/** A finger on what has just moved or changed does nothing. */
const val JUST_LONGER = 700L

val heading = SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)

/** Uses the app as a person does, by what it says. */
@OptIn(ExperimentalTestApi::class)
class Hands(private val rule: AndroidComposeTestRule<*, MainActivity>) {
    fun say(id: Int, vararg given: Any): String = rule.activity.getString(id, *given)

    fun waitFor(what: SemanticsMatcher) = rule.waitUntilAtLeastOneExists(what, WAIT)

    fun waitFor(text: String) = waitFor(hasText(text))

    fun waitFor(id: Int, vararg given: Any) = waitFor(say(id, *given))

    fun waitUntilGone(text: String) = rule.waitUntilDoesNotExist(hasText(text), WAIT)

    fun waitUntil(what: String, isSo: suspend () -> Boolean) = rule.waitUntil(what, WAIT) { runBlocking { isSo() } }

    fun press(what: SemanticsMatcher) {
        waitFor(what and hasClickAction())
        rule.onAllNodes(what and hasClickAction()).onFirst().performSemanticsAction(SemanticsActions.OnClick)
    }

    fun press(text: String) = press(hasText(text))

    fun press(id: Int, vararg given: Any) = press(say(id, *given))

    fun pressIcon(id: Int, vararg given: Any) = press(hasContentDescription(say(id, *given)))

    /** What is an icon on a phone and has its text beside it on a wide screen. */
    fun pressAction(id: Int) = press(hasText(say(id)) or hasContentDescription(say(id)))

    fun confirm(id: Int) = press(hasText(say(id)) and hasAnyAncestor(isDialog()))

    fun goBack() = pressIcon(R.string.back)

    /** Only what is near the screen exists in a long list, and the page may still be reading what is in it. */
    fun scrollTo(what: SemanticsMatcher) =
        rule.waitUntil("a list has a row with ${what.description}", WAIT) {
            try {
                rule.onAllNodes(hasScrollToNodeAction()).onFirst().performScrollToNode(what)
                true
            } catch (_: AssertionError) {
                false
            }
        }

    fun scrollTo(text: String) = scrollTo(hasText(text))

    /** At home, where it only selects. */
    fun box(name: String) = hasContentDescription(say(R.string.select_item, name))

    /** While someone shops, when all of the row ticks it off. */
    fun row(name: String) = hasContentDescription(say(R.string.tick_off, name), substring = true)

    /** What is short on a phone is said in full. */
    fun tells(text: String) = hasText(text, substring = true) or hasContentDescription(text, substring = true)

    fun shop() {
        press(R.string.shop)
        waitFor(R.string.done)
        SystemClock.sleep(JUST_LONGER)
    }

    fun write(field: SemanticsMatcher, text: String) {
        val wanted = field and hasSetTextAction()
        waitFor(wanted)
        rule.onAllNodes(wanted).onFirst().performTextReplacement(text)
    }

    fun write(field: Int, text: String) = write(hasText(say(field)), text)

    fun enter(text: String) = rule.onNode(hasSetTextAction() and hasText(text)).performImeAction()

    /** What was done has to be drawn first, since the test decides when that happens. */
    fun picture(name: String) {
        rule.waitForIdle()
        shoot(name)
    }

    fun signIn(link: String) {
        rule.onNode(hasSetTextAction()).performTextReplacement(link)
        press(R.string.sign_in)
        waitFor("Veckohandling")
    }
}
