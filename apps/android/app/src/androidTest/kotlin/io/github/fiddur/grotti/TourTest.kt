package io.github.fiddur.grotti

import android.os.SystemClock
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.AddCommentInput
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.NewItem
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val JUST_LONGER = 900L
private const val SORTED = 7_000L
private const val TRIP = "Saturday market"

/** Takes pictures of the pages that no other test does. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class TourTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private val elin = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("cookie"))
    private val olle = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("olle"))

    private val home by lazy {
        runBlocking {
            elin.households.getHousehold(elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id)
        }
    }

    private fun using(work: Hands.() -> Unit) = Hands(rule).work()

    private fun letTimePass() {
        val until = SystemClock.uptimeMillis() + SORTED
        rule.waitUntil(2 * SORTED) { SystemClock.uptimeMillis() > until }
    }

    private fun Hands.still(name: String) {
        SystemClock.sleep(JUST_LONGER)
        picture("tour-$name")
    }

    private fun Hands.cancel() = press(hasText(say(R.string.cancel)) and hasAnyAncestor(isDialog()))

    private fun down(text: String) {
        try {
            rule.onAllNodes(hasText(text)).onFirst().performScrollTo()
        } catch (missing: AssertionError) {
            println("Not scrolled to $text: ${missing.message}")
        }
    }

    /** Opens a page, takes its picture and goes back, and goes on with the next one whatever happens. */
    private fun Hands.look(name: String, open: Int, sign: Int) {
        press(open)
        waitFor(sign)
        still(name)
        goBack()
    }

    @Before
    fun startWithoutServer() = runBlocking { rule.activity.phone.leaveServer() }

    @After
    fun leave() = startWithoutServer()

    @Test
    fun household() = using {
        signIn(phoneLink())
        press(R.string.household)
        waitFor("Maja Ek")
        down(say(R.string.leave_household))
        still("household-end")
        press(R.string.leave_household)
        still("household-leave")
        cancel()
        look("invite-household", R.string.invite_to_household, R.string.invite_by_link)
        press(R.string.places)
        waitFor("Fridge")
        press("Fridge")
        waitFor(R.string.remove_place)
        still("place")
        goBack()
        look("place-new", R.string.add_place, R.string.room_text)
        goBack()
        press(R.string.store_order)
        waitFor(R.string.store_order_text)
        press(hasText("Dairy", substring = true))
        waitFor(R.string.remove_section)
        still("section")
        goBack()
        look("section-new", R.string.add_section, R.string.section_name)
        goBack()
        press(R.string.always_at_home)
        waitFor("Water")
        still("always")
        goBack()
        look("about-household", R.string.about_household, R.string.measures_text)
        press(R.string.start_or_join)
        still("start-household")
    }

    @Test
    fun account() = using {
        signIn(phoneLink())
        pressIcon(R.string.your_account)
        waitFor(R.string.the_server)
        look("ways", R.string.ways, R.string.ways_text)
        press(R.string.other_phone)
        waitFor(R.string.other_phone_text)
        still("other-phone")
        press(R.string.show_code)
        letTimePass()
        still("other-phone-code")
    }

    @Test
    fun server() = using {
        signIn(phoneLink())
        pressIcon(R.string.your_account)
        press(R.string.the_server)
        waitFor(R.string.this_server)
        look("server-invite", R.string.invite_user, R.string.invite_by_link)
        look("server-name", R.string.this_server, R.string.run_by_text)
        look("server-who-joins", R.string.who_can_join, R.string.new_accounts)
        look("server-ways", R.string.ways, R.string.secrets_in_browser)
        press("Byggvir")
        waitFor(R.string.byggvir_servers)
        still("server-byggvir")
        goBack()
        look("server-email", R.string.email, R.string.email_text)
        look("server-android", R.string.android_app, R.string.offers_app)
        press(R.string.users)
        press("Maja Ek")
        press(R.string.make_link)
        waitFor(R.string.send_link)
        down(say(R.string.send_link))
        still("user-link")
    }

    @Test
    fun sharing() = using {
        signIn(phoneLink())
        press("Weekly shop")
        waitFor("Dill")
        press(R.string.add)
        still("add-start")
        goBack()
        pressIcon(R.string.list_menu)
        press(R.string.who_sees_it)
        waitFor(R.string.invite_by_link)
        still("share-household-list")
        goBack()
        press("Milk")
        waitFor(R.string.added_from)
        still("item-parts")
        goBack()
        press("Dill")
        waitFor("Fresh, not frozen.")
        still("item-comment")
    }

    @Test
    fun pantry() = using {
        signIn(phoneLink())
        press(R.string.pantry)
        waitFor("Fridge")
        write(R.string.where_is_it, "rice")
        waitFor("Pudding rice")
        still("pantry-search")
        press("Pudding rice")
        waitFor(R.string.move_it)
        press(R.string.move_it)
        still("thing-move")
        cancel()
        press(R.string.add_to_a_list)
        still("thing-to-list")
        cancel()
        down(say(R.string.comments))
        still("thing-end")
    }

    private fun Hands.row(name: String) = hasContentDescription(say(R.string.tick_off, name), substring = true)

    private fun Hands.tick(name: String) {
        SystemClock.sleep(JUST_LONGER)
        scrollTo(row(name))
        press(row(name))
    }

    @Test
    fun trip() = using {
        val at = home.sections.map { it.id }
        val list = runBlocking {
            val made = olle.lists.createList(CreateListInput(TRIP, home.id)).list
            val wanted = listOf(
                NewItem("Apples", amount = 6.0, sectionId = at[0]),
                NewItem("Carrots", amount = 1.0, unit = "kg", sectionId = at[0]),
                NewItem("Dill", sectionId = at[0]),
                NewItem("Milk", amount = 2.0, unit = "l", sectionId = at[1]),
                NewItem("Yoghurt", amount = 1.0, unit = "l", sectionId = at[1]),
                NewItem("Butter", amount = 500.0, unit = "g", sectionId = at[1]),
                NewItem("Pasta", amount = 2.0, unit = "pkt", sectionId = at[2]),
                NewItem("Crushed tomatoes", amount = 4.0, unit = "burk", sectionId = at[2]),
                NewItem("Peas", amount = 1.0, unit = "kg", sectionId = at[3]),
                NewItem("Dish soap", sectionId = at[4]),
            )
            olle.items.addItems(made.id, AddItemsInput(wanted))
            val dill = olle.lists.getList(made.id).items.first { it.name == "Dill" }
            olle.comments.addComment(AddCommentInput("Fresh, not frozen.", itemId = dill.id))
            made
        }
        try {
            signIn(phoneLink())
            press(TRIP)
            waitFor("Apples")
            still("trip-1-planned")
            press(R.string.shop)
            waitFor(R.string.shopping_hint)
            still("trip-2-hint")
            pressIcon(R.string.close)
            waitUntilGone(say(R.string.shopping_hint))
            still("trip-3-shopping")
            tick("Apples")
            tick("Carrots")
            SystemClock.sleep(JUST_LONGER)
            press(hasContentDescription(say(R.string.next_time_named, "Dill")))
            waitFor(R.string.next_time)
            picture("tour-trip-4-just-ticked")
            letTimePass()
            still("trip-5-sorted")
            listOf("Milk", "Yoghurt", "Butter", "Pasta", "Crushed tomatoes", "Peas", "Dish soap").forEach { tick(it) }
            waitFor(R.string.nothing_left)
            letTimePass()
            still("trip-6-nothing-left")
            press(R.string.done)
            waitFor(rule.activity.resources.getQuantityString(R.plurals.things_in_cart, 9, 9))
            still("trip-7-done")
            press(R.string.clear)
            still("trip-clear")
            cancel()
            press(R.string.put_away)
            waitFor(R.string.just_clear)
            still("trip-8-put-away")
        } finally {
            runBlocking { olle.lists.deleteList(list.id) }
        }
    }

    @Test
    fun someoneElseShops() = using {
        val list = runBlocking {
            val made = olle.lists.createList(CreateListInput(TRIP, home.id)).list
            val names = listOf("Apples", "Bread", "Cheese", "Milk", "Pasta")
            olle.items.addItems(made.id, AddItemsInput(names.map { NewItem(it) }))
            made
        }
        try {
            signIn(phoneLink())
            press(TRIP)
            waitFor("Apples")
            runBlocking {
                olle.lists.startShopping(list.id)
                val items = olle.lists.getList(list.id).items
                olle.items.tickItem(list.id, items.first { it.name == "Bread" }.id)
            }
            waitFor(R.string.is_shopping, "Olle Ek")
            still("other-shops")
            pressIcon(R.string.back)
            waitFor("Weekly shop")
            still("lists-other-shops")
        } finally {
            runBlocking { olle.lists.deleteList(list.id) }
        }
    }
}
