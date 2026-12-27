package io.github.fiddur.grotti.core

import java.sql.DriverManager
import java.sql.PreparedStatement
import java.sql.ResultSet

/** A real SQLite database, in [file] or only in memory. */
class TestSql(file: String = ":memory:") : Sql, AutoCloseable {
    private val database = DriverManager.getConnection("jdbc:sqlite:$file")
    private var depth = 0

    override fun run(statement: String, vararg values: Any?) {
        prepared(statement, values).use { it.executeUpdate() }
    }

    override fun <One> read(statement: String, vararg values: Any?, one: (Row) -> One): List<One> =
        prepared(statement, values).use { asked ->
            asked.executeQuery().use { rows -> generateSequence { if (rows.next()) one(rowIn(rows)) else null }.toList() }
        }

    override fun <Result> together(work: () -> Result): Result {
        if (depth == 0) database.autoCommit = false
        depth += 1
        try {
            val result = work()
            if (depth == 1) database.commit()

            return result
        } catch (failure: Throwable) {
            if (depth == 1) database.rollback()
            throw failure
        } finally {
            depth -= 1
            if (depth == 0) database.autoCommit = true
        }
    }

    override fun close() = database.close()

    private fun prepared(statement: String, values: Array<out Any?>): PreparedStatement =
        database.prepareStatement(statement).apply {
            values.forEachIndexed { index, value -> setObject(index + 1, value) }
        }

    private fun rowIn(rows: ResultSet) = object : Row {
        override fun text(column: Int): String? = rows.getString(column + 1)

        override fun number(column: Int): Long = rows.getLong(column + 1)
    }
}
