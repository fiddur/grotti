package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.Count
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class CountingTest {
    private val home = household("dairy").copy(places = listOf(place("larder"), place("fridge")))

    private fun shownWith(vararg things: Thing) = ShownPantry(home, Things(things.toList()))

    @Test
    fun `an amount follows others until someone writes, and is sent once`() {
        val field = AmountWritten("500 g")
        assertEquals(AmountWritten("400 g"), field.follow("400 g"))

        val writing = field.write("300 g")
        assertEquals(writing, writing.follow("400 g"))

        val (sent, count) = writing.done("500 g")
        assertEquals(JustWritten(Quantity(300.0, "g")), count)
        assertNull(sent.done("500 g").second)
        assertEquals(AmountWritten("300 g"), sent.follow("300 g"))
    }

    @Test
    fun `an amount that cannot be read is told, and one that is the same is not sent`() {
        val (wrong, none) = AmountWritten("500 g").write("many").done("500 g")
        assertEquals(true, wrong.isWrong)
        assertNull(none)
        assertNull(AmountWritten("500 g").write("400 g").done("400 g").second)
        assertEquals(JustWritten(null), AmountWritten("500 g").write(" ").done("500 g").second)
    }

    @Test
    fun `a level goes with what stands in the field, whether it has been sent or not`() {
        val rice = thing("rice", 1, "Rice", stock("larder", StockLevel.SOME, 500.0, "g")).stock.single()
        val field = AmountWritten("500 g")
        val now = "500 g"
        fun some(written: AmountWritten) = written.choose(StockLevel.SOME, rice, now).second

        assertEquals(Count(StockLevel.SOME, 500.0, "g"), some(field))
        assertEquals(Count(StockLevel.SOME, 2.0, "kg"), some(field.write("2 kg")))
        assertEquals(Count(StockLevel.SOME, 2.0, "kg"), some(field.write("2 kg").done(now).first))
        assertEquals(Count(StockLevel.SOME), some(field.write("")))
        assertEquals(Count(StockLevel.SOME), some(field.write("").done(now).first))
        assertEquals(Count(StockLevel.SOME), some(field.write("0")))
        assertNull(some(field.write("many")))
    }

    @Test
    fun `plenty takes away what stands in the field, and it is not sent afterwards`() {
        val rice = thing("rice", 1, "Rice", stock("larder", StockLevel.SOME, 500.0, "g")).stock.single()
        val (after, count) = AmountWritten("500 g").write("2 kg").choose(StockLevel.PLENTY, rice, "500 g")

        assertEquals(Count(StockLevel.PLENTY), count)
        assertEquals("", after.text)
        assertNull(after.done("500 g").second)
        assertEquals(Count(StockLevel.SOME), after.choose(StockLevel.SOME, rice, "500 g").second)
        assertEquals(AmountWritten("1 kg"), after.follow("1 kg"))
    }

    @Test
    fun `what is written in the field says at once if there is some`() {
        val empty = AmountWritten("")

        assertEquals(StockLevel.SOME, empty.write("2 dl").levelOver(StockLevel.OUT, ""))
        assertEquals(StockLevel.SOME, empty.write("2 dl").done("").first.levelOver(StockLevel.OUT, ""))
        assertEquals(StockLevel.SOME, empty.write("2 dl").levelOver(StockLevel.PLENTY, ""))
        assertEquals(StockLevel.OUT, AmountWritten("500 g").write("0").levelOver(StockLevel.SOME, "500 g"))
        assertEquals(StockLevel.SOME, AmountWritten("500 g").write("").levelOver(StockLevel.SOME, "500 g"))
    }

    @Test
    fun `what was sent says nothing of the level any more when that becomes another`() {
        val (sent) = AmountWritten("").write("0").done("")

        assertEquals(StockLevel.OUT, sent.levelOver(StockLevel.SOME, ""))
        assertEquals(AmountWritten(""), sent.followLevel(""))
        assertEquals(StockLevel.SOME, sent.followLevel("").levelOver(StockLevel.SOME, ""))
        assertEquals(AmountWritten("").write("2"), AmountWritten("").write("2").followLevel(""))
    }

    @Test
    fun `the level stays until something that can be read is written`() {
        val empty = AmountWritten("")

        assertEquals(StockLevel.OUT, empty.levelOver(StockLevel.OUT, ""))
        assertEquals(StockLevel.OUT, empty.write("half").levelOver(StockLevel.OUT, ""))
        assertEquals(StockLevel.OUT, empty.write(" ").levelOver(StockLevel.OUT, ""))
        assertEquals(StockLevel.PLENTY, AmountWritten("500 g").levelOver(StockLevel.PLENTY, "500 g"))
    }

    @Test
    fun `reads the amount in a name, but not in one that a thing already has`() {
        val flour = thing("flour", 1, "Vetemjöl")
        val soda = thing("soda", 2, "7 up")
        val pantry = shownWith(flour, soda)
        val two = Quantity(2.0, "kg")

        assertEquals(ThingWritten("Vetemjöl", flour, two), pantry.read("2 kg vetemjöl"))
        assertEquals(ThingWritten("Vetemjöl", flour, null), pantry.read("vetemjöl"))
        assertEquals(ThingWritten("Vetemjöl", flour, two), pantry.read("vetemjöl", two))
        assertEquals(ThingWritten("Vetemjöl", flour, Quantity(1.0, "kg")), pantry.read("2 kg vetemjöl", Quantity(1.0, "kg")))
        assertEquals(ThingWritten("7 up", soda, null), pantry.read("7 up"))
        assertEquals(ThingWritten("råris", null, two), pantry.read("2 kg råris"))
        assertEquals(ThingWritten("2 kg råris", null, two), pantry.read("2 kg råris", two))
    }

    @Test
    fun `shows places by room, also empty ones, and what has no place last`() {
        val rooms = home.copy(
            places = listOf(place("larder").copy(room = "Köket"), place("cellar"), place("fridge").copy(room = "Köket")),
        )
        val rice = thing("rice", 1, "Rice", stock("larder", StockLevel.SOME), stock("fridge", StockLevel.OUT))
        val salt = thing("salt", 2, "Salt", stock("larder", StockLevel.PLENTY), stock(null, StockLevel.SOME))
        val pantry = ShownPantry(rooms, Things(listOf(rice, salt)))

        assertEquals(
            listOf(
                "room Köket", "place larder", "thing rice larder", "thing salt larder", "place fridge",
                "room ", "place cellar", "place null", "thing salt null",
            ),
            pantry.byPlace().map { it.key },
        )
        assertEquals(listOf("room ", "place cellar"), pantry.byPlace { it?.id == "cellar" }.map { it.key })
        assertEquals(listOf("place larder", "place fridge"), shownWith().byPlace().map { it.key })
    }

    @Test
    fun `finds things by any name or by the note, and places by their room`() {
        val rice = thing("rice", 1, "Jasminris").copy(otherNames = listOf("Ris"), note = "Till sushi")
        val salt = thing("salt", 2, "Salt")
        val pantry = shownWith(rice, salt)

        assertEquals(listOf(rice), pantry.thingsLike("ris"))
        assertEquals(listOf(rice), pantry.thingsLike("Sushi"))
        assertEquals(listOf(salt), pantry.thingsLike("SAL"))
        assertEquals(listOf(place("larder").name), pantry.placesLike(place("larder").name).map { it.name })
    }
}
