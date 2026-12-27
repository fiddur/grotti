package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.ChangeStamp
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.Written
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import java.time.Instant
import java.time.format.DateTimeFormatterBuilder

/** Always with three decimals, as the server writes times. */
private val time = DateTimeFormatterBuilder().appendInstant(3).toFormatter()

/** A change that somebody made on this phone, until the server has answered. */
data class WaitingChange(
    val operation: String,
    /** Everything the operation takes, also what goes in its address, but not the stamp. */
    val input: JsonObject,
    val stamp: ChangeStamp,
    val refused: RefusalCode?,
)

/** Changes the input of [operation] as apps older than [version] wrote it. A step stays for good. */
data class InputStep(val version: String, val operation: String, val change: (JsonObject) -> JsonObject)

val inputSteps: List<InputStep> = emptyList()

/**
 * The changes that have not been sent, in the order they were made. They are kept as an operation and its input, with
 * the version of the app that wrote them, since a newer app may be the one that sends them.
 */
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

    fun next(): WaitingChange? = all().firstOrNull { it.refused == null }

    fun add(operation: String, input: JsonObject): WaitingChange = copy.write {
        val stamp = ChangeStamp(newId(), time.format(now()), copy.seen)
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

    /** The server has it, so the copy takes the answer in the same moment as the change stops waiting. */
    fun sent(change: WaitingChange, answer: Written) = copy.write {
        copy.take(answer.changes)
        drop(change)
    }

    /** The server will never take it. It stays until the person has seen that. */
    fun refused(change: WaitingChange, code: RefusalCode) = copy.write {
        sql.run("update waiting set refused = ? where id = ?", code.value, change.stamp.id)
    }

    fun drop(change: WaitingChange) = copy.write { sql.run("delete from waiting where id = ?", change.stamp.id) }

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
