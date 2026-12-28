package io.github.fiddur.grotti.core

/**
 * Where [moved] goes among [all], as they are now on the server, when someone put it where it is in [order]. It stays
 * before what it was put before, also when others have added or removed something meanwhile.
 */
fun indexAmong(all: List<String>, order: List<String>, moved: String): Int {
    val others = all - moved
    val place = order.indexOf(moved)
    val next = order.drop(place + 1).firstOrNull { it in others }
    if (next != null) return others.indexOf(next)
    val before = order.take(maxOf(place, 0)).lastOrNull { it in others } ?: return others.size

    return others.indexOf(before) + 1
}

fun <One> List<One>.moved(from: Int, to: Int): List<One> =
    if (from == to) this else toMutableList().apply { add(to, removeAt(from)) }
