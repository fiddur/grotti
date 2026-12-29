package io.github.fiddur.grotti
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.SystemClock
import android.view.View
import android.view.inspector.WindowInspector
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.navigation.NavHostController
import io.github.fiddur.grotti.ui.*
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.*
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.*
import java.io.File

@OptIn(ExperimentalTestApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = GrottiApp::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class Mark80 {
    @get:Rule val rule = createAndroidComposeRule<MainActivity>()
    private val hands by lazy { Hands(rule) }
    private val nav: NavHostController get() = Held.navigation!!
    private val elin = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("elin"))
    private val olle = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("olle"))
    private var look = ""
    private fun frame(n: Int = 1) = repeat(n) { SystemClock.sleep(16); rule.mainClock.advanceTimeByFrame(); rule.waitForIdle() }
    private fun pass(ms: Long) { repeat((ms / 48).toInt()) { Thread.sleep(6); frame(3) } }
    private fun save(name: String) {
        val main = rule.activity.window.decorView
        val b = Bitmap.createBitmap(main.width, main.height, Bitmap.Config.ARGB_8888); val c = Canvas(b)
        main.draw(c)
        for (v in WindowInspector.getGlobalWindowViews()) if (v !== main && v.width > 0) {
            c.drawColor(0x66000000)
            val at = IntArray(2); v.getLocationOnScreen(at)
            c.save(); if (at[0] == 0 && at[1] == 0) c.translate((main.width - v.width) / 2f, (main.height - v.height) / 2f) else c.translate(at[0].toFloat(), at[1].toFloat()); v.draw(c); c.restore()
        }
        File("/tmp/shots/l80").run { mkdirs(); File(this, "$look-$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
        println("TRIED $look $name")
    }
    private fun nodes(what: SemanticsMatcher) = rule.onAllNodes(what)
    private fun await(what: SemanticsMatcher, ms: Int = 9000): Boolean { repeat(ms / 144) { if (nodes(what).fetchSemanticsNodes().isNotEmpty()) return true; pass(144) }; println("TRIED BAD $look never saw ${what.description}"); return false }
    private fun press(what: SemanticsMatcher) { if (await(what and hasClickAction())) nodes(what and hasClickAction()).onFirst().performSemanticsAction(SemanticsActions.OnClick); pass(700) }
    private fun s(id: Int, vararg a: Any) = hands.say(id, *a)
    private fun go(route: Any) { rule.runOnUiThread { nav.navigate(route) }; pass(2200) }
    private fun home() { rule.runOnUiThread { while (nav.currentBackStack.value.size > 2) nav.popBackStack() }; pass(900) }
    private fun row(name: String) = hasContentDescription(s(R.string.tick_off, name), substring = true)
    private fun part(name: String, act: () -> Unit) = runCatching(act).onFailure { println("TRIED BAD $look $name ${it.message?.take(200)?.replace('\n', ' ')}"); runCatching { save("bad-$name") } }
    /** Every text that does not get the room it needs. */
    private fun cut(name: String) = nodes(SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult)).fetchSemanticsNodes().forEach { n ->
        val r = mutableListOf<androidx.compose.ui.text.TextLayoutResult>(); n.config[SemanticsActions.GetTextLayoutResult].action?.invoke(r)
        r.firstOrNull()?.let { t -> if (t.lineCount > 3 || (0 until t.lineCount).any { t.isLineEllipsized(it) }) println("TRIED cut $look $name '${t.layoutInput.text}' in ${t.lineCount} lines ${t.size}") }
    }
    private fun shot(name: String) { save(name); cut(name) }

    private fun walk(look: String) {
        this.look = look
        rule.onNode(hasSetTextAction()).performTextReplacement(phoneLink("elin")); hands.press(R.string.sign_in); hands.waitFor("Veckohandling"); pass(2500)
        rule.mainClock.autoAdvance = false; pass(600)
        val house = runBlocking { elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id }
        val list = runBlocking {
            val l = elin.lists.createList(CreateListInput("Mark $look", house)).list
            elin.items.addItems(l.id, AddItemsInput(listOf(NewItem("Bananer", amount = 6.0, unit = "st"), NewItem("Gul lök", amount = 2.0, unit = "st"), NewItem("Lättmjölk"), NewItem("Laktosfri vispgrädde med lång hållbarhet", amount = 2.0, unit = "pkt"), NewItem("Rapsolja med smak av smör"))))
            l.id
        }
        go(OneList(list)); await(row("Bananer")); shot("mark-before")
        runBlocking { elin.lists.getList(list).items.filter { it.name != "Bananer" }.forEach { elin.items.putOffItem(list, it.id) } }
        pass(3000); shot("mark-after")
        nodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Text)).fetchSemanticsNodes().forEach { println("TRIED text ${it.config[SemanticsProperties.Text]} ${it.boundsInRoot}") }
        rule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Text), useUnmergedTree = true).fetchSemanticsNodes().forEach { println("TRIED raw ${it.config[SemanticsProperties.Text]} ${it.boundsInRoot} ${it.size}") }
        runBlocking { elin.lists.deleteList(list) }
    }
    @Test @Config(qualifiers = "w390dp-h844dp-notnight-320dpi") fun light() = walk("en-light")
    @Test @Config(qualifiers = "w390dp-h844dp-night-320dpi") fun dark() = walk("en-dark")
    @Test @Config(qualifiers = "sv-w320dp-h640dp-notnight-320dpi") fun smallLight() = walk("sv320-light")
    @Test @Config(qualifiers = "sv-w320dp-h640dp-night-320dpi") fun smallDark() = walk("sv320-dark")
    @Test @Config(qualifiers = "w900dp-h600dp-notnight-160dpi") fun wideLight() = walk("wide-light")
    @Test @Config(qualifiers = "w900dp-h600dp-night-160dpi") fun wideDark() = walk("wide-dark")
}
