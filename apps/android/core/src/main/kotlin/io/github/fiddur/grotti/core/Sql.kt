package io.github.fiddur.grotti.core

/** One row of an answer, by column from 0. */
interface Row {
    fun text(column: Int): String?

    fun number(column: Int): Long
}

/**
 * The little that the local copy needs of a SQLite database. Values are texts, whole numbers and null. Android 8 has
 * SQLite 3.18, so there is no `on conflict do update` and nothing else that is newer than that.
 */
interface Sql {
    fun run(statement: String, vararg values: Any?)

    fun <One> read(statement: String, vararg values: Any?, one: (Row) -> One): List<One>

    /** All of [work] is saved, or none of it. Nobody else writes meanwhile. It may be called inside itself. */
    fun <Result> together(work: () -> Result): Result
}

private val steps: List<List<String>> = listOf(
    listOf(
        "create table fact (name text primary key, value text not null)",
        """
        create table held (
            kind text not null, id text not null, list_id text, seq integer not null, body text not null,
            primary key (kind, id)
        )
        """,
        "create index held_in_list on held (list_id)",
        "create table unread (list_id text primary key)",
        """
        create table waiting (
            place integer primary key autoincrement, id text not null unique, operation text not null,
            input text not null, app text not null, made_at text not null, seen integer not null, refused text
        )
        """,
    ),
)

/** Makes the tables, or brings those of an earlier app up to date. A step that has been released is never changed. */
internal fun Sql.prepare() = together {
    run("create table if not exists step (done integer not null)")
    val done = read("select count(*) from step") { it.number(0) }.first().toInt()
    steps.drop(done).forEachIndexed { index, statements ->
        statements.forEach { run(it) }
        run("insert into step (done) values (?)", (done + index + 1).toLong())
    }
}
