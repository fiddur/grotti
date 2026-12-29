package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.Item
import kotlinx.serialization.Serializable
import java.time.Duration
import java.time.Instant

/** For so long someone is still shopping without touching the list. The server says so to the others as well. */
val UNTOUCHED: Duration = Duration.ofHours(3)

/** Someone is shopping from a list with this phone. */
@Serializable
data class Trip(val beganAt: String, val touchedAt: Long)

/** After everything that has been left for next time, so that all of it is there again. */
fun beginningAt(now: Instant, items: List<Item>): Instant =
    (items.mapNotNull { item -> item.lastPutOff?.let { instantOf(it.at).plusMillis(1) } } + now).max()

/** Saved on the phone only, so the shopping goes on when the app has been closed. The web has the same in lists/trips.ts. */
class Trips(private val copy: LocalCopy, private val now: () -> Instant) {
    fun on(listId: String): Trip? = copy.trip(listId)?.takeIf { left(it) > Duration.ZERO }

    /** How long until it is over, if nobody touches the list again. */
    fun left(trip: Trip): Duration {
        val since = Duration.between(Instant.ofEpochMilli(trip.touchedAt), now()).abs()

        return maxOf(UNTOUCHED - since, Duration.ZERO)
    }

    fun begin(listId: String, items: List<Item>) {
        val at = now()
        copy.keepTrip(listId, Trip(timeText(beginningAt(at, items)), at.toEpochMilli()))
    }

    fun touch(listId: String) {
        on(listId)?.let { copy.keepTouched(listId, it.copy(touchedAt = now().toEpochMilli())) }
    }

    fun end(listId: String) = copy.keepTrip(listId, null)
}
