package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.HouseholdRole
import io.github.fiddur.grotti.api.models.Member
import io.github.fiddur.grotti.api.models.Person
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class FacesTest {
    private val sql = TestSql()
    private val copy = LocalCopy(sql, "0.7.0")

    @AfterTest
    fun close() = sql.close()

    private fun home(vararg people: Person) =
        household().copy(members = people.map { Member(it, HouseholdRole.MEMBER, NOON) })

    private fun by(id: String) = elin.copy(id = id, accountId = id)

    @Test
    fun `knows what everyone in the households and on the lists looks like`() {
        copy.belongsTo(me("elin").copy(picture = "elins"))
        assertEquals("elins", copy.faces().pictureOf(elin))
        assertEquals("elins", copy.person?.picture)

        copy.take(
            listOf(list("week").copy(people = listOf(Person("ida", "Ida", "idas")))),
            listOf(home(Person("elin", "Elin", "newer"), Person("maja", "Maja", null))),
        )
        val faces = copy.faces()

        assertEquals("newer", faces.pictureOf(elin))
        assertEquals("idas", faces.pictureOf(by("ida")))
        assertNull(faces.pictureOf(by("maja")))
        assertNull(faces.pictureOf(by("nils")))
        assertNull(faces.pictureOf(elin.copy(accountId = null)))
    }

    @Test
    fun `forgets a picture that has been removed`() {
        copy.belongsTo(me("elin").copy(picture = "elins"))
        copy.belongsTo(me("elin"))

        assertNull(copy.person?.picture)
        assertNull(copy.faces().pictureOf(elin))
    }
}
