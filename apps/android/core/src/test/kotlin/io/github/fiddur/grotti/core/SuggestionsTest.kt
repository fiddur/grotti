package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Suggestion
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class SuggestionsTest {
    private fun suggestion(name: String, item: String? = null, thing: String? = null) =
        Suggestion(name, thing, item, emptyList(), null, null, emptyList())

    private val shown = ShownList(
        list("week"),
        emptyList(),
        listOf(item("Mjölk"), item("Röda linser").copy(thingId = "lentils")),
        boughtBefore = listOf("Mjöl", "mjölk"),
    )

    private fun List<Suggestion>.names() = map { it.name }

    private fun Matching.names() = first.names() to later.names()

    @Test
    fun `match the start of any word`() {
        assertTrue(isNamed("Vispgrädde", "visp"))
        assertTrue(isNamed("Röda linser", "lin"))
        assertTrue(isNamed("Röda linser", "röda l"))
        assertFalse(isNamed("Vispgrädde", "grädde"))
    }

    @Test
    fun `are what is on the list and what was bought before, without the server`() {
        assertEquals(listOf("Mjölk", "Mjöl"), shown.matching("mj", null).first.names())
        assertEquals(emptyList(), shown.matching(" ", null).first)
    }

    @Test
    fun `come from the server first, and each thing once`() {
        val asked = Suggested("mj", listOf(suggestion("mjölk", "Mjölk"), suggestion("Lättdryck")))

        assertEquals(listOf("mjölk", "Lättdryck", "Mjöl"), shown.matching("Mj", asked).first.names())
        assertEquals(listOf("mjölk", "Mjöl"), shown.matching("mjö", asked).first.names())
    }

    @Test
    fun `stay where they are when the server answers, with what it adds last`() {
        val typed = shown.matching("mj", null)
        val asked = Suggested("mj", listOf(suggestion("Mjukost"), suggestion("Mjöl", thing = "flour"), suggestion("mj")))
        val answered = shown.matching("mj", asked, typed)

        assertEquals(listOf("Mjölk", "Mjöl") to listOf("Mjukost"), answered.names())
        assertEquals("flour", answered.first.last().thingId)
        assertEquals(listOf("Mjöl", "Mjölk") to emptyList(), shown.matching("mjö", asked, answered).names())
    }

    @Test
    fun `that come late and are called what was written take the row of that`() {
        val typed = shown.matching("grädde", null)
        val cream = suggestion("Grädde", thing = "cream")
        val answered = shown.matching("grädde", Suggested("grädde", listOf(cream, suggestion("Vispgrädde"))), typed)

        assertEquals(null, typed.same)
        assertEquals(cream, answered.same)
        assertEquals(emptyList<String>() to listOf("Vispgrädde"), answered.names())
        assertEquals(null, shown.matching("mjölk", Suggested("mjölk", listOf(suggestion("Mjölk"))), shown.matching("mjölk", null)).same)
    }

    @Test
    fun `of what is often bought stay until all of them are on the list`() {
        val (coffee, bread, eggs) = listOf("Kaffe", "Bröd", "Ägg").map { suggestion(it) }
        val before = listOf(coffee, bread)

        assertEquals(before, shown.copy(items = listOf(item("Kaffe"))).oftenBought(listOf(bread, eggs), before))
        assertEquals(listOf(eggs), shown.copy(items = listOf(item("Kaffe"), item("Bröd"))).oftenBought(listOf(eggs), before))
    }

    @Test
    fun `what is often bought is not on the list already`() {
        val often = listOf(suggestion("Kaffe"), suggestion("mjölk"), suggestion("Linser", thing = "lentils"), suggestion("x", "x"))

        assertEquals(listOf("Kaffe"), shown.oftenBought(often).names())
    }

    @Test
    fun `are bought every so often`() {
        assertEquals(
            listOf(
                HowOften.EveryDay, HowOften.EveryOtherDay, HowOften.Days(4), HowOften.EveryWeek, HowOften.EveryWeek,
                HowOften.EveryOtherWeek, HowOften.Weeks(3),
            ),
            listOf(1.4, 2.0, 4.4, 5.0, 10.0, 14.0, 20.0).map(::howOften),
        )
    }
}
