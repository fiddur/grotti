package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.merge.hasId

/** What a household has, found by id or by any name without going through all of it. */
class Things(val all: List<Thing>) {
    /** The first id goes before the others, as on the server, so it comes last here. */
    private val there by lazy { all.filter { it.removed == null }.sortedByDescending { it.id } }

    private val byId by lazy { there.flatMap { thing -> (thing.alsoIds + thing.id).map { it to thing } }.toMap() }

    private val byName by lazy {
        val others = there.flatMap { thing -> thing.namesBeside.map { nameKey(it) to thing } }

        (others + there.map { nameKey(it.name) to it }).toMap()
    }

    fun withId(id: String): Thing? = byId[id]

    /** By its own name before other names of others. */
    fun named(name: String): Thing? = byName[nameKey(name)]

    /** What the item is, also before the server has said so. */
    fun of(item: Item): Thing? = of(item.thingId, item.name)

    fun of(thingId: String?, name: String): Thing? = thingId?.let(::withId) ?: named(name)
}

/** Also one that has been removed. */
internal fun List<Thing>.thingWithId(id: String): Thing? = find { it.hasId(id) }
