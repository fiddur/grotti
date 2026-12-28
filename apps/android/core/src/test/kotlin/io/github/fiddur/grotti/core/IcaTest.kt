package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.IcaLink
import io.github.fiddur.grotti.api.models.IcaLinkState
import io.github.fiddur.grotti.api.models.IcaList
import io.github.fiddur.grotti.api.models.IcaStatus
import io.github.fiddur.grotti.api.models.IcaUnknown
import io.github.fiddur.grotti.api.models.LinkIcaListInput
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.api.models.NoticeKind
import io.github.fiddur.grotti.api.models.Person
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

private val elinHere = Person("elin", "Elin")
private val olle = Person("olle", "Olle")

private fun link(list: String, through: Person) = IcaLink(list, "Handla", through, IcaLinkState.IN_STEP, null, null)

class IcaTest {
    @Test
    fun `only the links through someone's own account are theirs`() {
        val status = IcaStatus(available = true, signedIn = true, listOf(link("week", elinHere), link("party", olle)))

        assertEquals(MyIca(listOf(link("week", elinHere)), mustSignInAgain = false, hasAnything = true), status.of("elin"))
        assertEquals(emptyList(), status.of("maja").links)
    }

    @Test
    fun `someone with links has to sign in again when ICA no longer knows them, and not otherwise`() {
        val status = IcaStatus(available = true, signedIn = false, listOf(link("week", elinHere)))

        assertTrue(status.of("elin").mustSignInAgain)
        assertFalse(status.of("olle").mustSignInAgain)
        assertFalse(status.copy(signedIn = true).of("elin").mustSignInAgain)
    }

    @Test
    fun `there is something about ICA where it is offered, and as long as someone uses it`() {
        val nothing = IcaStatus(available = false, signedIn = false, emptyList())

        assertFalse(nothing.of("elin").hasAnything)
        assertFalse(nothing.copy(links = listOf(link("week", olle))).of("elin").hasAnything)
        assertTrue(nothing.copy(available = true).of("elin").hasAnything)
        assertTrue(nothing.copy(signedIn = true).of("elin").hasAnything)
        assertTrue(nothing.copy(links = listOf(link("week", elinHere))).of("elin").hasAnything)
    }

    @Test
    fun `what ICA got another name for came from the pantry, also for someone who does not see it`() {
        val rice = IcaUnknown("rice", "Porridge rice", "Grötris", "thing")

        assertTrue(rice.isFromPantry(seesPantry = true))
        assertTrue(rice.copy(thingId = null).isFromPantry(seesPantry = false))
        assertFalse(rice.copy(thingId = null).isFromPantry(seesPantry = true))
        assertFalse(rice.copy(thingId = null, nameThere = "Porridge rice").isFromPantry(seesPantry = false))
    }

    @Test
    fun `the list with the same name is suggested, and otherwise a new one with that name`() {
        val there = listOf(IcaList("1", "Handla", 2), IcaList("2", " veckohandling", 0))

        assertEquals("2", there.namedAs("Veckohandling")?.id)
        assertNull(there.namedAs("Fest"))
        assertEquals(LinkIcaListInput(icaListId = "2"), list("Veckohandling").linkTo(there[1]))
        assertEquals(LinkIcaListInput(newName = "Fest"), list("Fest").linkTo(null))
    }

    @Test
    fun `the one whose account it is and the one who runs the list may stop the link`() {
        assertTrue(list("week").mayStopIca(elinHere, "elin"))
        assertFalse(list("week").mayStopIca(olle, "elin"))
        assertTrue(list("week").copy(canManage = true).mayStopIca(olle, "elin"))
    }

    @Test
    fun `a list waits for the one whose account it goes through`() {
        val stopped = list("week").copy(icaName = "Handla", icaState = IcaLinkState.SIGN_IN_AGAIN, icaThrough = olle)

        assertEquals(IcaWaitsFor.You, stopped.icaWaitsFor("olle"))
        assertEquals(IcaWaitsFor.Other("Olle"), stopped.icaWaitsFor("elin"))
        assertEquals(IcaWaitsFor.Other(null), stopped.copy(icaThrough = null).icaWaitsFor(null))
        assertNull(stopped.copy(icaState = IcaLinkState.WAITING).icaWaitsFor("olle"))
        assertNull(list("week").icaWaitsFor("olle"))
    }

    @Test
    fun `a notice about one list is not about signing in`() {
        val notice = Notice("1", NoticeKind.APP_STOPPED, NOON, null, "ICA", null, null, null, null, null)

        assertTrue(notice.isAboutIcaSignIn)
        assertFalse(notice.copy(listId = "week").isAboutIcaSignIn)
        assertFalse(notice.copy(kind = NoticeKind.SIGN_IN_LINK_MADE).isAboutIcaSignIn)
    }
}
