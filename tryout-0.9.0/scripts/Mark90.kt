package io.github.fiddur.grotti
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.SystemClock
import android.view.View
import android.view.inspector.WindowInspector
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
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
class Mark90 {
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
    private fun row(name: String) = hasContentDescription(s(R.string.select_item, name)) or hasContentDescription(s(R.string.tick_off, name), substring = true)
    private fun part(name: String, act: () -> Unit) = runCatching(act).onFailure { println("TRIED BAD $look $name ${it.message?.take(200)?.replace('\n', ' ')}"); runCatching { save("bad-$name") } }
    /** Every text that does not get the room it needs. */
    private fun cut(name: String) = nodes(SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult)).fetchSemanticsNodes().forEach { n ->
        val r = mutableListOf<androidx.compose.ui.text.TextLayoutResult>(); n.config[SemanticsActions.GetTextLayoutResult].action?.invoke(r)
        r.firstOrNull()?.let { t -> if (t.lineCount > 3 || (0 until t.lineCount).any { t.isLineEllipsized(it) }) println("TRIED cut $look $name '${t.layoutInput.text}' in ${t.lineCount} lines ${t.size}") }
    }
    private fun shot(name: String) { save(name); cut(name) }

    private var bad = 0
    private var want = ""
    private var labels: Map<String, List<String>> = emptyMap()
    private val names = mutableListOf<String>()
    private fun rowsNow(): Map<String, Pair<Float, Float>> = names.mapNotNull { n ->
        nodes(SemanticsMatcher("has $n") { it.config.getOrNull(SemanticsProperties.Text)?.any { t -> t.text == n } == true } and hasClickAction()).fetchSemanticsNodes().firstOrNull()?.let { n to (it.positionInRoot.y to it.size.height.toFloat()) }
    }.toMap()
    /** Every text in a row has a size, and lies inside of the row. */
    private fun whole(shot: String) {
        var n = 0
        fun texts(of: androidx.compose.ui.semantics.SemanticsNode): List<androidx.compose.ui.semantics.SemanticsNode> = of.children.flatMap { listOf(it) + texts(it) }
        nodes(hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Text)).fetchSemanticsNodes().filter { r -> r.config[SemanticsProperties.Text].any { it.text in names } }.forEach { r ->
            val top = r.positionInRoot.y; val bottom = top + r.size.height; val right = r.positionInRoot.x + r.size.width
            val said = r.config[SemanticsProperties.Text].map { it.text }
            (labels[said.first()].orEmpty()).filter { l -> rule.onAllNodes(hasText(l), useUnmergedTree = true).fetchSemanticsNodes().none { t -> t.layoutInfo.isPlaced && t.size.width > 0 && t.positionInRoot.y >= top && t.positionInRoot.y + t.size.height <= bottom } }.forEach { bad++; println("TRIED BAD $look $shot '$it' is missing from ${said.first()}") }
            rule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Text), useUnmergedTree = true).fetchSemanticsNodes().filter { t -> generateSequence(t) { it.parent }.any { it.id == r.id } && t.id != r.id }.forEach { t ->
                n++
                val y = t.positionInRoot.y; val x = t.positionInRoot.x
                if (!t.layoutInfo.isPlaced || t.size.width == 0 || t.size.height == 0 || y < top || y + t.size.height > bottom || x + t.size.width > right) { bad++; println("TRIED BAD $look $shot '${t.config[SemanticsProperties.Text]}' ${t.size} at $x,$y in row ${r.config[SemanticsProperties.Text].first()} $top-$bottom right $right") }
            }
        }
        println("TRIED $look $shot looked at $n texts")
        if (want.isNotEmpty()) names.forEach { name ->
            val r = nodes(SemanticsMatcher("has $name") { it.config.getOrNull(SemanticsProperties.Text)?.any { t -> t.text == name } == true } and hasClickAction()).fetchSemanticsNodes().firstOrNull() ?: return@forEach
            fun kin(t: androidx.compose.ui.semantics.SemanticsNode) = generateSequence(t) { it.parent }.any { it.id == r.id } && t.id != r.id
            val e = rule.onAllNodes(hasContentDescription(want), useUnmergedTree = true).fetchSemanticsNodes().firstOrNull { kin(it) }
            if (e == null || !e.layoutInfo.isPlaced || e.size.width < 10) { bad++; println("TRIED BAD $look $shot no emojis on $name"); return@forEach }
            val b = e.boundsInRoot; val box = r.boundsInRoot
            if (b.top < box.top || b.bottom > box.bottom || b.right > box.right || e.size.height > b.height + 1) { bad++; println("TRIED BAD $look $shot emojis outside of $name $b in $box") }
            rule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult), useUnmergedTree = true).fetchSemanticsNodes().filter { kin(it) && it.id != e.id }.forEach { t ->
                val l = mutableListOf<androidx.compose.ui.text.TextLayoutResult>(); t.config[SemanticsActions.GetTextLayoutResult].action?.invoke(l)
                l.firstOrNull()?.let { x -> (0 until x.lineCount).forEach { i ->
                    val q = androidx.compose.ui.geometry.Rect(t.positionInRoot.x + x.getLineLeft(i), t.positionInRoot.y + x.getLineTop(i) + 6, t.positionInRoot.x + x.getLineRight(i), t.positionInRoot.y + x.getLineBottom(i) - 6)
                    if (q.overlaps(androidx.compose.ui.geometry.Rect(b.left + 1, b.top + 6, b.right - 1, b.bottom - 6))) { bad++; println("TRIED BAD $look $shot emojis of $name over '${x.layoutInput.text}' $q $b") }
                } }
            }
        }
    }
    private fun walk(look: String) {
        this.look = look
        rule.onNode(hasSetTextAction()).performTextReplacement(phoneLink("elin")); hands.press(R.string.sign_in); hands.waitFor("Veckohandling"); pass(2500)
        rule.mainClock.autoAdvance = false; pass(600)
        val house = runBlocking { elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id }
        val long = "Den med blått lock som står längst ner till vänster, inte den dyra som vi köpte förra gången och som ingen drack upp"
        val gröt = "Risgrynsgröt i slökokare"; val scones = "Glutenfria mandelscones"
        data class T(val name: String, val amount: Double?, val unit: String?, val comment: String? = null, val recipes: List<String> = emptyList())
        val things = listOf(
            T("A utan allt", null, null), T("B med mängd", 6.0, "st"), T("C kort kommentar", null, null, "Färsk"), T("D kort kommentar", 2.0, "pkt", "Färsk"),
            T("E lång kommentar", null, null, long), T("F lång kommentar", 3.0, "dl", long), T("G recept", null, null, null, listOf(gröt)), T("H recept", 4.0, "dl", null, listOf(gröt)),
            T("I både och", null, null, "Färsk", listOf(gröt)), T("J både och", 5.0, "st", long, listOf(gröt)), T("K tre recept", 5.0, "st", null, listOf(gröt, scones, "Pannkakor")),
            T("L fem recept", null, null, null, listOf("Pannkakor", "Soppa", gröt, scones, "Lussekatter med saffran")), T("M recept", 1.0, "kg", null, listOf("Mormors långkokta gryta med rotfrukter, svamp och en skvätt av det röda vinet")),
            T("N långt namn på en sak som ingen annan vill ha", 2.0, "pkt", null, listOf(gröt)), T("O långt namn på en sak som ingen annan vill ha", 12.0, "pkt", long), T("P långt namn på en sak som ingen annan vill ha", null, null),
        )
        names += things.map { it.name }; labels = things.associate { it.name to it.recipes }
        val list = runBlocking {
            val l = elin.lists.createList(CreateListInput("Mark $look", house)).list
            things.forEach { t ->
                if (t.recipes.isEmpty()) elin.items.addItems(l.id, AddItemsInput(listOf(NewItem(t.name, amount = t.amount, unit = t.unit))))
                else t.recipes.forEach { r -> elin.items.addItems(l.id, AddItemsInput(listOf(NewItem(t.name, amount = t.amount, unit = t.unit, recipeName = r)))) }
                t.comment?.let { c -> val id = elin.lists.getList(l.id).items.first { it.name == t.name }.id; olle.comments.addComment(AddCommentInput(c, itemId = id)) }
            }
            l.id
        }
        fun compare(before: Map<String, Pair<Float, Float>>, after: Map<String, Pair<Float, Float>>) = names.forEach { n ->
            val b = before[n]; val a = after[n]
            if (a == null || b == null) println("TRIED BAD $look no row $n") else if (a != b) println("TRIED MOVED $look '$n' height ${b.second} to ${a.second}, top ${b.first} to ${a.first}")
        }
        val all = runBlocking { elin.lists.getList(list).labels.orEmpty() }; println("TRIED labels ${all.map { it.name + it.emoji }}")
        suspend fun mark(l: String, ids: List<String>) = elin.lists.getList(l).items.forEach { olle.items.updateItem(l, it.id, UpdateItemInput(addLabels = ids)) }
        val said = if (look == "m-sv320") all.take(2).joinToString { it.name } else "Needed now, If found"
        fun both(l: String, what: String) {
            want = ""
            go(OneList(l)); await(row(names.first())); pass(1500); shot("$what-before"); whole("$what before"); val b = rowsNow()
            runBlocking { mark(l, all.take(2).map { it.id }) }
            want = said; await(hasContentDescription(said, substring = true) or hasContentDescription(said)); pass(2500); shot("$what-labels"); whole("$what labels"); compare(b, rowsNow())
            press(hasText(s(R.string.shop))); await(row(names.first())); pass(2500); shot("$what-store"); whole("$what store")
            press(hasText(s(R.string.done))); pass(2500)
            rule.runOnUiThread { nav.popBackStack() }; pass(900)
        }
        both(list, "rows")

        names.clear()
        val fed = runBlocking {
            val l = elin.lists.createList(CreateListInput("Matad $look", house)).list
            val key = elin.me.createApiKey(CreateApiKeyInput("Bränningen", listOf(Right.LISTS_COLON_READ, Right.LISTS_COLON_WRITE), listIds = listOf(l.id))).key
            fun need(k: String, n: String, a: Double?, u: String?, why: String) = Need(k, n, amount = a, unit = u, label = why)
            val body = kotlinx.serialization.json.buildJsonObject { put("needs", kotlinx.serialization.json.buildJsonArray {
                listOf(need("a", "Q grötris", 3.0, "kg", "Gröt på torsdag"), need("b", "Q grötris", 2.0, "kg", "Dessert på fredag"), need("c", "R tomater", 20.0, "burk", "Gryta på fredag"), need("d", "S mjöl", 3.0, "kg", "Bröd varje dag"), need("e", "T dill", null, null, "Fisk")).forEach { n ->
                    add(kotlinx.serialization.json.buildJsonObject { put("key", kotlinx.serialization.json.JsonPrimitive(n.key)); put("name", kotlinx.serialization.json.JsonPrimitive(n.name)); n.amount?.let { put("amount", kotlinx.serialization.json.JsonPrimitive(it)) }; n.unit?.let { put("unit", kotlinx.serialization.json.JsonPrimitive(it)) }; put("label", kotlinx.serialization.json.JsonPrimitive(n.label!!)) })
                }
            }) }.toString()
            val r = okhttp3.OkHttpClient().newCall(okhttp3.Request.Builder().url("$server/api/lists/${l.id}/needs").header("authorization", "Bearer $key").put(okhttp3.RequestBody.Companion.run { body.toByteArray().toRequestBody() }.let { b -> object : okhttp3.RequestBody() { override fun contentType() = okhttp3.MediaType.Companion.run { "application/json".toMediaType() }; override fun writeTo(sink: okio.BufferedSink) = b.writeTo(sink) } }).build()).execute()
            println("TRIED needs ${r.code} ${if (r.code != 200) r.body.string() else ""}")
            elin.items.addItems(l.id, AddItemsInput(listOf(NewItem("U egen sak", amount = 2.0, unit = "st"))))
            l.id
        }
        names += runBlocking { elin.lists.getList(fed).items.map { it.name } }; println("TRIED fed $names")
        both(fed, "fed")
        runBlocking { elin.lists.deleteList(list); elin.lists.deleteList(fed) }
        println("TRIED $look bad $bad")
    }
    @Test @Config(qualifiers = "w390dp-h1900dp-notnight-320dpi") fun light() = walk("m-light")
    @Test @Config(qualifiers = "w390dp-h1900dp-night-320dpi") fun dark() = walk("m-dark")
    @Test @Config(qualifiers = "sv-w320dp-h2100dp-notnight-320dpi") fun small() = walk("m-sv320")
    @Test @Config(qualifiers = "w900dp-h1700dp-night-160dpi") fun wide() = walk("m-wide")
    @Test @Config(qualifiers = "w390dp-h2800dp-notnight-320dpi", fontScale = 1.5f) fun large() = walk("m-large")
}
