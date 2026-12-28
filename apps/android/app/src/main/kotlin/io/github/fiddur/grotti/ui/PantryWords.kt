package io.github.fiddur.grotti.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Stock
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.AtHome
import io.github.fiddur.grotti.core.Between
import io.github.fiddur.grotti.core.DoneTo
import io.github.fiddur.grotti.core.HowLast
import io.github.fiddur.grotti.core.KeptBetween
import io.github.fiddur.grotti.core.OnList
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownPantry
import io.github.fiddur.grotti.core.atHome
import io.github.fiddur.grotti.core.between
import io.github.fiddur.grotti.core.fullName
import io.github.fiddur.grotti.core.inTotal
import io.github.fiddur.grotti.core.isUsedUp
import io.github.fiddur.grotti.core.lastDone
import io.github.fiddur.grotti.core.showQuantities
import io.github.fiddur.grotti.core.stockOf
import java.time.Instant

@Composable
fun nameOfPlace(shown: ShownPantry, placeId: String?): String =
    shown.place(placeId)?.name ?: stringResource(R.string.without_place)

/** Each place, and none, by the id that it is chosen with. */
@Composable
fun placesToChoose(shown: ShownPantry): List<Pair<String?, String>> =
    shown.places.map { it.id to shown.places.fullName(it) } + (null to stringResource(R.string.without_place))

@Composable
fun nameOf(level: StockLevel): String = stringResource(
    when (level) {
        StockLevel.PLENTY -> R.string.level_plenty
        StockLevel.SOME -> R.string.level_some
        StockLevel.OUT -> R.string.level_out
        else -> R.string.level_not_counted
    },
)

val AtHome.hasAmount: Boolean
    get() = level == StockLevel.SOME && amounts.isNotEmpty()

@Composable
fun textOf(atHome: AtHome, showing: Showing): String =
    if (atHome.hasAmount) showQuantities(atHome.amounts, showing) else nameOf(atHome.level)

@Composable
fun thingCount(count: Int): String =
    if (count == 0) stringResource(R.string.things_none) else pluralStringResource(R.plurals.things_count, count, count)

/** One place where a thing is. [howMuch] is only there when the row does not say it already. */
data class Whereabouts(val placeId: String?, val name: String, val spot: String, val howMuch: String)

/** Every place where the thing is, with how much there is when it is in several. */
@Composable
fun whereabouts(shown: ShownPantry, thing: Thing, showing: Showing): List<Whereabouts> {
    val there = shown.stockOf(thing)

    return there.map { stock ->
        val text = textOf(stock.atHome, showing)
        val isSaidByAll = there.all { it.level == stock.level && it.amounts.isEmpty() }
        val howMuch = when {
            there.size == 1 || isSaidByAll || (stock.level == StockLevel.SOME && stock.amounts.isEmpty()) -> ""
            stock.atHome.hasAmount -> text
            else -> text.lowercase()
        }

        Whereabouts(stock.placeId, nameOfPlace(shown, stock.placeId), stock.spot, howMuch)
    }
}

@Composable
fun whereAll(shown: ShownPantry, thing: Thing, showing: Showing): String =
    whereabouts(shown, thing, showing)
        .joinToString { (_, name, spot, howMuch) -> listOf(name, spot, howMuch).filter { it.isNotEmpty() }.joinToString(" ") }

@Composable
private fun alsoIn(shown: ShownPantry, others: List<Stock>): String {
    val names = shown.places.filter { place -> others.any { it.placeId == place.id } }.map { it.name }

    return when {
        names.size == others.size -> stringResource(R.string.also_in, names.joinToString())
        names.isEmpty() -> stringResource(R.string.also_nowhere)
        else -> stringResource(R.string.also_in_and_nowhere, names.joinToString())
    }
}

@Composable
fun onListsText(onLists: List<OnList>): String =
    stringResource(R.string.on_lists, onLists.map { it.list.name }.distinct().joinToString())

/** What is most worth to know about a thing when someone looks at one of its places. */
@Composable
fun aboutThing(
    shown: ShownPantry,
    thing: Thing,
    placeId: String?,
    onLists: List<OnList>,
    me: Author?,
    isCutOff: Boolean,
): String? {
    val others = shown.stockOf(thing).filter { it.placeId != placeId }
    val comment = thing.comments.lastOrNull()

    return when {
        thing.kept != null -> keptText(thing, me)
        isCutOff && thing.id in shown.unsent -> stringResource(R.string.not_sent_yet)
        others.isNotEmpty() -> alsoIn(shown, others)
        onLists.isNotEmpty() -> onListsText(onLists)
        comment != null -> "${nameOf(comment.by)}: ${comment.text}"
        else -> null
    }
}

@Composable
fun keptText(thing: Thing, me: Author?): String? = thing.kept?.let { kept ->
    if (kept.isUsedUp) usedUpText(kept.between(me), me) else textOf(kept.between(me))
}

@Composable
private fun usedUpText(kept: KeptBetween, me: Author?): String {
    val someone = stringResource(R.string.someone)
    val (remover, changer) = kept
    val who = if (remover is Between.Other) throughApp(remover.name ?: someone, remover.through) else stringResource(R.string.you_name)
    val other = if (changer is Between.Other) changer.name?.let { throughApp(it, changer.through) } else me?.name

    return stringResource(R.string.used_up_by_changed_by, who, other ?: someone)
}

@Composable
fun howItIs(shown: ShownPantry, thing: Thing, showing: Showing): String {
    val there = shown.stockOf(thing)
    val total = thing.inTotal()
    val amount = textOf(total, showing)
    val first = there.firstOrNull()
    val isNowhere = there.size == 1 && shown.place(first?.placeId) == null

    return when {
        first == null -> stringResource(if (thing.stock.isEmpty()) R.string.never_there else R.string.not_there)
        total.level == StockLevel.NOT_COUNTED && isNowhere -> "${stringResource(R.string.not_counted_yet)}."
        total.level == StockLevel.NOT_COUNTED -> stringResource(R.string.not_counted_there, whereAll(shown, thing, showing))
        there.size > 1 -> pluralStringResource(R.plurals.at_home_in_many, there.size, amount, there.size)
        isNowhere -> stringResource(R.string.at_home_nowhere, amount)
        else -> stringResource(R.string.at_home_in_one, amount, whereAll(shown, thing, showing))
    }
}

@Composable
fun whoDid(stock: Stock, me: Author?, now: Instant): String {
    val last = stock.lastDone() ?: return stringResource(R.string.not_counted_yet)
    val time = momentText(last.at, now)
    val (byYou, by) = when (last.how) {
        HowLast.COUNTED -> R.string.counted_by_you to R.string.counted_by
        HowLast.PUT_AWAY -> R.string.put_away_by_you to R.string.put_away_by
        HowLast.USED_UP -> R.string.used_up_by_you to R.string.used_up_by
    }

    return if (last.by.isMe(me)) stringResource(byYou, time) else stringResource(by, nameOf(last.by), time)
}

@Composable
fun textOf(done: DoneTo, thing: Thing, shown: ShownPantry, me: Author?, showing: Showing): String {
    val who = whoIs(done.by, me)
    val name = thing.name
    val place = shown.place(done.placeId)?.name
    val amount = done.amount?.let { showQuantities(listOf(it), showing) }

    return when (done.did) {
        Deed.USED_UP ->
            if (place == null) stringResource(R.string.did_used_up_nowhere, who, name) else stringResource(R.string.did_used_up, who, name, place)

        Deed.COUNTED -> when {
            amount != null && place != null -> stringResource(R.string.did_counted, who, name, place, amount)
            amount != null -> stringResource(R.string.did_counted_nowhere, who, name, amount)
            place != null -> stringResource(R.string.did_counted_plain, who, name, place)
            else -> stringResource(R.string.did_counted_plain_nowhere, who, name)
        }

        Deed.PUT_AWAY -> when {
            amount != null && place != null -> stringResource(R.string.did_put_in_amount, who, amount, place)
            amount != null -> stringResource(R.string.did_put_in_amount_nowhere, who, amount)
            place != null -> stringResource(R.string.did_put_in, who, name, place)
            else -> stringResource(R.string.did_put_in_nowhere, who, name)
        }

        Deed.MOVED -> stringResource(R.string.did_moved, who, name)

        Deed.DETAILS -> stringResource(R.string.did_thing_details, who, name)

        Deed.ADDED -> stringResource(R.string.did_added_plain, who)

        Deed.KEPT, Deed.KEPT_THERE -> stringResource(R.string.did_kept, who, name)

        else -> textOf(done, name, me, showing)
    }
}
