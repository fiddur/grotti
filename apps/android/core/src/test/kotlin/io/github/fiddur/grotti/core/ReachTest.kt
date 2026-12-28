package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.CreateApiKeyInput
import io.github.fiddur.grotti.api.models.Right
import io.github.fiddur.grotti.api.models.UpdateConnectedAppInput
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ReachTest {
    @Test
    fun `gives what a greater right includes`() {
        assertTrue(listOf(Right.LISTS_COLON_WRITE).gives(Right.LISTS_COLON_ADD))
        assertTrue(listOf(Right.PANTRY_COLON_WRITE).gives(Right.PANTRY_COLON_READ))
        assertFalse(listOf(Right.LISTS_COLON_ADD).gives(Right.LISTS_COLON_READ))
    }

    @Test
    fun `turns on what a right includes, and off what would give it anyway`() {
        assertEquals(
            listOf(Right.LISTS_COLON_READ, Right.LISTS_COLON_ADD, Right.LISTS_COLON_WRITE),
            emptyList<Right>().with(Right.LISTS_COLON_WRITE),
        )
        assertEquals(listOf(Right.LISTS_COLON_ADD), listOf(Right.LISTS_COLON_WRITE).without(Right.LISTS_COLON_READ))
        assertEquals(
            listOf(Right.LISTS_COLON_READ, Right.PANTRY_COLON_READ),
            listOf(Right.PANTRY_COLON_WRITE, Right.LISTS_COLON_READ).without(Right.PANTRY_COLON_WRITE),
        )
    }

    @Test
    fun `makes a key without what is of no use to it`() {
        val picked = Reach(listOf(Right.LISTS_COLON_READ), listIds = setOf("week"), householdIds = setOf("home"))

        assertEquals(
            CreateApiKeyInput("Screen", listOf(Right.LISTS_COLON_READ), listIds = listOf("week"), householdIds = emptyList()),
            newKey(" Screen ", picked),
        )
        assertEquals(
            CreateApiKeyInput(
                "Screen",
                listOf(Right.LISTS_COLON_READ, Right.HOUSEHOLDS_COLON_WRITE),
                everyList = true,
                everyHousehold = true,
            ),
            newKey(
                "Screen",
                picked.copy(
                    rights = listOf(Right.HOUSEHOLDS_COLON_WRITE, Right.LISTS_COLON_READ),
                    everyList = true,
                    everyHousehold = true,
                ),
            ),
        )
    }

    @Test
    fun `tells only of the lists and households that were changed`() {
        val before = Reach(listOf(Right.LISTS_COLON_READ, Right.PANTRY_COLON_READ), listIds = setOf("week", "pharmacy"), everyHousehold = true)

        assertEquals(UpdateConnectedAppInput(before.rights), changesIn(before, before))
        assertEquals(
            UpdateConnectedAppInput(before.rights, listIds = listOf("week")),
            changesIn(before, before.copy(listIds = setOf("week"))),
        )
        assertEquals(
            UpdateConnectedAppInput(before.rights, everyList = true, householdIds = listOf("home")),
            changesIn(before, before.copy(everyList = true, everyHousehold = false, householdIds = setOf("home"))),
        )
        assertEquals(
            UpdateConnectedAppInput(listOf(Right.LISTS_COLON_READ), householdIds = emptyList()),
            changesIn(before, before.copy(rights = listOf(Right.LISTS_COLON_READ))),
        )
    }
}
