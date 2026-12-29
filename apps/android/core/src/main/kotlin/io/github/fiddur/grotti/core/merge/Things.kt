package io.github.fiddur.grotti.core.merge

import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.FormerName
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.LangName
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockAdded
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.api.models.Touch
import io.github.fiddur.grotti.core.isFormerName
import io.github.fiddur.grotti.core.nameKey
import io.github.fiddur.grotti.core.namesBeside

data class ThingDetails(
    val name: NewValue<String>? = null,
    val otherNames: NewValue<List<String>>? = null,
    val note: NewValue<String>? = null,
    val sectionId: NewValue<String?>? = null,
    val usualPlaceId: NewValue<String?>? = null,
    val skipsPantry: NewValue<Boolean>? = null,
    val alwaysAtHome: NewValue<Boolean>? = null,
    val gramsPerDl: NewValue<Double?>? = null,
    /** Languages that are not here stay as they are, and an empty name takes one away. */
    val langNames: List<LangName>? = null,
)

sealed interface ThingDeed {
    data class AddAgain(val id: String, val name: String, val details: ThingDetails) : ThingDeed
    data class WriteDetails(val details: ThingDetails) : ThingDeed
    data class CountIt(val placeId: String?, val count: Count, val spot: String? = null) : ThingDeed
    data class PutIn(
        val placeId: String?,
        val addedId: String,
        val amount: Double?,
        val unit: String?,
        val spot: String? = null,
    ) : ThingDeed
    data class Move(
        val fromPlaceId: String?,
        val toPlaceId: String?,
        val addedId: String,
        val amount: Double?,
        val unit: String?,
        val spot: String? = null,
    ) : ThingDeed
    data class WriteSpot(val placeId: String?, val spot: String) : ThingDeed
    data class UseUp(val placeId: String?) : ThingDeed
    data class KeepThere(val placeId: String?) : ThingDeed
    data class AddComment(val commentId: String, val text: String) : ThingDeed
    data class DeleteComment(val commentId: String) : ThingDeed
    data object Keep : ThingDeed
    data object Remove : ThingDeed
    data object Restore : ThingDeed
    data class RemovePlace(val placeId: String, val addedId: String) : ThingDeed
}

private fun Thing.asHeld() = Held(touches, removals, kept, removed)

private fun Thing.held(change: Held.() -> Held): Thing {
    val held = asHeld().change()

    return copy(touches = held.touches, removals = held.removals, kept = held.kept, removed = held.removed)
}

private fun Thing.stockIn(placeId: String?): Stock = stock.find { it.placeId == placeId } ?: emptyStock(placeId)

private fun Thing.with(changed: Stock): Thing {
    val others = stock.filter { it.placeId != changed.placeId }

    return copy(stock = (others + changed).sortedBy { it.placeId.orEmpty() })
}

private fun Thing.withLevels(): Thing =
    copy(stock = stock.map { it.copy(usedUp = asHeld().usedUpIn(it.placeId)).withAmounts(gramsPerDl) })

private fun Thing.touchedIn(made: Made, touch: Touch): Thing {
    val touched = held { withTouch(made, touch) }
    val over = removals.filter { it.did == Deed.USED_UP && it !in touched.removals }
    if (over.isEmpty()) return touched

    return touched.with(over.fold(touched.stockIn(touch.placeId), Stock::emptied))
}

private fun Thing.keptIn(placeId: String?, made: Made): Thing {
    val kept = held { withPlaceKept(made, placeId) }
    val usedUp = asHeld().usedUpIn(placeId)
    val isMarked = removals.any {
        it.did == Deed.USED_UP && it.placeId == placeId && it.seq <= made.seen && !asHeld().isInForce(it)
    }
    if (usedUp == null || !isMarked || usedUp in kept.removals) return kept

    return kept.with(kept.stockIn(placeId).emptied(usedUp))
}

private fun List<LangName>.with(new: LangName): List<LangName> =
    (filter { it.lang != new.lang } + listOf(new).filter { it.name.isNotEmpty() }).sortedBy { it.lang.value }

private fun Thing.nameFor(named: LangName): String = langNames.orEmpty().find { it.lang == named.lang }?.name.orEmpty()

private val LangName.field: String
    get() = "lang_names.${lang.value}"

/** What it was ever called, but is not now, so that a row where that was written shows what came instead. */
private fun Thing.withFormerNames(names: List<FormerName>): Thing {
    fun FormerName.isNow() = nameKey(name) == nameKey(lang?.let { nameFor(LangName(it, "")) } ?: this@withFormerNames.name)
    fun FormerName.text() = "${lang?.value.orEmpty()} ${nameKey(name)}"
    val former = (formerNames.orEmpty() + names).filter { it.name.isNotEmpty() && !it.isNow() }
        .sortedBy { "${it.text()} ${it.name}" }
        .associateBy { it.text() }

    return copy(formerNames = former.values.toList())
}

private fun Thing.written(made: Made, details: ThingDetails): Thing {
    val before = Fields(seq, written)
    val at = written.toMutableMap()
    fun <Value> last(field: String, new: NewValue<Value>?, current: Value): Value {
        if (new == null || !before.mayWrite(made, field, new.value, current)) return current
        at[field] = made.at

        return new.value
    }

    return copy(
        name = last("name", details.name, name),
        otherNames = last("other_names", details.otherNames, otherNames),
        note = last("note", details.note, note),
        sectionId = last("section_id", details.sectionId, sectionId),
        usualPlaceId = last("usual_place_id", details.usualPlaceId, usualPlaceId),
        skipsPantry = last("skips_pantry", details.skipsPantry, skipsPantry),
        alwaysAtHome = last("always_at_home", details.alwaysAtHome, alwaysAtHome),
        gramsPerDl = last("grams_per_dl", details.gramsPerDl, gramsPerDl),
        langNames = details.langNames?.fold(langNames.orEmpty()) { names, new ->
            names.with(new.copy(name = last(new.field, NewValue(new.name), nameFor(new))))
        } ?: langNames,
    ).copy(written = at).withFormerNames(
        listOf(FormerName(name = name), FormerName(name = details.name?.value ?: name)) +
            details.langNames.orEmpty().flatMap {
                listOf(FormerName(lang = it.lang, name = nameFor(it)), FormerName(lang = it.lang, name = it.name))
            },
    )
}

private fun Thing.withNames(names: List<String>): Thing {
    val known = (otherNames + name).map(::nameKey).toSet()
    val added = names.associateBy(::nameKey).filterKeys { it !in known }

    return copy(otherNames = otherNames + added.values)
}

/** Fills in what nobody has written. */
private fun Thing.addedAgain(made: Made, deed: ThingDeed.AddAgain): Thing {
    val (id, name, details) = deed
    val (new, others) = details.langNames.orEmpty().partition { it.field !in written && nameFor(it).isEmpty() }
    val known = others.filter { nameKey(it.name) != nameKey(nameFor(it)) }

    return withNames(listOf(name) + namesBeside(details.otherNames?.value.orEmpty(), known)).copy(
        langNames = new.fold(langNames.orEmpty()) { names, one -> names.with(one) },
        alsoIds = if (this.id == id || id in alsoIds) alsoIds else (alsoIds + id).sorted(),
        note = if ("note" in written) note else note.ifEmpty { details.note?.value.orEmpty() },
        sectionId = if ("section_id" in written) sectionId else sectionId ?: details.sectionId?.value,
        gramsPerDl = if ("grams_per_dl" in written) gramsPerDl else gramsPerDl ?: details.gramsPerDl?.value,
    ).written(made, ThingDetails(skipsPantry = details.skipsPantry, alwaysAtHome = details.alwaysAtHome))
}

private fun Thing.withCount(made: Made, deed: ThingDeed.CountIt): Thing {
    val (placeId, count, spot) = deed
    val touch = touchOf(made, Deed.COUNTED, count.amount, count.unit, placeId = placeId)
    val touched = touchedIn(made, touch)

    return touched.with(touched.stockIn(placeId).counted(made, seq, count).withSpot(made, seq, spot))
}

private fun Thing.withPutIn(made: Made, deed: ThingDeed.PutIn): Thing {
    val (placeId, addedId, amount, unit, spot) = deed
    val touched = touchedIn(made, touchOf(made, Deed.PUT_AWAY, amount, unit, placeId = placeId))
    val added = StockAdded(addedId, made.by, made.at, amount, unit)
    val stocked = touched.with(touched.stockIn(placeId).withAdded(made, seq, added).withSpot(made, seq, spot))

    return if (placeId == null) stocked else stocked.written(made, ThingDetails(usualPlaceId = NewValue(placeId)))
}

private fun Thing.withAllMoved(made: Made, deed: ThingDeed.Move): Thing {
    val from = withLevels().stockIn(deed.fromPlaceId)
    val to = stockIn(deed.toPlaceId)
    val there = when (from.level) {
        StockLevel.PLENTY -> to.counted(made, seq, Count(StockLevel.PLENTY))

        StockLevel.SOME -> from.amounts.map { it.amount to it.unit }.ifEmpty { listOf(null to null) }
            .foldIndexed(to) { at, stock, (amount, unit) ->
                stock.withAdded(made, seq, StockAdded("${deed.addedId}-$at", made.by, made.at, amount, unit))
            }

        StockLevel.NOT_COUNTED -> if (from.isThere && !to.isThere) to.counted(made, seq, Count(StockLevel.NOT_COUNTED)) else to

        else -> to
    }

    return with(from.counted(made, seq, Count(StockLevel.OUT))).with(there.withSpot(made, seq, deed.spot))
}

private fun Thing.withStockMoved(made: Made, deed: ThingDeed.Move): Thing {
    val amount = deed.amount ?: return withAllMoved(made, deed)
    val out = StockAdded("${deed.addedId}-out", made.by, made.at, -amount, deed.unit)
    val put = StockAdded("${deed.addedId}-in", made.by, made.at, amount, deed.unit)

    return with(withLevels().stockIn(deed.fromPlaceId).withAdded(made, seq, out))
        .with(stockIn(deed.toPlaceId).withAdded(made, seq, put).withSpot(made, seq, deed.spot))
}

private fun Thing.moved(made: Made, deed: ThingDeed.Move): Thing {
    if (deed.fromPlaceId == deed.toPlaceId) return this

    return listOf(deed.fromPlaceId, deed.toPlaceId)
        .fold(this) { thing, placeId ->
            thing.touchedIn(made, touchOf(made, Deed.MOVED, deed.amount, deed.unit, placeId = placeId))
        }
        .withStockMoved(made, deed)
}

private fun Thing.withoutPlace(made: Made, deed: ThingDeed.RemovePlace): Thing {
    val (placeId, addedId) = deed
    val isThere = stock.any { it.placeId == placeId }
    val moved = if (isThere) withStockMoved(made, ThingDeed.Move(placeId, null, addedId, null, null)) else this

    return moved.held { withoutPlace(placeId) }.copy(
        stock = moved.stock.filter { it.placeId != placeId },
        usualPlaceId = moved.usualPlaceId.takeIf { it != placeId },
    )
}

private fun Thing.withoutComment(id: String): Thing {
    val comment = comments.find { it.id == id } ?: return this

    return copy(comments = comments - comment).held { withoutText(comment.seq) }
}

private fun Thing.changed(made: Made, deed: ThingDeed): Thing = when (deed) {
    is ThingDeed.AddAgain -> addedAgain(made, deed).held { withTouch(made, touchOf(made, Deed.ADDED)) }

    is ThingDeed.WriteDetails -> {
        val touch = touchOf(made, Deed.DETAILS, text = deed.details.name?.value)
        written(made, deed.details).held { withTouch(made, touch) }
    }

    is ThingDeed.CountIt -> withCount(made, deed)

    is ThingDeed.PutIn -> withPutIn(made, deed)

    is ThingDeed.Move -> moved(made, deed)

    is ThingDeed.WriteSpot ->
        with(stockIn(deed.placeId).withSpot(made, seq, deed.spot)).held { withTouch(made, touchOf(made, Deed.DETAILS)) }

    is ThingDeed.UseUp ->
        with(stockIn(deed.placeId)).held { withRemoval(removalOf(made, Deed.USED_UP, deed.placeId)) }

    is ThingDeed.KeepThere -> keptIn(deed.placeId, made)

    is ThingDeed.AddComment ->
        copy(comments = comments.with(made, deed.commentId, deed.text))
            .held { withTouch(made, touchOf(made, Deed.COMMENTED, text = deed.text)) }

    is ThingDeed.DeleteComment -> withoutComment(deed.commentId)

    ThingDeed.Keep -> held { withKept(made) }

    ThingDeed.Remove -> held { withRemoval(removalOf(made, Deed.REMOVED)) }

    ThingDeed.Restore -> held { withTouch(made, touchOf(made, Deed.RESTORED)) }

    is ThingDeed.RemovePlace -> withoutPlace(made, deed)
}

fun mergeThing(thing: Thing, made: Made, deed: ThingDeed): Thing {
    val changed = thing.changed(made, deed)

    return changed.held { withCounts { changed.stockIn(it).countedAt } }.withLevels().copy(seq = made.seq)
}

fun newThing(householdId: String, made: Made, id: String, name: String, details: ThingDetails = ThingDetails()) =
    Thing(
        id = id,
        householdId = householdId,
        seq = made.seq,
        name = name,
        otherNames = details.otherNames?.value.orEmpty(),
        langNames = details.langNames.orEmpty().fold(emptyList()) { names, one -> names.with(one) },
        formerNames = emptyList(),
        note = details.note?.value.orEmpty(),
        sectionId = details.sectionId?.value,
        usualPlaceId = details.usualPlaceId?.value,
        skipsPantry = details.skipsPantry?.value ?: false,
        alwaysAtHome = details.alwaysAtHome?.value ?: false,
        gramsPerDl = details.gramsPerDl?.value,
        stock = emptyList(),
        comments = emptyList(),
        kept = null,
        removed = null,
        alsoIds = emptyList(),
        touches = listOf(touchOf(made, Deed.ADDED)),
        removals = emptyList(),
        written = buildMap {
            if (details.skipsPantry != null) put("skips_pantry", made.at)
            if (details.alwaysAtHome != null) put("always_at_home", made.at)
        },
    )

fun Thing.hasId(id: String): Boolean = this.id == id || id in alsoIds

/** The thing that something with these names is, if it is there already. */
fun thingToAddTo(
    things: List<Thing>,
    made: Made,
    id: String,
    name: String,
    details: ThingDetails = ThingDetails(),
): Thing? {
    val key = nameKey(name)
    val others = namesBeside(details.otherNames?.value.orEmpty(), details.langNames.orEmpty()).map(::nameKey).toSet()
    val inOrder = things.sortedBy { it.id }
    val same = inOrder.filter { nameKey(it.name) == key } +
        inOrder.filter { thing -> thing.namesBeside.any { nameKey(it) == key } } +
        inOrder.filter { nameKey(it.name) in others }

    return inOrder.find { it.hasId(id) }
        ?: same.find { it.removed == null }
        ?: same.find { it.removed.isUnknownTo(made) }
}

/** Whether it was called [name] when something was [made] by someone who did not know better. */
private fun Thing.wasCalledThen(name: String, made: Made): Boolean =
    formerNames.orEmpty().filter { nameKey(it.name) == nameKey(name) }
        .mapNotNull { one -> written[one.lang?.let { LangName(it, "").field } ?: "name"] }
        .any { compareTimes(it, made.at) > 0 || touches.any { touch -> touch.did == Deed.DETAILS && !made.knows(touch) } }

/** What a change to an item is about: the thing that it was before, if it is [known], and the one with its name now. */
data class NamedThings(val known: Thing?, val named: Thing?)

/** Another name makes it another thing. So does a name that the thing no longer has, when someone writes it again. */
fun thingIdAfter(before: Item, after: Item, made: Made, deed: ItemDeed, things: NamedThings): String? {
    val (known, named) = things
    val writes = (deed as? ItemDeed.WriteDetails)?.name?.value
    val isWrittenAgain =
        known != null && known.isFormerName(after.name) && writes != null && nameKey(writes) == nameKey(after.name)
    if (nameKey(before.name) == nameKey(after.name) && !isWrittenAgain) return after.thingId
    val isStillIt = after.parts.any { it.kind == ItemPartKind.NEED } || known?.wasCalledThen(after.name, made) == true

    return named?.id ?: after.thingId.takeIf { isStillIt }
}

/** The thing that an item goes to when it is put away. */
fun thingToPutIn(things: List<Thing>, made: Made, item: Item): Thing? {
    val own = item.thingId?.let { id -> things.find { it.hasId(id) } }

    return own?.takeIf { it.removed == null || it.removed.isUnknownTo(made) }
        ?: thingToAddTo(things, made, item.id, item.name)
}
