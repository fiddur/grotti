package io.github.fiddur.grotti

import android.app.LocaleManager
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.LocaleList
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.isNotEnabled
import androidx.compose.ui.test.isOff
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextReplacement
import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.ChoosePictureInput
import io.github.fiddur.grotti.api.models.CreateInviteInput
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.InviteTarget
import io.github.fiddur.grotti.api.models.LangFrom
import io.github.fiddur.grotti.api.models.PictureChoice
import io.github.fiddur.grotti.api.models.Right
import io.github.fiddur.grotti.api.models.ServerSettings
import io.github.fiddur.grotti.api.models.SetPictureInput
import io.github.fiddur.grotti.core.Invitation
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.Base64

private const val WAIT = 30_000L

/** Looks after a household, an account and a server as Elin. Runs against the server that the argument `server` names. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class SettingsTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private val elin = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("cookie"))
    private val olle = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("olle"))

    private val heading = SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)

    private fun say(id: Int, vararg given: Any) = rule.activity.getString(id, *given)

    private fun sayIn(language: String, id: Int): String {
        val spoken = Configuration().apply { setLocales(LocaleList.forLanguageTags(language)) }

        return rule.activity.createConfigurationContext(spoken).getString(id)
    }

    private fun toldToSpeak(): String =
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            rule.activity.phone.language.tag
        } else {
            rule.activity.getSystemService(LocaleManager::class.java).applicationLocales.toLanguageTags()
        }

    private fun waitFor(what: SemanticsMatcher) = rule.waitUntilAtLeastOneExists(what, WAIT)

    private fun waitFor(text: String) = waitFor(hasText(text))

    private fun waitFor(id: Int, vararg given: Any) = waitFor(say(id, *given))

    private fun waitForPage(title: String) = waitFor(heading and hasText(title))

    private fun press(what: SemanticsMatcher) {
        waitFor(what and hasClickAction())
        rule.onAllNodes(what and hasClickAction()).onFirst().performSemanticsAction(SemanticsActions.OnClick)
    }

    private fun press(text: String) = press(hasText(text))

    private fun press(id: Int) = press(say(id))

    private fun confirm(id: Int) = press(hasText(say(id)) and hasAnyAncestor(isDialog()))

    private fun goBack() = press(hasContentDescription(say(R.string.back)))

    private fun write(field: Int, text: String) {
        val wanted = hasSetTextAction() and hasText(say(field))
        waitFor(wanted)
        rule.onNode(wanted).performTextReplacement(text)
    }

    private fun picture(name: String) {
        rule.waitForIdle()
        shoot(name)
    }

    private fun waitOnServer(what: String, isRight: suspend Grotti.() -> Boolean) =
        rule.waitUntil("$what on the server", WAIT) { runBlocking { elin.isRight() } }

    private fun signIn() {
        rule.onNode(hasSetTextAction()).performTextReplacement(phoneLink())
        press(R.string.sign_in)
        waitFor("Veckohandling")
    }

    @Before
    fun startWithoutServer() = runBlocking {
        rule.activity.phone.forgetInvitation()
        rule.activity.phone.leaveServer()
    }

    @After
    fun leave() = startWithoutServer()

    @Test
    fun looksAfterTheHousehold() {
        signIn()
        press(R.string.household)
        waitFor("Maja Ek")
        picture("household")
        val householdId = runBlocking { elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id }

        press(R.string.places)
        waitFor("Kylskåpet")
        picture("places")
        goBack()

        press(R.string.store_order)
        press(R.string.add_section)
        write(R.string.section_name, "Blommor")
        press(R.string.add)
        waitOnServer("The section is") { sectionsOf(householdId).last() == "Blommor" }
        waitFor(R.string.store_order_text)
        press("Blommor")
        press(R.string.move_up)
        waitOnServer("The section is moved") { sectionsOf(householdId).indexOf("Blommor") == 4 }
        goBack()
        waitFor(R.string.store_order_text)
        picture("store-order")
        press("Blommor")
        press(R.string.remove_section)
        waitOnServer("The section is gone") { "Blommor" !in sectionsOf(householdId) }
        waitFor(R.string.store_order_text)
        goBack()
        changesTheLabels(householdId)

        press(R.string.invite_to_household)
        press(R.string.invite_by_link)
        waitFor(R.string.send_link)
        picture("invite")
        waitOnServer("The invitation for many is") { invites.listInvites(householdId).invites.single().forMany == true }
        press(R.string.invite_another)
        press(R.string.invite_stop)
        waitOnServer("No invitation is") { invites.listInvites(householdId).invites.isEmpty() }
        goBack()

        press("Maja Ek")
        waitFor(R.string.remove_from_household)
        picture("member")
    }

    private fun changesTheLabels(householdId: String) {
        press(R.string.labels)
        waitFor(R.string.labels_text)
        picture("labels")
        press(R.string.add_label)
        write(R.string.label_name, "Till helgen")
        press(R.string.add)
        waitOnServer("The label is") { labelsOf(householdId).last() == "Till helgen" }
        waitFor(R.string.labels_text)
        press("Till helgen")
        write(R.string.other_emoji, "nej 🎈🦊")
        waitFor("🦊")
        picture("label-emoji")
        press("🎁")
        press(R.string.save)
        waitOnServer("The label has an emoji") {
            households.getHousehold(householdId).labels.orEmpty().last().emoji == "🎁"
        }
        waitFor(R.string.labels_text)
        press("Till helgen")
        press(R.string.remove_label)
        waitOnServer("The label is gone") { "Till helgen" !in labelsOf(householdId) }
        waitFor(R.string.labels_text)
        goBack()
    }

    private suspend fun Grotti.labelsOf(householdId: String): List<String> =
        households.getHousehold(householdId).labels.orEmpty().map { it.name }

    private suspend fun Grotti.sectionsOf(householdId: String): List<String> =
        households.getHousehold(householdId).sections.map { it.name }

    @Test
    fun looksAfterTheAccount() {
        signIn()
        press(hasContentDescription(say(R.string.your_account)))
        waitFor(R.string.the_server)
        picture("account")

        press(R.string.ways)
        waitFor(R.string.ways_text)
        goBack()

        press(R.string.assistants_and_apps)
        press(R.string.new_key)
        write(R.string.key_name, "Köksskärm")
        press("Veckohandling")
        picture("new-key")
        press(R.string.make_key)
        waitFor(R.string.key_made_text)
        press(R.string.done)

        press("Köksskärm")
        press(R.string.right_lists_write)
        press(R.string.save)
        waitOnServer("The key may write") {
            me.listConnectedApps().apps.any { it.name == "Köksskärm" && Right.LISTS_COLON_WRITE in it.rights }
        }
        waitFor(R.string.mcp_address)
        picture("apps")
        press("Köksskärm")
        press(R.string.remove)
        confirm(R.string.remove)
        waitOnServer("The key is gone") { me.listConnectedApps().apps.none { it.name == "Köksskärm" } }
    }

    /** The pages of the phone itself, where a picture is chosen, are not ours to press. */
    @Test
    fun showsAndRemovesAPicture() {
        val image = Base64.getEncoder().encodeToString(squareOf { halves(600, 400).inputStream() })
        val given = runBlocking { elin.me.setPicture(SetPictureInput(image)).picture }
        try {
            signIn()
            press(hasContentDescription(say(R.string.your_account)))
            press(R.string.name_and_language)
            waitFor(R.string.picture_text)
            rule.waitUntil("The picture is kept", WAIT) { File(rule.activity.cacheDir, "pictures/$given").exists() }
            picture("own-picture")

            press(R.string.remove_picture)
            waitOnServer("The picture is removed") { me.getMe().picture == null }
            waitFor(hasText(say(R.string.remove_picture)) and isNotEnabled())
        } finally {
            runBlocking { elin.me.choosePicture(ChoosePictureInput(PictureChoice.GOOGLE)) }
        }
    }

    /** Ends as it began, since the tests run more than once with the same person. */
    @Test
    fun speaksTheLanguageThatIsChosen() {
        signIn()
        press(hasContentDescription(say(R.string.your_account)))
        press(R.string.name_and_language)
        waitFor(R.string.language_text)
        picture("language")

        val (name, language) = if (say(R.string.language_tag) == "sv") "English" to "en" else "Svenska" to "sv"
        press(name)
        waitFor(sayIn(language, R.string.language_text))
        waitOnServer("The language is") { me.getMe().run { lang.value == language && langFrom == LangFrom.PERSON } }
        assertEquals(language, toldToSpeak())
        picture("language-chosen")

        press(sayIn(language, R.string.language_of_device))
        waitOnServer("No language is") { me.getMe().langFrom == LangFrom.DEVICE }
        rule.waitUntil("The app speaks as the phone", WAIT) { toldToSpeak() == "" }
    }

    @Test
    fun looksAfterTheServer() {
        signIn()
        press(hasContentDescription(say(R.string.your_account)))
        press(R.string.the_server)
        waitFor(R.string.this_server)
        picture("server")

        press(R.string.users)
        waitFor("Maja Ek")
        picture("users")
        press("Maja Ek")
        press(R.string.pause)
        confirm(R.string.pause)
        press(R.string.resume)
        waitFor(R.string.pause)
        picture("user")
        assertEquals(listOf(false), runBlocking { elin.server.listUsers().users.filter { it.name == "Maja Ek" }.map { it.paused } })
        goBack()
        waitFor(R.string.find_user)
        goBack()

        press(R.string.this_server)
        write(R.string.run_by, "Elin Ek")
        press(R.string.save)
        waitOnServer("Who runs the server") { server.getServerSettings().runBy == "Elin Ek" }
        rule.waitUntilDoesNotExist(hasText(say(R.string.save)), WAIT)
        write(R.string.contact_email, "elin@example.org")
        press(R.string.save)
        waitOnServer("The email for questions") { server.getServerSettings().contactEmail == "elin@example.org" }
        picture("server-contact")
        write(R.string.contact_email, "")
        press(R.string.save)
        waitOnServer("No email for questions") { server.getServerSettings().contactEmail == "" }
        rule.waitUntilDoesNotExist(hasText(say(R.string.save)), WAIT)
        write(R.string.run_by, "")
        press(R.string.save)
        waitOnServer("Nobody who runs the server") { server.getServerSettings().runBy == "" }
        goBack()

        press(R.string.assistants_and_apps)
        turnsOffAndOn(R.string.keys_on) { keysOn }
        picture("server-apps")
    }

    private fun turnsOffAndOn(id: Int, isOn: ServerSettings.() -> Boolean) {
        press(id)
        waitOnServer("It is off") { !server.getServerSettings().isOn() }
        waitFor(hasText(say(id)) and isOff() and isEnabled())
        press(id)
        waitOnServer("It is on") { server.getServerSettings().isOn() }
    }

    @Test
    fun doesNotAskAgainAboutAnInvitationForManyThatWasUsedInTheBrowser() {
        val made = runBlocking {
            val household = elin.households.listHouseholds().households.first { it.name == "Ekbacken" }
            elin.invites.createInvite(CreateInviteInput(InviteTarget.HOUSEHOLD, household.id, forMany = true))
        }
        try {
            signIn()
            val phone = rule.activity.phone
            rule.runOnUiThread {
                phone.invite(Invitation(server, made.token))
                phone.haveGoneToBrowser()
            }
            rule.waitUntil(WAIT) { phone.invited.value == null }
            waitFor(R.string.household)
        } finally {
            runBlocking { elin.invites.revokeInvite(made.invite.id) }
        }
    }

    @Test
    fun joinsAListWithAnInvitation() {
        val list = runBlocking { olle.lists.createList(CreateListInput("Festen", householdId = null)).list }
        try {
            val link = runBlocking { olle.invites.createInvite(CreateInviteInput(InviteTarget.LIST, listId = list.id)).url }
            val token = link.substringAfter("#")
            val open = "grotti://join?address=${Uri.encode(server)}&token=$token".toUri()

            rule.activity.startActivity(Intent(Intent.ACTION_VIEW, open))
            waitFor(R.string.join_in_browser)
            waitForPage(say(R.string.join_list, "Olle Ek"))
            picture("invited")
            press(R.string.not_now)
            waitFor(R.string.other_server)
            startWithoutServer()

            signIn()
            rule.activity.startActivity(Intent(Intent.ACTION_VIEW, open))
            waitFor(R.string.join_as, "Elin Ek")
            picture("join")
            press(say(R.string.join_as, "Elin Ek"))
            waitForPage("Festen")

            press(hasContentDescription(say(R.string.list_menu)))
            press(R.string.who_sees_it)
            waitFor(R.string.invite_by_link)
            waitFor("Elin Ek")
            picture("share")
        } finally {
            runBlocking { olle.lists.deleteList(list.id) }
        }
    }
}
