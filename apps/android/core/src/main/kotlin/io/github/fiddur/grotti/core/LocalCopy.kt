package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.Change
import io.github.fiddur.grotti.api.models.ChangeKind
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Me
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.ShoppingList
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import kotlinx.serialization.builtins.ListSerializer
import java.time.Duration

private enum class Kind { ITEM, LIST, SECTIONS, HOUSEHOLD }

private const val PERSON_ID = "person_id"
private const val PERSON_NAME = "person_name"
private const val SEEN = "seen"
private const val READING_FROM = "reading_from"
private const val READING_BY = "reading_by"
private const val READ_BY = "read_by"
private const val CLOCK = "clock"

class LocalCopy(private val sql: Sql, private val app: String) {
    private val json = apiJson
    private val times = MutableStateFlow(0L)

    init {
        sql.prepare()
    }

    val changed: StateFlow<Long> = times

    /** Saved as plain texts, so that every version of the app can tell whose the waiting changes are. */
    val person: Person?
        get() = fact(PERSON_ID)?.let { Person(it, fact(PERSON_NAME).orEmpty()) }

    val seen: Long
        get() = fact(SEEN)?.toLong() ?: 0

    /** False also when another version of the app read it, since that one may have dropped fields it did not know. */
    val isComplete: Boolean
        get() = fact(READ_BY) == app

    val isBeingRead: Boolean
        get() = fact(READING_BY) == app

    var clock: Duration
        get() = fact(CLOCK)?.let(Duration::parse) ?: Duration.ZERO
        set(value) = write { setFact(CLOCK, value.toString()) }

    val unread: List<String>
        get() = sql.read("select list_id from unread where done = 0 order by list_id") { it.text(0).orEmpty() }

    fun lists(): List<ListSummary> = all(Kind.LIST, ListSummary.serializer())

    fun households(): List<Household> = all(Kind.HOUSEHOLD, Household.serializer())

    fun list(id: String): ListSummary? = one(Kind.LIST, id, ListSummary.serializer())

    fun items(listId: String): List<Item> =
        sql.read("select body from held where kind = ? and list_id = ?", Kind.ITEM.name, listId) { it.text(0) }
            .mapNotNull { decoded(Item.serializer(), it.orEmpty()) }

    fun sections(listId: String): List<Section> {
        val household = list(listId)?.householdId?.let { one(Kind.HOUSEHOLD, it, Household.serializer()) }

        return household?.sections ?: one(Kind.SECTIONS, listId, ListSerializer(Section.serializer())).orEmpty()
    }

    fun belongsTo(me: Me) = write {
        if (person?.id != me.id) forget()
        setFact(PERSON_ID, me.id)
        setFact(PERSON_NAME, me.name)
    }

    fun clear() = write { forget() }

    /**
     * Starts reading everything again. What is here is shown meanwhile, and [seen] stays what goes with it. The numbers
     * of a server that was restored from a backup start over, so nothing here may count as newer than what is read.
     */
    fun startReading(from: Long? = null) = write {
        if (from != null && from < seen) setFact(SEEN, "0")
        sql.run("update held set seq = 0")
        sql.run("delete from unread")
        listOf(READ_BY, READING_FROM).forEach(::forgetFact)
        from?.let { setFact(READING_FROM, it.toString()) }
        setFact(READING_BY, app)
    }

    fun take(all: List<ListSummary>, households: List<Household>) = write {
        val ids = all.map { it.id }.toSet()
        lists().map { it.id }.filterNot { it in ids }.forEach(::forgetList)
        sql.run("delete from held where kind = ?", Kind.HOUSEHOLD.name)
        households.forEach(::saveHousehold)
        all.forEach {
            saveList(it)
            sql.run("insert or ignore into unread (list_id, done) values (?, 0)", it.id)
        }
    }

    fun haveReadAll() = write {
        fact(READING_FROM)?.let { setFact(SEEN, it) }
        sql.run("delete from unread")
        listOf(READING_FROM, READING_BY).forEach(::forgetFact)
        setFact(READ_BY, app)
    }

    fun take(read: ShoppingList) = write {
        val id = read.list.id
        saveList(read.list)
        save(Kind.SECTIONS, id, id, read.seen, json.encodeToString(ListSerializer(Section.serializer()), read.sections))
        val there = read.items.map { it.id }.toSet()
        itemsUpTo(id, read.seen).filterNot { it in there }.forEach(::forgetItem)
        read.items.forEach(::saveItem)
        haveRead(id)
        if (!isComplete) {
            val from = minOf(fact(READING_FROM)?.toLong() ?: read.seen, read.seen)
            setFact(READING_FROM, from.toString())
        }
    }

    fun take(changes: List<Change>, upTo: Long? = null) = write {
        changes.forEach(::takeOne)
        if (upTo != null && upTo > seen) setFact(SEEN, upTo.toString())
    }

    fun gone(listId: String) = write {
        forgetList(listId)
        haveRead(listId)
    }

    internal fun <Result> together(read: () -> Result): Result = sql.together(read)

    internal fun <Result> write(work: () -> Result): Result {
        val result = sql.together(work)
        times.update { it + 1 }

        return result
    }

    private fun takeOne(change: Change) {
        when (change.kind) {
            ChangeKind.ITEM -> change.item?.let { if (knowsList(it.listId)) saveItem(it) }
            ChangeKind.LIST -> change.list?.let { if (knowsList(it.id)) saveList(it) }
            ChangeKind.LIST_ADDED -> {
                change.list?.let(::saveList)
                sql.run("insert or replace into unread (list_id, done) values (?, 0)", change.id)
            }

            ChangeKind.LIST_GONE -> forgetList(change.id)
            ChangeKind.HOUSEHOLD, ChangeKind.HOUSEHOLD_ADDED -> change.household?.let(::saveHousehold)
            ChangeKind.HOUSEHOLD_GONE -> forget(Kind.HOUSEHOLD, change.id)
            ChangeKind.THING, ChangeKind.NOTICE, ChangeKind.UNKNOWN_DEFAULT_OPEN_API -> Unit
        }
    }

    private fun knowsList(id: String): Boolean =
        sql.read("select 1 from held where kind = ? and id = ?", Kind.LIST.name, id) { it.number(0) }.isNotEmpty()

    private fun itemsUpTo(listId: String, seq: Long): List<String> =
        sql.read("select id from held where kind = ? and list_id = ? and seq <= ?", Kind.ITEM.name, listId, seq) {
            it.text(0).orEmpty()
        }

    private fun saveItem(item: Item) {
        item.alsoIds.forEach(::forgetItem)
        save(Kind.ITEM, item.id, item.listId, item.seq, json.encodeToString(Item.serializer(), item))
    }

    private fun saveList(list: ListSummary) =
        save(Kind.LIST, list.id, list.id, list.seq, json.encodeToString(ListSummary.serializer(), list))

    private fun saveHousehold(household: Household) =
        save(Kind.HOUSEHOLD, household.id, null, 0, json.encodeToString(Household.serializer(), household))

    private fun save(kind: Kind, id: String, listId: String?, seq: Long, body: String) = sql.run(
        """
        insert or replace into held (kind, id, list_id, seq, body)
        select ?, ?, ?, ?, ? where not exists (select 1 from held where kind = ? and id = ? and seq > ?)
        """,
        kind.name,
        id,
        listId,
        seq,
        body,
        kind.name,
        id,
        seq,
    )

    private fun haveRead(listId: String) =
        if (isComplete) {
            sql.run("delete from unread where list_id = ?", listId)
        } else {
            sql.run("insert or replace into unread (list_id, done) values (?, 1)", listId)
        }

    private fun forgetItem(id: String) = forget(Kind.ITEM, id)

    private fun forgetList(id: String) {
        sql.run("delete from held where list_id = ?", id)
        sql.run("delete from unread where list_id = ?", id)
    }

    private fun forget(kind: Kind, id: String) = sql.run("delete from held where kind = ? and id = ?", kind.name, id)

    private fun forget() = listOf("held", "unread", "waiting", "fact").forEach { sql.run("delete from $it") }

    private fun fact(name: String): String? =
        sql.read("select value from fact where name = ?", name) { it.text(0) }.firstOrNull()

    private fun setFact(name: String, value: String) =
        sql.run("insert or replace into fact (name, value) values (?, ?)", name, value)

    private fun forgetFact(name: String) = sql.run("delete from fact where name = ?", name)

    private fun <One> all(kind: Kind, serializer: KSerializer<One>): List<One> =
        sql.read("select body from held where kind = ? order by id", kind.name) { it.text(0).orEmpty() }
            .mapNotNull { decoded(serializer, it) }

    private fun <One> one(kind: Kind, id: String, serializer: KSerializer<One>): One? =
        sql.read("select body from held where kind = ? and id = ?", kind.name, id) { it.text(0).orEmpty() }
            .firstNotNullOfOrNull { decoded(serializer, it) }

    private fun <One> decoded(serializer: KSerializer<One>, body: String): One? = try {
        json.decodeFromString(serializer, body)
    } catch (_: SerializationException) {
        null
    }
}
