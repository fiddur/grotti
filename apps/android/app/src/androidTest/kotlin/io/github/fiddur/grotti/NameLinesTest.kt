package io.github.fiddur.grotti

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.models.Label
import io.github.fiddur.grotti.ui.GrottiTheme
import io.github.fiddur.grotti.ui.NameLines
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val NAME = "Rökt paprikapulver"
private const val AMOUNT = "2 pkt"

private val widths = 150..330 step 6

/** The emojis of labels stand beside the name or under it, and never make a row higher. */
@RunWith(AndroidJUnit4::class)
class NameLinesTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    private val labels = listOf(Label("now", "Needed now", "❗"), Label("found", "If found", "👀"))

    private fun tag(width: Int, count: Int, isTicked: Boolean) = "$width $count $isTicked"

    private fun bounds(what: SemanticsMatcher, tag: String) =
        rule.onNode(what and hasAnyAncestor(hasTestTag(tag)), useUnmergedTree = true).getUnclippedBoundsInRoot()

    private fun row(tag: String) = rule.onNode(hasTestTag(tag), useUnmergedTree = true).getUnclippedBoundsInRoot()

    @Before
    fun open() {
        rule.runOnUiThread {
            rule.activity.setContent {
                GrottiTheme {
                    Column(Modifier.verticalScroll(rememberScrollState())) {
                        for (width in widths) {
                            for (count in 0..labels.size) {
                                for (isTicked in listOf(false, true)) {
                                    Row(Modifier.width(width.dp).height(IntrinsicSize.Min).testTag(tag(width, count, isTicked))) {
                                        NameLines(Modifier.weight(1f), NAME, false, isTicked, labels.take(count), { Text(AMOUNT) }) {
                                            if (isTicked) Text("Olle, 11:25", maxLines = 1)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        rule.waitForIdle()
    }

    @Test
    fun makesNoRowHigher() {
        val beside = mutableSetOf<Boolean>()
        for (width in widths) {
            for (isTicked in listOf(false, true)) {
                val without = row(tag(width, 0, isTicked))
                for (count in 1..labels.size) {
                    val tag = tag(width, count, isTicked)
                    val row = row(tag)
                    assertEquals("$tag is as high", (without.bottom - without.top).value, (row.bottom - row.top).value, 0.5f)
                    val emojis = bounds(hasContentDescription(labels.take(count).joinToString { it.name }), tag)
                    val name = bounds(hasText(NAME), tag)
                    val amount = bounds(hasText(AMOUNT), tag)
                    val isBeside = emojis.top < name.bottom - 2.dp
                    beside += isBeside
                    assertTrue("$tag keeps its emojis within the row", emojis.top >= row.top && emojis.bottom <= row.bottom + 2.dp)
                    if (isBeside) assertTrue("$tag has room beside the amount", emojis.right <= amount.left)
                    if (isTicked && !isBeside) {
                        assertTrue("$tag says beside them who ticked it off", bounds(hasText("Olle, 11:25"), tag).left >= emojis.right)
                    }
                }
            }
        }
        assertEquals("Some are beside the name and some under it", setOf(true, false), beside)
    }
}
