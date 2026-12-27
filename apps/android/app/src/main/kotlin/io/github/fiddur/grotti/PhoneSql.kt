package io.github.fiddur.grotti

import android.content.Context
import android.database.Cursor
import io.github.fiddur.grotti.core.Row
import io.github.fiddur.grotti.core.Sql
import java.io.Closeable

private class CursorRow(private val cursor: Cursor) : Row {
    override fun text(column: Int): String? = cursor.getString(column)

    override fun number(column: Int): Long = cursor.getLong(column)
}

class PhoneSql(context: Context, name: String) : Sql, Closeable {
    private val database = context.openOrCreateDatabase(name, Context.MODE_ENABLE_WRITE_AHEAD_LOGGING, null)

    override fun run(statement: String, vararg values: Any?) = database.execSQL(statement, values)

    override fun <One> read(statement: String, vararg values: Any?, one: (Row) -> One): List<One> =
        database.rawQuery(statement, values.map { it?.toString() }.toTypedArray()).use { cursor ->
            val row = CursorRow(cursor)
            buildList { while (cursor.moveToNext()) add(one(row)) }
        }

    override fun close() = database.close()

    override fun <Result> together(work: () -> Result): Result {
        database.beginTransaction()
        try {
            return work().also { database.setTransactionSuccessful() }
        } finally {
            database.endTransaction()
        }
    }
}
