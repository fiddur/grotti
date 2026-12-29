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
class Look80 {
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
        val h = runBlocking { elin.households.getHousehold(house) }
        val list = runBlocking {
            val l = elin.lists.createList(CreateListInput("Prov $look", house)).list
            val things = listOf("Äpplen" to 0, "Gul lök" to 0, "Mjölk" to 1, "Vispgrädde" to 1, "Mandelmjöl" to 2, "Vaniljpulver" to 2, "Diskmedel" to 3, "Toalettpapper" to 3)
            things.forEachIndexed { i, (n, at) -> elin.items.addItems(l.id, AddItemsInput(listOf(NewItem(n, amount = (i + 1).toDouble(), unit = "st", sectionId = h.sections[at.coerceAtMost(h.sections.size - 1)].id)))) }
            olle.items.addItems(l.id, AddItemsInput(listOf(NewItem("Kaffe", amount = 2.0, unit = "pkt")))); l.id
        }
        fun item(n: String) = runBlocking { elin.lists.getList(list).items.first { it.name == n }.id }
        runBlocking { olle.items.tickItem(list, item("Kaffe")) }
        part("home") { pass(1500); shot("home") }
        part("account") { go(SettingsPage.MyAccount); shot("account"); home() }
        part("list") { go(OneList(list)); await(row("Mjölk")); shot("list") }
        part("shop") {
            press(hasText(s(R.string.shop))); await(hasText(s(R.string.shopping_hint))); pass(700); shot("shop")
            press(hasContentDescription(s(R.string.close))); pass(700)
        }
        part("added") {
            runBlocking { olle.items.addItems(list, AddItemsInput(listOf(NewItem("Havredryck", amount = 2.0, unit = "l")))) }
            await(hasText(s(R.string.show_added))); pass(500); shot("added-one")
            runBlocking { olle.items.addItems(list, AddItemsInput(listOf(NewItem("Laktosfri vispgrädde med lång hållbarhet")))) }
            pass(2500); shot("added-two")
            press(hasText(s(R.string.show_added))); shot("shown"); pass(3000)
        }
        part("leaving") {
            press(row("Äpplen")); press(hasContentDescription(s(R.string.next_time_named, "Gul lök"))); shot("leaving"); pass(1200); shot("leaving-later")
            pass(5000); shot("settled")
        }
        part("sticky") {
            nodes(hasScrollToNodeAction()).onFirst().performTouchInput { down(center); repeat(12) { moveBy(androidx.compose.ui.geometry.Offset(0f, -height / 40f)); advanceEventTime(16) }; up() }; pass(900); shot("sticky")
        }
        part("item") { go(OneItem(list, item("Havredryck"))); shot("item-shopping"); rule.runOnUiThread { nav.popBackStack() }; pass(900) }
        part("done") { press(hasText(s(R.string.done))); pass(900); shot("done") }
        part("put away") { go(PantryPage.PutAway(list)); shot("put-away"); rule.runOnUiThread { nav.popBackStack() }; pass(700) }
        part("delete") { press(hasContentDescription(s(R.string.list_menu))); shot("list-menu"); press(hasText(s(R.string.delete_list))); shot("red-delete"); press(hasText(s(R.string.cancel))) }
        home()
        part("member") { go(SettingsPage.OneMember(house, h.members.first { it.person.name.startsWith("Maja") }.person.id)); press(hasText(s(R.string.remove_from_household))); shot("red-member"); press(hasText(s(R.string.cancel))) }
        home()
        part("pantry") {
            press(hasText(s(R.string.pantry))); await(hasText("Kylskåpet")); shot("pantry")
            press(hasText(s(R.string.by_thing))); shot("pantry-by-thing"); press(hasText(s(R.string.by_place)))
        }
        runBlocking { elin.pantry.getPantry(house).things.let { all -> if (all.none { it.name == "Grötris" }) error("no rice, seed again") } }
        val rice = runBlocking { elin.pantry.getPantry(house).things.first { it.name == "Grötris" }.id }
        part("thing") {
            go(PantryPage.OneThing(rice)); shot("thing")
            press(hasContentDescription(s(R.string.more_about_thing, "Grötris"))); shot("thing-menu"); rule.runOnUiThread { rule.activity.onBackPressedDispatcher }; press(hasText(s(R.string.remove_thing, "Grötris")))
            shot("thing-removed")
            runBlocking { elin.pantry.restoreThing(rice) }
        }
        home()
        part("count") { go(PantryPage.CountPlace(house, h.places.first { it.name == "Skafferiet" }.id)); shot("count") ; press(hasContentDescription(s(R.string.level_out), substring = true)); shot("count-out") }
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
