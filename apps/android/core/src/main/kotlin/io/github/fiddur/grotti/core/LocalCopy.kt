package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.Change
import io.github.fiddur.grotti.api.models.ChangeKind
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Me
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

private const val ME = "me"
private const val SEEN = "seen"
private const val CLOCK = "clock"
private const val READING_BY = "reading_by"
private const val READ_BY = "read_by"

/**
 * What the server last said, so that the lists are there without a connection. Changes that have not been sent are not
 * in here, but in [Waiting], and are shown on top of this.
 */
class LocalCopy(private val sql: Sql, private val app: String) {
    private val json = apiJson
    private val times = MutableStateFlow(0L)

    init {
        sql.prepare()
    }

    /** Another number every time something here has changed. */
    val changed: StateFlow<Long> = times

    val me: Me?
        get() = fact(ME)?.let { decoded(Me.serializer(), it) }

    /** The last change number that this copy includes. */
    val seen: Long
        get() = fact(SEEN)?.toLong() ?: 0

    /** False before the first reading, and when another version of the app read it, since it may have missed new fields. */
    val isComplete: Boolean
        get() = fact(READ_BY) == app

    /** The reading of everything has started, and goes on with what is [unread]. */
    val isBeingRead: Boolean
        get() = fact(READING_BY) == app

    /** How much this phone's clock differs from the server's. */
    var clock: Duration
        get() = fact(CLOCK)?.let(Duration::parse) ?: Duration.ZERO
        set(value) = write { setFact(CLOCK, value.toString()) }

    val unread: List<String>
        get() = sql.read("select list_id from unread order by list_id") { it.text(0).orEmpty() }

    fun lists(): List<ListSummary> = all(Kind.LIST, ListSummary.serializer())

    fun households(): List<Household> = all(Kind.HOUSEHOLD, Household.serializer())

    fun list(id: String): ListSummary? = one(Kind.LIST, id, ListSummary.serializer())

    fun items(list_id: String): List<Item> =
        sql.read("select body from held where kind = ? and list_id = ?", Kind.ITEM.name, list_id) { it.text(0) }
            .mapNotNull { decoded(Item.serializer(), it.orEmpty()) }

    /** In the order of the household's store. A guest does not see the household, only what came with the list. */
    fun sections(list_id: String): List<Section> {
        val household = list(list_id)?.householdId?.let { one(Kind.HOUSEHOLD, it, Household.serializer()) }

        return household?.sections ?: one(Kind.SECTIONS, list_id, ListSerializer(Section.serializer())).orEmpty()
    }

    /** Remembers whose copy this is. Someone else's is thrown away, with what they had waiting. */
    fun belongsTo(person: Me) = write {
        if (me?.id != person.id) forget()
        setFact(ME, json.encodeToString(Me.serializer(), person))
    }

    fun clear() = write { forget() }

    /**
     * Starts reading everything: [all] are the lists there are, each of them unread. [from] is a change number from
     * before they were asked for, when there is one.
     */
    fun startReading(all: List<ListSummary>, households: List<Household>, from: Long? = null) = write {
        val ids = all.map { it.id }.toSet()
        lists().map { it.id }.filterNot { it in ids }.forEach(::forgetList)
        sql.run("delete from held where kind = ?", Kind.HOUSEHOLD.name)
        households.forEach(::saveHousehold)
        sql.run("delete from unread")
        all.forEach {
            saveList(it)
            markUnread(it.id)
        }
        sql.run("delete from fact where name in (?, ?)", SEEN, READ_BY)
        from?.let { setFact(SEEN, it.toString()) }
        setFact(READING_BY, app)
    }

    fun haveReadAll() = write {
        sql.run("delete from fact where name = ?", READING_BY)
        setFact(READ_BY, app)
    }

    /** Takes a whole list. What came later than the answer, by a change, is left as it is. */
    fun take(read: ShoppingList) = write {
        val id = read.list.id
        saveList(read.list)
        save(Kind.SECTIONS, id, id, read.seen, json.encodeToString(ListSerializer(Section.serializer()), read.sections))
        val there = read.items.map { it.id }.toSet()
        items(id).filter { it.id !in there && it.seq <= read.seen }.forEach { forgetItem(it.id) }
        read.items.forEach(::saveItem)
        sql.run("delete from unread where list_id = ?", id)
        if (!isComplete) setFact(SEEN, minOf(fact(SEEN)?.toLong() ?: read.seen, read.seen).toString())
    }

    /** Takes changes in their order. [upTo] is given when these are all there are up to that number. */
    fun take(changes: List<Change>, upTo: Long? = null) = write {
        changes.forEach(::takeOne)
        if (upTo != null && upTo > seen) setFact(SEEN, upTo.toString())
    }

    fun gone(list_id: String) = write { forgetList(list_id) }

    /** Everything that [read] sees is from the same moment. */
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
                markUnread(change.id)
            }

            ChangeKind.LIST_GONE -> forgetList(change.id)
            ChangeKind.HOUSEHOLD, ChangeKind.HOUSEHOLD_ADDED -> change.household?.let(::saveHousehold)
            ChangeKind.HOUSEHOLD_GONE -> forget(Kind.HOUSEHOLD, change.id)
            ChangeKind.THING, ChangeKind.NOTICE, ChangeKind.UNKNOWN_DEFAULT_OPEN_API -> Unit
        }
    }

    private fun knowsList(id: String): Boolean =
        sql.read("select 1 from held where kind = ? and id = ?", Kind.LIST.name, id) { it.number(0) }.isNotEmpty()

    private fun saveItem(item: Item) {
        item.alsoIds.forEach(::forgetItem)
        save(Kind.ITEM, item.id, item.listId, item.seq, json.encodeToString(Item.serializer(), item))
    }

    private fun saveList(list: ListSummary) =
        save(Kind.LIST, list.id, list.id, list.seq, json.encodeToString(ListSummary.serializer(), list))

    private fun saveHousehold(household: Household) =
        save(Kind.HOUSEHOLD, household.id, null, 0, json.encodeToString(Household.serializer(), household))

    private fun save(kind: Kind, id: String, list_id: String?, seq: Long, body: String) = sql.run(
        """
        insert or replace into held (kind, id, list_id, seq, body)
        select ?, ?, ?, ?, ? where not exists (select 1 from held where kind = ? and id = ? and seq > ?)
        """,
        kind.name,
        id,
        list_id,
        seq,
        body,
        kind.name,
        id,
        seq,
    )

    private fun markUnread(list_id: String) = sql.run("insert or ignore into unread (list_id) values (?)", list_id)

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
