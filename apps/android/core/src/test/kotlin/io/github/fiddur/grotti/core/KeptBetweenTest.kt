package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.FeedingApp
import io.github.fiddur.grotti.api.models.Kept
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Removal
import io.github.fiddur.grotti.api.models.Touch
import kotlin.test.Test
import kotlin.test.assertEquals

class KeptBetweenTest {
    private val gun = elin.copy(id = "gun", name = "Gun", accountId = "gun")
    private val olle = elin.copy(id = "olle", name = "Olle", accountId = "olle")
    private fun touch(by: Author, at: String) = Touch(3, by, at, Deed.AMOUNT, 2.0, "krukor", null, null)
    private val kept = Kept(
        Removal(4, 1, elin, "2026-12-27T14:37:00.000Z", Deed.REMOVED, null),
        listOf(touch(gun, "2026-12-27T14:39:00.000Z"), touch(olle, "2026-12-27T14:36:00.000Z")),
    )

    @Test
    fun `tells what was done in the order it happened`() {
        assertEquals(
            listOf("Olle" to Quantity(2.0, "krukor"), "Elin" to null, "Gun" to Quantity(2.0, "krukor")),
            kept.deeds().map { it.by.name to it.amount },
        )
    }

    @Test
    fun `names the one who looks before others`() {
        val (me, other) = Between.Me to Between.Other("Gun")

        assertEquals(KeptBetween(me, other), kept.between(elin))
        assertEquals(KeptBetween(Between.Other("Elin"), me), kept.between(olle))
        assertEquals(KeptBetween(Between.Other("Elin"), other), kept.between(null))
        assertEquals(KeptBetween(me, Between.Other(null)), kept.copy(because = emptyList()).between(elin))
    }

    @Test
    fun `names the app, not who connected it, when it is about what the app needs`() {
        val burner = elin.copy(id = "elin-burner", through = "Sage Burner")
        val comment = touch(elin, "2026-12-27T14:36:00.000Z").copy(did = Deed.COMMENTED)
        val gone = Kept(Removal(4, 1, burner, "2026-12-27T14:37:00.000Z", Deed.NEEDS, null), listOf(comment))
        val cleared = Kept(kept.removal, listOf(touch(burner, "2026-12-27T14:36:00.000Z").copy(did = Deed.NEEDS)))
        val app = Between.Other("Sage Burner")

        assertEquals(KeptBetween(app, Between.Me), gone.between(elin))
        assertEquals(KeptBetween(Between.Me, app), cleared.between(elin))
        assertEquals(listOf("Elin" to false, "Sage Burner" to true), gone.deeds().map { it.by.name to it.isRemoval })
    }

    @Test
    fun `an app that keeps the list up to date has added what is on it`() {
        val burner = elin.copy(id = "elin-burner", through = "Sage Burner")
        val rice = item("rice").copy(addedBy = burner)
        val fed = list("week").copy(fedBy = listOf(FeedingApp("Sage Burner", null, "2026-12-27T14:37:00.000Z")))

        assertEquals("Sage Burner", rice.adderOn(fed).name)
        assertEquals(burner, rice.adderOn(list("week")))
        assertEquals(elin, item("milk").adderOn(fed))
    }
}
