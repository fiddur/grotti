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

    @Test
    fun `match the start of any word`() {
        assertTrue(isNamed("Vispgrädde", "visp"))
        assertTrue(isNamed("Röda linser", "lin"))
        assertTrue(isNamed("Röda linser", "röda l"))
        assertFalse(isNamed("Vispgrädde", "grädde"))
    }

    @Test
    fun `are what is on the list and what was bought before, without the server`() {
        assertEquals(listOf("Mjölk", "Mjöl"), shown.matching("mj", null).names())
        assertEquals(emptyList(), shown.matching(" ", null))
    }

    @Test
    fun `come from the server first, and each thing once`() {
        val asked = Suggested("mj", listOf(suggestion("mjölk", "Mjölk"), suggestion("Lättdryck")))

        assertEquals(listOf("mjölk", "Lättdryck", "Mjöl"), shown.matching("Mj", asked).names())
        assertEquals(listOf("mjölk", "Mjöl"), shown.matching("mjö", asked).names())
    }

    @Test
    fun `what is often bought is not on the list already`() {
        val often = listOf(suggestion("Kaffe"), suggestion("mjölk"), suggestion("Linser", thing = "lentils"), suggestion("x", "x"))

        assertEquals(listOf("Kaffe"), shown.oftenBought(often).names())
    }

    @Test
    fun `what is often bought stays in its place until all of it is on the list`() {
        val before = listOf(suggestion("mjölk"), suggestion("Kaffe"))
        val later = listOf(suggestion("Te"))

        assertEquals(listOf("mjölk", "Kaffe"), shown.stillOften(before, later).names())
        assertEquals(listOf("Te"), shown.stillOften(before.take(1), later).names())
        assertEquals(listOf("Te"), shown.stillOften(emptyList(), later).names())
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
