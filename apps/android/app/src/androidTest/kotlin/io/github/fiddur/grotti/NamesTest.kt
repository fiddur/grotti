package io.github.fiddur.grotti

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isOff
import androidx.compose.ui.test.isOn
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.AddThingsInput
import io.github.fiddur.grotti.api.models.CreateListInput
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangName
import io.github.fiddur.grotti.api.models.ListLang
import io.github.fiddur.grotti.api.models.NewItem
import io.github.fiddur.grotti.api.models.NewLangName
import io.github.fiddur.grotti.api.models.NewThing
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.api.models.UpdateListInput
import io.github.fiddur.grotti.api.models.UpdateThingInput
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.Locale

private const val LIST = "For the camp"
private const val MARSHMALLOWS = "Skumkanoner"
private const val CORN = "Majskolvar"

/** First in the alphabet, since only a few of all that the other tests have bought are shown. */
private const val SHARED = "almonds"

/** Shows a list in English, for things that have Swedish names in the pantry. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class NamesTest {
    @get:Rule(order = 0)
    val look = Look()

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    @get:Rule(order = 9)
    val failure = PictureOfFailure()

    private val hands = Hands(rule)
    private val elin = Grotti(server, BuildConfig.VERSION_NAME, { null }, browserOf("cookie"))

    private val homeId by lazy {
        runBlocking { elin.households.listHouseholds().households.first { it.name == "Ekbacken" }.id }
    }

    private val listId by lazy {
        runBlocking {
            val list = elin.lists.createList(CreateListInput(LIST, homeId)).list
            elin.items.addItems(list.id, AddItemsInput(listOf(NewItem(MARSHMALLOWS), NewItem(CORN))))
            list.id
        }
    }

    private suspend fun things(): List<Thing> =
        elin.pantry.getPantry(homeId).things.filter { it.removed == null && it.name in listOf(MARSHMALLOWS, CORN) }

    private suspend fun removeThings() = things().forEach { elin.pantry.removeThing(it.id) }

    private fun leave() = runBlocking { rule.activity.phone.leaveServer() }

    private fun english(): Pair<String, String> {
        val name = Locale.ENGLISH.getDisplayLanguage(Locale.forLanguageTag(hands.say(R.string.language_tag)))

        return name to name.replaceFirstChar { it.uppercase() }
    }

    @Before
    fun start() {
        runBlocking {
            removeThings()
            elin.pantry.addThings(homeId, AddThingsInput(listOf(NewThing(MARSHMALLOWS), NewThing(CORN))))
        }
        listId
        leave()
    }

    @After
    fun putBack() {
        leave()
        runBlocking {
            elin.lists.deleteList(listId)
            removeThings()
        }
    }

    @Test
    fun showsAListInAnotherLanguage() = with(hands) {
        val (english, englishFirst) = english()
        signIn(phoneLink())
        press(LIST)
        waitFor(CORN)
        pressIcon(R.string.list_menu)
        press(R.string.name_and_sorting)
        press(hasContentDescription("${say(R.string.names_lang)}: ${say(R.string.names_as_written)}"))
        press(englishFirst)
        waitFor(R.string.names_lang_text)
        picture("list-language")
        press(R.string.save)

        press(CORN)
        write(R.string.name, "corn cobs")
        val remembering = hasText(say(R.string.remember_name_in, english))
        waitFor(remembering and isOff())
        press(remembering)
        waitFor(remembering and isOn())
        picture("item-name-in-language")
        enter("corn cobs")
        waitFor(heading and hasText("corn cobs"))
        waitUntil("the name is remembered") {
            things().any { it.name == CORN && it.langNames == listOf(LangName(Lang.EN, "corn cobs")) }
        }
        goBack()
        goBack()

        press(R.string.pantry)
        write(R.string.where_is_it, "skum")
        press(MARSHMALLOWS)
        press(R.string.name_and_more)
        write(hasText(say(R.string.name_in, english)), "marshmallows")
        picture("thing-names")
        press(R.string.save)
        waitFor(R.string.also_called, "marshmallows")
        press(R.string.on_lists, LIST)
        waitFor(heading and hasText("marshmallows"))
        waitUntil("the server shows it in English too") {
            elin.lists.getList(listId).items.map { it.nameHere ?: it.name }.toSet() == setOf("corn cobs", "marshmallows")
        }
    }

    @Test
    fun tellsTwoThingsWithTheSameNameApart() = with(hands) {
        runBlocking {
            things().forEach { elin.pantry.updateThing(it.id, UpdateThingInput(langNames = listOf(NewLangName(Lang.EN, SHARED)))) }
            elin.lists.updateList(listId, UpdateListInput(lang = ListLang.EN))
            elin.lists.getList(listId).items.forEach { elin.items.tickItem(listId, it.id) }
            elin.items.clearTicked(listId)
        }
        signIn(phoneLink())
        press(LIST)
        press(R.string.add)
        waitFor(R.string.often_bought)
        waitFor(hasText(SHARED) and hasText(MARSHMALLOWS, substring = true))
        waitFor(hasText(SHARED) and hasText(CORN, substring = true))
        picture("same-names")
    }
}
