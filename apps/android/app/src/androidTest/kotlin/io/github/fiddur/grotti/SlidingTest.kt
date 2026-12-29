package io.github.fiddur.grotti

import androidx.activity.BackEventCompat
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.navigation.NavHostController
import androidx.navigation.compose.rememberNavController
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.ui.GrottiTheme
import io.github.fiddur.grotti.ui.SlidingPages
import io.github.fiddur.grotti.ui.colors
import io.github.fiddur.grotti.ui.page
import kotlinx.serialization.Serializable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@Serializable
object Under

@Serializable
object Over

private const val FEW = 6
private const val HALF = 10
private const val EARLY = 6
private const val ALL = 60

/** A page covers the one under it all the way, also while someone swipes back. */
@RunWith(AndroidJUnit4::class)
class SlidingTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    private lateinit var navigation: NavHostController
    private var page = Color.Unspecified
    private var pressed = 0
    private var pressedOver = 0

    @Before
    fun open() {
        rule.runOnUiThread {
            rule.activity.setContent {
                GrottiTheme {
                    page = colors.page
                    navigation = rememberNavController()
                    SlidingPages(navigation, Under) {
                        page<Under> { Box(Modifier.fillMaxSize().background(Color.Red).testTag("under").clickable { pressed++ }) }
                        page<Over> { Box(Modifier.fillMaxSize().testTag("over").clickable { pressedOver++ }) }
                    }
                }
            }
        }
        rule.waitForIdle()
        rule.mainClock.autoAdvance = false
    }

    private fun openOver() {
        rule.runOnUiThread { navigation.navigate(Over) }
        pass(HALF)
        assertOverSlides()
        pass(ALL)
        assertEquals(0f, left("over"), 1f)
    }

    /** What is drawn in a frame is what the next one starts from, so each has to be finished. */
    private fun pass(frames: Int) = repeat(frames) {
        rule.mainClock.advanceTimeByFrame()
        rule.waitForIdle()
    }

    private fun left(tag: String) = rule.onNodeWithTag(tag).getUnclippedBoundsInRoot().left.value

    private fun width() = rule.onRoot().getUnclippedBoundsInRoot().right.value

    private fun isGone(tag: String) = rule.onAllNodes(hasTestTag(tag)).fetchSemanticsNodes().isEmpty()

    /** The one under it stands still, and is seen to the left of the edge and nowhere else. */
    private fun assertOverSlides() {
        val edge = left("over") / width()
        assertTrue("the page is on its way, at $edge", edge in 0.05f..0.95f)
        assertEquals(0f, left("under"), 0f)
        val picture = rule.onRoot().captureToImage().toPixelMap()
        val seen = { at: Float -> picture[(picture.width * at).toInt(), picture.height / 2] }
        assertEquals(Color.Red, seen(edge - 0.03f))
        assertEquals(page, seen(edge + 0.03f))
        assertEquals(page, seen(0.99f))
    }

    private fun press(tag: String) = rule.onNodeWithTag(tag).performTouchInput {
        down(Offset(9f, 9f))
        up()
    }

    private fun swipe(progress: Float, edge: Int) = BackEventCompat(0f, 100f, progress, edge)

    private fun swipeTo(progress: Float, edge: Int) {
        val back = rule.activity.onBackPressedDispatcher
        rule.runOnUiThread { back.dispatchOnBackStarted(swipe(0f, edge)) }
        pass(FEW)
        rule.runOnUiThread { back.dispatchOnBackProgressed(swipe(progress, edge)) }
        pass(FEW)
    }

    @Test
    fun followsAFingerFromTheLeft() {
        openOver()
        swipeTo(0.4f, BackEventCompat.EDGE_LEFT)
        assertOverSlides()
        assertEquals(0.4f, left("over") / width(), 0.02f)
        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }
        pass(FEW)
        assertTrue("it goes on from where it was", left("over") / width() > 0.4f)
        pass(ALL)
        assertTrue(isGone("over"))
        press("under")
        pass(FEW)
        assertEquals(1, pressed)
    }

    @Test
    fun goesToTheRightAlsoFromTheRight() {
        openOver()
        swipeTo(0.4f, BackEventCompat.EDGE_RIGHT)
        assertOverSlides()
        assertEquals(0.4f, left("over") / width(), 0.02f)
        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.dispatchOnBackCancelled() }
        pass(ALL)
        assertEquals(0f, left("over"), 0f)
        assertTrue(isGone("under"))
        press("over")
        pass(FEW)
        assertEquals("the page can be used at once", 1, pressedOver)
    }

    @Test
    fun slidesWhenTheArrowIsPressed() {
        openOver()
        rule.runOnUiThread { navigation.popBackStack() }
        pass(HALF)
        assertOverSlides()
        pass(1)
        press("under")
        pass(ALL)
        assertTrue(isGone("over"))
        assertEquals("nothing is pressed while a page moves", 0, pressed)
    }

    @Test
    fun staysInPlaceWhenAnEarlySwipeIsRegretted() {
        rule.runOnUiThread { navigation.navigate(Over) }
        pass(EARLY)
        assertTrue("it still slides in", left("over") > 1f)
        swipeTo(0.1f, BackEventCompat.EDGE_LEFT)
        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.dispatchOnBackCancelled() }
        pass(ALL)
        assertEquals(0f, left("over"), 0f)
    }

    @Test
    fun goesBackOnlyOnceFromTheSecondPage() {
        openOver()
        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }
        pass(EARLY)
        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }
        pass(ALL)
        assertEquals(0f, left("under"), 0f)
        assertTrue(isGone("over"))
    }
}
