package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Right

/** In the order that they are shown. The same rules as in packages/shared/src/rights.ts. */
private val inOrder = listOf(
    Right.LISTS_COLON_READ,
    Right.LISTS_COLON_ADD,
    Right.LISTS_COLON_WRITE,
    Right.PANTRY_COLON_READ,
    Right.PANTRY_COLON_WRITE,
    Right.RECIPES_COLON_READ,
    Right.HOUSEHOLDS_COLON_WRITE,
    Right.ACCOUNT_COLON_WRITE,
    Right.SERVER_COLON_WRITE,
    Right.PEOPLE_COLON_ACT,
)

private val included = mapOf(
    Right.LISTS_COLON_WRITE to setOf(Right.LISTS_COLON_READ, Right.LISTS_COLON_ADD),
    Right.PANTRY_COLON_WRITE to setOf(Right.PANTRY_COLON_READ),
)

fun Collection<Right>.gives(wanted: Right): Boolean = any { it == wanted || wanted in included[it].orEmpty() }

val Collection<Right>.usesLists: Boolean
    get() = gives(Right.LISTS_COLON_READ) || gives(Right.LISTS_COLON_ADD)

val Collection<Right>.usesHouseholds: Boolean
    get() = gives(Right.PANTRY_COLON_READ) || gives(Right.HOUSEHOLDS_COLON_WRITE)

fun Collection<Right>.everyRight(): List<Right> = inOrder.filter(::gives)

fun Collection<Right>.with(right: Right): List<Right> = (this + right).everyRight()

/** Also without those that would give it anyway. */
fun Collection<Right>.without(right: Right): List<Right> = everyRight().filterNot { listOf(it).gives(right) }
