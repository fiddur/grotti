package io.github.fiddur.grotti

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.isOn
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.AddThingsInput
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.ListLang
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.NewLangName
import io.github.fiddur.grotti.api.models.NewThing
import io.github.fiddur.grotti.api.models.UpdateListInput
import io.github.fiddur.grotti.api.models.UpdateServerSettingsInput
import kotlinx.coroutines.runBlocking
import okhttp3.Request
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.Locale

private const val HERE = "Helghandling"
private const val THERE = "Handla"

private const val NUMBER = "199001019802"
private const val PASSWORD = "Långt lösenord 7"

private const val RICE = "Porridge rice"

/** Shops as Elin from a list that is linked to the made-up ICA in `tryouts/with-made-up-ica.ts`. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class IcaTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private val hands = Hands(rule)
    private val elin = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("cookie"))
    private val ica = server.replaceAfterLast(":", "3002")

    private val homeId by lazy { runBlocking { elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id } }

    private val listId by lazy {
        runBlocking {
            val list = elin.lists.createList(CreateListInput(HERE, homeId)).list
            elin.items.addItems(list.id, AddItemsInput(listOf(NewItem("Mjölk", amount = 2.0, unit = "l"), NewItem("Äpplen"))))
            list.id
        }
    }

    /** What is on the lists there, after something that a person does in ICA's own app. */
    private fun atIca(does: String = "/"): String =
        toServer.newCall(Request.Builder().url("$ica$does").build()).execute().use { it.body.string() }

    private suspend fun item(name: String): Item? = elin.lists.getList(listId).items.find { it.name == name }

    private suspend fun removeRice() =
        elin.pantry.getPantry(homeId).things.filter { it.removed == null && it.name == RICE }.forEach { elin.pantry.removeThing(it.id) }

    private fun leave() = runBlocking {
        rule.activity.phone.forgetInvitation()
        rule.activity.phone.leaveServer()
    }

    @Before
    fun start() {
        atIca("/start-over")
        listId
        leave()
    }

    @After
    fun putBack() {
        leave()
        runBlocking {
            elin.ica.disconnectIca()
            elin.lists.deleteList(listId)
            removeRice()
            elin.server.updateServerSettings(UpdateServerSettingsInput(icaOn = false))
        }
    }

    private fun signInToIca(password: String) = with(hands) {
        write(R.string.ica_personal_number, NUMBER)
        write(R.string.ica_password, password)
        press(R.string.ica_sign_in)
    }

    private fun openIca() = with(hands) {
        pressIcon(R.string.list_menu)
        press("ICA")
    }

    /** A name that ICA has gets its place in the store, and one that it does not have is told about. */
    private fun takesNamesFromIca() = with(hands) {
        press(R.string.add)
        write(hasSetTextAction(), "sall")
        waitFor(R.string.ica_goods)
        picture("ica-goods")
        press("Salladslök")
        goBack()
        waitUntil("ICA places it") { Regex("\"articleGroupId\":5[^}]*Salladslök").containsMatchIn(atIca()) }

        runBlocking { elin.items.addItems(listId, AddItemsInput(listOf(NewItem("Grottipåse")))) }
        waitUntil("It is there") { "Grottipåse" in atIca() }
        openIca()
        waitFor(R.string.ica_not_known)
        picture("ica-not-known")
        press("Grottipåse")
        write(R.string.name, "kard")
        waitFor(R.string.ica_calls_it)
        picture("ica-name")
        press("Kardemumma")
        enter("Kardemumma")
        waitUntil("ICA has the name that was picked") { "Kardemumma" in atIca() && "Grottipåse" !in atIca() }
        goBack()
    }

    /** ICA gets the Swedish name from the pantry, so that is where to change it on a list in another language. */
    private fun leadsToThePantry() = with(hands) {
        runBlocking {
            removeRice()
            val swedish = listOf(NewLangName(Lang.SV, "Grötris extra fin"))
            elin.pantry.addThings(homeId, AddThingsInput(listOf(NewThing(RICE, langNames = swedish))))
            elin.lists.updateList(listId, UpdateListInput(lang = ListLang.EN))
            elin.items.addItems(listId, AddItemsInput(listOf(NewItem(RICE))))
        }
        waitUntil("ICA has the Swedish name") { "Grötris extra fin" in atIca() }
        openIca()
        waitFor(R.string.ica_got_name, "Grötris extra fin")
        picture("ica-not-known-in-pantry")
        press(RICE)
        press(R.string.name_and_more)
        val swedish = Locale.forLanguageTag("sv").getDisplayLanguage(Locale.forLanguageTag(say(R.string.language_tag)))
        write(hasText(say(R.string.name_in, swedish)), "grötri")
        waitFor(R.string.ica_calls_it)
        picture("thing-ica-name")
        press("Grötris")
        press(R.string.save)
        waitUntil("ICA places it") { Regex("\"articleGroupId\":9[^}]*\"Grötris\"").containsMatchIn(atIca()) }
        goBack()
        goBack()
        runBlocking { elin.lists.updateList(listId, UpdateListInput(lang = ListLang.AS_WRITTEN)) }
    }

    @Test
    fun keepsAListInStepWithIca() = with(hands) {
        signIn(phoneLink())
        pressIcon(R.string.your_account)
        press(R.string.the_server)
        press("ICA")
        press(R.string.ica_on)
        waitUntil("ICA is on") { elin.server.getServerSettings().icaOn }
        waitFor(hasText(say(R.string.ica_on)) and isOn() and isEnabled())
        picture("server-ica")
        goBack()
        goBack()
        waitFor(R.string.ica_short)
        goBack()

        press(HERE)
        waitFor("Mjölk")
        openIca()
        waitFor(R.string.ica_link_text)
        picture("ica-sign-in")
        signInToIca("fel")
        waitFor(R.string.ica_wrong)
        signInToIca(PASSWORD)
        press(THERE)
        waitFor(hasText(say(R.string.ica_first, THERE), substring = true))
        picture("ica-pick")
        press(R.string.ica_link)
        waitFor(R.string.ica_goes_with_there, THERE)
        waitUntil("What was here is there") { "Mjölk" in atIca() && "Äpplen" in atIca() }
        waitUntil("What was there is here") { item("Knäckebröd") != null && item("Krossade tomater") != null }
        press(R.string.ica_sync_now)
        waitFor(R.string.ica_in_step)
        picture("ica-linked")
        goBack()

        shop()
        scrollTo(row("Knäckebröd"))
        press(row("Knäckebröd"))
        waitUntil("It is ticked there") { Regex("\"isStrikedOver\":true").findAll(atIca()).count() == 1 }
        press(R.string.done)
        waitFor(R.string.shop)

        takesNamesFromIca()
        leadsToThePantry()

        atIca("/sign-out")
        openIca()
        press(R.string.ica_sync_now)
        waitFor(R.string.ica_again_text)
        goBack()
        waitFor(R.string.ica_again)
        picture("ica-again")
        pressIcon(R.string.ica_sign_in)
        signInToIca(PASSWORD)
        waitFor(R.string.ica_in_step)
        goBack()
        waitUntilGone(say(R.string.ica_again))
        goBack()

        pressIcon(R.string.your_account)
        press(say(R.string.ica_goes_with, THERE))
        waitFor(R.string.ica_pair, HERE, THERE)
        picture("account-ica")
        press(R.string.ica_sign_out)
        confirm(R.string.ica_sign_out)
        waitUntil("The link is gone") { elin.ica.getIcaStatus().links.isEmpty() }
        waitFor(hasSetTextAction() and hasText(say(R.string.ica_personal_number)))
    }
}
