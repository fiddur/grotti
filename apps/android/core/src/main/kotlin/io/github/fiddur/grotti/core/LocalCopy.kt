package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.Change
import io.github.fiddur.grotti.api.models.ChangeKind
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Me
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.ShoppingList
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.SetSerializer
import kotlinx.serialization.builtins.serializer
import java.time.Duration
import java.time.Instant

private enum class Kind { ITEM, LIST, SECTIONS, HOUSEHOLD, NOTICE }

private const val PERSON_ID = "person_id"
private const val PERSON_NAME = "person_name"
private const val SEEN = "seen"
private const val READING_FROM = "reading_from"
private const val READING_BY = "reading_by"
private const val READ_BY = "read_by"
private const val LAST_READ = "last_read"
private const val CLOCK = "clock"
private const val READ_AT = "read_at"
private const val CHOSEN = "chosen_household"
private const val UNTOLD = "untold"
private const val KNOWN = "known"

private val often = Duration.ofSeconds(30)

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

    /** When everything here was last known to be what the server has, by the clock of this phone. */
    val readAt: Instant?
        get() = fact(READ_AT)?.let(Instant::parse)

    /** The household whose lists are shown. */
    val chosenHousehold: String?
        get() = fact(CHOSEN)

    /** What came of what was sent, kept until the person has seen it, which may be long after. */
    val untold: Sent
        get() = fact(UNTOLD)?.let { decoded(Sent.serializer(), it) } ?: Sent()

    fun addUntold(sent: Sent) = write { setFact(UNTOLD, json.encodeToString(sent + untold)) }

    fun haveTold(told: Sent) = write { setFact(UNTOLD, json.encodeToString(untold - told)) }

    /** What the person has been told of, or could see, when the app was closed. No notification is needed for that. */
    var known: Set<String>
        get() = fact(KNOWN)?.let { decoded(SetSerializer(String.serializer()), it) }.orEmpty()
        set(value) = write { setFact(KNOWN, json.encodeToString(value)) }

    val unreadLists: List<String>
        get() = unread(Kind.LIST)

    val unreadHouseholds: List<String>
        get() = unread(Kind.HOUSEHOLD)

    fun lists(): List<ListSummary> = all(Kind.LIST, ListSummary.serializer())

    fun households(): List<Household> = all(Kind.HOUSEHOLD, Household.serializer())

    /** The latest first. */
    fun notices(): List<Notice> = all(Kind.NOTICE, Notice.serializer()).sortedByDescending { it.at }

    fun list(id: String): ListSummary? = one(Kind.LIST, id, ListSummary.serializer())

    fun items(listId: String): List<Item> =
        sql.read("select body from held where kind = ? and list_id = ?", Kind.ITEM.name, listId) { it.text(0) }
            .mapNotNull { decoded(Item.serializer(), it.orEmpty()) }

    /** False for a list that is known, but where what is on it has not come yet. */
    fun hasRead(listId: String): Boolean = isHeld(Kind.SECTIONS, listId)

    fun sections(listId: String): List<Section> {
        val household = list(listId)?.householdId?.let { one(Kind.HOUSEHOLD, it, Household.serializer()) }

        return household?.sections ?: one(Kind.SECTIONS, listId, ListSerializer(Section.serializer())).orEmpty()
    }

    fun chooseHousehold(id: String) {
        if (chosenHousehold != id) write { setFact(CHOSEN, id) }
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
        if (from != null && from < seen) {
            setFact(SEEN, "0")
            sql.run("update waiting set seen = 0")
        }
        sql.run("update held set seq = 0")
        sql.run("delete from unread")
        listOf(READ_BY, READING_FROM, LAST_READ).forEach(::forgetFact)
        from?.let { listOf(READING_FROM, LAST_READ).forEach { name -> setFact(name, it.toString()) } }
        setFact(READING_BY, app)
    }

    /** A list that was gone may have come back since. */
    fun goOnReading() = write {
        sql.run(
            "delete from unread where kind = ? and id not in (select id from held where kind = ?)",
            Kind.LIST.name,
            Kind.LIST.name,
        )
    }

    fun take(all: List<ListSummary>, households: List<Household>) = write {
        val ids = all.map { it.id }.toSet()
        lists().map { it.id }.filterNot { it in ids }.forEach(::forgetList)
        sql.run("delete from held where kind = ?", Kind.HOUSEHOLD.name)
        households.forEach(::saveHousehold)
        all.forEach {
            saveList(it)
            sql.run("insert or ignore into unread (kind, id, done) values (?, ?, 0)", Kind.LIST.name, it.id)
        }
    }

    fun takeNotices(all: List<Notice>) = write {
        sql.run("delete from held where kind = ?", Kind.NOTICE.name)
        all.forEach(::saveNotice)
    }

    /** Not written down each time, since that has every screen read again. */
    fun haveCaughtUp(now: Instant) {
        val before = readAt
        if (before == null || Duration.between(before, now).abs() >= often) write { setFact(READ_AT, now.toString()) }
    }

    fun haveReadAll() = write {
        fact(READING_FROM)?.let { setFact(SEEN, it) }
        sql.run("delete from unread")
        listOf(READING_FROM, LAST_READ, READING_BY).forEach(::forgetFact)
        setFact(READ_BY, app)
    }

    fun take(read: ShoppingList) = write {
        val id = read.list.id
        if (!isComplete && read.seen < (fact(LAST_READ)?.toLong() ?: seen)) startReading(read.seen)
        saveList(read.list)
        save(Kind.SECTIONS, id, id, read.seen, json.encodeToString(ListSerializer(Section.serializer()), read.sections))
        val there = read.items.map { it.id }.toSet()
        itemsUpTo(id, read.seen).filterNot { it in there }.forEach(::forgetItem)
        read.items.forEach(::saveItem)
        haveRead(id)
        if (!isComplete) {
            if (fact(READING_FROM) == null) setFact(READING_FROM, read.seen.toString())
            setFact(LAST_READ, read.seen.toString())
        }
    }

    fun take(list: ListSummary) = write { if (knowsList(list.id)) saveList(list) }

    fun take(household: Household) = write {
        saveHousehold(household)
        forgetUnread(Kind.HOUSEHOLD, household.id)
    }

    /** What was answered to a change may be older than what has been read since, so it is shown now and read again. */
    fun show(household: Household) = write {
        saveHousehold(household)
        mark(Kind.HOUSEHOLD, household.id, done = 0)
    }

    fun take(changes: List<Change>) = write { changes.forEach(::takeOne) }

    /** Only when all of it is here, since what is done from now on says that it was known. */
    fun haveSeen(upTo: Long) = write { if (upTo > seen) setFact(SEEN, upTo.toString()) }

    fun listGone(id: String) = write {
        forgetList(id)
        haveRead(id)
    }

    fun noticeGone(id: String) = write { forget(Kind.NOTICE, id) }

    fun householdGone(id: String) = write { forgetHousehold(id) }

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
                mark(Kind.LIST, change.id, done = 0)
            }

            ChangeKind.LIST_GONE -> forgetList(change.id)
            ChangeKind.HOUSEHOLD -> change.household?.let(::saveHousehold)
            ChangeKind.HOUSEHOLD_ADDED -> mark(Kind.HOUSEHOLD, change.id, done = 0)
            ChangeKind.HOUSEHOLD_GONE -> forgetHousehold(change.id)
            ChangeKind.NOTICE -> change.notice?.let(::saveNotice) ?: forget(Kind.NOTICE, change.id)
            ChangeKind.THING, ChangeKind.UNKNOWN_DEFAULT_OPEN_API -> Unit
        }
    }

    private fun knowsList(id: String): Boolean = isHeld(Kind.LIST, id)

    private fun isHeld(kind: Kind, id: String): Boolean =
        sql.read("select 1 from held where kind = ? and id = ?", kind.name, id) { it.number(0) }.isNotEmpty()

    private fun unread(kind: Kind): List<String> =
        sql.read("select id from unread where kind = ? and done = 0 order by id", kind.name) { it.text(0).orEmpty() }

    private fun mark(kind: Kind, id: String, done: Long) =
        sql.run("insert or replace into unread (kind, id, done) values (?, ?, ?)", kind.name, id, done)

    private fun forgetUnread(kind: Kind, id: String) =
        sql.run("delete from unread where kind = ? and id = ?", kind.name, id)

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

    private fun saveNotice(notice: Notice) =
        save(Kind.NOTICE, notice.id, null, 0, json.encodeToString(Notice.serializer(), notice))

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
        if (isComplete) forgetUnread(Kind.LIST, listId) else mark(Kind.LIST, listId, done = 1)

    private fun forgetItem(id: String) = forget(Kind.ITEM, id)

    private fun forgetList(id: String) {
        sql.run("delete from held where list_id = ?", id)
        forgetUnread(Kind.LIST, id)
    }

    private fun forgetHousehold(id: String) {
        forget(Kind.HOUSEHOLD, id)
        forgetUnread(Kind.HOUSEHOLD, id)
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
