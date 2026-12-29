package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.ChangeStamp
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.Written
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import java.time.Instant
import java.time.format.DateTimeFormatterBuilder

private val time = DateTimeFormatterBuilder().appendInstant(3).toFormatter()

internal fun timeText(at: Instant): String = time.format(at)

private const val A_LITTLE = 10_000L

/** Others see who is shopping by these, but nothing on the list changes. */
private val tellingOthers = setOf("start_shopping", "stop_shopping")

data class WaitingChange(
    val operation: String,
    val input: JsonObject,
    val stamp: ChangeStamp,
    val refused: RefusalCode?,
) {
    val changesSomething: Boolean
        get() = operation !in tellingOthers
}

/** Changes the input of [operation] as apps older than [version] wrote it. A step stays for good. */
data class InputStep(val version: String, val operation: String, val change: (JsonObject) -> JsonObject)

val inputSteps: List<InputStep> = emptyList()

class Waiting(
    private val sql: Sql,
    private val copy: LocalCopy,
    private val app: String,
    private val now: () -> Instant,
    private val newId: () -> String,
    private val steps: List<InputStep> = inputSteps,
) {
    fun all(): List<WaitingChange> =
        sql.read("select operation, input, app, id, made_at, seen, refused from waiting order by place", one = ::changeIn)

    fun unsent(): List<WaitingChange> = all().filter { it.refused == null }

    fun add(operation: String, input: JsonObject): WaitingChange = copy.write {
        val stamp = ChangeStamp(newId(), timeText(afterWhatIsShown(operation, input, now())), copy.seen)
        sql.run(
            "insert into waiting (id, operation, input, app, made_at, seen) values (?, ?, ?, ?, ?, ?)",
            stamp.id,
            operation,
            input.toString(),
            app,
            stamp.madeAt,
            stamp.seen,
        )

        WaitingChange(operation, input, stamp, null)
    }

    /** What came of it is saved with the answer, since the app may be stopped right after. */
    fun sent(change: WaitingChange, answer: Written) = copy.write {
        if (change.changesSomething) {
            copy.addUntold(sentWith(change, answer.changes, copy.person?.let(::authorOf)) { copy.list(it)?.name })
        }
        copy.take(answer.changes)
        drop(change)
    }

    fun refused(change: WaitingChange, code: RefusalCode) = copy.write {
        if (change.changesSomething) {
            sql.run("update waiting set refused = ? where id = ?", code.value, change.stamp.id)
        } else {
            drop(change)
        }
    }

    fun drop(vararg changes: WaitingChange) = copy.write {
        changes.forEach { sql.run("delete from waiting where id = ?", it.stamp.id) }
    }

    /**
     * People change what they see. The clock of whoever changed it before them may be a little ahead, and then this
     * would count as done first.
     */
    private fun afterWhatIsShown(operation: String, input: JsonObject, now: Instant): Instant {
        fun id(name: String) = (input[name] as? JsonPrimitive)?.contentOrNull
        val list = id("list_id")
        val things = (id("household_id") ?: list?.takeIf { operation == "put_away" }?.let(copy::list)?.householdId)
            ?.let(copy::things)?.all
            ?: id("thing_id")?.let { listOfNotNull(copy.thing(it)) }
        val items = list?.let(copy::items).orEmpty()
        val touches = items.flatMap { it.touches } + things.orEmpty().flatMap { it.touches }
        val times = touches.map { it.at } + items.flatMap { it.nextTime.orEmpty() }.map { it.at } +
            listOfNotNull(list?.let(copy::list)?.shoppedAt)
        val shown = (times + all().map { it.stamp.madeAt }).map(::instantOf)

        return shown.filter { it > now && it < now.plusMillis(A_LITTLE) }.maxOrNull()?.plusMillis(1) ?: now
    }

    private fun changeIn(row: Row): WaitingChange {
        val operation = row.text(0).orEmpty()
        val written = Json.parseToJsonElement(row.text(1).orEmpty()).jsonObject
        val by = row.text(2).orEmpty()
        val input = steps.filter { it.operation == operation && isOlder(by, it.version) }
            .sortedWith { one, other -> if (isOlder(one.version, other.version)) -1 else 1 }
            .fold(written) { input, step -> step.change(input) }
        val stamp = ChangeStamp(row.text(3).orEmpty(), row.text(4).orEmpty(), row.number(5))

        return WaitingChange(operation, input, stamp, row.text(6)?.let { RefusalCode.decode(it) })
    }
}
