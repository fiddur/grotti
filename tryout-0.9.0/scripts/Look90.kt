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
class Look90 {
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
        File("/tmp/shots/l90").run { mkdirs(); File(this, "$look-$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
        println("TRIED $look $name")
    }
    private fun nodes(what: SemanticsMatcher) = rule.onAllNodes(what)
    private fun await(what: SemanticsMatcher, ms: Int = 9000): Boolean { repeat(ms / 144) { if (nodes(what).fetchSemanticsNodes().isNotEmpty()) return true; pass(144) }; println("TRIED BAD $look never saw ${what.description}"); return false }
    private fun press(what: SemanticsMatcher) { if (await(what and hasClickAction())) nodes(what and hasClickAction()).onFirst().performSemanticsAction(SemanticsActions.OnClick); pass(700) }
    private fun s(id: Int, vararg a: Any) = hands.say(id, *a)
    private fun go(route: Any) { rule.runOnUiThread { nav.navigate(route) }; pass(2200) }
    private fun home() { rule.runOnUiThread { while (nav.currentBackStack.value.size > 2) nav.popBackStack() }; pass(900) }
    private fun box(name: String) = hasContentDescription(s(R.string.select_item, name))
    private fun top(name: String) = nodes(box(name)).fetchSemanticsNodes().firstOrNull()?.positionInRoot?.y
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
        val h = runBlocking { elin.households.getHousehold(house) }
        val names = List(24) { "Sak ${'a' + it}" } + listOf("Laktosfri vispgrädde med lång hållbarhet", "Handskar")
        val list = runBlocking {
            val l = elin.lists.createList(CreateListInput("Prov $look", house)).list
            names.forEachIndexed { i, n -> elin.items.addItems(l.id, AddItemsInput(listOf(NewItem(n, amount = (i + 1).toDouble(), unit = "st", sectionId = h.sections[i % h.sections.size].id)))) }
            l.id
        }
        fun item(n: String) = runBlocking { elin.lists.getList(list).items.first { it.name == n } }
        val label = runBlocking { elin.lists.getList(list).labels.orEmpty() }
        fun shown(i: Int) = if (look.startsWith("sv")) listOf("Behövs nu", "Om det finns")[i] else listOf("Needed now", "If found")[i]
        fun down(times: Int) { repeat(times) { nodes(hasScrollToNodeAction()).onFirst().performTouchInput { down(center); repeat(12) { moveBy(androidx.compose.ui.geometry.Offset(0f, -height / 40f)); advanceEventTime(16) }; up() }; pass(700) } }
        fun held(what: String, at: String, act: () -> Unit) { val a = top(at); act(); pass(1200); println("TRIED $look place after $what: $a to ${top(at)}") }
        part("select") {
            go(OneList(list)); await(box("Sak a")); shot("home")
            press(box("Laktosfri vispgrädde med lång hållbarhet") or box("Sak c")); down(1); pass(800)
            val seen = names.filter { top(it)?.let { y -> y > 300 } == true }; println("TRIED $look in view $seen")
            val (x, y) = seen[1] to seen[2]; val still = seen[0]
            press(box(x)); press(box(y)); pass(800); shot("selected")
            held("the cross", still) { press(hasContentDescription(s(R.string.select_none))) }
            press(box(x)); press(box(y)); pass(800); press(hasText(s(R.string.label_it))); pass(800); shot("sheet")
            held("a label", still) { press(hasText(shown(0))) }; shot("labelled")
            println("TRIED $look labels ${item(x).labelIds} ${item(y).labelIds}")
            press(box(x)); press(box(still)); pass(800); press(hasText(s(R.string.label_it))); pass(800); shot("sheet-mixed")
            press(hasText(shown(0))); pass(800)
            runBlocking { olle.items.tickItem(list, item(y).id) }; pass(1500); shot("ticked-by-olle"); pass(5000)
            press(box(x)); pass(800); held("Remove", still) { press(hasText(s(R.string.remove))) }; shot("removed")
            held("Undo", still) { press(hasText(s(R.string.undo_remove))) }
            down(6); press(box(y)); pass(900); shot("ticked-selected"); held("Put back", "Sak x") { press(hasText(s(R.string.put_back))) }
            println("TRIED $look ticks ${item(y).ticks.size}")
        }
        part("away") { press(box("Sak x") or box("Sak w") or box("Handskar")); pass(900); press(hasContentDescription(s(R.string.put_away))); pass(1500); shot("put-away"); rule.runOnUiThread { nav.popBackStack() }; pass(1200); shot("back-from-pantry"); press(hasContentDescription(s(R.string.select_none))) }
        part("item") { go(OneItem(list, item("Sak d").id)); shot("item"); press(hasText(shown(1))); pass(900); shot("item-labelled"); println("TRIED $look item ${item("Sak d").labelIds}"); rule.runOnUiThread { nav.popBackStack() }; pass(900) }
        home()
        part("labels") { go(SettingsPage.Labels(house)); shot("labels"); go(SettingsPage.OneLabel(house, label[1].id)); shot("label"); rule.runOnUiThread { nav.popBackStack() }; pass(700); go(SettingsPage.OneLabel(house)); shot("label-new") }
        home()
        runBlocking { elin.lists.deleteList(list) }
        println("TRIED $look done")
    }
    @Test @Config(qualifiers = "w390dp-h844dp-notnight-320dpi") fun light() = walk("en-light")
    @Test @Config(qualifiers = "w390dp-h844dp-night-320dpi") fun dark() = walk("en-dark")
    @Test @Config(qualifiers = "sv-w320dp-h640dp-notnight-320dpi") fun smallLight() = walk("sv320-light")
    @Test @Config(qualifiers = "sv-w320dp-h640dp-night-320dpi") fun smallDark() = walk("sv320-dark")
    @Test @Config(qualifiers = "w900dp-h600dp-notnight-160dpi") fun wideLight() = walk("wide-light")
    @Test @Config(qualifiers = "w900dp-h600dp-night-160dpi") fun wideDark() = walk("wide-dark")
}
