package io.github.fiddur.grotti.core.merge

import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ItemPart
import io.github.fiddur.grotti.api.models.ItemPartKind
import io.github.fiddur.grotti.api.models.Tick
import io.github.fiddur.grotti.core.AtHome
import io.github.fiddur.grotti.core.OnTheList
import io.github.fiddur.grotti.core.addUp
import io.github.fiddur.grotti.core.isSamePersonAs
import io.github.fiddur.grotti.core.nameKey
import io.github.fiddur.grotti.core.quantityOf
import io.github.fiddur.grotti.core.whatToBuy

data class NewPart(
    val id: String,
    val kind: ItemPartKind,
    val amount: Double?,
    val unit: String?,
    val label: String? = null,
    val url: String? = null,
)

data class AddedItem(
    val id: String,
    val name: String,
    val thingId: String?,
    val sectionId: String?,
    val part: NewPart,
)

sealed interface ItemDeed {
    data class WriteAmount(val partId: String, val amount: Double?, val unit: String?) : ItemDeed
    data class WriteDetails(
        val name: NewValue<String>? = null,
        val sectionId: NewValue<String?>? = null,
        val addLabels: List<String> = emptyList(),
        val removeLabels: List<String> = emptyList(),
    ) : ItemDeed
    data object Tick : ItemDeed
    data object Untick : ItemDeed

    /** Leaves it for next time. */
    data object PutOff : ItemDeed
    data object BringBack : ItemDeed
    data object Keep : ItemDeed
    data object Remove : ItemDeed
    data object Clear : ItemDeed
    data object PutAway : ItemDeed
    data class AddComment(val commentId: String, val text: String) : ItemDeed
    data class DeleteComment(val commentId: String) : ItemDeed
    data class ChangeNeeds(val parts: List<ItemPart>, val drops: List<String>, val needsMore: Boolean) : ItemDeed
    data object NeedNoMore : ItemDeed
}

private fun Item.held(change: Held.() -> Held): Item {
    val held = Held(touches, removals, kept, removed).change()

    return copy(touches = held.touches, removals = held.removals, kept = held.kept, removed = held.removed)
}

private fun Item.touched(made: Made, did: Deed, amount: Double? = null, unit: String? = null, text: String? = null) =
    held { withTouch(made, touchOf(made, did, amount, unit, text)) }

private fun Item.withoutKnownTicks(made: Made, forNeeds: Boolean = false): Item =
    copy(ticks = ticks.filterNot { made.knows(it.seq, Doer(it.by), it.at, forNeeds) })

private fun Item.withoutKnownNextTimes(made: Made, forNeeds: Boolean = false): Item =
    copy(nextTime = nextTime.orEmpty().filterNot { made.knows(it.seq, Doer(it.by), it.at, forNeeds) })

private fun Item.asLeftToGet(made: Made, forNeeds: Boolean = false): Item =
    withoutKnownTicks(made, forNeeds).withoutKnownNextTimes(made, forNeeds)

private fun List<Tick>.with(made: Made): List<Tick> =
    (filterNot { it.by.isSamePersonAs(made.by) } + Tick(made.seq, made.by, made.at)).inOrder({ it.at }, { it.by.id })

private fun Item.ticked(made: Made): Item = withoutKnownNextTimes(made).run { copy(ticks = ticks.with(made)) }

private fun List<ItemPart>.inOrder() = inOrder({ it.at }, { it.id })

private fun ItemPart.isKnownBy(made: Made): Boolean = made.knows(seq, Doer(by), at)

internal val ItemPart.isTotal: Boolean
    get() = kind == ItemPartKind.TOTAL

private fun Item.withAmount(made: Made, deed: ItemDeed.WriteAmount): Item {
    val (partId, amount, unit) = deed
    val total = ItemPart(partId, made.seq, ItemPartKind.TOTAL, made.by, made.at, amount, unit, null, null)
    val others = parts
        .filterNot { it.isTotal || (it.kind == ItemPartKind.ADDED && it.isKnownBy(made)) }
        .map { if (it.kind == ItemPartKind.RECIPE && it.isKnownBy(made)) it.copy(amount = null, unit = null) else it }
    val last = parts.find { it.isTotal }?.takeUnless { earlier ->
        val current = listOf(earlier.amount, earlier.unit, earlier.id)
        made.winsOver(earlier.seq, earlier.at, listOf(amount, unit, partId), current)
    }

    return copy(parts = (others + (last ?: total)).inOrder())
}

private fun Item.withDetails(made: Made, deed: ItemDeed.WriteDetails): Item {
    val before = Fields(seq, written)
    val named = deed.name?.takeIf { before.mayWrite(made, "name", it.value, name) }
        ?.let { copy(name = it.value, nameHere = null, written = written + ("name" to made.at)) }
        ?: this

    val placed = deed.sectionId?.takeIf { before.mayWrite(made, "section_id", it.value, sectionId) }
        ?.let { named.copy(sectionId = it.value, written = named.written + ("section_id" to made.at)) }
        ?: named
    val marked = deed.addLabels.fold(placed) { item, id -> item.withLabel(made, id, isMarked = true) }

    return deed.removeLabels.fold(marked) { item, id -> item.withLabel(made, id, isMarked = false) }
}

/** Each label is a field of its own, so that two people can mark an item with one each. */
private fun Item.withLabel(made: Made, id: String, isMarked: Boolean): Item {
    val marked = labelIds.orEmpty()
    val field = "label:$id"
    if (!Fields(seq, written).mayWrite(made, field, isMarked, id in marked)) return this

    return copy(
        labelIds = if (isMarked) (marked - id + id).sorted() else marked - id,
        written = written + (field to made.at),
    )
}

private fun Item.withoutComment(id: String): Item {
    val comment = comments.find { it.id == id } ?: return this

    return copy(comments = comments - comment).held { withoutText(comment.seq) }
}

private fun Item.kept(made: Made): Item {
    val wasBought = removals.any { (it.did == Deed.CLEARED || it.did == Deed.PUT_AWAY) && made.knows(it) }

    return (if (wasBought) asLeftToGet(made) else this).held { withKept(made) }
}

private fun Item.withNeeds(made: Made, deed: ItemDeed.ChangeNeeds): Item {
    val gone = deed.drops + deed.parts.map { it.id }
    val changed = copy(parts = (parts.filter { it.id !in gone } + deed.parts).inOrder())

    return if (deed.needsMore) {
        changed.asLeftToGet(made, forNeeds = true).touched(made, Deed.NEEDS)
    } else {
        changed
    }
}

private fun Item.changed(made: Made, deed: ItemDeed): Item = when (deed) {
    is ItemDeed.WriteAmount -> withAmount(made, deed).touched(made, Deed.AMOUNT, deed.amount, deed.unit)

    is ItemDeed.WriteDetails -> withDetails(made, deed).touched(made, Deed.DETAILS, text = deed.name?.value)

    ItemDeed.Tick -> ticked(made).touched(made, Deed.TICKED)

    ItemDeed.Untick -> withoutKnownTicks(made).touched(made, Deed.UNTICKED)

    ItemDeed.PutOff -> copy(nextTime = nextTime.orEmpty().with(made))

    ItemDeed.BringBack -> withoutKnownNextTimes(made)

    is ItemDeed.AddComment ->
        copy(comments = comments.with(made, deed.commentId, deed.text)).touched(made, Deed.COMMENTED, text = deed.text)

    is ItemDeed.DeleteComment -> withoutComment(deed.commentId)

    is ItemDeed.ChangeNeeds -> withNeeds(made, deed)

    ItemDeed.NeedNoMore -> held { withRemoval(removalOf(made, Deed.NEEDS)) }

    ItemDeed.Keep -> kept(made)

    ItemDeed.Remove -> held { withRemoval(removalOf(made, Deed.REMOVED)) }

    ItemDeed.Clear -> held { withRemoval(removalOf(made, Deed.CLEARED)) }

    ItemDeed.PutAway -> held { withRemoval(removalOf(made, Deed.PUT_AWAY)) }
}

private fun newItem(listId: String, made: Made, deed: AddedItem) = Item(
    id = deed.id,
    listId = listId,
    seq = made.seq,
    name = deed.name,
    thingId = deed.thingId,
    sectionId = deed.sectionId,
    labelIds = emptyList(),
    addedBy = made.by,
    addedAt = made.at,
    parts = emptyList(),
    total = emptyList(),
    bought = emptyList(),
    toBuy = emptyList(),
    enough = false,
    ticks = emptyList(),
    comments = emptyList(),
    kept = null,
    removed = null,
    alsoIds = emptyList(),
    touches = emptyList(),
    removals = emptyList(),
    written = emptyMap(),
    nextTime = emptyList(),
)

fun Item.hasId(id: String): Boolean = this.id == id || id in alsoIds

private fun Item.withAdded(made: Made, deed: AddedItem): Item {
    val isFirst = compareTimes(made.at, addedAt) < 0
    val isNeed = deed.part.kind == ItemPartKind.NEED
    val part = deed.part.run { ItemPart(id, made.seq, kind, made.by, made.at, amount, unit, label, url) }

    return asLeftToGet(made, isNeed).copy(
        parts = (parts.filter { it.id != part.id } + part).inOrder(),
        thingId = thingId ?: deed.thingId,
        sectionId = if ("section_id" in written) sectionId else sectionId ?: deed.sectionId,
        addedBy = if (isFirst) made.by else addedBy,
        addedAt = if (isFirst) made.at else addedAt,
        alsoIds = if (hasId(deed.id)) alsoIds else (alsoIds + deed.id).sorted(),
    ).touched(made, if (isNeed) Deed.NEEDS else Deed.ADDED, part.amount, part.unit, part.label)
}

private fun itemToAddTo(all: List<Item>, made: Made, deed: AddedItem): Item? {
    fun isSameThing(item: Item) = deed.thingId != null && item.thingId == deed.thingId
    fun hasSameName(item: Item) =
        (item.thingId == null || deed.thingId == null) && nameKey(item.name) == nameKey(deed.name)

    val items = all.inOrder({ it.addedAt }, { it.id })
    val same = items.filter(::isSameThing) + items.filter(::hasSameName)

    return items.find { it.hasId(deed.id) } ?: same.find { it.removed == null } ?: same.find { it.removed.isUnknownTo(made) }
}

data class AtHomeForItem(val stock: List<AtHome>, val gramsPerDl: Double?)

private val nothingAtHome = AtHomeForItem(emptyList(), null)

fun Item.withTotals(home: AtHomeForItem?): Item {
    val isNeeded = parts.any { it.kind == ItemPartKind.NEED } && parts.none { it.isTotal }
    if (home == null && isNeeded) return copy(total = addUp(parts.mapNotNull { quantityOf(it.amount, it.unit) }, null))

    val (stock, gramsPerDl) = home ?: nothingAtHome
    val sums = whatToBuy(OnTheList(parts, bought, stock, gramsPerDl))

    return copy(total = sums.total, toBuy = sums.toBuy, enough = sums.enough)
}

fun addToItems(items: List<Item>, made: Made, listId: String, deed: AddedItem): Item =
    (itemToAddTo(items, made, deed) ?: newItem(listId, made, deed)).withAdded(made, deed).copy(seq = made.seq)

fun mergeItem(item: Item, made: Made, deed: ItemDeed): Item = item.changed(made, deed).copy(seq = made.seq)

/** It counts in the pantry again only if someone ticked it off between the two times. */
fun Item.isPutAwayAlready(made: Made): Boolean =
    removals.filter { it.did == Deed.PUT_AWAY && (removed != null || it.seq > made.seen) }.any { removal ->
        val (first, last) = listOf(removal.at, made.at).sortedWith(::compareTimes)

        ticks.none { compareTimes(it.at, first) > 0 && compareTimes(it.at, last) <= 0 }
    }
