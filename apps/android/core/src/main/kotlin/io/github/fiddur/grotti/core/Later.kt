package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Tick
import io.github.fiddur.grotti.core.merge.compareTimes

/** Who left it for next time last. */
val Item.lastPutOff: Tick?
    get() = nextTime.orEmpty().maxWithOrNull { one, other -> compareTimes(one.at, other.at) }

private fun Item.isPutOffSince(time: String?): Boolean =
    !isTicked && lastPutOff?.let { time == null || compareTimes(it.at, time) > 0 } == true

/** Out of the way for someone whose shopping [beganAt] a time. Who starts later gets it again. */
fun Item.isPutOff(beganAt: String): Boolean = isPutOffSince(beganAt)

/** Until the next time that somebody starts to shop. */
fun Item.isForNextTime(list: ListSummary): Boolean = isPutOffSince(list.shoppedAt)

data class Counted(val left: Int, val ticked: Int)

/** What was left for next time is not counted while someone shops. */
fun ShownList.countedWhile(beganAt: String): Counted =
    Counted(items.count { it.isLeft && !it.isPutOff(beganAt) }, items.count { it.isTicked })

/** What is told of the rest when what is in the cart can be put away. */
data class LeftOnList(val forNextTime: Int, val others: Int)

fun ShownList.whatIsLeft(isLater: (Item) -> Boolean): LeftOnList {
    val (later, others) = items.filter { it.isLeft }.partition(isLater)

    return LeftOnList(later.size, others.size)
}
