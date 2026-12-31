package io.github.fiddur.grotti

import android.app.NotificationManager
import android.os.Build
import android.os.SystemClock
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isOn
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextReplacement
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.AddCommentInput
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.SectionInput
import io.github.fiddur.grotti.api.models.SetItemAmountInput
import io.github.fiddur.grotti.api.models.SetStoreOrderInput
import io.github.fiddur.grotti.core.EventStream
import io.github.fiddur.grotti.core.instantOf
import io.github.fiddur.grotti.core.langNamed
import io.github.fiddur.grotti.core.sectionsIn
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.IOException
import java.time.Duration
import java.time.Instant
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

private const val NEW_SECTION = "Från gården"
private const val WAIT = 30_000L
private const val LONG_WAIT = 90_000L
private const val OFFLINE = 8_000L
private const val A_WHILE = 3_000L
private const val SEND_JOB = 1
private val roughly = Duration.ofSeconds(4)

/** Shops as Elin, while Olle does things from elsewhere. Runs against the server that the argument `server` names. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class ShoppingTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 2)
    val between = BetweenServer()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private val elinsBrowser = browserOf("cookie")
    private val ollesBrowser = browserOf("olle")
    private val elin = Grotti(server, BuildConfig.VERSION_NAME, { null }, elinsBrowser)
    private val olle = Grotti(server, BuildConfig.VERSION_NAME, { null }, ollesBrowser)
    private val meanwhile = CoroutineScope(Dispatchers.IO + Job())

    private val heading = SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)

    private fun say(id: Int, vararg given: Any) = rule.activity.getString(id, *given)

    private fun waitFor(what: SemanticsMatcher) = rule.waitUntilAtLeastOneExists(what, WAIT)

    private fun waitFor(text: String) = waitFor(hasText(text))

    private fun waitFor(id: Int, vararg given: Any) = waitFor(say(id, *given))

    private fun press(what: SemanticsMatcher) {
        waitFor(what and hasClickAction())
        rule.onAllNodes(what and hasClickAction()).onFirst().performSemanticsAction(SemanticsActions.OnClick)
    }

    private fun press(text: String) = press(hasText(text))

    private fun press(id: Int) = press(say(id))

    private fun pressIcon(id: Int, vararg given: Any) = press(hasContentDescription(say(id, *given)))

    private fun confirm(id: Int) = press(hasText(say(id)) and hasAnyAncestor(isDialog()))

    private fun field(id: Int) = hasSetTextAction() and hasText(say(id))

    private fun write(field: Int, text: String) {
        waitFor(field(field))
        rule.onNode(field(field)).performTextReplacement(text)
    }

    private fun enter(text: String) = rule.onNode(hasSetTextAction() and hasText(text)).performImeAction()

    /** What was done has to be drawn first, since the test decides when that happens. */
    private fun picture(name: String) {
        rule.waitForIdle()
        shoot(name)
    }

    private fun signIn(link: String) {
        rule.onNode(hasSetTextAction()).performTextReplacement(link)
        press(R.string.sign_in)
        waitFor("Veckohandling")
    }

    private fun listNamed(name: String): String =
        runBlocking { elin.lists.listLists().lists.first { it.name == name }.id }

    private fun itemOnServer(listId: String, name: String): Item? = try {
        runBlocking { elin.lists.getList(listId).items.find { it.name == name } }
    } catch (_: IOException) {
        null
    }

    private fun waitForItem(listId: String, name: String, isRight: (Item) -> Boolean): Item {
        rule.waitUntil("$name is right on the server", LONG_WAIT) { itemOnServer(listId, name)?.let(isRight) == true }

        return requireNotNull(itemOnServer(listId, name))
    }

    private fun onServer(work: suspend Grotti.() -> Unit) = runBlocking { olle.work() }

    private fun serverTime(): Instant = elinsBrowser.newCall(Request.Builder().url("$server/api/health").build()).execute()
        .use { ZonedDateTime.parse(it.header("Date"), DateTimeFormatter.RFC_1123_DATE_TIME).toInstant() }

    /** The emulator with Android 8 keeps its network whatever is turned off, so there the way to the server is cut. */
    private val isAlwaysConnected = Build.VERSION.SDK_INT == Build.VERSION_CODES.O

    private fun network(isOn: Boolean) {
        val wanted = if (isOn) "enable" else "disable"
        if (isAlwaysConnected) between.isCut = !isOn else listOf("wifi", "data").forEach { shell("svc $it $wanted") }
    }

    @Before
    fun startWithoutServer() = runBlocking { rule.activity.phone.leaveServer() }

    @After
    fun leave() {
        meanwhile.cancel()
        network(isOn = true)
        startWithoutServer()
    }

    @Test
    fun makesAListAndFillsItWithOthers() {
        signIn(phoneLink())
        press(heading and hasText("Ekbacken"))
        waitFor(R.string.only_yours_in_all)
        picture("households")
        press("Sommarstugan")
        waitFor("Handla till stugan")
        press(heading and hasText("Sommarstugan"))
        press("Ekbacken")
        waitFor("Veckohandling")

        press(R.string.new_list)
        write(R.string.list_name, "Prov")
        picture("new-list")
        press(R.string.make_list)
        waitFor(R.string.list_empty)
        picture("list-empty")
        val listId = listNamed("Prov")

        addsThings()
        pressIcon(R.string.back)
        changesMilk(listId)
        pressIcon(R.string.back)
        neverUndoesWhatOthersDid(listId)

        meanwhile.launch { EventStream(ollesBrowser, server).listen(listId) {} }
        waitFor(R.string.here_too, "Olle Ek")
        onServer { items.addItems(listId, AddItemsInput(listOf(NewItem("Kaffe", amount = 2.0, unit = "pkt")))) }
        waitFor("Kaffe")
        onServer { items.tickItem(listId, requireNotNull(itemOnServer(listId, "sylt")).id) }
        waitFor(R.string.ticked_off_count, 1)
        picture("list-live")

        looksAfter(listId)
    }

    private fun addsThings() {
        press(R.string.add)
        write(R.string.add, "2 l mjölk")
        waitFor(R.string.at_home, "3 dl")
        picture("add")
        press("Mjölk")
        waitFor(R.string.added_now, "Mjölk")

        write(R.string.add, "sylt")
        enter("sylt")
        waitFor(R.string.added_now, "sylt")
        waitFor(R.string.just_added)
        waitFor(hasContentDescription(say(R.string.select_item, "Mjölk")))
        waitFor(hasContentDescription(say(R.string.select_item, "sylt")))
        picture("adding")

        write(R.string.add, "1 l mjölk")
        waitFor(R.string.on_list_becomes, "2 l", "3 l")
    }

    private fun changesMilk(listId: String) {
        press("Mjölk")
        write(R.string.amount, "3 l")
        enter("3 l")
        val milk = waitForItem(listId, "Mjölk") { item -> item.total.any { it.amount == 3.0 } }

        write(R.string.write_comment, "Laktosfri")
        press(R.string.send)
        waitFor("Laktosfri")
        onServer { comments.addComment(AddCommentInput("Den blå eller den gröna?", itemId = milk.id)) }
        waitFor("Den blå eller den gröna?")
        picture("item")

        press(R.string.section)
        val frozen = sectionsIn(langNamed(say(R.string.language_tag)), listOf(Section("frozen", "Fryst"))).single().name
        press(frozen)
        picture("item-section")
        press(R.string.save)
        waitFor(R.string.item_where_you, frozen)

        press(R.string.section)
        press(R.string.new_section)
        write(R.string.section_name, NEW_SECTION)
        picture("new-section")
        press(R.string.save)
        waitFor(R.string.item_where_you, NEW_SECTION)
        removesTheNewSection()

        write(R.string.name, "Havremjölk")
        enter("Havremjölk")
        waitFor(heading and hasText("Havremjölk"))
        waitForItem(listId, "Havremjölk") { it.comments.map { comment -> comment.by.name } == listOf("Elin Ek", "Olle Ek") }
    }

    /** Other tests know which sections there are. */
    private fun removesTheNewSection() {
        val id = runBlocking { elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id }
        fun sections() = runBlocking { elin.households.getHousehold(id).sections }
        rule.waitUntil("the new section is made", LONG_WAIT) { sections().lastOrNull()?.name == NEW_SECTION }

        val others = sections().dropLast(1).map { SectionInput(it.name, it.id) }
        runBlocking { elin.households.setStoreOrder(id, SetStoreOrderInput(others)) }
    }

    private fun neverUndoesWhatOthersDid(listId: String) {
        press("sylt")
        write(R.string.amount, "2 l")
        enter("2 l")
        val jam = waitForItem(listId, "sylt") { item -> item.total.any { it.amount == 2.0 } }
        write(R.string.amount, "2 l ")
        rule.onNode(field(R.string.amount)).performImeAction()
        onServer { items.setItemAmount(listId, jam.id, SetItemAmountInput(5.0, "l")) }
        waitFor(field(R.string.amount) and hasText("5 l"))

        write(R.string.amount, "7 l")
        onServer { items.removeItem(listId, jam.id) }
        waitFor(R.string.item_gone)
        pressIcon(R.string.back)
        rule.waitUntilDoesNotExist(hasText("sylt"), WAIT)
        rule.waitUntil("everything is sent", WAIT) { rule.activity.phone.account.value?.lists?.waitingCount() == 0 }
        val left = runBlocking { elin.lists.getList(listId).items.map { it.name } }
        assertFalse("What Olle removed came back", "sylt" in left)

        onServer { items.addItems(listId, AddItemsInput(listOf(NewItem("sylt")))) }
        waitFor("sylt")
    }

    private fun looksAfter(listId: String) {
        pressIcon(R.string.list_menu)
        waitFor(R.string.who_sees_it)
        picture("list-menu")
        press(R.string.name_and_sorting)
        press(R.string.sort_added)
        picture("list-settings")
        press(R.string.save)

        press(R.string.clear)
        confirm(R.string.clear)
        rule.waitUntilDoesNotExist(hasText("sylt"), WAIT)

        pressIcon(R.string.list_menu)
        press(R.string.delete_list)
        confirm(R.string.delete_list)
        press(R.string.deleted_lists)
        waitFor("Prov")
        picture("deleted-lists")
        press(R.string.bring_back)
        waitFor(heading and hasText("Prov"))

        runBlocking { elin.lists.deleteList(listId) }
        waitFor(R.string.list_gone_or_hidden)
    }

    private fun topOf(name: String): Float =
        rule.onNode(hasContentDescription(say(R.string.select_item, name))).fetchSemanticsNode().boundsInRoot.top

    @Test
    fun keepsRowsWhereTheyAre() {
        val names = listOf("bröd", "mjölk", "ost", "te")
        val home = runBlocking { elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id }
        val listId = runBlocking { elin.lists.createList(CreateListInput("Stilla", home)) }.list.id
        onServer { items.addItems(listId, AddItemsInput(names.map { NewItem(it) })) }
        fun idOf(name: String) = requireNotNull(itemOnServer(listId, name)).id
        signIn(phoneLink())
        press("Stilla")
        names.forEach { waitFor(hasContentDescription(say(R.string.select_item, it))) }
        rule.waitForIdle()
        val before = topOf("ost")

        onServer { items.tickItem(listId, idOf("bröd")) }
        val ticked = say(R.string.ticked_by, "Olle Ek", "").trim()
        waitFor(hasText(ticked, substring = true) or hasContentDescription(ticked, substring = true))
        assertEquals(before, topOf("ost"))
        onServer { items.removeItem(listId, idOf("mjölk")) }
        waitFor(R.string.item_gone)
        assertEquals(before, topOf("ost"))
        picture("list-still")
        waitFor(R.string.ticked_off_count, 1)
        rule.waitUntilDoesNotExist(hasText("mjölk"), WAIT)

        runBlocking { elin.lists.deleteList(listId) }
    }

    @Test
    fun ticksWithoutANetwork() {
        val name = "Batterier"
        val listId = listNamed("Byggvaror")
        val asked = AddItemsInput(listOf(NewItem(name)))
        onServer { items.addItems(listId, asked) }
        signIn(if (isAlwaysConnected) between.phoneLink else phoneLink())
        press("Byggvaror")
        waitFor(name)
        press(R.string.shop)
        waitFor(R.string.done)

        val before = serverTime()
        val start = SystemClock.elapsedRealtime()
        network(isOn = false)
        SystemClock.sleep(OFFLINE)

        val tick = hasContentDescription(say(R.string.tick_off, name), substring = true)
        rule.onNode(tick).assertIsOff()
        press(tick)
        waitFor(tick and isOn())
        val ticked = before.plusMillis(SystemClock.elapsedRealtime() - start)
        waitFor(hasText(say(R.string.no_connection), substring = true))
        press(R.string.add)
        write(R.string.add, "4 plåtskruv")
        enter("4 plåtskruv")
        waitFor(R.string.added_now, "plåtskruv")
        pressIcon(R.string.back)
        waitFor(rule.activity.resources.getQuantityString(R.plurals.changes_waiting, 2, 2))
        if (!rule.activity.mayNotify) waitFor(R.string.notify_ask)
        picture("offline")
        SystemClock.sleep(OFFLINE)

        network(isOn = true)
        val done = waitForItem(listId, name) { it.ticks.isNotEmpty() }.ticks.single()
        assertEquals("Elin Ek", done.by.name)
        val wrongBy = Duration.between(ticked, instantOf(done.at)).abs()
        assertTrue("Ticked at $ticked, but the server says ${done.at}", wrongBy < roughly)
        assertEquals("Elin Ek", waitForItem(listId, "plåtskruv") { true }.addedBy.name)
        waitFor(hasText(say(R.string.back_online), substring = true))
        picture("online-again")

        press(R.string.done)
        waitFor(R.string.shop)
        val both = listOfNotNull(itemOnServer(listId, name), itemOnServer(listId, "plåtskruv"))
        onServer { both.forEach { items.removeItem(listId, it.id) } }
    }

    @Test
    fun tellsOfWhatIsKeptWhenTheAppIsClosed() {
        val name = "Saffran"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            shell("pm grant ${BuildConfig.APPLICATION_ID} android.permission.POST_NOTIFICATIONS")
        }
        val listId = listNamed("Nyårsmiddag")
        val asked = AddItemsInput(listOf(NewItem(name, amount = 1.0, unit = "g")))
        onServer { items.addItems(listId, asked) }
        signIn(between.phoneLink)
        press("Nyårsmiddag")
        press(name)

        between.isCut = true
        pressIcon(R.string.remove_item, name)
        rule.waitUntilDoesNotExist(hasText(name), WAIT)
        val item = requireNotNull(itemOnServer(listId, name))
        onServer { items.setItemAmount(listId, item.id, SetItemAmountInput(2.0, "g")) }

        val context = rule.activity.applicationContext
        val account = requireNotNull(context.phone.account.value)
        rule.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        rule.waitUntil("the app has stopped", WAIT) { !account.live.isStaying }
        between.isCut = false

        val notifications = context.getSystemService(NotificationManager::class.java)
        rule.waitUntil("the phone tells of it", LONG_WAIT) {
            shell("cmd jobscheduler run -f ${BuildConfig.APPLICATION_ID} $SEND_JOB")
            notifications.activeNotifications.isNotEmpty()
        }
        val told = notifications.activeNotifications.single().notification
        assertEquals(context.titleOf(account.copy.notices().first(), account.me), told.extras.getString("android.title"))
        shell("cmd statusbar expand-notifications")
        SystemClock.sleep(A_WHILE)
        picture("notification")
        shell("cmd statusbar collapse")

        told.contentIntent.send()
        waitFor(R.string.kept_because)
        picture("item-kept")
        pressIcon(R.string.back)
        waitFor(R.string.is_kept, name)
        picture("list-kept")
        press(R.string.keep_it)
        waitForItem(listId, name) { it.kept == null && it.total.single().amount == 2.0 }
        rule.waitUntilDoesNotExist(hasText(say(R.string.is_kept, name)), WAIT)

        onServer { items.removeItem(listId, item.id) }
    }
}
